export type AudioCaptureState = "idle" | "connecting" | "listening" | "interrupted" | "error";

export type CaptureFailureCode =
  | "permission-denied"
  | "source-unavailable"
  | "no-audio-track"
  | "interrupted"
  | "unsupported"
  | "unexpected";

export type CaptureFailure = {
  readonly code: CaptureFailureCode;
  readonly summary: string;
  readonly impact: string;
  readonly retryable: boolean;
  readonly action: string;
};

export type AudioChunk = {
  readonly samples: Float32Array;
  readonly sampleRate: number;
};

export type CaptureSnapshot = {
  readonly state: AudioCaptureState;
  readonly failure: CaptureFailure | null;
  readonly chunksReceived: number;
  readonly chunksDropped: number;
  readonly level: number;
};

export interface CapturedTrack {
  readonly kind: string;
  readonly readyState: "live" | "ended";
  stop(): void;
  addEventListener(type: "ended", listener: () => void): void;
  removeEventListener(type: "ended", listener: () => void): void;
}

export interface CapturedStream {
  getAudioTracks(): CapturedTrack[];
  getVideoTracks(): CapturedTrack[];
}

export interface CapturePipeline {
  start(track: CapturedTrack, onChunk: (chunk: AudioChunk) => void): Promise<void>;
  stop(): Promise<void>;
}

export interface AudioCaptureDependencies {
  requestDisplayStream(): Promise<CapturedStream>;
  createPipeline(): CapturePipeline;
  onChunk?: (chunk: AudioChunk) => void;
}
