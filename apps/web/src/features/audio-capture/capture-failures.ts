import type { CaptureFailure } from "./types";

export const captureFailures = {
  permissionDenied: {
    code: "permission-denied",
    summary: "The browser did not allow capture.",
    impact: "Meeting audio is not being received.",
    retryable: true,
    action: "Start again and choose a tab, a window, or the screen, with the audio checkbox selected.",
  },
  sourceUnavailable: {
    code: "source-unavailable",
    summary: "No audio source is available.",
    impact: "Meeting audio is not being received.",
    retryable: true,
    action: "Check that the meeting is still open and choose its tab or the screen again.",
  },
  noAudioTrack: {
    code: "no-audio-track",
    summary: "The chosen source does not include audio.",
    impact: "The other people in the meeting cannot be heard.",
    retryable: true,
    action: "Share again and select the tab audio or the system audio. The microphone will not work.",
  },
  interrupted: {
    code: "interrupted",
    summary: "Capture was interrupted.",
    impact: "Audio stopped coming in.",
    retryable: true,
    action: "Start capture again and choose the source once more.",
  },
  unsupported: {
    code: "unsupported",
    summary: "This browser cannot capture tab audio.",
    impact: "The meeting cannot be heard.",
    retryable: false,
    action: "Open Meeting Copilot in Chrome or Edge, from localhost or an HTTPS site.",
  },
  unexpected: {
    code: "unexpected",
    summary: "Capture could not be started.",
    impact: "Meeting audio is not being received.",
    retryable: true,
    action: "Try again. If it keeps happening, reload the page.",
  },
} as const satisfies Record<string, CaptureFailure>;

const permissionErrors = new Set(["NotAllowedError", "AbortError"]);
const sourceErrors = new Set(["NotFoundError", "NotReadableError"]);

export function toCaptureFailure(error: unknown): CaptureFailure {
  if (error instanceof CaptureUnsupportedError) {
    return captureFailures.unsupported;
  }

  const name = errorName(error);

  if (permissionErrors.has(name)) {
    return captureFailures.permissionDenied;
  }

  if (sourceErrors.has(name)) {
    return captureFailures.sourceUnavailable;
  }

  return captureFailures.unexpected;
}

export class CaptureUnsupportedError extends Error {
  constructor() {
    super("Display capture is unavailable");
    this.name = "CaptureUnsupportedError";
  }
}

function errorName(error: unknown): string {
  if (typeof error === "object" && error !== null && "name" in error && typeof error.name === "string") {
    return error.name;
  }

  return "";
}
