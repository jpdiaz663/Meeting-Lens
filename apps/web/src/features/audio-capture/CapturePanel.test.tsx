import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CapturePanel } from "./CapturePanel";
import { captureFailures } from "./capture-failures";
import type { AudioCaptureControls } from "./use-audio-capture";
import type { CaptureSnapshot } from "./types";

const idleSnapshot: CaptureSnapshot = {
  state: "idle",
  failure: null,
  chunksReceived: 0,
  chunksDropped: 0,
  level: 0,
};

function controls(snapshot: CaptureSnapshot = idleSnapshot): AudioCaptureControls {
  return {
    snapshot,
    getSnapshot: () => snapshot,
    start: vi.fn(),
    stop: vi.fn(),
  };
}

function fillIdentity() {
  fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ana Ruiz" } });
  fireEvent.change(screen.getByLabelText("Your role"), { target: { value: "Engineer" } });
}

describe("CapturePanel", () => {
  it("does not start capture until the name and role are present", () => {
    const capture = controls();
    render(<CapturePanel capture={capture} />);

    expect((screen.getByRole("button", { name: "Start capture" }) as HTMLButtonElement).disabled).toBe(true);
    fillIdentity();
    fireEvent.click(screen.getByRole("button", { name: "Start capture" }));

    expect(capture.start).toHaveBeenCalledWith({ name: "Ana Ruiz", role: "Engineer" });
  });

  it("shows a permission failure and lets the user retry", () => {
    const capture = controls({
      ...idleSnapshot,
      state: "error",
      failure: captureFailures.permissionDenied,
    });
    render(<CapturePanel capture={capture} />);

    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("The browser did not allow capture.");
    expect(alert.textContent).toContain("audio checkbox");
    fillIdentity();
    expect((screen.getByRole("button", { name: "Start capture" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("shows an interrupted capture as alerts that disappear, not as a status label", async () => {
    vi.useFakeTimers();

    try {
      render(
        <CapturePanel
          capture={controls({
            ...idleSnapshot,
            state: "interrupted",
            failure: captureFailures.interrupted,
          })}
        />,
      );

      expect(screen.queryByRole("status")).toBeNull();
      expect(screen.queryByText("Audio stopped coming in.")).toBeNull();
      const alerts = screen.getAllByRole("alert");
      expect(alerts.map((alert) => alert.textContent)).toEqual([
        "Capture was interrupted.",
        "Start capture again and choose the source once more.",
      ]);
      expect(alerts.every((alert) => alert.classList.contains("message-alert"))).toBe(true);
      expect(alerts[0]?.parentElement?.classList.contains("message-alerts")).toBe(true);
      expect(alerts[0]?.parentElement?.parentElement).toBe(document.body);
      expect(alerts[0]?.querySelector("svg")).toBeTruthy();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(6000);
      });

      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.queryByText("Capture was interrupted.")).toBeNull();
      expect(screen.getByRole("button", { name: "Start capture" })).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("explains why the name and role are required and keeps the start action", () => {
    render(<CapturePanel capture={controls()} />);

    expect(screen.getByText(/speaking to you/)).toBeTruthy();
    expect(screen.getByText("This is how people address you in the meeting.")).toBeTruthy();
    expect(screen.getByText(/The microphone cannot hear/)).toBeTruthy();
    const start = screen.getByRole("button", { name: "Start capture" });
    expect(start.querySelector("svg")).toBeTruthy();
    expect((start as HTMLButtonElement).disabled).toBe(true);
  });

  it("replaces the form with the listening instrument and does not translate", () => {
    const capture = controls({ ...idleSnapshot, state: "listening", level: 0.4 });
    render(<CapturePanel capture={capture} />);

    expect(screen.queryByLabelText("Your name")).toBeNull();
    expect(screen.getByText("00:00")).toBeTruthy();
    expect(screen.getByText("Not translating yet.")).toBeTruthy();

    const translation = screen.getByRole("switch", { name: "Translation service" });
    expect(translation.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(translation);
    expect(translation.getAttribute("aria-checked")).toBe("false");
    expect(capture.start).not.toHaveBeenCalled();
    expect(capture.stop).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Stop capture" }));
    expect(capture.stop).toHaveBeenCalledOnce();
  });
});
