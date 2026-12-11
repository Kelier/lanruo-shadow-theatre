import type { Film, Sprite } from "./types";

export type Kind = "actor" | "scene" | "prop";
export const ACTIONS = {
  still: "静候",
  enter: "入场",
  nod: "点头",
  bow: "作揖",
  reach: "探手",
  turn: "回身",
  leave: "退场",
} as const;
export const SHOTS = {
  wide: "全景",
  two: "双人",
  close: "近景",
  hands: "手部",
} as const;
export type Action = keyof typeof ACTIONS;
export type Shot = keyof typeof SHOTS;
export interface Cue {
  who: string;
  line: string;
  action: Action;
  shot: Shot;
  seconds: number;
  sceneId?: string;
  placement?: "left" | "center" | "right";
}
export interface Layer extends Sprite {
  name: string;
  base: boolean;
  children?: Layer[];
  motion?: "fixed" | "head" | "arm";
  pivotX?: number;
  pivotY?: number;
}
export interface Asset {
  id: string;
  name: string;
  kind: Kind;
  facing?: "left" | "right";
  note: string;
  source: string;
  width: number;
  height: number;
  layers: Layer[];
}
export interface Episode {
  id: string;
  title: string;
  script: string;
  cues: Cue[];
  cast: Record<string, string>;
  scene: string;
  props: string[];
  original: boolean;
  audio: string;
}
export interface Book {
  version: 1;
  id: string;
  title: string;
  episodes: Episode[];
  assets: Asset[];
}
export const KINDS: Record<Kind, string> = {
  actor: "角色",
  scene: "布景",
  prop: "道具",
};
export const DRAFT =
  "阿绫：河涨了，桥怎么还在水里？\n摆渡人：那是月亮借去的桥。\n阿绫：我拿这盏灯，同它换一刻。\n摆渡人：你过了河，谁来收灯？\n阿绫：灯留给下一个赶路的人。";

