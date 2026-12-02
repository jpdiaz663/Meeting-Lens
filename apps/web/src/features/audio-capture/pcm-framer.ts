import type { AudioChunk } from "./types";

const outputRate = 16_000;

export class PcmFramer {
  private pending: Float32Array = new Float32Array(0);

  constructor(private readonly inputRate: number) {
    if (!Number.isFinite(inputRate) || inputRate < 8_000) {
      throw new Error("The sample rate is not valid");
    }
  }

  push(samples: Float32Array): AudioChunk[] {
    const combined = concatFloats(this.pending, samples);
    const frameSamples = Math.floor(this.inputRate);
    const chunks: AudioChunk[] = [];
    let offset = 0;

    while (combined.length - offset >= frameSamples) {
      const frame = combined.subarray(offset, offset + frameSamples);
      chunks.push(toChunk(frame, this.inputRate));
      offset += frameSamples;
    }

    this.pending = copyFloats(combined.subarray(offset));
    return chunks;
  }

  flush(): AudioChunk | null {
    if (this.pending.length === 0) {
      return null;
    }

    const frame = this.pending;
    this.pending = new Float32Array(0);
    const chunk = toChunk(frame, this.inputRate);
    return chunk.samples.length === 0 ? null : chunk;
  }

  reset(): void {
    this.pending = new Float32Array(0);
  }

  get pendingSamples(): number {
    return this.pending.length;
  }
}

export function resampleLinear(input: Float32Array, inputRate: number, targetRate: number): Float32Array {
  if (input.length === 0 || inputRate <= 0 || targetRate <= 0) {
    return new Float32Array(0);
  }

  const outputLength = Math.floor((input.length * targetRate) / inputRate);

  if (outputLength <= 0) {
    return new Float32Array(0);
  }

  if (inputRate === targetRate) {
    return copyFloats(input);
  }

  const output = new Float32Array(outputLength);
  const ratio = inputRate / targetRate;
  const lastIndex = input.length - 1;

  for (let index = 0; index < outputLength; index += 1) {
    const position = index * ratio;
    const leftIndex = Math.min(Math.floor(position), lastIndex);
    const rightIndex = Math.min(leftIndex + 1, lastIndex);
    const weight = position - leftIndex;
    const left = input[leftIndex] ?? 0;
    const right = input[rightIndex] ?? 0;
    output[index] = left * (1 - weight) + right * weight;
  }

  return output;
}

export function audioLevel(samples: Float32Array): number {
  if (samples.length === 0) {
    return 0;
  }

  let sum = 0;

  for (let index = 0; index < samples.length; index += 1) {
    const sample = samples[index] ?? 0;
    sum += sample * sample;
  }

  return Math.min(1, Math.sqrt(sum / samples.length));
}

function toChunk(frame: Float32Array, inputRate: number): AudioChunk {
  return {
    samples: resampleLinear(frame, inputRate, outputRate),
    sampleRate: outputRate,
  };
}

function concatFloats(left: Float32Array, right: Float32Array): Float32Array {
  if (left.length === 0) {
    return copyFloats(right);
  }

  if (right.length === 0) {
    return copyFloats(left);
  }

  const combined = new Float32Array(left.length + right.length);
  combined.set(left, 0);
  combined.set(right, left.length);
  return combined;
}

function copyFloats(samples: Float32Array): Float32Array {
  return new Float32Array(samples);
}
