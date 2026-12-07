import { audioLevel } from "../audio-capture/pcm-framer";
import type { AudioChunk } from "../audio-capture/types";
import { SessionLexicon } from "./session-lexicon";
import { correctTranscript, type LineLookback } from "./span-corrector";
import {
  emptyVocabularyConfiguration,
  type MeetingIdentity,
  type TranscriptionEvent,
  type TranscriptionFailure,
  type TranscriptionProvider,
  type TranscriptionSnapshot,
  type TranscriptionState,
  type TranscriptCorrection,
  type TranscriptLine,
  type TranscriptSegment,
  type TranscriptWord,
  type VocabularyConfiguration,
} from "./types";

const silenceLevel = 0.01;
const maxHeldChunks = 3;
const maxBacklog = 2;
const maxQueuedChecks = 2;

const failedTranscription: TranscriptionFailure = {
  summary: "Transcription stopped.",
  impact: "Audio may still be coming in, but the text stopped updating.",
  retryable: true,
  action: "Stop capture and start it again.",
};

const emptySnapshot: TranscriptionSnapshot = {
  state: "idle",
  lines: [],
  segment: null,
  pending: "",
  failure: null,
};

type SessionPhase = "idle" | "running" | "draining";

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
  private phase: SessionPhase = "idle";
  private opening: Promise<void> | null = null;
  private shutdown: Promise<void> | null = null;
  private retries = 0;
  private generation = 0;
  private queuedChecks = 0;
  private lookback: { id: number; text: string; words: readonly TranscriptWord[] } | null = null;
  private openWords: TranscriptWord[] = [];
  private lastAddition = "";
  private readonly lexicon = new SessionLexicon();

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

  async start(
    identity: MeetingIdentity = { name: "", role: "" },
    configuration: VocabularyConfiguration = emptyVocabularyConfiguration,
  ): Promise<void> {
    if (this.phase !== "idle") {
      return;
    }

    this.generation += 1;
    this.queuedChecks = 0;
    this.lookback = null;
    this.phase = "running";
    this.retries = 0;
    this.lastSequence = -1;
    this.nextPushSequence = 0;
    this.nextLineId = 1;
    this.held.clear();
    this.backlog = [];
    this.openWords = [];
    this.lastAddition = "";
    this.lexicon.clear();
    this.lexicon.seed(identity.name, identity.role, configuration);
    this.publish({ ...emptySnapshot, state: "processing" });
    await this.openProvider();
  }

  ingest(sequence: number, samples: Float32Array): void {
    if (this.phase !== "running" || sequence <= this.lastSequence || this.held.has(sequence)) {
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
    if (this.shutdown !== null) {
      return this.shutdown;
    }

    if (this.phase === "idle") {
      return;
    }

    this.shutdown = this.finish(false);

    try {
      await this.shutdown;
    } finally {
      this.shutdown = null;
    }
  }

  async cancel(): Promise<void> {
    if (this.shutdown !== null) {
      await this.provider?.cancel().catch(() => undefined);
      return;
    }

    if (this.phase === "idle") {
      return;
    }

    this.shutdown = this.finish(true);

    try {
      await this.shutdown;
    } finally {
      this.shutdown = null;
    }
  }

  private async finish(cancelled: boolean): Promise<void> {
    this.phase = "draining";
    this.generation += 1;
    this.queuedChecks = 0;
    this.held.clear();
    this.backlog = [];

    if (cancelled) {
      const provider = this.provider;
      this.phase = "idle";
      this.detachProvider();
      this.sealOpenSegment();
      await provider?.cancel().catch(() => undefined);
    } else {
      const pendingOpen = this.opening;

      if (pendingOpen !== null) {
        await pendingOpen.catch(() => undefined);
      }

      const provider = this.provider;
      await provider?.stop().catch(() => undefined);
      this.phase = "idle";
      this.sealOpenSegment();
      this.detachProvider();
    }

    this.lookback = null;
    this.lexicon.clear();
    this.publish({
      ...this.snapshot,
      state: "idle",
      segment: null,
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

    if (this.phase !== "running") {
      return;
    }

    this.provider = provider;
    this.unsubscribe?.();
    this.unsubscribe = provider.subscribe((event) => {
      void this.onProviderEvent(event);
    });
    this.publishCurrent(this.snapshot.lines.length > 0 ? "finalized" : "processing", null);

    try {
      await provider.start({ keywords: this.lexicon.trustedTerms() });
    } catch {
      await this.releaseProvider(provider);
      throw new Error("transcription provider failed to start");
    }

    if (this.phase !== "running") {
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
    if (this.phase === "idle") {
      return;
    }

    if (event.type === "partial") {
      this.replacePending(event.text);
      return;
    }

    if (event.type === "final") {
      this.accumulate(event.text, event.words ?? []);
      return;
    }

    if (this.phase !== "running") {
      return;
    }

    await this.recover();
  }

  private accumulate(text: string, words: readonly TranscriptWord[]): void {
    const addition = text.trim();

    if (addition.length === 0) {
      return;
    }

    const segment = this.ensureOpen();
    const nextText = segment.text.length === 0 ? addition : `${segment.text} ${addition}`;
    this.openWords = [...this.openWords, ...words];
    this.lastAddition = addition;
    const pending = stripCommittedPrefix(this.snapshot.pending, addition);
    this.publish({
      ...this.snapshot,
      segment: { id: segment.id, text: nextText },
      pending,
      state: readingState(nextText, pending, this.snapshot.lines.length),
    });
  }

  private replacePending(text: string): void {
    const trimmed = text.trim();
    const segment = trimmed.length > 0 ? this.ensureOpen() : this.snapshot.segment;

    if (trimmed.length === 0 && segment !== null && segment.text.trim().length > 0) {
      this.publish({ ...this.snapshot, segment, pending: "" });
      this.finalizeOpen();
      return;
    }

    if (trimmed.length === 0) {
      this.clearOpen();
      this.publish({
        ...this.snapshot,
        segment: null,
        pending: "",
        state: this.snapshot.lines.length > 0 ? "finalized" : this.phase === "running" ? "processing" : "idle",
      });
      return;
    }

    this.publish({
      ...this.snapshot,
      segment,
      pending: text,
      state: "partial",
    });
  }

  private ensureOpen(): TranscriptSegment {
    const current = this.snapshot.segment;

    if (current !== null) {
      return current;
    }

    const segment = { id: this.nextLineId, text: "" };
    this.nextLineId += 1;
    this.openWords = [];
    this.lastAddition = "";
    this.publish({ ...this.snapshot, segment });
    return segment;
  }

  private finalizeOpen(): void {
    const segment = this.snapshot.segment;

    if (segment === null || segment.text.trim().length === 0) {
      this.clearOpen();
      this.publish({
        ...this.snapshot,
        segment: null,
        pending: "",
        state: this.snapshot.lines.length > 0 ? "finalized" : this.phase === "running" ? "processing" : "idle",
      });
      return;
    }

    const line: TranscriptLine = { id: segment.id, text: segment.text };
    const previous = this.lookback;
    const words = this.openWords;
    this.lookback = { id: segment.id, text: segment.text, words };
    this.clearOpen();
    this.publish({
      ...this.snapshot,
      state: "finalized",
      lines: [...this.snapshot.lines, line],
      segment: null,
      pending: "",
    });

    if (this.phase === "running") {
      this.scheduleCheck(line.id, line.text, words, previous, this.generation);
    }
  }

  private sealOpenSegment(): void {
    const segment = this.snapshot.segment;
    const suffix = this.snapshot.pending.trim();

    if (segment !== null && suffix.length > 0 && suffix !== this.lastAddition) {
      const text = segment.text.trim().length === 0 ? suffix : `${segment.text} ${suffix}`;
      this.publish({
        ...this.snapshot,
        segment: { id: segment.id, text },
        pending: "",
      });
    }

    this.finalizeOpen();
  }

  private clearOpen(): void {
    this.openWords = [];
    this.lastAddition = "";
  }

  private scheduleCheck(
    lineId: number,
    text: string,
    words: readonly TranscriptWord[],
    previous: { id: number; text: string; words: readonly TranscriptWord[] } | null,
    generation: number,
  ): void {
    if (words.length === 0 || this.queuedChecks >= maxQueuedChecks) {
      return;
    }

    this.queuedChecks += 1;
    queueMicrotask(() => {
      this.queuedChecks = Math.max(0, this.queuedChecks - 1);

      if (this.phase !== "running" || generation !== this.generation) {
        return;
      }

      this.lexicon.observeRecognition(lineId, words);
      const decision = correctTranscript({
        text,
        words,
        targets: this.lexicon.correctionTargets(),
        topic: this.lexicon.topicText(),
        previous: toLookback(previous),
      });

      if (decision.previous !== null && previous !== null) {
        this.recordCorrection(decision.previous);
        this.attachCorrection(previous.id, decision.previous);
      }

      if (decision.current !== null) {
        this.recordCorrection(decision.current);
        this.attachCorrection(lineId, decision.current);
      }

      this.provider?.receiveSessionVocabulary(this.lexicon.sessionVocabulary());
    });
  }

  private recordCorrection(correction: TranscriptCorrection): void {
    for (const span of correction.spans) {
      this.lexicon.recordCorrection(span.replacement);
    }
  }

  private attachCorrection(lineId: number, correction: TranscriptCorrection): void {
    if (this.phase !== "running") {
      return;
    }

    this.publish({
      ...this.snapshot,
      lines: this.snapshot.lines.map((line) => (line.id === lineId && line.correction === undefined ? { ...line, correction } : line)),
    });
  }

  private async recover(): Promise<void> {
    if (this.phase !== "running") {
      return;
    }

    this.sealOpenSegment();
    const failedProvider = this.provider;
    await this.releaseProvider(failedProvider);
    await this.failOrRetry();
  }

  private async failOrRetry(): Promise<void> {
    if (this.phase !== "running") {
      return;
    }

    if (this.retries < 1) {
      this.retries += 1;
      this.publishCurrent("processing", null);

      try {
        await this.connect();
      } catch {
        if (this.phase === "running") {
          this.publish({
            ...this.snapshot,
            state: "failed",
            segment: null,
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
      segment: null,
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
    await provider?.cancel().catch(() => undefined);
  }

  private detachProvider(): void {
    this.provider = null;
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  private publishCurrent(state: TranscriptionState, failure: TranscriptionFailure | null): void {
    this.publish({
      ...this.snapshot,
      state,
      failure,
    });
  }

  private publish(snapshot: TranscriptionSnapshot): void {
    this.snapshot = snapshot;

    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

function readingState(text: string, pending: string, lineCount: number): TranscriptionState {
  if (pending.trim().length > 0) {
    return "partial";
  }

  if (text.trim().length > 0 || lineCount > 0) {
    return "finalized";
  }

  return "processing";
}

function stripCommittedPrefix(pending: string, addition: string): string {
  const suffix = pending.trim();

  if (suffix.length === 0 || addition.length === 0) {
    return pending;
  }

  if (suffix === addition) {
    return "";
  }

  if (suffix.startsWith(`${addition} `)) {
    return suffix.slice(addition.length + 1);
  }

  return pending;
}

function toLookback(
  previous: { text: string; words: readonly TranscriptWord[] } | null,
): LineLookback | null {
  if (previous === null) {
    return null;
  }

  return { text: previous.text, words: previous.words };
}
