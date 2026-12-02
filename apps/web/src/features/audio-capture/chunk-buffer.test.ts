import { describe, expect, it } from "vitest";
import { BoundedChunkBuffer } from "./chunk-buffer";
import type { AudioChunk } from "./types";

function chunk(value: number): AudioChunk {
  return { samples: new Float32Array([value]), sampleRate: 16_000 };
}

describe("BoundedChunkBuffer", () => {
  it("does not retain chunks after a fast consumer finishes", async () => {
    const seen: number[] = [];
    const buffer = new BoundedChunkBuffer(2, (item) => {
      seen.push(item.samples[0] ?? 0);
    });

    buffer.enqueue(chunk(1));
    buffer.enqueue(chunk(2));
    await Promise.resolve();

    expect(seen).toEqual([1, 2]);
    expect(buffer.pendingCount).toBe(0);
    expect(buffer.dropped).toBe(0);
  });

  it("drops the oldest chunk when the consumer falls behind", async () => {
    let release: (() => void) | undefined;
    const seen: number[] = [];
    const buffer = new BoundedChunkBuffer(1, async (item) => {
      seen.push(item.samples[0] ?? 0);
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    });

    buffer.enqueue(chunk(1));
    buffer.enqueue(chunk(2));
    buffer.enqueue(chunk(3));

    expect(buffer.dropped).toBe(1);
    expect(buffer.pendingCount).toBe(1);

    release?.();
    await Promise.resolve();
    release?.();
    await Promise.resolve();

    expect(seen).toEqual([1, 3]);
    expect(buffer.pendingCount).toBe(0);
  });

  it("clears audio that has not been consumed", () => {
    let release: (() => void) | undefined;
    const buffer = new BoundedChunkBuffer(2, async () => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    });

    buffer.enqueue(chunk(1));
    buffer.enqueue(chunk(2));
    buffer.clear();

    expect(buffer.pendingCount).toBe(0);
    release?.();
  });
});
