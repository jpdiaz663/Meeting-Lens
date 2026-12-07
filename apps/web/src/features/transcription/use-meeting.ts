import { useRef } from "react";
import { useAudioCapture, type AudioCaptureControls } from "../audio-capture/use-audio-capture";
import type { AudioChunk } from "../audio-capture/types";
import { emptyVocabularyConfiguration, type MeetingIdentity, type VocabularyConfiguration } from "./types";
import { useTranscription, type TranscriptionControls } from "./use-transcription";

export function useMeeting(configuration: VocabularyConfiguration = emptyVocabularyConfiguration): {
  capture: AudioCaptureControls;
  transcription: TranscriptionControls;
  start: (identity: MeetingIdentity) => Promise<void>;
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
    start: async (identity) => {
      const captureTask = capture.start();
      const transcriptionTask = transcription.start(identity, configuration);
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
