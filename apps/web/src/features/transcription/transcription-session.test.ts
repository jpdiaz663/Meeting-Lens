import { describe, expect, it, vi } from "vitest";
import { softwareEngineeringDomainId } from "./domain-vocabulary";
import { TranscriptionSession } from "./transcription-session";
import type {
  MeetingIdentity,
  RecognitionHints,
  SessionVocabulary,
  TranscriptionEvent,
  TranscriptionProvider,
  VocabularyConfiguration,
} from "./types";

class FakeProvider implements TranscriptionProvider {
  readonly pushes: Float32Array[] = [];
  readonly vocabulary: SessionVocabulary[] = [];
  hints: RecognitionHints | undefined;
  started = 0;
  stopped = 0;
  cancelled = 0;
  failStart = false;
  onStop: (() => void) | null = null;
  private readonly listeners = new Set<(event: TranscriptionEvent) => void>();

  subscribe(listener: (event: TranscriptionEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async start(hints?: RecognitionHints): Promise<void> {
    this.hints = hints;
    this.started += 1;

    if (this.failStart) {
      throw new Error("model failed");
    }
  }

  receiveSessionVocabulary(vocabulary: SessionVocabulary): void {
    this.vocabulary.push(vocabulary);
  }

  push(samples: Float32Array): void {
    this.pushes.push(samples);
  }

  async stop(): Promise<void> {
    this.stopped += 1;
    this.onStop?.();
  }

  async cancel(): Promise<void> {
    this.cancelled += 1;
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

async function openSession(
  identity?: MeetingIdentity,
  configuration?: VocabularyConfiguration,
): Promise<{ session: TranscriptionSession; providers: FakeProvider[] }> {
  const providers: FakeProvider[] = [];
  const session = new TranscriptionSession(() => {
    const provider = new FakeProvider();
    providers.push(provider);
    return provider;
  });
  await session.start(identity, configuration);
  return { session, providers };
}

function flushChecks(): Promise<void> {
  return new Promise((resolve) => {
    queueMicrotask(resolve);
  });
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
    providers[0]?.emit({ type: "partial", text: "" });
    providers[0]?.emit({ type: "partial", text: "the" });

    expect(session.getSnapshot().lines).toEqual([{ id: 1, text: "hello" }]);
    expect(session.getSnapshot().segment).toEqual({ id: 2, text: "" });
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

  it("does not send the listener name or role as decoder keywords", async () => {
    const { providers } = await openSession({ name: "Juan Pablo", role: "Host" });

    expect(providers[0]?.hints?.keywords).toEqual([]);
    expect(providers[0]?.started).toBe(1);
  });

  it("sends explicit names and technical terms without the listener identity", async () => {
    const { providers } = await openSession(
      { name: "Juan Pablo", role: "Host" },
      {
        domains: [softwareEngineeringDomainId],
        trustedTerms: ["Ada Lovelace"],
        initialContext: { topic: "Monday roadmap", phrases: ["design review"] },
      },
    );

    expect(providers[0]?.hints?.keywords).toEqual([
      "Ada Lovelace",
      "Ada",
      "Lovelace",
      "design review",
      "pull request",
      "code review",
      "merge request",
    ]);
    expect(providers[0]?.started).toBe(1);
  });

  it("sends a configured domain only when that domain is selected", async () => {
    const { providers } = await openSession(
      { name: "Ana", role: "Engineer" },
      {
        domains: [softwareEngineeringDomainId],
        trustedTerms: [],
        initialContext: { topic: "", phrases: [] },
      },
    );

    expect(providers[0]?.hints?.keywords).toContain("pull request");
    expect(providers[0]?.hints?.keywords).toContain("code review");
    expect(providers[0]?.started).toBe(1);
  });

  it("corrects pool request on the original line without teaching that correction to the decoder", async () => {
    const { session, providers } = await openSession(
      { name: "Ana", role: "Engineer" },
      {
        domains: [softwareEngineeringDomainId],
        trustedTerms: [],
        initialContext: { topic: "", phrases: [] },
      },
    );
    providers[0]?.emit({
      type: "final",
      text: "review the pool request",
      words: [
        { word: "review", start: 0, end: 0.2, probability: 0.95 },
        { word: "the", start: 0.2, end: 0.3, probability: 0.99 },
        { word: "pool", start: 0.3, end: 0.5, probability: 0.2 },
        { word: "request", start: 0.5, end: 0.8, probability: 0.3 },
      ],
    });
    providers[0]?.emit({ type: "partial", text: "" });

    expect(session.getSnapshot().lines[0]?.correction).toBeUndefined();
    await flushChecks();

    expect(providers).toHaveLength(1);
    expect(providers[0]?.started).toBe(1);
    expect(session.getSnapshot().lines).toHaveLength(1);
    expect(session.getSnapshot().lines[0]?.text).toBe("review the pool request");
    expect(session.getSnapshot().lines[0]?.correction?.text).toBe("review the pull request");
    expect(providers[0]?.vocabulary.at(-1)?.discovered).not.toContain("pull request");
    expect(providers[0]?.vocabulary.at(-1)?.discovered).not.toContain("pool request");
    expect(providers[0]?.hints?.keywords).not.toContain("pool request");
  });

  it("keeps a discovered term in Lisaa's vocabulary and out of the open stream", async () => {
    const { providers } = await openSession({ name: "Ana", role: "Engineer" });
    const phrase = [
      { word: "Kubernetes", start: 0, end: 0.4, probability: 0.97 },
      { word: "Cluster", start: 0.4, end: 0.8, probability: 0.96 },
    ];
    providers[0]?.emit({ type: "final", text: "Kubernetes Cluster", words: phrase });
    providers[0]?.emit({ type: "partial", text: "" });
    providers[0]?.emit({ type: "final", text: "Kubernetes Cluster", words: phrase });
    providers[0]?.emit({ type: "partial", text: "" });
    await flushChecks();

    expect(providers[0]?.started).toBe(1);
    expect(providers[0]?.hints?.keywords).not.toContain("Kubernetes Cluster");
    expect(providers[0]?.vocabulary.at(-1)?.discovered).toContain("Kubernetes Cluster");
    expect(providers[0]?.vocabulary.at(-1)?.trusted).not.toContain("Kubernetes Cluster");
  });

  it("skips correction when two checks are already waiting", async () => {
    const { session, providers } = await openSession(
      { name: "Ana", role: "Engineer" },
      {
        domains: [softwareEngineeringDomainId],
        trustedTerms: [],
        initialContext: { topic: "", phrases: [] },
      },
    );
    const words = [
      { word: "review", start: 0, end: 0.2, probability: 0.95 },
      { word: "the", start: 0.2, end: 0.3, probability: 0.99 },
      { word: "pool", start: 0.3, end: 0.5, probability: 0.2 },
      { word: "request", start: 0.5, end: 0.8, probability: 0.3 },
    ];

    for (const text of ["review the pool request", "review the pool request", "review the pool request"]) {
      providers[0]?.emit({ type: "final", text, words });
      providers[0]?.emit({ type: "partial", text: "" });
    }

    await flushChecks();

    expect(session.getSnapshot().lines[0]?.correction?.text).toBe("review the pull request");
    expect(session.getSnapshot().lines[1]?.correction?.text).toBe("review the pull request");
    expect(session.getSnapshot().lines[2]?.correction).toBeUndefined();
    expect(session.getSnapshot().lines[2]?.text).toBe("review the pool request");
    expect(providers[0]?.vocabulary).toHaveLength(2);
  });

  it("forgets learned terms when the meeting stops", async () => {
    const { session, providers } = await openSession({ name: "Ana", role: "Engineer" });
    providers[0]?.emit({
      type: "final",
      text: "Kubernetes is ready",
      words: [{ word: "Kubernetes", start: 0, end: 0.4, probability: 0.97 }],
    });
    await session.stop();
    await session.start({ name: "Ana", role: "Engineer" });

    expect(providers[1]?.hints?.keywords).toEqual([]);
  });

  it("keeps a long provisional phrase when later confirmed updates are short", async () => {
    const { session, providers } = await openSession();
    const phrase = "Good morning. Can you review the pull request today?";
    providers[0]?.emit({ type: "partial", text: phrase });
    const opened = session.getSnapshot().segment;

    providers[0]?.emit({ type: "final", text: "Good" });
    providers[0]?.emit({ type: "partial", text: "morning. Can you review the pull request today?" });
    providers[0]?.emit({ type: "final", text: "morning." });
    providers[0]?.emit({ type: "partial", text: "Can you review the pull request today?" });

    const snapshot = session.getSnapshot();
    expect(opened?.id).toBe(1);
    expect(snapshot.segment).toEqual({ id: 1, text: "Good morning." });
    expect(snapshot.pending).toBe("Can you review the pull request today?");
    expect(snapshot.lines).toEqual([]);
    expect(visibleText(snapshot)).toBe(phrase);
  });

  it("accumulates several confirmed updates into one segment", async () => {
    const { session, providers } = await openSession();
    providers[0]?.emit({ type: "final", text: "Good morning." });
    providers[0]?.emit({ type: "partial", text: "Can you" });
    providers[0]?.emit({ type: "final", text: "Can you" });
    providers[0]?.emit({ type: "partial", text: "review the pull request" });
    providers[0]?.emit({ type: "final", text: "review the pull request" });
    providers[0]?.emit({ type: "partial", text: "" });

    expect(session.getSnapshot().lines).toEqual([{ id: 1, text: "Good morning. Can you review the pull request" }]);
    expect(session.getSnapshot().segment).toBeNull();
    expect(session.getSnapshot().pending).toBe("");
    expect(session.getSnapshot().lines).toHaveLength(1);
  });

  it("replaces the provisional suffix without dropping confirmed text", async () => {
    const { session, providers } = await openSession();
    providers[0]?.emit({ type: "final", text: "Good morning." });
    providers[0]?.emit({ type: "partial", text: "Can you review the pull request" });
    providers[0]?.emit({ type: "partial", text: "today?" });

    expect(session.getSnapshot().lines).toEqual([]);
    expect(session.getSnapshot().segment).toEqual({ id: 1, text: "Good morning." });
    expect(session.getSnapshot().pending).toBe("today?");
    expect(visibleText(session.getSnapshot())).toBe("Good morning. today?");
  });

  it("keeps the provisional suffix when the meeting stops", async () => {
    const { session, providers } = await openSession();
    providers[0]?.emit({ type: "final", text: "Good morning." });
    providers[0]?.emit({ type: "partial", text: "Can you review the pull request today?" });

    await session.stop();

    expect(session.getSnapshot().lines).toEqual([{ id: 1, text: "Good morning. Can you review the pull request today?" }]);
    expect(session.getSnapshot().segment).toBeNull();
    expect(session.getSnapshot().pending).toBe("");
    expect(session.getSnapshot().state).toBe("idle");
  });

  it("does not duplicate a suffix that the final Whistle update already committed", async () => {
    const { session, providers } = await openSession();
    const provider = providers[0];

    if (provider === undefined) {
      throw new Error("missing provider");
    }

    provider.onStop = () => {
      provider.emit({ type: "final", text: "Can you review the pull request today?" });
      provider.emit({ type: "partial", text: "" });
    };
    provider.emit({ type: "final", text: "Good morning." });
    provider.emit({ type: "partial", text: "Can you review the pull request today?" });

    await session.stop();

    expect(session.getSnapshot().lines).toEqual([{ id: 1, text: "Good morning. Can you review the pull request today?" }]);
    expect(session.getSnapshot().lines[0]?.text.match(/review/g)).toEqual(["review"]);
  });

  it("preserves the open phrase when transcription is cancelled", async () => {
    const { session, providers } = await openSession();
    providers[0]?.emit({ type: "partial", text: "Can you review the pull request today?" });

    await session.cancel();

    expect(providers[0]?.cancelled).toBe(1);
    expect(providers[0]?.stopped).toBe(0);
    expect(session.getSnapshot().lines).toEqual([{ id: 1, text: "Can you review the pull request today?" }]);
    expect(session.getSnapshot().pending).toBe("");
    expect(session.getSnapshot().segment).toBeNull();
  });

  it("keeps confirmed text when the provider fails", async () => {
    const { session, providers } = await openSession();
    providers[0]?.emit({ type: "final", text: "Good morning." });
    providers[0]?.emit({ type: "partial", text: "Can you review the pull request today?" });
    providers[0]?.emit({ type: "error", error: new Error("worker stopped") });

    await vi.waitFor(() => {
      expect(providers).toHaveLength(2);
    });

    expect(session.getSnapshot().lines.map((line) => line.text)).toEqual(["Good morning. Can you review the pull request today?"]);
    expect(session.getSnapshot().state).not.toBe("failed");
    expect(providers[0]?.cancelled).toBe(1);

    providers[1]?.emit({ type: "error", error: new Error("worker stopped again") });

    await vi.waitFor(() => {
      expect(session.getSnapshot().state).toBe("failed");
    });

    expect(session.getSnapshot().lines.map((line) => line.text)).toEqual(["Good morning. Can you review the pull request today?"]);
    expect(session.getSnapshot().failure?.retryable).toBe(true);
  });
});

function visibleText(snapshot: { segment: { text: string } | null; pending: string }): string {
  return [snapshot.segment?.text.trim() ?? "", snapshot.pending.trim()].filter((part) => part.length > 0).join(" ");
}
