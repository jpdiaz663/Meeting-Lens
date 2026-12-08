import { useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import SplitFlapText from "@/components/SplitFlapText";
import { FailureNotice } from "../../ui/FailureNotice";
import { EarIcon } from "../../ui/icons";
import { MessageAlert } from "../../ui/MessageAlert";
import type { AudioCaptureControls } from "./use-audio-capture";
import type { AudioCaptureState } from "./types";
import { VoiceSession } from "./VoiceSession";

type CaptureControls = Pick<AudioCaptureControls, "snapshot" | "stop"> & {
  start: (identity: { readonly name: string; readonly role: string }) => Promise<void>;
};

const statusText: Record<AudioCaptureState, string> = {
  idle: "No meeting detected.",
  connecting: "Waiting for the audio source.",
  listening: "Listening to the meeting audio.",
  interrupted: "Capture was interrupted.",
  error: "Capture is not active.",
};

type CapturePanelProps = {
  capture: CaptureControls;
};

export function CapturePanel({ capture }: CapturePanelProps) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const { snapshot } = capture;
  const busy = snapshot.state === "connecting" || snapshot.state === "listening";
  const interrupted = snapshot.failure?.code === "interrupted";
  const identityReady = name.trim().length > 0 && role.trim().length > 0;
  const canStart = identityReady && !busy;

  function begin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!canStart) {
      return;
    }

    void capture.start({ name: name.trim(), role: role.trim() });
  }

  return (
    <>
      {!busy && !interrupted && snapshot.state !== "error" && (
        <div className="status" role="status">
          {snapshot.state === "idle" ? (
            <SplitFlapText
              text={statusText.idle}
              charset=" ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz."
              tileColor="#161617"
              textColor="#f5f5f7"
              fontSize={22}
              gap={4}
              tileRadius={5}
              loop={false}
            />
          ) : (
            statusText[snapshot.state]
          )}
        </div>
      )}
      {interrupted &&
        snapshot.failure !== null &&
        createPortal(
          <div className="message-alerts">
            <MessageAlert message={snapshot.failure.summary} />
            <MessageAlert message={snapshot.failure.action} />
          </div>,
          document.body,
        )}
      {busy ? (
        <VoiceSession
          state={snapshot.state === "listening" ? "listening" : "connecting"}
          level={snapshot.level}
          onStop={() => {
            void capture.stop();
          }}
        />
      ) : (
        <form className="capture-form" onSubmit={begin}>
          <div className="field">
            <label htmlFor="display-name">Your name</label>
            <input
              id="display-name"
              name="display-name"
              autoComplete="name"
              aria-describedby="name-help"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
              }}
            />
            <p id="name-help" className="field-help">
              This is how people address you in the meeting.
            </p>
          </div>
          <div className="field">
            <label htmlFor="role">Your role</label>
            <input
              id="role"
              name="role"
              autoComplete="organization-title"
              aria-describedby="role-help"
              value={role}
              onChange={(event) => {
                setRole(event.target.value);
              }}
            />
            <p id="role-help" className="field-help">
              Used to recognize when someone is speaking to you, and not to someone else.
            </p>
          </div>
          <p className="capture-note">
            Choose the meeting tab and share its audio. The microphone cannot hear the other people.
          </p>
          <button className="capture-start" type="submit" disabled={!canStart}>
            <EarIcon />
            Start capture
          </button>
        </form>
      )}
      {snapshot.failure !== null && !interrupted && (
        <FailureNotice
          status={snapshot.state === "error" ? statusText.error : undefined}
          summary={snapshot.failure.summary}
          impact={snapshot.failure.impact}
          action={snapshot.failure.action}
        />
      )}
    </>
  );
}
