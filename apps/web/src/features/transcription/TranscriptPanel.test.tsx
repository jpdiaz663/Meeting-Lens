import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TranscriptPanel } from "./TranscriptPanel";
import type { TranscriptionSnapshot } from "./types";

const idle: TranscriptionSnapshot = {
  state: "idle",
  lines: [],
  segment: null,
  pending: "",
  failure: null,
};

describe("TranscriptPanel", () => {
  it("shows finalized English text and a labelled provisional tail", () => {
    render(
      <TranscriptPanel
        transcription={{
          snapshot: {
            ...idle,
            state: "partial",
            lines: [{ id: 1, text: "Good morning." }],
            segment: { id: 2, text: "Can you review the pull request?" },
            pending: "before",
          },
        }}
      />,
    );

    expect(screen.getByRole("heading", { name: "Transcript" })).toBeTruthy();
    expect(screen.queryByText("Audio stopped coming in.")).toBeNull();
    expect(screen.getByText("Good morning.")).toBeTruthy();
    const openSegment = document.querySelector(".utterance.pending");
    expect(openSegment?.textContent).toContain("Can you review the pull request?");
    expect(openSegment?.textContent).toContain("before");
    expect(document.querySelectorAll(".utterance")).toHaveLength(2);
    expect(screen.getByRole("log")).toBeTruthy();
    expect(screen.getByText("Provisional")).toBeTruthy();
    expect(document.querySelector(".utterance.pending svg")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Provisional");
  });

  it("places a small audio label beside the transcript title", () => {
    render(<TranscriptPanel transcription={{ snapshot: idle }} audioStatusLabel="Audio stopped coming in." />);

    const title = screen.getByRole("heading", { name: "Transcript" });
    const label = screen.getByText("Audio stopped coming in.");
    expect(label.className).toBe("transcript-audio-label");
    expect(label.parentElement).toBe(title.parentElement);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows a transcription failure without hiding the finalized text", () => {
    render(
      <TranscriptPanel
        transcription={{
          snapshot: {
            ...idle,
            state: "failed",
            lines: [{ id: 1, text: "hello" }],
            failure: {
              summary: "Transcription stopped.",
              impact: "The text stopped updating.",
              retryable: true,
              action: "Start capture again.",
            },
          },
        }}
      />,
    );

    expect(screen.getByText("hello")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("Transcription stopped.");
  });

  it("shows a corrected phrase and keeps the original transcript visible", () => {
    render(
      <TranscriptPanel
        transcription={{
          snapshot: {
            ...idle,
            state: "finalized",
            lines: [
              {
                id: 1,
                text: "Ask Ruis",
                correction: {
                  text: "Ask Ruiz",
                  spans: [
                    {
                      start: 4,
                      end: 8,
                      original: "Ruis",
                      replacement: "Ruiz",
                      probability: 0.2,
                      distance: 1,
                    },
                  ],
                },
              },
            ],
          },
        }}
      />,
    );

    const corrected = screen.getByText("Ask Ruiz");
    const original = screen.getByText("Ask Ruis");
    expect(corrected.compareDocumentPosition(original) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(original.className).toBe("utterance-original");
    expect(screen.getByText("Original")).toBeTruthy();
  });

  it("follows new phrases and stays put when the reader moves upward", () => {
    const first = {
      ...idle,
      state: "finalized" as const,
      lines: [{ id: 1, text: "Good morning." }],
    };
    const { rerender } = render(<TranscriptPanel transcription={{ snapshot: first }} />);
    const log = screen.getByRole("log");
    let scrollTop = 0;
    Object.defineProperty(log, "scrollHeight", { configurable: true, get: () => 900 });
    Object.defineProperty(log, "clientHeight", { configurable: true, get: () => 200 });
    Object.defineProperty(log, "scrollTop", {
      configurable: true,
      get: () => scrollTop,
      set: (value: number) => {
        scrollTop = value;
      },
    });

    rerender(
      <TranscriptPanel
        transcription={{
          snapshot: { ...first, lines: [...first.lines, { id: 2, text: "Can you review it?" }] },
        }}
      />,
    );
    expect(scrollTop).toBe(900);

    scrollTop = 0;
    fireEvent.scroll(log);
    const jump = screen.getByRole("button", { name: "See latest" });
    expect(jump.querySelector("svg")).toBeTruthy();
    expect(jump.textContent?.trim()).toBe("");

    rerender(
      <TranscriptPanel
        transcription={{
          snapshot: {
            ...first,
            lines: [...first.lines, { id: 2, text: "Can you review it?" }, { id: 3, text: "Thanks." }],
          },
        }}
      />,
    );
    expect(scrollTop).toBe(0);

    fireEvent.click(screen.getByRole("button", { name: "See latest" }));
    expect(scrollTop).toBe(900);
    expect(screen.queryByRole("button", { name: "See latest" })).toBeNull();
  });
});
