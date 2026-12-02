import { BoundedChunkBuffer } from "./chunk-buffer";
import { captureFailures, toCaptureFailure } from "./capture-failures";
import { audioLevel } from "./pcm-framer";
import type {
  AudioCaptureDependencies,
  AudioChunk,
  CaptureSnapshot,
  CapturedStream,
  CapturedTrack,
} from "./types";

const emptySnapshot: CaptureSnapshot = {
  state: "idle",
  failure: null,
  chunksReceived: 0,
  chunksDropped: 0,
  level: 0,
};

export class AudioCaptureSession {
  private snapshot: CaptureSnapshot = emptySnapshot;
  private readonly listeners = new Set<(snapshot: CaptureSnapshot) => void>();
  private stream: CapturedStream | null = null;
  private pipeline: ReturnType<AudioCaptureDependencies["createPipeline"]> | null = null;
  private buffer: BoundedChunkBuffer | null = null;
  private unbindTrack: (() => void) | null = null;
  private stopRequested = false;
  private ending = false;
  private acceptingChunks = false;

  constructor(private readonly dependencies: AudioCaptureDependencies) {}

  getSnapshot(): CaptureSnapshot {
    return this.snapshot;
  }

  subscribe(listener: (snapshot: CaptureSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);

    return () => {
      this.listeners.delete(listener);
    };
  }

  async start(): Promise<void> {
    if (this.snapshot.state === "connecting" || this.snapshot.state === "listening") {
      return;
    }

    this.stopRequested = false;
    this.ending = false;
    this.publish({
      state: "connecting",
      failure: null,
      chunksReceived: 0,
      chunksDropped: 0,
      level: 0,
    });

    let stream: CapturedStream;

    try {
      stream = await this.dependencies.requestDisplayStream();
    } catch (error) {
      if (this.stopRequested) {
        this.publish(emptySnapshot);
        return;
      }

      this.publish({ ...emptySnapshot, state: "error", failure: toCaptureFailure(error) });
      return;
    }

    if (this.stopRequested) {
      stopStream(stream);
      this.publish(emptySnapshot);
      return;
    }

    const audioTracks = stream.getAudioTracks();
    const audioTrack = audioTracks[0];

    if (audioTrack === undefined) {
      stopStream(stream);
      this.publish({ ...emptySnapshot, state: "error", failure: captureFailures.noAudioTrack });
      return;
    }

    stopTracks(stream.getVideoTracks());
    this.stream = stream;
    this.bindTrack(audioTrack);
    this.acceptingChunks = true;
    this.buffer = new BoundedChunkBuffer(2, (chunk) => {
      this.acceptChunk(chunk);
    });
    this.pipeline = this.dependencies.createPipeline();

    try {
      await this.pipeline.start(audioTrack, (chunk) => {
        this.receiveChunk(chunk);
      });
    } catch (error) {
      await this.release();
      this.publish({ ...emptySnapshot, state: "error", failure: toCaptureFailure(error) });
      return;
    }

    if (this.stopRequested || audioTrack.readyState === "ended") {
      await this.release();
      this.publish(
        this.stopRequested
          ? emptySnapshot
          : { ...emptySnapshot, state: "interrupted", failure: captureFailures.interrupted },
      );
      return;
    }

    this.publish({ ...this.snapshot, state: "listening", failure: null });
  }

  async stop(): Promise<void> {
    this.stopRequested = true;

    if (this.snapshot.state === "idle") {
      return;
    }

    await this.release();
    this.publish(emptySnapshot);
  }

  private receiveChunk(chunk: AudioChunk): void {
    if (!this.acceptingChunks || this.buffer === null) {
      return;
    }

    this.buffer.enqueue(chunk);
    this.publish({ ...this.snapshot, chunksDropped: this.buffer.dropped });
  }

  private acceptChunk(chunk: AudioChunk): void {
    if (!this.acceptingChunks) {
      return;
    }

    this.publish({
      ...this.snapshot,
      chunksReceived: this.snapshot.chunksReceived + 1,
      chunksDropped: this.buffer?.dropped ?? this.snapshot.chunksDropped,
      level: audioLevel(chunk.samples),
    });

    try {
      this.dependencies.onChunk?.(chunk);
    } catch {
      // The transcript can fail without stopping the capture.
    }
  }

  private bindTrack(track: CapturedTrack): void {
    const onEnded = () => {
      void this.handleTrackEnded();
    };

    track.addEventListener("ended", onEnded);
    this.unbindTrack = () => {
      track.removeEventListener("ended", onEnded);
    };
  }

  private async handleTrackEnded(): Promise<void> {
    if (this.stopRequested || this.ending || this.snapshot.state !== "listening") {
      return;
    }

    this.ending = true;
    await this.release();
    this.publish({ ...emptySnapshot, state: "interrupted", failure: captureFailures.interrupted });
  }

  private async release(): Promise<void> {
    this.acceptingChunks = false;
    this.unbindTrack?.();
    this.unbindTrack = null;
    this.buffer?.clear();
    this.buffer = null;

    const pipeline = this.pipeline;
    this.pipeline = null;
    const stream = this.stream;
    this.stream = null;

    try {
      await pipeline?.stop();
    } finally {
      stopStream(stream);
    }
  }

  private publish(snapshot: CaptureSnapshot): void {
    this.snapshot = snapshot;

    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

function stopStream(stream: CapturedStream | null): void {
  if (stream === null) {
    return;
  }

  stopTracks(stream.getAudioTracks());
  stopTracks(stream.getVideoTracks());
}

function stopTracks(tracks: readonly CapturedTrack[]): void {
  for (const track of tracks) {
    track.stop();
  }
}
