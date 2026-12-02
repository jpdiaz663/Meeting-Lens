import { describe, expect, it, vi } from "vitest";
import { AudioCaptureSession } from "./audio-capture-session";
import { captureFailures } from "./capture-failures";
import type { AudioChunk, CapturePipeline, CapturedStream, CapturedTrack } from "./types";

class FakeTrack implements CapturedTrack {
  readyState: "live" | "ended" = "live";
  stopped = false;
  private readonly listeners = new Set<() => void>();

  constructor(readonly kind: "audio" | "video") {}

  stop(): void {
    this.stopped = true;
    this.readyState = "ended";

    for (const listener of this.listeners) {
      listener();
    }
  }

  endFromBrowser(): void {
    this.readyState = "ended";

    for (const listener of this.listeners) {
      listener();
    }
  }

  addEventListener(_type: "ended", listener: () => void): void {
    this.listeners.add(listener);
  }

  removeEventListener(_type: "ended", listener: () => void): void {
    this.listeners.delete(listener);
  }
}

class FakePipeline implements CapturePipeline {
  startedWith: CapturedTrack | null = null;
  stopped = false;
  private onChunk: ((chunk: AudioChunk) => void) | null = null;

  async start(track: CapturedTrack, onChunk: (chunk: AudioChunk) => void): Promise<void> {
    this.startedWith = track;
    this.onChunk = onChunk;
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.onChunk = null;
  }

  emit(value: number): void {
    this.onChunk?.({ samples: new Float32Array([value]), sampleRate: 16_000 });
  }
}

function streamOf(...tracks: FakeTrack[]): CapturedStream {
  return {
    getAudioTracks: () => tracks.filter((track) => track.kind === "audio"),
    getVideoTracks: () => tracks.filter((track) => track.kind === "video"),
  };
}

async function startSession(options: {
  requestDisplayStream: () => Promise<CapturedStream>;
  pipeline?: FakePipeline;
}): Promise<{ session: AudioCaptureSession; pipeline: FakePipeline }> {
  const pipeline = options.pipeline ?? new FakePipeline();
  const session = new AudioCaptureSession({
    requestDisplayStream: options.requestDisplayStream,
    createPipeline: () => pipeline,
  });
  await session.start();
  return { session, pipeline };
}

describe("AudioCaptureSession", () => {
  it("starts from the shared display stream and stops the video track", async () => {
    const audio = new FakeTrack("audio");
    const video = new FakeTrack("video");
    const { session, pipeline } = await startSession({
      requestDisplayStream: async () => streamOf(video, audio),
    });

    expect(session.getSnapshot().state).toBe("listening");
    expect(video.stopped).toBe(true);
    expect(audio.stopped).toBe(false);
    expect(pipeline.startedWith).toBe(audio);
  });

  it("stops the audio track and the pipeline", async () => {
    const audio = new FakeTrack("audio");
    const { session, pipeline } = await startSession({
      requestDisplayStream: async () => streamOf(new FakeTrack("video"), audio),
    });

    await session.stop();

    expect(session.getSnapshot().state).toBe("idle");
    expect(audio.stopped).toBe(true);
    expect(pipeline.stopped).toBe(true);
  });

  it("reports a denied permission without starting the pipeline", async () => {
    const pipeline = new FakePipeline();
    const session = new AudioCaptureSession({
      requestDisplayStream: async () => {
        throw new DOMException("denied", "NotAllowedError");
      },
      createPipeline: () => pipeline,
    });

    await session.start();

    expect(session.getSnapshot()).toMatchObject({
      state: "error",
      failure: captureFailures.permissionDenied,
    });
    expect(pipeline.startedWith).toBeNull();
  });

  it("reports a missing source", async () => {
    const { session } = await startSession({
      requestDisplayStream: async () => {
        throw new DOMException("missing", "NotFoundError");
      },
    });

    expect(session.getSnapshot().failure).toEqual(captureFailures.sourceUnavailable);
  });

  it("rejects a display stream that has no audio and releases its video", async () => {
    const video = new FakeTrack("video");
    const { session, pipeline } = await startSession({
      requestDisplayStream: async () => streamOf(video),
    });

    expect(session.getSnapshot().failure).toEqual(captureFailures.noAudioTrack);
    expect(video.stopped).toBe(true);
    expect(pipeline.startedWith).toBeNull();
  });

  it("moves to interrupted when the browser ends the audio track", async () => {
    const audio = new FakeTrack("audio");
    const { session, pipeline } = await startSession({
      requestDisplayStream: async () => streamOf(new FakeTrack("video"), audio),
    });

    audio.endFromBrowser();
    await vi.waitFor(() => {
      expect(session.getSnapshot().state).toBe("interrupted");
    });

    expect(session.getSnapshot()).toMatchObject({
      state: "interrupted",
      failure: captureFailures.interrupted,
    });
    expect(audio.stopped).toBe(true);
    expect(pipeline.stopped).toBe(true);
  });

  it("counts chunks without keeping their samples", async () => {
    const { session, pipeline } = await startSession({
      requestDisplayStream: async () => streamOf(new FakeTrack("video"), new FakeTrack("audio")),
    });

    pipeline.emit(0.5);
    pipeline.emit(0.25);
    await Promise.resolve();

    const snapshot = session.getSnapshot();
    expect(snapshot.chunksReceived).toBe(2);
    expect(snapshot.level).toBeCloseTo(0.25);
    expect(snapshot).not.toHaveProperty("samples");
  });
});
