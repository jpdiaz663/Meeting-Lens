import type { TranscriptionEvent, TranscriptionProvider } from "./types";

const maxQueuedChunks = 2;

type SpeechSession = {
  stream(
    chunks: AsyncIterable<Float32Array>,
    options: { language: "en"; abortSignal: AbortSignal },
  ): AsyncIterable<WhistleUpdate>;
  close(): Promise<void>;
};

type WhistleUpdate = {
  text: string;
  pending: string;
};

type WhistleModule = {
  createWhistle(): Promise<SpeechSession>;
};

export class WhistleTranscriptionProvider implements TranscriptionProvider {
  private speech: SpeechSession | null = null;
  private abort: AbortController | null = null;
  private readonly listeners = new Set<(event: TranscriptionEvent) => void>();
  private readonly queue: Float32Array[] = [];
  private waiting: ((result: IteratorResult<Float32Array>) => void) | null = null;
  private inputClosed = false;
  private stopped = false;

  constructor(private readonly loadWhistle: () => Promise<WhistleModule> = loadBrowserWhistle) {}

  subscribe(listener: (event: TranscriptionEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async start(): Promise<void> {
    this.stopped = false;
    this.inputClosed = false;
    this.abort = new AbortController();
    const { createWhistle } = await this.loadWhistle();
    this.speech = await createWhistle();
    void this.read(this.speech, this.abort.signal);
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

  async stop(): Promise<void> {
    this.stopped = true;
    this.inputClosed = true;
    this.abort?.abort();
    this.finishInput();
    const speech = this.speech;
    this.speech = null;
    await speech?.close();
  }

  private async read(speech: SpeechSession, signal: AbortSignal): Promise<void> {
    try {
      for await (const update of speech.stream(this.chunks(), { language: "en", abortSignal: signal })) {
        if (this.stopped) {
          break;
        }

        const text = update.text.trim();

        if (text.length > 0) {
          this.emit({ type: "final", text });
        }

        this.emit({ type: "partial", text: update.pending });
      }
    } catch (error) {
      if (!this.stopped && !isAbortError(error)) {
        this.emit({ type: "error", error });
      }
    }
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

function isAbortError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "name" in error && error.name === "AbortError";
}
