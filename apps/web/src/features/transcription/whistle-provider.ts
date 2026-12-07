import type { RecognitionHints, SessionVocabulary, TranscriptWord, TranscriptionEvent, TranscriptionProvider } from "./types";

const maxQueuedChunks = 2;
const defaultCompleteTimeoutMs = 1_500;
const defaultCancelTimeoutMs = 200;

type SpeechSession = {
  stream(
    chunks: AsyncIterable<Float32Array>,
    options: { language: "en"; abortSignal: AbortSignal; keywords: readonly string[] },
  ): AsyncIterable<WhistleUpdate>;
  close(): Promise<void>;
};

type WhistleUpdate = {
  text: string;
  pending: string;
  words?: readonly TranscriptWord[];
  passMs?: number;
};

type WhistleModule = {
  createWhistle(): Promise<SpeechSession>;
};

type ProviderLifecycle = "idle" | "live" | "completing" | "cancelled" | "closed";

export type StreamShutdownTimeouts = {
  readonly completeMs: number;
  readonly cancelMs: number;
};

const defaultTimeouts: StreamShutdownTimeouts = {
  completeMs: defaultCompleteTimeoutMs,
  cancelMs: defaultCancelTimeoutMs,
};

export class WhistleTranscriptionProvider implements TranscriptionProvider {
  private speech: SpeechSession | null = null;
  private abort: AbortController | null = null;
  private readonly listeners = new Set<(event: TranscriptionEvent) => void>();
  private readonly queue: Float32Array[] = [];
  private waiting: ((result: IteratorResult<Float32Array>) => void) | null = null;
  private inputClosed = false;
  private lifecycle: ProviderLifecycle = "idle";
  private keywords: readonly string[] = [];
  private readDone: Promise<void> = Promise.resolve();
  private readSettled = true;
  private shutdownTask: Promise<void> | null = null;
  private wakeShutdown: (() => void) | null = null;

  constructor(
    private readonly loadWhistle: () => Promise<WhistleModule> = loadBrowserWhistle,
    private readonly timeouts: StreamShutdownTimeouts = defaultTimeouts,
  ) {}

