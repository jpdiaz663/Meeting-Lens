import { describe, expect, it } from "vitest";
import { displayCaptureConstraints, displayCaptureIsAvailable, requestDisplayAudio } from "./browser-capture";

describe("requestDisplayAudio", () => {
  it("asks for display audio and never for the microphone", async () => {
    let received: unknown;
    const stream = await requestDisplayAudio({
      getDisplayMedia: (constraints) => {
        received = constraints;
        return Promise.resolve({
          getAudioTracks: () => [],
          getVideoTracks: () => [],
        });
      },
    });

    expect(stream.getAudioTracks()).toEqual([]);
    expect(received).toEqual(displayCaptureConstraints);
    expect(JSON.stringify(received)).not.toContain("getUserMedia");
    expect(displayCaptureConstraints.audio).toBe(true);
    expect(displayCaptureConstraints.video).toBe(true);
    expect(displayCaptureConstraints.systemAudio).toBe("include");
  });

  it("fails when display capture is unavailable", async () => {
    await expect(requestDisplayAudio(undefined)).rejects.toThrow(/unavailable/i);
  });

  it("refuses an insecure context even if the browser method exists", () => {
    expect(displayCaptureIsAvailable(false, { getDisplayMedia: () => Promise.reject(new Error("unused")) })).toBe(false);
    expect(displayCaptureIsAvailable(true, undefined)).toBe(false);
  });
});
