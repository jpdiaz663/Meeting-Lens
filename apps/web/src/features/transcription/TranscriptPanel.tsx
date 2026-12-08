import { useLayoutEffect, useRef, useState } from "react";
import { FailureNotice } from "../../ui/FailureNotice";
import { ArrowDownIcon, PendingIcon, WaitingIcon } from "../../ui/icons";
import type { TranscriptionControls } from "./use-transcription";
import { isPinnedToLatest } from "./scroll-follow";

const statusText = {
  idle: "Transcript waiting.",
  processing: "Transcription in progress.",
  partial: "Provisional text available.",
  finalized: "Transcript is up to date.",
  failed: "Transcription failed.",
} as const;

type TranscriptPanelProps = {
  transcription: Pick<TranscriptionControls, "snapshot">;
  audioStatusLabel?: string | null;
};

export function TranscriptPanel({ transcription, audioStatusLabel = null }: TranscriptPanelProps) {
  const { snapshot } = transcription;
  const logRef = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(true);
  const pendingText = snapshot.pending.trim();
  const segment = snapshot.segment;
  const segmentText = segment?.text.trim() ?? "";
  const hasText = snapshot.lines.length > 0 || segmentText.length > 0 || pendingText.length > 0;

  useLayoutEffect(() => {
    const log = logRef.current;

    if (log === null || !pinned) {
      return;
    }

    log.scrollTop = log.scrollHeight;
  }, [snapshot.lines, snapshot.segment, snapshot.pending, pinned]);

  function followScroll(): void {
    const log = logRef.current;

    if (log === null) {
      return;
    }

    const nextPinned = isPinnedToLatest(log);
    setPinned((current) => (current === nextPinned ? current : nextPinned));
  }

  function returnToLatest(): void {
    const log = logRef.current;

    if (log === null) {
      return;
    }

    log.scrollTop = log.scrollHeight;
    setPinned(true);
  }

  return (
    <section className="transcript" aria-labelledby="transcript-title">
      <header className="transcript-header">
        <div className="transcript-title-row">
          <h2 id="transcript-title">Transcript</h2>
          {audioStatusLabel !== null && audioStatusLabel.length > 0 && (
            <p className="transcript-audio-label" role="status">
              {audioStatusLabel}
            </p>
          )}
        </div>
        {hasText && (
          <p className="hint" role="status">
            {statusText[snapshot.state]}
          </p>
        )}
      </header>
      <div className="transcript-body">
        <div
          className="transcript-log"
          ref={logRef}
          role="log"
          aria-live="polite"
          aria-relevant="additions"
          tabIndex={0}
          onScroll={followScroll}
        >
          {!hasText ? (
            <div className="transcript-empty">
              <p className="transcript-waiting" role="status">
                {snapshot.state === "idle" && <WaitingIcon />}
                <span className={snapshot.state === "idle" ? "visually-hidden" : undefined}>
                  {statusText[snapshot.state]}
                </span>
              </p>
              <p className="hint">Recognized English will appear here, phrase by phrase.</p>
            </div>
          ) : (
            <>
              {snapshot.lines.map((line) => (
                <article key={line.id} className="utterance">
                  <p>{line.correction?.text ?? line.text}</p>
                  {line.correction !== undefined && (
                    <p className="utterance-original">
                      <span className="utterance-original-label">Original</span>
                      {line.text}
                    </p>
                  )}
                </article>
              ))}
              {segment !== null && (segmentText.length > 0 || pendingText.length > 0) && (
                <article key={segment.id} className={pendingText.length > 0 ? "utterance pending" : "utterance"}>
                  {pendingText.length > 0 && (
                    <p className="utterance-marker">
                      <PendingIcon />
                      <span className="visually-hidden">Provisional</span>
                    </p>
                  )}
                  <p>
                    {segmentText.length > 0 && <span className="utterance-confirmed">{segment.text.trim()}</span>}
                    {segmentText.length > 0 && pendingText.length > 0 ? " " : null}
                    {pendingText.length > 0 && <span className="utterance-suffix">{pendingText}</span>}
                  </p>
                </article>
              )}
            </>
          )}
        </div>
        {!pinned && hasText && (
          <button type="button" className="icon-button jump-latest" aria-label="See latest" onClick={returnToLatest}>
            <ArrowDownIcon />
          </button>
        )}
      </div>
      {snapshot.failure !== null && (
        <FailureNotice
          summary={snapshot.failure.summary}
          impact={snapshot.failure.impact}
          action={snapshot.failure.action}
        />
      )}
    </section>
  );
}
