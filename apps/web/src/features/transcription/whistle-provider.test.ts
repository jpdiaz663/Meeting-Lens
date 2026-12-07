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

  it("passes keywords to Whistle and keeps word probabilities on the confirmed text", async () => {
    let options: { language?: string; keywords?: readonly string[] } | undefined;
    const provider = new WhistleTranscriptionProvider(async () => ({
      createWhistle: async () => ({
        stream: async function* (
          chunks: AsyncIterable<Float32Array>,
          streamOptions: { language: string; keywords: readonly string[] },
        ) {
          options = streamOptions;

          for await (const chunk of chunks) {
            if (chunk.length === 0) {
              continue;
            }

            yield {
              text: "good morning",
              pending: "team",
              passMs: 18,
              words: [{ word: "good", start: 0.1, end: 0.4, probability: 0.42 }],
            };
            break;
          }
        },
        close: async () => undefined,
      }),
    }));
    const events: TranscriptionEvent[] = [];
    provider.subscribe((event) => {
      events.push(event);
    });

    await provider.start({ keywords: ["pull request", "Ruiz"] });
    provider.push(new Float32Array(16_000).fill(0.2));
    await waitFor(() => events.some((event) => event.type === "final"));
    await provider.stop();

    provider.receiveSessionVocabulary({ trusted: ["pull request", "Ruiz"], discovered: ["Kubernetes Cluster"] });

    expect(options).toMatchObject({ language: "en", keywords: ["pull request", "Ruiz"] });
    expect(events.filter((event) => event.type === "final")).toHaveLength(1);
    expect(events).toEqual([
      {
        type: "final",
        text: "good morning",
        passMs: 18,
        words: [{ word: "good", start: 0.1, end: 0.4, probability: 0.42 }],
      },
      { type: "partial", text: "team" },
    ]);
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

  it("reads the tail committed when the audio iterator ends", async () => {
    let aborted = false;
    let closed = false;
    const provider = new WhistleTranscriptionProvider(async () => ({
      createWhistle: async () => ({
        stream: async function* (chunks: AsyncIterable<Float32Array>, options: { abortSignal: AbortSignal }) {
          options.abortSignal.addEventListener("abort", () => {
            aborted = true;
          });

          for await (const chunk of chunks) {
            if (chunk.length === 0) {
              continue;
            }

            yield { text: "Good morning.", pending: "can you review the pull request today?" };
          }

          yield { text: "can you review the pull request today?", pending: "" };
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
    await waitFor(() => events.some((event) => event.type === "partial"));
    await provider.stop();

    expect(events).toEqual([
      { type: "final", text: "Good morning." },
      { type: "partial", text: "can you review the pull request today?" },
      { type: "final", text: "can you review the pull request today?" },
      { type: "partial", text: "" },
    ]);
    expect(aborted).toBe(false);
    expect(closed).toBe(true);
  });

  it("cancels a stuck stream without reporting the abort as a failure", async () => {
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const provider = new WhistleTranscriptionProvider(
      async () => ({
        createWhistle: async () => ({
          stream: async function* (chunks: AsyncIterable<Float32Array>, options: { abortSignal: AbortSignal }) {
            for await (const chunk of chunks) {
              if (chunk.length === 0) {
                continue;
              }

              yield { text: "hello", pending: "there" };
              await gate;

              if (options.abortSignal.aborted) {
                return;
              }
            }
          },
          close: async () => undefined,
        }),
      }),
      { completeMs: 50, cancelMs: 50 },
    );
    const events: TranscriptionEvent[] = [];
    provider.subscribe((event) => {
      events.push(event);
    });

    await provider.start();
    provider.push(new Float32Array(16_000).fill(0.2));
    await waitFor(() => events.some((event) => event.type === "final"));
    const started = Date.now();
    await provider.cancel();
    release();

    expect(Date.now() - started).toBeLessThan(500);
    expect(events.some((event) => event.type === "error")).toBe(false);
  });

  it("stops waiting when the final update never arrives", async () => {
    const provider = new WhistleTranscriptionProvider(
      async () => ({
        createWhistle: async () => ({
          stream: async function* (chunks: AsyncIterable<Float32Array>) {
            for await (const chunk of chunks) {
              if (chunk.length === 0) {
                continue;
              }

              yield { text: "hello", pending: "there" };
            }

            await new Promise<void>(() => undefined);
          },
          close: async () => undefined,
        }),
      }),
      { completeMs: 30, cancelMs: 20 },
    );
    const events: TranscriptionEvent[] = [];
    provider.subscribe((event) => {
      events.push(event);
    });

    await provider.start();
    provider.push(new Float32Array(16_000).fill(0.2));
    await waitFor(() => events.some((event) => event.type === "final"));
    const started = Date.now();
    await provider.stop();

    expect(Date.now() - started).toBeLessThan(500);
    expect(events.some((event) => event.type === "error")).toBe(false);
    expect(events).toEqual([
      { type: "final", text: "hello" },
      { type: "partial", text: "there" },
    ]);
  });

  it("reports a stream error and does not treat cancellation as that error", async () => {
    const provider = new WhistleTranscriptionProvider(async () => ({
      createWhistle: async () => ({
        stream: async function* (chunks: AsyncIterable<Float32Array>) {
          for await (const chunk of chunks) {
            if (chunk.length > 0) {
              throw new Error("decode failed");
            }
          }

          yield { text: "", pending: "" };
        },
        close: async () => undefined,
      }),
    }));
    const events: TranscriptionEvent[] = [];
    provider.subscribe((event) => {
      events.push(event);
    });

    await provider.start();
    provider.push(new Float32Array(16_000).fill(0.2));
    await waitFor(() => events.some((event) => event.type === "error"));

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: "error" });
    await provider.cancel();
    expect(events).toHaveLength(1);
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
