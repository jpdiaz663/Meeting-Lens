import { CaptureUnsupportedError } from "./capture-failures";
import type { AudioChunk, CapturePipeline, CapturedStream, CapturedTrack } from "./types";

type DisplayAudioConstraints = MediaStreamConstraints & {
  systemAudio: "include";
  selfBrowserSurface: "exclude";
  monitorTypeSurfaces: "include";
};

export const displayCaptureConstraints: DisplayAudioConstraints = {
  video: true,
  audio: true,
  systemAudio: "include",
  selfBrowserSurface: "exclude",
  monitorTypeSurfaces: "include",
};

type DisplayMediaDevice = {
  getDisplayMedia(constraints: DisplayAudioConstraints): Promise<CapturedStream>;
};

export function displayCaptureIsAvailable(isSecureContext: boolean, mediaDevices: DisplayMediaDevice | undefined): mediaDevices is DisplayMediaDevice {
  return isSecureContext && mediaDevices !== undefined;
}

export async function requestDisplayAudio(mediaDevices: DisplayMediaDevice | undefined): Promise<CapturedStream> {
  if (mediaDevices === undefined) {
    throw new CaptureUnsupportedError();
  }

  return mediaDevices.getDisplayMedia(displayCaptureConstraints);
}

export function createBrowserCapturePipeline(): CapturePipeline {
  let context: AudioContext | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let worklet: AudioWorkletNode | null = null;

  return {
    async start(track, onChunk) {
      const audioContext = new AudioContext();
      context = audioContext;
      await audioContext.audioWorklet.addModule(new URL("./pcm-capture-processor.ts", import.meta.url));
      const node = new AudioWorkletNode(audioContext, "pcm-capture");
      worklet = node;
      node.port.onmessage = (event: MessageEvent<PipelineMessage>) => {
        if (event.data.type !== "chunk") {
          return;
        }

        onChunk({
          samples: new Float32Array(event.data.samples),
          sampleRate: event.data.sampleRate,
        });
      };
      const mediaStream = new MediaStream([asMediaTrack(track)]);
      source = audioContext.createMediaStreamSource(mediaStream);
      source.connect(node);
    },
    async stop() {
      worklet?.port.postMessage({ type: "stop" });
      source?.disconnect();
      worklet?.disconnect();
      await context?.close();
      source = null;
      worklet = null;
      context = null;
    },
  };
}

type PipelineMessage =
  | {
      type: "chunk";
      samples: ArrayBuffer;
      sampleRate: number;
    }
  | { type: "stopped" };

function asMediaTrack(track: CapturedTrack): MediaStreamTrack {
  if (track instanceof MediaStreamTrack) {
    return track;
  }

  throw new Error("The audio track is not compatible with this browser");
}

export type { AudioChunk };
