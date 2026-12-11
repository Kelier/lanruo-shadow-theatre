import {
  createElement,
  Theater,
  BookOpen,
  LibraryBig,
  Plus,
  SlidersHorizontal,
  Download,
  Upload,
  Play,
  Pause,
  Film,
  Clapperboard,
  ScrollText,
  Drama,
  Layers,
  Box,
  Orbit,
  RotateCcw,
  RotateCw,
  KeyRound,
  X,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Check,
  Pencil,
  Trash2,
  Volume2,
  VolumeX,
  Captions,
  ImagePlus,
  WandSparkles,
  Grip,
  FileVideo,
  Save,
  ListMusic,
  MoveUp,
  MoveDown,
  BookOpenCheck,
  FolderOpen,
  Lamp,
  Mountain,
  Maximize,
  CircleStop,
  LoaderCircle,
  FileText,
} from "lucide";
import type { Book, Episode, Asset } from "./book";
import type { Film as FilmData } from "./types";
const ICONS = {
  theater: Theater,
  book: BookOpen,
  library: LibraryBig,
  plus: Plus,
  settings: SlidersHorizontal,
  download: Download,
  upload: Upload,
  play: Play,
  pause: Pause,
  film: Film,
  shots: Clapperboard,
  script: ScrollText,
  cast: Drama,
  layers: Layers,
  box: Box,
  orbit: Orbit,
  reset: RotateCcw,
  spin: RotateCw,
  key: KeyRound,
  close: X,
  down: ChevronDown,
  right: ChevronRight,
  left: ChevronLeft,
  check: Check,
  edit: Pencil,
  trash: Trash2,
  sound: Volume2,
  mute: VolumeX,
  subs: Captions,
  image: ImagePlus,
  magic: WandSparkles,
  grip: Grip,
  video: FileVideo,
  save: Save,
  music: ListMusic,
  up: MoveUp,
  lower: MoveDown,
  edition: BookOpenCheck,
  folder: FolderOpen,
  lamp: Lamp,
  scene: Mountain,
  full: Maximize,
  stop: CircleStop,
  loading: LoaderCircle,
  text: FileText,
};
export type Icon = keyof typeof ICONS;
/** 统一图标语汇，按钮通过文本或无障碍标签提供名称。 */
export function icon(name: Icon): string {
  return createElement(ICONS[name], {
    "aria-hidden": "true",
    width: 19,
    height: 19,
    "stroke-width": 1.6,
  }).outerHTML;
}
/** 用于插入纯文本或属性的转义。 */
export function esc(s: unknown): string {
  return String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
}
/** 构造统一的工具按钮。 */
export function btn(
  action: string,
  name: Icon,
  label: string,
  style = "",
  compact = false,
): string {
  return (
    '<button type="button" data-act="' +
    esc(action) +
    '" class="' +
    style +
    (compact ? " icon-only" : "") +
    '" aria-label="' +
    esc(label) +
    '" title="' +
    esc(label) +
    '">' +
    icon(name) +
    (compact ? "" : "<span>" + esc(label) + "</span>") +
    "</button>"
  );
}
/** 以分秒显示演出时间。 */
export function time(t: number): string {
  return (
    Math.floor(t / 60)
      .toString()
      .padStart(2, "0") +
    ":" +
    Math.floor(t % 60)
      .toString()
      .padStart(2, "0")
  );
}
/** 在当前容器中取得固定控件。 */
export function el<T extends HTMLElement = HTMLElement>(
  selector: string,
  root: ParentNode = document,
): T {
  return root.querySelector<T>(selector)!;
}
/** 触发用户显式选择的本地下载。 */
export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name.replace(/[\\/:*?"<>|]/g, "_");
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export interface Workspace {
  book: Book;
  ep: Episode;
  film: FilmData;
  changed: () => Promise<void>;
  refresh: () => Promise<void>;
  notify: (s: string) => void;
  showAsset: (a: Asset) => void;
  next: (step: number) => void;
}
export interface Panel {
  root: HTMLDialogElement;
  body: HTMLElement;
  close: () => void;
  message: (msg: string) => void;
  job: (fn: (signal: AbortSignal) => Promise<void>) => Promise<void>;
  cleanup: (fn: () => void) => void;
}
/** 打开唯一模态面板，关闭时终止仍在进行的浏览器请求并释放预览。 */
export function panel(
  title: string,
  kind: Icon,
  content: string,
  wide = false,
): Panel {
  const previous = document.querySelector<HTMLDialogElement>("dialog[open]");
  if (previous) previous.close();
  const root = document.createElement("dialog");
  root.className = wide ? "wide" : "";
  root.innerHTML =
    '<div class="sheet-top"><span class="sheet-emblem">' +
    icon(kind) +
    "</span><h2>" +
    esc(title) +
    "</h2>" +
    btn("dismiss", "close", "关闭", "", true) +
    '</div><div class="sheet-body">' +
    content +
    '</div><output class="sheet-status" aria-live="polite"></output>';
  document.body.append(root);
  root.showModal();
  const controller = new AbortController(),
    cleanups: (() => void)[] = [];
  root.addEventListener(
    "close",
    () => {
      controller.abort();
      for (const f of cleanups) f();
      root.remove();
    },
    { once: true },
  );
  el('[data-act="dismiss"]', root).onclick = () => root.close();
  root.onclick = (e) => {
    if (e.target === root) {
      const r = root.getBoundingClientRect();
      if (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      )
        root.close();
    }
  };
  const message = (msg: string): void => {
    el(".sheet-status", root).textContent = msg;
  };
  let busy = false;
  return {
    root,
    body: el(".sheet-body", root),
    close: () => root.close(),
    message,
    cleanup: (f) => cleanups.push(f),
    job: async (fn) => {
      if (busy) return;
      busy = true;
      root.dataset.busy = "true";
      const previousDisabled = new Map<HTMLButtonElement, boolean>();
      root.querySelectorAll<HTMLButtonElement>(".job-button").forEach((b) => {
        previousDisabled.set(b, b.disabled);
        b.disabled = true;
      });
      try {
        await fn(controller.signal);
      } catch (e) {
        if (!controller.signal.aborted)
          message(e instanceof Error ? e.message : String(e));
      } finally {
        busy = false;
        delete root.dataset.busy;
        for (const [b, d] of previousDisabled) b.disabled = d;
      }
    },
  };
}
/** 给面板中的已命名操作绑定动作。 */
export function on(p: Panel, id: string, fn: () => void | Promise<void>): void {
  el<HTMLButtonElement>('[data-act="' + id + '"]', p.root).onclick = () => {
    void Promise.resolve(fn()).catch((e) => p.message(String(e?.message ?? e)));
  };
}
/** 为每个角色或素材产生选择列表。 */
export function options(
  items: { id: string; name: string }[],
  value: string,
  blank = "请选择",
): string {
  return (
    '<option value="">' +
    esc(blank) +
    "</option>" +
    items
      .map(
        (i) =>
          '<option value="' +
          esc(i.id) +
          '" ' +
          (value === i.id ? "selected" : "") +
          ">" +
          esc(i.name) +
          "</option>",
      )
      .join("")
  );
}
