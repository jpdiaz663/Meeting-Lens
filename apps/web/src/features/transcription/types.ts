export type TranscriptionState = "idle" | "processing" | "partial" | "finalized" | "failed";

export type MeetingIdentity = {
  readonly name: string;
  readonly role: string;
};

export type RecognitionHints = {
  readonly keywords: readonly string[];
};

export type InitialContext = {
  readonly topic: string;
  readonly phrases: readonly string[];
};

export type VocabularyConfiguration = {
  readonly domains: readonly string[];
  readonly trustedTerms: readonly string[];
  readonly initialContext: InitialContext;
};

export const emptyVocabularyConfiguration: VocabularyConfiguration = {
  domains: [],
  trustedTerms: [],
  initialContext: { topic: "", phrases: [] },
};

export type SessionVocabulary = {
  readonly trusted: readonly string[];
  readonly discovered: readonly string[];
};

export type TranscriptWord = {
  readonly word: string;
  readonly start: number;
  readonly end: number;
  readonly probability: number;
};

export type CorrectionSpan = {
  readonly start: number;
  readonly end: number;
  readonly original: string;
  readonly replacement: string;
  readonly probability: number;
  readonly distance: number;
};

export type TranscriptCorrection = {
  readonly text: string;
  readonly spans: readonly CorrectionSpan[];
};

export type TranscriptLine = {
  readonly id: number;
  readonly text: string;
  readonly correction?: TranscriptCorrection;
};

export type TranscriptSegment = {
  readonly id: number;
  readonly text: string;
};

export type TranscriptionFailure = {
  readonly summary: string;
  readonly impact: string;
  readonly retryable: boolean;
  readonly action: string;
};

export type TranscriptionSnapshot = {
  readonly state: TranscriptionState;
  readonly lines: readonly TranscriptLine[];
  readonly segment: TranscriptSegment | null;
  readonly pending: string;
  readonly failure: TranscriptionFailure | null;
};

export type TranscriptionEvent =
  | { readonly type: "partial"; readonly text: string }
  | {
      readonly type: "final";
      readonly text: string;
      readonly words?: readonly TranscriptWord[];
      readonly passMs?: number;
    }
  | { readonly type: "error"; readonly error: unknown };

export interface TranscriptionProvider {
  start(hints?: RecognitionHints): Promise<void>;
  receiveSessionVocabulary(vocabulary: SessionVocabulary): void;
  push(samples: Float32Array): void;
  stop(): Promise<void>;
  cancel(): Promise<void>;
  subscribe(listener: (event: TranscriptionEvent) => void): () => void;
}
