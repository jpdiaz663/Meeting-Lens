import { useRef } from "react";
import { useAudioCapture, type AudioCaptureControls } from "../audio-capture/use-audio-capture";
import type { AudioChunk } from "../audio-capture/types";
import { useTranscription, type TranscriptionControls } from "./use-transcription";

export function useMeeting(): {
  capture: AudioCaptureControls;
  transcription: TranscriptionControls;
  start: () => Promise<void>;
  stop: () => Promise<void>;
} {
  const transcription = useTranscription();
  const transcriptionRef = useRef(transcription);
  transcriptionRef.current = transcription;
  const capture = useAudioCapture({
    onChunk: (chunk: AudioChunk) => {
      transcriptionRef.current.push(chunk);
    },
  });

  return {
    capture,
    transcription,
    start: async () => {
      const captureTask = capture.start();
      const transcriptionTask = transcription.start();
      await captureTask;

      if (capture.getSnapshot().state !== "listening") {
        await transcription.stop();
        return;
      }

      await transcriptionTask;
    },
    stop: async () => {
      await capture.stop();
      await transcription.stop();
    },
  };
}
