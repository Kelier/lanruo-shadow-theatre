import type { Cue } from "./book";
import { speechLine } from "./gemini";
import { dataUrl } from "./media";
/** 把各句 PCM 语音和停顿打包为离线可读的单声道 WAV。 */
export async function voiceTrack(
  cues: Cue[],
  model: string,
  signal: AbortSignal,
  progress: (i: number) => void,
): Promise<{ audio: string; seconds: number[] }> {
  const clips: Uint8Array[] = [],
    seconds: number[] = [],
    voices = new Map<string, string>();
  const palette = ["Charon", "Kore", "Puck", "Aoede", "Leda", "Fenrir"];
  let total = 0;
  for (const [i, c] of cues.entries()) {
    signal.throwIfAborted();
    progress(i + 1);
    if (!voices.has(c.who))
      voices.set(c.who, palette[voices.size % palette.length]);
    const out = await speechLine(c.line, voices.get(c.who)!, model, signal);
    const raw = Uint8Array.from(atob(out), (c) => c.charCodeAt(0));
    if (raw.length < 2 || raw.length % 2) throw Error("配音格式异常。");
    const clip = new Uint8Array(raw.length + 19200);
    clip.set(raw);
    clips.push(clip);
    total += clip.length;
    seconds.push(clip.length / 48000);
  }
  const head = new ArrayBuffer(44),
    v = new DataView(head);
  const tag = (offset: number, s: string): void => {
    for (let i = 0; i < s.length; i++) v.setUint8(offset + i, s.charCodeAt(i));
  };
  tag(0, "RIFF");
  v.setUint32(4, 36 + total, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 24000, true);
  v.setUint32(28, 48000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  tag(36, "data");
  v.setUint32(40, total, true);
  return {
    audio: await dataUrl(
      new Blob([head, ...clips.map((b) => b.buffer as ArrayBuffer)], {
        type: "audio/wav",
      }),
    ),
    seconds,
  };
}
