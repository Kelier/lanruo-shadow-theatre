import type { Asset, Book, Episode, Cue } from "./book";
import { duration, resolveImage } from "./book";
import type { Film } from "./types";
import { Theatre } from "./stage";

const WIDTH = 1280,
  HEIGHT = 720;
/** 用浏览器解码静态图片。 */
export async function decode(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}
/** 将文件或编码后的音频转成可随剧册导出的内嵌数据。 */
export async function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
/** 上传图片统一尺寸，保留透明像素并剥离相机元数据。 */
export async function normalizeImage(
  file: File,
): Promise<{ url: string; width: number; height: number }> {
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    file.size > 24 * 1024 * 1024
  )
    throw Error("请选择 24 MB 以内的 PNG、JPEG 或 WebP。");
  const u = URL.createObjectURL(file);
  try {
    const img = await decode(u),
      s = Math.min(1, 1600 / Math.max(img.width, img.height)),
      c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.width * s));
    c.height = Math.max(1, Math.round(img.height * s));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return {
      url: c.toDataURL("image/webp", 0.94),
      width: c.width,
      height: c.height,
    };
  } finally {
    URL.revokeObjectURL(u);
  }
}
/** 准确定位任一时间点对应的台词与相对进度。 */
export function cueAt(
  cues: Cue[],
  t: number,
): { index: number; phase: number } {
  let start = 0;
  for (let i = 0; i < cues.length; i++) {
    const seconds = cues[i].seconds;
    if (t < start + seconds || i === cues.length - 1)
      return {
        index: i,
        phase: Math.min(1, Math.max(0, (t - start) / seconds)),
      };
    start += seconds;
  }
  return { index: -1, phase: 0 };
}
/** 每次演出使用相同的画面时钟，网页和视频共享绘制入口。 */
export class Scene {
  private sample?: Theatre;
  private textures = new Map<string, HTMLImageElement>();
  private collection: Map<string, Asset>;
  private c: CanvasRenderingContext2D;
  constructor(
    private canvas: HTMLCanvasElement,
    readonly ep: Episode,
    book: Book,
    private film: Film,
  ) {
    this.collection = new Map(book.assets.map((a) => [a.id, a]));
    this.c = canvas.getContext("2d", { alpha: false })!;
    if (ep.original) this.sample = new Theatre(canvas, film);
  }
  /** 只加载本折实际使用的纹理。 */
  async load(): Promise<void> {
    if (this.sample) {
      await this.sample.load();
      return;
    }
    const urls = new Set<string>();
    for (const id of [
      this.ep.scene,
      ...this.ep.cues.map((c) => c.sceneId ?? ""),
      ...Object.values(this.ep.cast),
      ...this.ep.props,
    ]) {
      const a = this.collection.get(id);
      if (!a) continue;
      urls.add(a.source);
      for (const p of a.layers) {
        urls.add(p.url);
        for (const child of p.children ?? []) urls.add(child.url);
      }
    }
    await Promise.all(
      [...urls].map(async (ref) => {
        this.textures.set(ref, await decode(resolveImage(ref, this.film)));
      }),
    );
  }
  /** 根据分层原图坐标装配皮影，开合手臂和头部。 */
  private piece(
    a: Asset,
    x: number,
    y: number,
    height: number,
    gesture: number,
    angle: number,
    mirror = false,
  ): void {
    const c = this.c;
    const scale = height / a.height;
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.scale(scale * (mirror ? -1 : 1), scale);
    c.translate(-a.width / 2, -a.height);
    const pieces =
      a.kind === "scene" ? a.layers : a.layers.filter((p) => !p.base);
    if (!pieces.length) {
      const img = this.textures.get(a.source);
      if (img) c.drawImage(img, 0, 0, a.width, a.height);
    }
    for (const p of pieces) {
      const img = this.textures.get(p.url);
      if (!img) continue;
      c.save();
      const hand = p.motion
          ? p.motion === "arm"
          : /手|臂|袖|arm|hand/i.test(p.name),
        head = p.motion ? p.motion === "head" : /头|颈|脸|head/i.test(p.name);
      if (hand || head) {
        const px = p.x + p.w * (p.pivotX ?? 0.48),
          py = p.y + p.h * (p.pivotY ?? (head ? 0.84 : 0.23));
        c.translate(px, py);
        c.rotate(gesture * (hand ? 0.35 : 0.13));
        c.translate(-px, -py);
      }
      if (p.children?.length) {
        for (const child of p.children) {
          const part = this.textures.get(child.url);
          if (part)
            c.drawImage(part, p.x + child.x, p.y + child.y, child.w, child.h);
        }
      } else c.drawImage(img, p.x, p.y, p.w, p.h);
      c.restore();
    }
    c.restore();
  }
  /** 依单镜设置决定取景、走位、遮挡与台词。 */
  draw(t: number, subs = true): void {
    if (this.sample) {
      this.sample.draw(t, subs);
      return;
    }
    const c = this.c;
    c.setTransform(
      this.canvas.width / WIDTH,
      0,
      0,
      this.canvas.height / HEIGHT,
      0,
      0,
    );
    c.fillStyle = "#dfc99e";
    c.fillRect(0, 0, WIDTH, HEIGHT);
    const { index, phase } = cueAt(this.ep.cues, t),
      cue = this.ep.cues[index];
    const cast = Object.entries(this.ep.cast).filter(([, id]) =>
      this.collection.has(id),
    );
    const at = Math.max(
      0,
      cast.findIndex(([name]) => name === cue?.who),
    );
    const pos = (i: number): number =>
      i === at && cue?.placement
        ? WIDTH * { left: 0.28, center: 0.5, right: 0.72 }[cue.placement]
        : cast.length === 1
          ? 644
          : WIDTH * (0.11 + (0.78 * (i + 0.5)) / Math.max(1, cast.length));
    const zoom =
      cue?.shot === "close"
        ? 1.65
        : cue?.shot === "hands"
          ? 1.95
          : cue?.shot === "two"
            ? 1.16
            : 1;
    const fx = Math.min(
      WIDTH - WIDTH / (2 * zoom),
      Math.max(WIDTH / (2 * zoom), pos(at)),
    );
    c.save();
    c.translate(WIDTH / 2, HEIGHT / 2);
    c.scale(zoom, zoom);
    c.translate(-fx, -(cue?.shot === "hands" ? 419 : 371));
    const bg = this.collection.get(cue?.sceneId || this.ep.scene);
    if (bg) {
      const s = Math.max(WIDTH / bg.width, HEIGHT / bg.height);
      this.piece(
        bg,
        WIDTH / 2,
        (HEIGHT + bg.height * s) / 2,
        bg.height * s,
        0,
        0,
      );
    } else {
      const light = c.createRadialGradient(620, 360, 40, 620, 360, 780);
      light.addColorStop(0, "#fff1c7");
      light.addColorStop(1, "#93805c");
      c.fillStyle = light;
      c.fillRect(0, 0, WIDTH, HEIGHT);
      c.fillStyle = "#77675055";
      c.fillRect(0, 599, WIDTH, 2);
    }
    for (const [i, [who, id]] of cast.entries()) {
      const a = this.collection.get(id)!;
      const active = who === cue?.who;
      const action = active ? cue.action : "still",
        swing = Math.sin(Math.PI * phase);
      let x = pos(i);
      if (action === "enter") x -= (1 - phase) * 350;
      if (action === "leave") x += phase * 360;
      const move =
        action === "bow"
          ? swing * 0.22
          : action === "nod"
            ? Math.sin(phase * 12) * 0.045
            : action === "reach"
              ? swing * 0.07
              : 0;
      const g =
        action === "reach"
          ? swing
          : action === "nod"
            ? Math.sin(phase * 12) * 0.7
            : action === "bow"
              ? swing * 0.6
              : Math.sin(t * 2 + i) * 0.075;
      const faceOther =
        cast.length > 1 &&
        ((x < WIDTH / 2 && a.facing === "left") ||
          (x >= WIDTH / 2 && a.facing !== "left"));
      this.piece(
        a,
        x,
        614 + 2 * Math.sin(t * 1.4 + i),
        Math.min(419, 570 / Math.max(0.8, a.width / a.height)),
        g,
        move + 0.009 * Math.sin(t + i),
        faceOther !== (action === "turn" && phase > 0.48),
      );
    }
    for (const [i, id] of this.ep.props.entries()) {
      const a = this.collection.get(id);
      if (a)
        this.piece(
          a,
          WIDTH * 0.51 + i * 83,
          615,
          107,
          0.06 * Math.sin(t),
          0.013 * Math.sin(t),
        );
    }
    c.restore();
    if (subs && cue) {
      const g = c.createLinearGradient(0, 554, 0, 720);
      g.addColorStop(0, "#17191500");
      g.addColorStop(1, "#141712ed");
      c.fillStyle = g;
      c.fillRect(0, 554, WIDTH, 166);
      c.textAlign = "center";
      c.fillStyle = "#f3cb8c";
      c.font = '22px "Songti SC",serif';
      c.fillText(cue.who, 640, 633);
      c.fillStyle = "#fff7e4";
      c.font = '32px "Songti SC",serif';
      const lines = cue.line.match(/.{1,32}/gu) ?? [""];
      c.fillText(lines[0], 640, 679, 1190);
      if (lines.length > 1) c.fillText(lines.slice(1).join(""), 640, 714, 1190);
    }
  }
}
/** 取得每一折唯一的主音轨。 */
export function soundtrack(e: Episode, film: Film): string {
  return e.original ? film.audio : e.audio;
}
/** 把所有选中折子的实时舞台与混音收进同一个影片。 */
export async function recordVideo(
  book: Book,
  episodes: Episode[],
  film: Film,
  onTime: (t: number, total: number) => void,
  signal: AbortSignal,
  preview: HTMLCanvasElement,
  format: "auto" | "mp4" | "webm" = "auto",
): Promise<{ blob: Blob; extension: string }> {
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream)
    throw Error("此浏览器不支持视频录制，请使用桌面 Chrome 或 Edge。");
  if (episodes.some((e) => !e.cues.length))
    throw Error("请先为每一折保存剧本和分镜。");
  const mime = [
    "video/mp4;codecs=avc1.42001E,mp4a.40.2",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ].find(
    (m) =>
      (format === "auto" || m.startsWith("video/" + format)) &&
      MediaRecorder.isTypeSupported(m),
  );
  if (!mime) throw Error("此浏览器没有可用的视频编码器。");
  const canvas = preview;
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const sound = new AudioContext();
  const destination = sound.createMediaStreamDestination();
  const stream = canvas.captureStream(24);
  const silentClock = sound.createConstantSource();
  silentClock.offset.value = 0;
  silentClock.connect(destination);
  silentClock.start();
  for (const track of destination.stream.getAudioTracks())
    stream.addTrack(track);
  let timer = 0,
    recorder: MediaRecorder | undefined;
  try {
    await sound.resume();
    const scenes = episodes.map((e) => new Scene(canvas, e, book, film));
    await Promise.all(scenes.map((s) => s.load()));
    const audio = await Promise.all(
      episodes.map(async (e) => {
        const url = soundtrack(e, film);
        if (!url) return null;
        const res = await fetch(url);
        return await sound.decodeAudioData(await res.arrayBuffer());
      }),
    );
    signal.throwIfAborted();
    const total = episodes.reduce((s, e) => s + duration(e), 0),
      starts: number[] = [];
    let offset = 0;
    const parts: Blob[] = [];
    recorder = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: 4500000,
    });
    const finished = new Promise<Blob>((resolve, reject) => {
      recorder!.ondataavailable = (ev) => {
        if (ev.data.size) parts.push(ev.data);
      };
      recorder!.onstop = () => resolve(new Blob(parts, { type: mime }));
      recorder!.onerror = () => reject(Error("浏览器编码失败。"));
    });
    scenes[0].draw(0);
    recorder.start(1000);
    const origin = sound.currentTime;
    episodes.forEach((e, i) => {
      starts.push(offset);
      if (audio[i]) {
        const node = sound.createBufferSource();
        node.buffer = audio[i];
        node.connect(destination);
        node.start(
          origin + offset,
          0,
          Math.min(audio[i]!.duration, duration(e)),
        );
      }
      offset += duration(e);
    });
    const stop = (): void => {
      if (recorder?.state === "recording") {
        recorder.requestData();
        recorder.stop();
      }
    };
    signal.addEventListener("abort", stop, { once: true });
    timer = window.setInterval(() => {
      const t = sound.currentTime - origin;
      let i = 0;
      while (i + 1 < starts.length && t >= starts[i + 1]) i++;
      scenes[i].draw(Math.min(duration(episodes[i]), t - starts[i]));
      onTime(Math.min(total, t), total);
      if (t >= total) stop();
    }, 1000 / 24);
    try {
      const blob = await finished;
      signal.throwIfAborted();
      if (blob.size < 1024)
        throw Error("当前编码器未写出视频，请更换视频格式重试。");
      return { blob, extension: mime.includes("mp4") ? "mp4" : "webm" };
    } finally {
      signal.removeEventListener("abort", stop);
    }
  } finally {
    clearInterval(timer);
    if (recorder?.state === "recording") recorder.stop();
    silentClock.stop();
    for (const track of stream.getTracks()) track.stop();
    await sound.close();
  }
}

