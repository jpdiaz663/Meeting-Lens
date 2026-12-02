import { PcmFramer } from "./pcm-framer";

declare const sampleRate: number;

declare abstract class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor();
  process(inputs: Float32Array[][]): boolean;
}

declare function registerProcessor(name: string, processorCtor: new () => AudioWorkletProcessor): void;

type WorkletChunk = {
  type: "chunk";
  samples: ArrayBuffer;
  sampleRate: number;
};

class PcmCaptureProcessor extends AudioWorkletProcessor {
  private readonly framer = new PcmFramer(sampleRate);
  private stopped = false;

  constructor() {
    super();
    this.port.onmessage = (event: MessageEvent<{ type?: string }>) => {
      if (event.data.type === "stop") {
        this.finish();
      }
    };
  }

  override process(inputs: Float32Array[][]): boolean {
    if (this.stopped) {
      return false;
    }

    const channel = inputs[0]?.[0];

    if (channel !== undefined && channel.length > 0) {
      this.emit(this.framer.push(channel));
    }

    return true;
  }

  private finish(): void {
    if (this.stopped) {
      return;
    }

    this.stopped = true;
    const tail = this.framer.flush();

    if (tail !== null) {
      this.postChunk(tail.samples, tail.sampleRate);
    }

    this.port.postMessage({ type: "stopped" });
  }

  private emit(chunks: readonly { samples: Float32Array; sampleRate: number }[]): void {
    for (const chunk of chunks) {
      this.postChunk(chunk.samples, chunk.sampleRate);
    }
  }

  private postChunk(samples: Float32Array, rate: number): void {
    const buffer = new ArrayBuffer(samples.byteLength);
    new Float32Array(buffer).set(samples);
    const message: WorkletChunk = {
      type: "chunk",
      samples: buffer,
      sampleRate: rate,
    };
    this.port.postMessage(message, [buffer]);
  }
}

registerProcessor("pcm-capture", PcmCaptureProcessor);
