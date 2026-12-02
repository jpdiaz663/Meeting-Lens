import { useEffect, useState } from "react";
import type { AudioCaptureState } from "./types";

const barCount = 14;
const dotCount = 6;

type VoiceSessionProps = {
  state: Extract<AudioCaptureState, "connecting" | "listening">;
  level: number;
  onStop: () => void;
};

export function VoiceSession({ state, level, onStop }: VoiceSessionProps) {
  const elapsed = useElapsed(state === "listening");
  const [translationEnabled, setTranslationEnabled] = useState(true);
  const amplitude = state === "listening" ? Math.min(1, Math.max(level, 0.15)) : 0.2;

  return (
    <div className="voice-session">
      <div className="voice-pill">
        <button type="button" className="voice-stop" aria-label="Stop capture" onClick={onStop} />
        <div className="voice-wave" aria-hidden="true">
          {Array.from({ length: barCount }, (_, index) => (
            <span
              key={index}
              className="bar"
              style={{
                height: `${12 + amplitude * (14 + (index % 6) * 3)}px`,
                animationDelay: `${index * 80}ms`,
              }}
            />
          ))}
          {Array.from({ length: dotCount }, (_, index) => (
            <span key={`dot-${index}`} className="dot" />
          ))}
        </div>
        <p className="voice-time">{formatElapsed(elapsed)}</p>
      </div>
      <div className="translation-row">
        <span id="translation-service-label">Translation service</span>
        <button
          type="button"
          className="switch"
          role="switch"
          aria-checked={translationEnabled}
          aria-labelledby="translation-service-label"
          onClick={() => {
            setTranslationEnabled((enabled) => !enabled);
          }}
        >
          <span className="switch-thumb" />
        </button>
      </div>
      <p className="hint">Not translating yet.</p>
    </div>
  );
}

function useElapsed(running: boolean): number {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!running) {
      return;
    }

    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 250);

    return () => {
      window.clearInterval(timer);
    };
  }, [running]);

  return running ? seconds : 0;
}

function formatElapsed(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
