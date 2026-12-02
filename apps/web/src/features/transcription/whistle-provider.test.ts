import { describe, expect, it } from "vitest";
import { WhistleTranscriptionProvider } from "./whistle-provider";
import type { TranscriptionEvent } from "./types";

describe("WhistleTranscriptionProvider", () => {
  it("sends 16 kHz audio to Whistle and keeps partial text separate from committed text", async () => {
    const received: Float32Array[] = [];
    let closed = false;
    const provider = new WhistleTranscriptionProvider(async () => ({
      createWhistle: async () => ({
        stream: async function* (chunks: AsyncIterable<Float32Array>) {
          for await (const chunk of chunks) {
            received.push(chunk);
            yield { text: "good morning", pending: "every" };
            break;
          }
        },
        close: async () => {
          closed = true;
        },
      }),
    }));
    const events: TranscriptionEvent[] = [];
    provider.subscribe((event) => {
      events.push(event);
    });

    await provider.start();
    provider.push(new Float32Array(16_000).fill(0.2));

    await waitFor(() => events.some((event) => event.type === "final"));
    await provider.stop();

    expect(received).toHaveLength(1);
    expect(events).toEqual([
      { type: "final", text: "good morning" },
      { type: "partial", text: "every" },
    ]);
    expect(closed).toBe(true);
  });

  it("reports a provider failure", async () => {
    const provider = new WhistleTranscriptionProvider(async () => ({
      createWhistle: async () => {
        throw new Error("weights unavailable");
      },
    }));
    const events: TranscriptionEvent[] = [];
    provider.subscribe((event) => {
      events.push(event);
    });

    await expect(provider.start()).rejects.toThrow("weights unavailable");
    expect(events).toEqual([]);
  });
});

async function waitFor(ready: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (ready()) {
      return;
    }

    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  }

  throw new Error("timed out waiting for Whistle");
}