  subscribe(listener: (event: TranscriptionEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async start(hints?: RecognitionHints): Promise<void> {
    this.lifecycle = "live";
    this.inputClosed = false;
    this.shutdownTask = null;
    this.readSettled = true;
    this.readDone = Promise.resolve();
    this.keywords = [...(hints?.keywords ?? [])];
    const abort = new AbortController();
    this.abort = abort;
    const { createWhistle } = await this.loadWhistle();

    if (this.abort !== abort || this.lifecycle !== "live") {
      return;
    }

    const speech = await createWhistle();

    if (this.abort !== abort || this.lifecycle !== "live") {
      await speech.close().catch(() => undefined);
      return;
    }

    this.speech = speech;
    this.readSettled = false;
    this.readDone = this.read(speech, abort.signal).finally(() => {
      this.readSettled = true;
    });
  }

  receiveSessionVocabulary(vocabulary: SessionVocabulary): void {
    // Lisaa already stored these terms. The open Whistle stream keeps the keywords from start().
    void vocabulary;
  }

  push(samples: Float32Array): void {
    if (this.inputClosed || samples.length === 0) {
      return;
    }

    this.queue.push(new Float32Array(samples));

    while (this.queue.length > maxQueuedChunks) {
      this.queue.shift();
    }

    this.releaseWaiter();
  }

  stop(): Promise<void> {
    return this.beginShutdown("complete");
  }

  cancel(): Promise<void> {
    return this.beginShutdown("cancel");
  }

  private beginShutdown(mode: "complete" | "cancel"): Promise<void> {
    if (mode === "cancel") {
      this.requestCancel();
    }

    if (this.shutdownTask !== null) {
      return this.shutdownTask;
    }

    this.inputClosed = true;
    this.finishInput();

    if (mode === "complete" && this.lifecycle === "live") {
      this.lifecycle = "completing";
    }

    this.shutdownTask = this.finishShutdown(mode);
    return this.shutdownTask;
  }

  private async finishShutdown(mode: "complete" | "cancel"): Promise<void> {
    const timeoutMs = mode === "cancel" ? this.timeouts.cancelMs : this.timeouts.completeMs;
    await this.waitForRead(timeoutMs);

    if (!this.readSettled && this.lifecycle !== "cancelled") {
      this.requestCancel();
      await this.waitForRead(this.timeouts.cancelMs);
    }

    const speech = this.speech;
    this.speech = null;
    this.lifecycle = "closed";
    await speech?.close().catch(() => undefined);
  }

  private requestCancel(): void {
    this.lifecycle = "cancelled";
    this.inputClosed = true;
    this.abort?.abort();
    this.finishInput();
    this.wakeShutdown?.();
  }

  private waitForRead(timeoutMs: number): Promise<void> {
    if (this.readSettled || this.lifecycle === "cancelled") {
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      const finish = (): void => {
        clearTimeout(timer);
        if (this.wakeShutdown === finish) {
          this.wakeShutdown = null;
        }
        resolve();
      };
      const timer = setTimeout(finish, timeoutMs);
      this.wakeShutdown = finish;
      this.readDone.then(finish, finish);
    });
  }

  private async read(speech: SpeechSession, signal: AbortSignal): Promise<void> {
    try {
      for await (const update of speech.stream(this.chunks(), {
        language: "en",
        abortSignal: signal,
        keywords: this.keywords,
      })) {
        if (this.lifecycle === "cancelled") {
          break;
        }

        this.emitUpdate(update);
      }
    } catch (error) {
      if (this.lifecycle !== "cancelled" && !isAbortError(error)) {
        this.emit({ type: "error", error });
      }
    }
  }

  private emitUpdate(update: WhistleUpdate): void {
    const text = update.text.trim();

    if (text.length > 0) {
      this.emit(finalEvent(text, update));
    }

    this.emit({ type: "partial", text: update.pending });
  }

  private chunks(): AsyncIterable<Float32Array> {
    return {
      [Symbol.asyncIterator]: () => ({
        next: () => this.nextChunk(),
      }),
    };
  }

  private nextChunk(): Promise<IteratorResult<Float32Array>> {
    const queued = this.queue.shift();

    if (queued !== undefined) {
      return Promise.resolve({ value: queued, done: false });
    }

    if (this.inputClosed) {
      return Promise.resolve({ value: undefined, done: true });
    }

    return new Promise((resolve) => {
      this.waiting = resolve;
    });
  }

  private releaseWaiter(): void {
    if (this.waiting === null) {
      return;
    }

    const queued = this.queue.shift();

    if (queued === undefined) {
      return;
    }

    const resolve = this.waiting;
    this.waiting = null;
    resolve({ value: queued, done: false });
  }

  private finishInput(): void {
    if (this.waiting === null) {
      return;
    }

    const resolve = this.waiting;
    this.waiting = null;
    resolve({ value: undefined, done: true });
  }

  private emit(event: TranscriptionEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}

async function loadBrowserWhistle(): Promise<WhistleModule> {
  const module = await import("cactus-needle/browser");
  return { createWhistle: () => module.createWhistle() };
}

function finalEvent(text: string, update: WhistleUpdate): TranscriptionEvent {
  const event: {
    type: "final";
    text: string;
    words?: readonly TranscriptWord[];
    passMs?: number;
  } = { type: "final", text };

  if (update.words !== undefined) {
    event.words = update.words.map((word) => ({
      word: word.word,
      start: word.start,
      end: word.end,
      probability: word.probability,
    }));
  }

  if (update.passMs !== undefined) {
    event.passMs = update.passMs;
  }

  return event;
}

function isAbortError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "name" in error && error.name === "AbortError";
}
