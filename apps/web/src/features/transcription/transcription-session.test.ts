import { describe, expect, it, vi } from "vitest";
import { TranscriptionSession } from "./transcription-session";
import type { TranscriptionEvent, TranscriptionProvider } from "./types";

class FakeProvider implements TranscriptionProvider {
  readonly pushes: Float32Array[] = [];
  started = 0;
  stopped = 0;
  failStart = false;
  private readonly listeners = new Set<(event: TranscriptionEvent) => void>();

  subscribe(listener: (event: TranscriptionEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async start(): Promise<void> {
    this.started += 1;

    if (this.failStart) {
      throw new Error("model failed");
    }
  }

  push(samples: Float32Array): void {
    this.pushes.push(samples);
  }

  async stop(): Promise<void> {
    this.stopped += 1;
  }

  emit(event: TranscriptionEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}

function samples(value: number): Float32Array {
  return new Float32Array(16_000).fill(value);
}

async function openSession(): Promise<{ session: TranscriptionSession; providers: FakeProvider[] }> {
  const providers: FakeProvider[] = [];
  const session = new TranscriptionSession(() => {
    const provider = new FakeProvider();
    providers.push(provider);
    return provider;
  });
  await session.start();
  return { session, providers };
}

describe("TranscriptionSession", () => {
  it("appends final text and replaces the provisional tail", async () => {
    const { session, providers } = await openSession();
    const provider = providers[0];

    if (provider === undefined) {
      throw new Error("missing provider");
    }

    provider.emit({ type: "partial", text: "hel" });
    provider.emit({ type: "final", text: "hello" });
    provider.emit({ type: "partial", text: "" });

    expect(session.getSnapshot().lines.map((line) => line.text)).toEqual(["hello"]);
    expect(session.getSnapshot().pending).toBe("");
    expect(session.getSnapshot().state).toBe("finalized");
  });

  it("does not replace a finalized line with a later provisional tail", async () => {
    const { session, providers } = await openSession();
    providers[0]?.emit({ type: "final", text: "hello" });
    providers[0]?.emit({ type: "partial", text: "the" });

    expect(session.getSnapshot().lines).toEqual([{ id: 1, text: "hello" }]);
    expect(session.getSnapshot().pending).toBe("the");
    expect(session.getSnapshot().state).toBe("partial");
  });

  it("ignores empty audio and duplicate chunks", async () => {
    const { session, providers } = await openSession();

    session.ingest(0, new Float32Array(16_000));
    session.ingest(1, samples(0.4));
    session.ingest(1, samples(0.8));

    expect(providers[0]?.pushes).toHaveLength(1);
    expect(providers[0]?.pushes[0]?.[0]).toBeCloseTo(0.4);
  });

  it("feeds chunks in order and skips a gap instead of waiting forever", async () => {
    const { session, providers } = await openSession();

    session.ingest(0, samples(0.25));
    session.ingest(2, samples(0.5));
    session.ingest(3, samples(0.75));
    session.ingest(4, samples(1));
    session.ingest(5, samples(0.125));

    const firstValues = providers[0]?.pushes.map((chunk) => chunk[0]);
    expect(firstValues).toEqual([0.25, 0.5, 0.75, 1, 0.125]);
  });

  it("retries once when the provider cannot start", async () => {
    const providers: FakeProvider[] = [];
    const session = new TranscriptionSession(() => {
      const provider = new FakeProvider();
      provider.failStart = providers.length === 0;
      providers.push(provider);
      return provider;
    });

    await session.start();

    expect(providers.map((provider) => provider.started)).toEqual([1, 1]);
    expect(session.getSnapshot().state).toBe("processing");
    expect(session.getSnapshot().failure).toBeNull();
  });

  it("keeps finalized text when the provider cannot start again", async () => {
    const providers: FakeProvider[] = [];
    const session = new TranscriptionSession(() => {
      const provider = new FakeProvider();
      provider.failStart = true;
      providers.push(provider);
      return provider;
    });

    await session.start();

    expect(providers).toHaveLength(2);
    expect(session.getSnapshot().state).toBe("failed");
    expect(session.getSnapshot().lines).toEqual([]);
  });

  it("reconnects once and keeps the text already finalized", async () => {
    const { session, providers } = await openSession();
    providers[0]?.emit({ type: "final", text: "hello" });
    providers[0]?.emit({ type: "error", error: new Error("worker stopped") });

    await vi.waitFor(() => {
      expect(providers).toHaveLength(2);
    });

    expect(session.getSnapshot().lines.map((line) => line.text)).toEqual(["hello"]);
    expect(session.getSnapshot().state).not.toBe("failed");

    providers[1]?.emit({ type: "error", error: new Error("worker stopped again") });

    await vi.waitFor(() => {
      expect(session.getSnapshot().state).toBe("failed");
    });

    expect(session.getSnapshot().lines.map((line) => line.text)).toEqual(["hello"]);
    expect(session.getSnapshot().failure?.retryable).toBe(true);
  });
});
