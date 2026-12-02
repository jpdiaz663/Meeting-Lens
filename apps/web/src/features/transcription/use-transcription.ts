import { useEffect, useRef, useState } from "react";
import type { AudioChunk } from "../audio-capture/types";
import { TranscriptionSession } from "./transcription-session";
import type { TranscriptionSnapshot } from "./types";
import { WhistleTranscriptionProvider } from "./whistle-provider";

const idleSnapshot: TranscriptionSnapshot = {
  state: "idle",
  lines: [],
  pending: "",
  failure: null,
};

export type TranscriptionControls = {
  snapshot: TranscriptionSnapshot;
  start: () => Promise<void>;
  push: (chunk: AudioChunk) => void;
  stop: () => Promise<void>;
};

export function useTranscription(): TranscriptionControls {
  const sessionRef = useRef<TranscriptionSession | null>(null);

  if (sessionRef.current === null) {
    sessionRef.current = new TranscriptionSession(() => new WhistleTranscriptionProvider());
  }

  const session = sessionRef.current;
  const [snapshot, setSnapshot] = useState<TranscriptionSnapshot>(idleSnapshot);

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
    start: () => session.start(),
    push: (chunk) => {
      session.push(chunk);
    },
    stop: () => session.stop(),
  };
}
