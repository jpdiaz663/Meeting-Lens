import { useEffect, useRef, useState } from "react";
import { AudioCaptureSession } from "./audio-capture-session";
import { createBrowserCapturePipeline, requestDisplayAudio } from "./browser-capture";
import type { AudioChunk, CaptureSnapshot } from "./types";

export type AudioCaptureControls = {
  snapshot: CaptureSnapshot;
  getSnapshot: () => CaptureSnapshot;
  start: () => Promise<void>;
  stop: () => Promise<void>;
};

type UseAudioCaptureOptions = {
  onChunk?: (chunk: AudioChunk) => void;
};

export function useAudioCapture(options: UseAudioCaptureOptions = {}): AudioCaptureControls {
  const sessionRef = useRef<AudioCaptureSession | null>(null);
  const onChunkRef = useRef(options.onChunk);
  onChunkRef.current = options.onChunk;

  if (sessionRef.current === null) {
    sessionRef.current = new AudioCaptureSession({
      requestDisplayStream: () => requestDisplayAudio(readDisplayMedia()),
      createPipeline: createBrowserCapturePipeline,
      onChunk: (chunk) => {
        onChunkRef.current?.(chunk);
      },
    });
  }

  const session = sessionRef.current;
  const [snapshot, setSnapshot] = useState<CaptureSnapshot>(session.getSnapshot());

  useEffect(() => {
    return session.subscribe(setSnapshot);
  }, [session]);

  useEffect(() => {
    return () => {
      void session.stop();
    };
  }, [session]);

  return {
    snapshot,
    getSnapshot: () => session.getSnapshot(),
    start: () => session.start(),
    stop: () => session.stop(),
  };
}

function readDisplayMedia(): Parameters<typeof requestDisplayAudio>[0] {
  const devices = navigator.mediaDevices;

  if (!window.isSecureContext || devices === undefined || typeof devices.getDisplayMedia !== "function") {
    return undefined;
  }

  return {
    getDisplayMedia: (constraints) => devices.getDisplayMedia(constraints),
  };
}
