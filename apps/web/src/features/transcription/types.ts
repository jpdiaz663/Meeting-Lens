export type TranscriptionState = "idle" | "processing" | "partial" | "finalized" | "failed";

export type TranscriptLine = {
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
  readonly pending: string;
  readonly failure: TranscriptionFailure | null;
};

export type TranscriptionEvent =
  | { readonly type: "partial"; readonly text: string }
  | { readonly type: "final"; readonly text: string }
  | { readonly type: "error"; readonly error: unknown };

export interface TranscriptionProvider {
  start(): Promise<void>;
  push(samples: Float32Array): void;
  stop(): Promise<void>;
  subscribe(listener: (event: TranscriptionEvent) => void): () => void;
}