/** 生成本地剧册、集和素材的唯一标识。 */
export function uid(): string {
  return crypto.randomUUID();
}
/** 把逐行对白转成可调整的初版分镜。 */
export function parseScript(script: string): Cue[] {
  return script
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((text) => {
      const match = text.match(/^([^：:]{1,32})[：:]\s*(.+)$/);
      const line = match?.[2] ?? text;
      return {
        who: match?.[1].trim() ?? "旁白",
        line,
        action: "still",
        shot: "wide",
        seconds: Math.max(2, Math.min(30, Math.ceil(line.length / 3.5) + 1)),
      };
    });
}
/** 建立空白折子；角色名和素材绑定独立保存。 */
export function episode(title: string, script = ""): Episode {
  return {
    id: uid(),
    title,
    script,
    cues: parseScript(script),
    cast: {},
    scene: "",
    props: [],
    original: false,
    audio: "",
  };
}
/** 将样片图层按原始画布还原成可复用的戏箱素材。 */
export function seed(film: Film): Book {
  const specs: [string, string, Kind, string, [string, string][]][] = [
    [
      "ning",
      "宁采臣",
      "actor",
      "nSource",
      [
        ["nPaper", "底纸"],
        ["nLeg", "双腿"],
        ["nBody", "衣身"],
        ["nHead", "头帽"],
        ["nArm", "提灯手"],
        ["lamp", "灯笼"],
      ],
    ],
    [
      "qian",
      "聂小倩",
      "actor",
      "qSource",
      [
        ["qPaper", "底纸"],
        ["qBody", "衣身"],
        ["qHead", "发髻"],
        ["qArm", "水袖"],
      ],
    ],
    [
      "gate",
      "兰若寺",
      "scene",
      "setSource",
      [
        ["sky", "远景"],
        ["temple", "山门"],
        ["tree", "槐树"],
        ["silk", "门纱"],
      ],
    ],
    ["lantern", "绛纱灯", "prop", "lamp", [["lamp", "灯身"]]],
  ];
  const assets = specs.map(([id, name, kind, source, parts]): Asset => {
    const frame = film.assets[source];
    return {
      id,
      name,
      kind,
      facing: id === "qian" ? "left" : "right",
      note: "",
      source: "@" + source,
      width: frame.w,
      height: frame.h,
      layers: parts.map(([key, label], i) => {
        const s = film.assets[key];
        return {
          x: kind === "prop" ? 0 : s.x,
          y: kind === "prop" ? 0 : s.y,
          w: s.w,
          h: s.h,
          url: "@" + key,
          name: label,
          base: i === 0 && kind !== "prop",
        };
      }),
    };
  });
  const first = episode("兰若寺初遇");
  first.original = true;
  first.scene = "gate";
  first.cast = { 宁采臣: "ning", 聂小倩: "qian" };
  first.cues = film.beats.map((b) => ({
    who: b.speaker === "n" ? "宁采臣" : "聂小倩",
    line: b.line,
    seconds: Number((b.end - b.start).toFixed(2)),
    action: b.gesture in ACTIONS ? (b.gesture as Action) : "still",
    shot: b.shot in SHOTS ? (b.shot as Shot) : "close",
  }));
  first.script = first.cues.map((c) => c.who + "：" + c.line).join("\n");
  const draft = episode("纸桥渡月", DRAFT);
  if (film.rehearsal) {
    const src = film.assets.bridgeSource;
    assets.push({
      id: "moonbridge",
      name: "水岸纸桥",
      kind: "scene",
      facing: "right",
      note: "柳影下的纸桥与月亮",
      source: "@bridgeSource",
      width: src.w,
      height: src.h,
      layers: [
        ["bridgeSky", "远山与水面"],
        ["bridgeArch", "纸桥"],
        ["bridgeTree", "柳树与芦苇"],
      ].map(([key, name], i) => ({
        ...film.assets[key],
        url: "@" + key,
        name,
        base: i === 0,
      })),
    });
    draft.scene = "moonbridge";
    draft.cast = { 阿绫: "qian", 摆渡人: "ning" };
    draft.audio = film.rehearsal.audio;
    const actions: Action[] = ["enter", "nod", "reach", "turn", "bow"],
      shots: Shot[] = ["wide", "close", "hands", "two", "wide"];
    draft.cues.forEach((c, i) => {
      c.seconds = film.rehearsal!.seconds[i];
      c.action = actions[i];
      c.shot = shots[i];
    });
  }
  return {
    id: uid(),
    version: 1,
    title: "聊斋影志",
    episodes: [first, draft],
    assets,
  };
}
/** 样片使用内置资产引用，用户图片及声音使用内嵌数据地址。 */
export function resolveImage(ref: string, film: Film): string {
  return ref.startsWith("@") ? (film.assets[ref.slice(1)]?.url ?? "") : ref;
}
/** 计算编辑后折子的演出时长。 */
export function duration(e: Episode): number {
  return e.original ? 90 : e.cues.reduce((sum, c) => sum + c.seconds, 0);
}
/** 一折有几位需选角的人物。 */
export function roles(e: Episode): string[] {
  return [...new Set(e.cues.map((c) => c.who).filter((w) => w !== "旁白"))];
}
/** 从具有不确定结构的导入文件读取对象。 */
function record(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === "object" && !Array.isArray(x);
}
/** 校验项目图片和声音引用，离线册仅允许内嵌素材。 */
function media(x: unknown, type: "image" | "audio", film: Film): x is string {
  if (typeof x !== "string") return false;
  if (type === "image" && x.startsWith("@"))
    return Object.hasOwn(film.assets, x.slice(1));
  return (
    type === "image"
      ? /^data:image\/(png|jpeg|webp);base64,[a-z\d+/=]+$/i
      : /^data:audio\/(wav|mpeg|mp3|ogg|webm|mp4|x-wav);base64,[a-z\d+/=]+$/i
  ).test(x);
}
/** 逐级验证图层，子件坐标相对父件，旧剧册可省略子件。 */
function validPart(value: unknown, film: Film, child = false): boolean {
  return (
    record(value) &&
    typeof value.name === "string" &&
    typeof value.base === "boolean" &&
    media(value.url, "image", film) &&
    [value.x, value.y, value.w, value.h].every(Number.isFinite) &&
    Number(value.w) > 0 &&
    Number(value.h) > 0 &&
    (value.children === undefined ||
      (!child &&
        Array.isArray(value.children) &&
        value.children.length > 0 &&
        value.children.every((p) => validPart(p, film, true))))
  );
}
/** 为未改动的内置头帽装配手工示范子件，兼容早期剧册。 */
export function mountSampleParts(book: Book, film: Film): void {
  if (!film.assets.nCap || !film.assets.nHair || !film.assets.nFace) return;
  for (const a of book.assets)
    for (const l of a.layers) {
      if (l.url !== "@nHead" || l.children) continue;
      l.children = [
        ["nHair", "鬓发帽带"],
        ["nFace", "脸与颈"],
        ["nCap", "巾帽"],
      ].map(([key, name]) => {
        const { x, y, w, h } = film.assets[key];
        return { x, y, w, h, url: "@" + key, name, base: false };
      });
    }
}
/** 验证导入剧册，以免损坏的工程覆盖当前编辑内容。 */
export function validBook(value: unknown, film: Film): value is Book {
  if (
    !record(value) ||
    value.version !== 1 ||
    typeof value.id !== "string" ||
    typeof value.title !== "string" ||
    !Array.isArray(value.episodes) ||
    !value.episodes.length ||
    !Array.isArray(value.assets)
  )
    return false;
  const ids = new Set<string>();
  for (const a of value.assets) {
    if (
      !record(a) ||
      typeof a.id !== "string" ||
      ids.has(a.id) ||
      typeof a.name !== "string" ||
      typeof a.note !== "string" ||
      !Object.hasOwn(KINDS, String(a.kind)) ||
      !media(a.source, "image", film) ||
      !Array.isArray(a.layers) ||
      ![a.width, a.height].every(
        (n) => typeof n === "number" && n > 0 && Number.isFinite(n),
      )
    )
      return false;
    ids.add(a.id);
    if (!a.layers.every((l) => validPart(l, film))) return false;
  }
  const eps = new Set<string>();
  for (const e of value.episodes) {
    if (
      !record(e) ||
      typeof e.id !== "string" ||
      eps.has(e.id) ||
      typeof e.title !== "string" ||
      typeof e.script !== "string" ||
      typeof e.original !== "boolean" ||
      !record(e.cast) ||
      !Array.isArray(e.props) ||
      !Array.isArray(e.cues) ||
      typeof e.scene !== "string" ||
      (e.audio !== "" && !media(e.audio, "audio", film))
    )
      return false;
    eps.add(e.id);
    if (
      ![...Object.values(e.cast), ...e.props, e.scene].every(
        (id) => id === "" || (typeof id === "string" && ids.has(id)),
      )
    )
      return false;
    if (
      !e.cues.every(
        (c) =>
          record(c) &&
          typeof c.who === "string" &&
          typeof c.line === "string" &&
          typeof c.seconds === "number" &&
          c.seconds > 0 &&
          c.seconds <= 600 &&
          Object.hasOwn(ACTIONS, String(c.action)) &&
          Object.hasOwn(SHOTS, String(c.shot)) &&
          (c.sceneId === undefined ||
            (typeof c.sceneId === "string" && ids.has(c.sceneId))) &&
          (c.placement === undefined ||
            ["left", "center", "right"].includes(String(c.placement))),
      )
    )
      return false;
  }
  return true;
}
let database: Promise<IDBDatabase> | undefined;
/** 延迟打开本机剧册库，素材与剧本在同一事务内保存。 */
async function db(): Promise<IDBDatabase> {
  database ??= new Promise((resolve, reject) => {
    const req = indexedDB.open("dengying-workshop-v1", 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore("books", { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return database;
}
/** 获取机器上已有的全部册子。 */
export async function books(): Promise<Book[]> {
  const conn = await db();
  return new Promise((resolve, reject) => {
    const req = conn.transaction("books").objectStore("books").getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
/** 事务提交完成后再显示已保存。 */
export async function saveBook(book: Book): Promise<void> {
  const conn = await db();
  return new Promise((resolve, reject) => {
    const tx = conn.transaction("books", "readwrite");
    tx.objectStore("books").put(book);
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error);
  });
}
