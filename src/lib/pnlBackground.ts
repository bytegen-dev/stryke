import { CARD_H, CARD_W, type CardBackground } from "./pnlCard.ts";

/** The longest moving background the card takes, in seconds. */
export const MAX_BACKGROUND_SECONDS = 20;

/** A picture, an animated picture (GIF) or a short video to put behind the card, ready to be drawn frame by frame. */
export interface LoadedBackground {
  kind: "image" | "gif" | "video";
  /** True when it moves: the card has to be drawn again for each frame, and is saved as a video. */
  animated: boolean;
  /** How long it plays before it repeats, in milliseconds (0 for a still picture). */
  durationMs: number;
  /** The frame to draw now. */
  frame: () => CardBackground | null;
  /** For a video: its sound, as an audio track to put in a recording (null for a picture or a GIF). The preview is silent; the sound is taken only for the recording and is not played aloud. */
  audio?: () => MediaStreamTrack | null;
  /** Lets go of the sound after a recording. */
  releaseAudio?: () => void;
  /** Starts it from the beginning (so a recording begins at its first frame). */
  restart: () => Promise<void>;
  /** Lets go of what it holds (the picture's address, the video, the decoded frames). */
  dispose: () => void;
}

const loadImage = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("That picture couldn't be opened."));
    img.src = url;
  });

/** A GIF's frames, with how long each lasts, where the browser can decode them (ImageDecoder). Null where it cannot: the first frame is used then. */
async function gifFrames(file: File): Promise<{ bitmap: ImageBitmap; ms: number }[] | null> {
  const Decoder = (globalThis as unknown as { ImageDecoder?: new (init: { data: ArrayBuffer; type: string }) => { tracks: { ready: Promise<void>; selectedTrack?: { frameCount: number } }; decode: (o: { frameIndex: number }) => Promise<{ image: { duration: number | null; close: () => void } }> } }).ImageDecoder;
  if (!Decoder) return null;
  try {
    const decoder = new Decoder({ data: await file.arrayBuffer(), type: "image/gif" });
    await decoder.tracks.ready;
    const count = decoder.tracks.selectedTrack?.frameCount ?? 0;
    if (count < 2) return null;
    const frames: { bitmap: ImageBitmap; ms: number }[] = [];
    let total = 0;
    for (let i = 0; i < count; i++) {
      const { image } = await decoder.decode({ frameIndex: i });
      const ms = Math.max(20, (image.duration ?? 100_000) / 1000);
      total += ms;
      if (total > MAX_BACKGROUND_SECONDS * 1000) {
        image.close();
        frames.forEach((f) => f.bitmap.close());
        throw new Error(`That GIF is too long. Use one under ${MAX_BACKGROUND_SECONDS} seconds.`);
      }
      frames.push({ bitmap: await createImageBitmap(image as unknown as ImageBitmapSource), ms });
      image.close();
    }
    return frames;
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("That GIF")) throw e;
    return null;
  }
}

/** Opens a picture, GIF or video the person chose. Throws an error with a message fit to show when it cannot be used. */
export async function loadBackground(file: File): Promise<LoadedBackground> {
  const url = URL.createObjectURL(file);
  try {
    if (file.type.startsWith("video/")) {
      const video = document.createElement("video");
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.preload = "auto";
      video.src = url;
      await new Promise<void>((resolve, reject) => {
        video.onloadeddata = () => resolve();
        video.onerror = () => reject(new Error("That video couldn't be opened. Try an MP4 or WebM."));
      });
      if (video.duration > MAX_BACKGROUND_SECONDS) throw new Error(`That video is too long. Use one under ${MAX_BACKGROUND_SECONDS} seconds.`);
      await video.play().catch(() => undefined);
      // The video's sound is routed into a stream only a recording listens to (never to the speakers), so the person's recording keeps it without the page making a sound.
      let audioContext: AudioContext | null = null;
      let audioOut: MediaStreamAudioDestinationNode | null = null;
      return {
        kind: "video",
        audio: () => {
          try {
            if (!audioContext || !audioOut) {
              audioContext = new AudioContext();
              audioOut = audioContext.createMediaStreamDestination();
              audioContext.createMediaElementSource(video).connect(audioOut);
            }
            void audioContext.resume();
            video.muted = false;
            return audioOut.stream.getAudioTracks()[0] ?? null;
          } catch {
            return null;
          }
        },
        releaseAudio: () => {
          video.muted = true;
        },
        animated: true,
        durationMs: Math.round((Number.isFinite(video.duration) ? video.duration : 5) * 1000),
        frame: () => (video.videoWidth ? { source: video, width: video.videoWidth, height: video.videoHeight } : null),
        restart: async () => {
          video.currentTime = 0;
          await video.play().catch(() => undefined);
        },
        dispose: () => {
          video.pause();
          video.removeAttribute("src");
          video.load();
          void audioContext?.close().catch(() => undefined);
          URL.revokeObjectURL(url);
        },
      };
    }
    if (file.type === "image/gif") {
      const frames = await gifFrames(file);
      if (frames) {
        const total = frames.reduce((n, f) => n + f.ms, 0);
        let t0 = performance.now();
        return {
          kind: "gif",
          animated: true,
          durationMs: Math.round(total),
          frame: () => {
            let t = (performance.now() - t0) % total;
            const f = frames.find((x) => (t -= x.ms) < 0) ?? frames[0];
            return { source: f.bitmap, width: f.bitmap.width, height: f.bitmap.height };
          },
          restart: async () => {
            t0 = performance.now();
          },
          dispose: () => {
            frames.forEach((f) => f.bitmap.close());
            URL.revokeObjectURL(url);
          },
        };
      }
    }
    // A picture, or a GIF this browser cannot play frame by frame (its first frame is used).
    const img = await loadImage(url);
    return {
      kind: "image",
      animated: false,
      durationMs: 0,
      frame: () => ({ source: img, width: img.width, height: img.height }),
      restart: async () => undefined,
      dispose: () => URL.revokeObjectURL(url),
    };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e instanceof Error ? e : new Error("That file couldn't be opened.");
  }
}

/**
 * A still picture (PNG, JPEG or WebP) shrunk to what the card can show, as a WebP file, so what is kept is a fraction of a phone photo. A picture already no larger than the
 * card, a GIF, a video and anything that cannot be redrawn are returned as null: the file is kept as it is. Null too when the result would not be smaller.
 */
export async function shrinkPicture(file: File): Promise<File | null> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) return null;
  try {
    const bitmap = await createImageBitmap(file);
    // The card shows the picture filling it, so it need not be larger than the card is in each direction.
    const scale = Math.min(1, Math.max(CARD_W / bitmap.width, CARD_H / bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.85));
    if (!blob || blob.type !== "image/webp" || blob.size >= file.size) return null;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".webp", { type: "image/webp" });
  } catch {
    return null;
  }
}
