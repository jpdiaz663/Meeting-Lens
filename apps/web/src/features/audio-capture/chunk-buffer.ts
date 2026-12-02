import type { AudioChunk } from "./types";

export class BoundedChunkBuffer {
  private pending: AudioChunk[] = [];
  private draining = false;
  dropped = 0;

  constructor(
    private readonly maxPending: number,
    private readonly consume: (chunk: AudioChunk) => Promise<void> | void,
  ) {
    if (!Number.isInteger(maxPending) || maxPending < 1) {
      throw new Error("The chunk limit must be at least 1");
    }
  }

  enqueue(chunk: AudioChunk): void {
    this.pending.push(chunk);

    while (this.pending.length > this.maxPending) {
      this.pending.shift();
      this.dropped += 1;
    }

    if (!this.draining) {
      void this.drain();
    }
  }

  clear(): void {
    this.pending = [];
  }

  get pendingCount(): number {
    return this.pending.length;
  }

  private async drain(): Promise<void> {
    this.draining = true;

    try {
      while (this.pending.length > 0) {
        const next = this.pending.shift();

        if (next === undefined) {
          break;
        }

        await this.consume(next);
      }
    } finally {
      this.draining = false;

      if (this.pending.length > 0) {
        void this.drain();
      }
    }
  }
}