/** 裁下模型真实透明部件的边界，并换算回原图的注册坐标供铆点旋转使用。 */
export async function alignLayers(
  asset: Asset,
  imgs: HTMLImageElement[],
  names: string[],
  detail = false,
): Promise<Asset["layers"]> {
  const layers: Asset["layers"] = [];
  for (const [i, img] of imgs.entries()) {
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0);
    const pixels = ctx.getImageData(0, 0, c.width, c.height).data;
    let left = c.width,
      top = c.height,
      right = -1,
      bottom = -1,
      empty = 0;
    for (let y = 0; y < c.height; y++)
      for (let x = 0; x < c.width; x++) {
        if (pixels[(y * c.width + x) * 4 + 3] < 8) {
          empty++;
          continue;
        }
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    if (right < left) throw Error("模型返回空图层，原素材已保留。");
    const width = right - left + 1,
      height = bottom - top + 1,
      crop = document.createElement("canvas");
    crop.width = width;
    crop.height = height;
    crop
      .getContext("2d")!
      .drawImage(img, left, top, width, height, 0, 0, width, height);
    const blob = await new Promise<Blob>((resolve, reject) =>
      crop.toBlob(
        (b) => (b ? resolve(b) : reject(Error("部件编码失败。"))),
        "image/png",
      ),
    );
    layers.push({
      name: names[i],
      base: empty / (c.width * c.height) < 0.015,
      x: (left * asset.width) / c.width,
      y: (top * asset.height) / c.height,
      w: (width * asset.width) / c.width,
      h: (height * asset.height) / c.height,
      url: await dataUrl(blob),
    });
  }
  const backgrounds = layers.filter((l) => l.base);
  if (detail) {
    if (backgrounds.length) throw Error("子件需要透明底，已保留原部件。");
    return layers;
  }
  if (backgrounds.length !== 1)
    throw Error(
      "没有得到一个底景和透明前景部件，请细化拆层清单。原素材已保留。",
    );
  const ordered = [backgrounds[0], ...layers.filter((l) => !l.base)];
  ordered.forEach((l, i) => (l.name = names[i]));
  return ordered;
}
