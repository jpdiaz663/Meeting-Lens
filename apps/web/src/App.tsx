import { CapturePanel } from "./features/audio-capture/CapturePanel";
import { TranscriptPanel } from "./features/transcription/TranscriptPanel";
import { useMeeting } from "./features/transcription/use-meeting";
import lisaaLogo from "./assets/lisaa-logo.png";
import { InfoNotes } from "./ui/InfoNotes";
import { ProductBanner } from "./ui/ProductBanner";

export function App() {
  const meeting = useMeeting();
  const captureFailure = meeting.capture.snapshot.failure;
  const audioStatusLabel = captureFailure?.code === "interrupted" ? captureFailure.impact : null;

  return (
    <>
      <main>
        <ProductBanner title="Lisaa Assistant" mark={<img src={lisaaLogo} alt="" />} />
        <div className="capture-column">
          <CapturePanel
            capture={{
              snapshot: meeting.capture.snapshot,
              start: meeting.start,
              stop: meeting.stop,
            }}
          />
          <InfoNotes />
        </div>
        <TranscriptPanel transcription={meeting.transcription} audioStatusLabel={audioStatusLabel} />
      </main>
      <footer className="site-footer">
        Powered by{" "}
        <a href="https://juanpdiaz.dev/" target="_blank" rel="noopener noreferrer">
          Juan Diaz
        </a>
      </footer>
    </>
  );
}
