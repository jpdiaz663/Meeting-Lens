import { audioLevel } from "../audio-capture/pcm-framer";
import type { AudioChunk } from "../audio-capture/types";
import type {
  TranscriptionEvent,
  TranscriptionFailure,
  TranscriptionProvider,
  TranscriptionSnapshot,
  TranscriptLine,
} from "./types";

const silenceLevel = 0.01;
const maxHeldChunks = 3;
const maxBacklog = 2;

const failedTranscription: TranscriptionFailure = {
  summary: "Transcription stopped.",
  impact: "Audio may still be coming in, but the text stopped updating.",
  retryable: true,
  action: "Stop capture and start it again.",
};

const emptySnapshot: TranscriptionSnapshot = {
  state: "idle",
  lines: [],
  pending: "",
  failure: null,
};

export class TranscriptionSession {
  private snapshot: TranscriptionSnapshot = emptySnapshot;
  private readonly listeners = new Set<(snapshot: TranscriptionSnapshot) => void>();
  private provider: TranscriptionProvider | null = null;
  private unsubscribe: (() => void) | null = null;
  private lastSequence = -1;
  private nextPushSequence = 0;
  private readonly held = new Map<number, Float32Array>();
  private backlog: Float32Array[] = [];
  private nextLineId = 1;
  private stopped = true;
  private opening: Promise<void> | null = null;
  private retries = 0;

  constructor(private readonly createProvider: () => TranscriptionProvider) {}

  getSnapshot(): TranscriptionSnapshot {
    return this.snapshot;
  }

  subscribe(listener: (snapshot: TranscriptionSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async start(): Promise<void> {
    if (!this.stopped && this.provider !== null) {
      return;
    }

    this.stopped = false;
    this.retries = 0;
    this.lastSequence = -1;
    this.nextPushSequence = 0;
    this.held.clear();
    this.backlog = [];
    this.publish({ ...emptySnapshot, state: "processing" });
    await this.openProvider();
  }

  ingest(sequence: number, samples: Float32Array): void {
    if (this.stopped || sequence <= this.lastSequence || this.held.has(sequence)) {
      return;
    }

    this.held.set(sequence, new Float32Array(samples));
    this.flushHeld();
  }

  push(chunk: AudioChunk): void {
    const sequence = this.nextPushSequence;
    this.nextPushSequence += 1;
    this.ingest(sequence, chunk.samples);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.held.clear();
    this.backlog = [];
    const pendingOpen = this.opening;
    if (pendingOpen !== null) {
      await pendingOpen.catch(() => undefined);
    }
    const provider = this.provider;
    this.provider = null;
    this.unsubscribe?.();
    this.unsubscribe = null;
    await provider?.stop().catch(() => undefined);
    this.publish({
      ...this.snapshot,
      state: "idle",
      pending: "",
      failure: null,
    });
  }

  private async openProvider(): Promise<void> {
    if (this.opening) {
      return this.opening;
    }

    this.opening = this.connectWithRetry();

    try {
      await this.opening;
    } finally {
      this.opening = null;
    }
  }

  private async connectWithRetry(): Promise<void> {
    try {
      await this.connect();
    } catch {
      await this.failOrRetry();
    }
  }

  private async connect(): Promise<void> {
    const provider = this.createProvider();

    if (this.stopped) {
      return;
    }

    this.provider = provider;
    this.unsubscribe?.();
    this.unsubscribe = provider.subscribe((event) => {
      void this.onProviderEvent(event);
    });
    this.publish({ ...this.snapshot, state: this.snapshot.lines.length > 0 ? "finalized" : "processing", failure: null });

    try {
      await provider.start();
    } catch {
      await this.releaseProvider(provider);
      throw new Error("transcription provider failed to start");
    }

    if (this.stopped) {
      await this.releaseProvider(provider);
      return;
    }

    this.flushBacklog();
  }

  private flushHeld(): void {
    while (this.held.has(this.lastSequence + 1)) {
      const sequence = this.lastSequence + 1;
      const samples = this.held.get(sequence);

      if (samples === undefined) {
        break;
      }

      this.held.delete(sequence);
      this.lastSequence = sequence;
      this.forward(samples);
    }

    if (this.held.size <= maxHeldChunks) {
      return;
    }

    const nextSequence = [...this.held.keys()].sort((left, right) => left - right)[0];

    if (nextSequence === undefined || nextSequence <= this.lastSequence) {
      return;
    }

    this.lastSequence = nextSequence - 1;
    this.flushHeld();
  }

  private forward(samples: Float32Array): void {
    if (samples.length === 0 || audioLevel(samples) < silenceLevel) {
      return;
    }

    if (this.provider === null) {
      this.backlog.push(samples);
      while (this.backlog.length > maxBacklog) {
        this.backlog.shift();
      }
      return;
    }

    this.provider.push(samples);
  }

  private flushBacklog(): void {
    const pending = this.backlog;
    this.backlog = [];

    for (const samples of pending) {
      this.provider?.push(samples);
    }
  }

  private async onProviderEvent(event: TranscriptionEvent): Promise<void> {
    if (this.stopped) {
      return;
    }

    if (event.type === "partial") {
      this.publish({
        ...this.snapshot,
        state: event.text.trim().length > 0 ? "partial" : this.snapshot.lines.length > 0 ? "finalized" : "processing",
        pending: event.text,
      });
      return;
    }

    if (event.type === "final") {
      const text = event.text.trim();

      if (text.length === 0) {
        return;
      }

      const line: TranscriptLine = { id: this.nextLineId, text };
      this.nextLineId += 1;
      this.publish({
        ...this.snapshot,
        state: this.snapshot.pending.trim().length > 0 ? "partial" : "finalized",
        lines: [...this.snapshot.lines, line],
      });
      return;
    }

    await this.recover();
  }

  private async recover(): Promise<void> {
    if (this.stopped) {
      return;
    }

    const failedProvider = this.provider;
    await this.releaseProvider(failedProvider);
    await this.failOrRetry();
  }

  private async failOrRetry(): Promise<void> {
    if (this.stopped) {
      return;
    }

    if (this.retries < 1) {
      this.retries += 1;
      this.publish({ ...this.snapshot, state: "processing", failure: null });

      try {
        await this.connect();
      } catch {
        if (!this.stopped) {
          this.publish({
            ...this.snapshot,
            state: "failed",
            pending: "",
            failure: failedTranscription,
          });
        }
      }

      return;
    }

    this.publish({
      ...this.snapshot,
      state: "failed",
      pending: "",
      failure: failedTranscription,
    });
  }

  private async releaseProvider(provider: TranscriptionProvider | null): Promise<void> {
    if (provider !== null && this.provider === provider) {
      this.provider = null;
    }

    this.unsubscribe?.();
    this.unsubscribe = null;
    await provider?.stop().catch(() => undefined);
  }

  private publish(snapshot: TranscriptionSnapshot): void {
    this.snapshot = snapshot;

    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
