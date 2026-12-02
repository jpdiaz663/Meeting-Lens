import { describe, expect, it } from "vitest";
import { audioLevel, PcmFramer, resampleLinear } from "./pcm-framer";

describe("PcmFramer", () => {
  it("emits one 16 kHz chunk per second of input", () => {
    const framer = new PcmFramer(48_000);
    const chunks = framer.push(new Float32Array(48_000).fill(0.5));

    expect(chunks).toHaveLength(1);
    expect(chunks[0]?.sampleRate).toBe(16_000);
    expect(chunks[0]?.samples).toHaveLength(16_000);
    expect(framer.pendingSamples).toBe(0);
  });

  it("keeps only the incomplete remainder", () => {
    const framer = new PcmFramer(16_000);

    expect(framer.push(new Float32Array(15_999))).toHaveLength(0);
    expect(framer.pendingSamples).toBe(15_999);

    const chunks = framer.push(new Float32Array(1).fill(1));

    expect(chunks).toHaveLength(1);
    expect(framer.pendingSamples).toBe(0);
  });

  it("flushes the tail once and then drops it", () => {
    const framer = new PcmFramer(16_000);
    framer.push(new Float32Array(8_000).fill(1));

    const tail = framer.flush();

    expect(tail?.samples.length).toBe(8_000);
    expect(framer.flush()).toBeNull();
    expect(framer.pendingSamples).toBe(0);
  });
});

describe("resampleLinear", () => {
  it("preserves a constant signal while changing the rate", () => {
    const output = resampleLinear(new Float32Array(48_000).fill(0.25), 48_000, 16_000);

    expect(output).toHaveLength(16_000);
    expect(output[0]).toBeCloseTo(0.25);
    expect(output[15_999]).toBeCloseTo(0.25);
  });
});

describe("audioLevel", () => {
  it("returns zero for silence and one for full scale", () => {
    expect(audioLevel(new Float32Array(4))).toBe(0);
    expect(audioLevel(new Float32Array(4).fill(1))).toBe(1);
  });
});
