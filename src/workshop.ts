import { printBook } from "./print-book";
import {
  books,
  duration,
  episode,
  KINDS,
  resolveImage,
  saveBook,
  seed,
  uid,
  validBook,
  type Book,
  type Episode,
} from "./book";
import { credentials } from "./gemini";
import { Scene, recordVideo, soundtrack } from "./media";
import {
  audioPanel,
  assetForm,
  castPanel,
  orbitPanel,
  scriptPanel,
  settings,
  shotPanel,
  type Desk,
} from "./author";
import { btn, download, el, esc, icon, on, panel, time, type Icon } from "./ui";
import type { Film } from "./types";

const FILM = JSON.parse(el("#film").textContent!) as Film;
const EDITION = JSON.parse(el("#edition").textContent ?? "null") as unknown;
const READER = EDITION !== null;
const STEPS: [Icon, string][] = [
  ["script", "剧本"],
  ["cast", "角色"],
  ["shots", "分镜"],
  ["layers", "分层"],
  ["video", "成片"],
];
const app = el("#app");
let book: Book,
  activeId = "",
  library: Book[] = [],
  scene: Scene | undefined,
  audio: HTMLAudioElement | undefined;
let position = 0,
  playing = false,
  caption = true,
  muted = false,
  frame = 0,
  start = 0,
  renderSeq = 0,
  poster = true,
  toastTimer = 0,
  saveState = "本机剧册";
declare global {
  interface Window {
    studioReady: Promise<void>;
  }
}
/** 获取当前正在编辑的折子。 */
function current(): Episode {
  return book.episodes.find((e) => e.id === activeId) ?? book.episodes[0];
}
/** 将反馈留在当前工作台，稍后收起。 */
function notify(s: string): void {
  const n = el("#toast");
  if (!n) return;
  n.textContent = s;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    n.textContent = "";
  }, 3400);
}
/** 将唯一的示例演出派生为可修改的独立折子。 */
function edit(): Episode {
  const e = current();
  if (!e.original) return e;
  const copy = structuredClone(e);
  copy.id = uid();
  copy.title = e.title + " · 改编";
  copy.original = false;
  book.episodes.splice(book.episodes.indexOf(e) + 1, 0, copy);
  activeId = copy.id;
  return copy;
}
/** 将本机册写入一笔 IndexedDB 事务后刷新画面。 */
async function changed(): Promise<void> {
  try {
    await saveBook(book);
    saveState = "已存本机";
  } catch {
    saveState = "未存入本机，请导出";
  }
  await refresh();
}
/** 停止当前时钟和音频，保留进度。 */
function pause(): void {
  if (playing && !audio)
    position = Math.min(
      duration(current()),
      (performance.now() - start) / 1000,
    );
  playing = false;
  audio?.pause();
  cancelAnimationFrame(frame);
}
/** 选择另一折，同时清理旧演出的播放状态。 */
function select(id: string): void {
  pause();
  activeId = id;
  position = 0;
  poster = true;
}
/** 展示当前场景与时间、字幕状态。 */
function paint(): void {
  if (!scene) return;
  const ep = current();
  scene.draw(poster && ep.original ? 39.88 : position, !poster && caption);
  el("#hero").hidden = !poster;
  el("#screen").classList.toggle("playing", !poster);
  el("#now").textContent = time(position) + " / " + time(duration(ep));
  el<HTMLInputElement>("#seek").value = String(position);
  const b = el<HTMLButtonElement>('[data-act="play"]');
  b.innerHTML = icon(playing ? "pause" : "play");
  b.title = b.ariaLabel = playing ? "暂停" : "播放";
}
/** 根据主音轨或单调时钟刷新播放进度。 */
function tick(): void {
  if (!playing) return;
  position = audio ? audio.currentTime : (performance.now() - start) / 1000;
  const total = duration(current());
  if (position >= total - 0.015 || audio?.ended) {
    position = total;
    pause();
    paint();
    return;
  }
  paint();
  frame = requestAnimationFrame(tick);
}
/** 让用户手势启动声音和动画。 */
async function toggle(): Promise<void> {
  if (!scene) return;
  if (playing) {
    pause();
    paint();
    return;
  }
  const e = current();
  if (!e.cues.length) {
    notify("请先填写剧本");
    return;
  }
  if (position >= duration(e) - 0.1) position = 0;
  poster = false;
  if (audio) {
    audio.currentTime = position;
    audio.muted = muted;
    await audio.play();
  }
  start = performance.now() - position * 1000;
  playing = true;
  tick();
}
/** 打开本折的指定制作步骤。 */
function step(i: number): void {
  pause();
  if (scene) paint();
  if (i === 0) scriptPanel(ctx);
  else if (i === 1) castPanel(ctx);
  else if (i === 2) shotPanel(ctx);
  else if (i === 3) pickAsset();
  else finishPanel();
}
/** 模块共享当前剧册，避免异步界面持有上一个折子的状态。 */
const ctx: Desk = {
  get book() {
    return book;
  },
  get ep() {
    return current();
  },
  film: FILM,
  changed,
  refresh,
  notify,
  edit,
  select,
  next: step,
  showAsset: (a) => orbitPanel(ctx, a),
};
/** 绑定本次渲染产生的按钮。 */
function action(id: string, fn: () => void | Promise<void>): void {
  const b = app.querySelector<HTMLButtonElement>('[data-act="' + id + '"]');
  if (b)
    b.onclick = () => {
      void (async () => {
        try {
          await fn();
        } catch (e) {
          notify(e instanceof Error ? e.message : String(e));
        }
      })();
    };
}
/** 更新剧场、集目和素材戏箱。 */
async function refresh(): Promise<void> {
  const seq = ++renderSeq;
  pause();
  audio?.removeAttribute("src");
  audio?.load();
  audio = undefined;
  scene = undefined;
  const ep = current();
  const index = book.episodes.indexOf(ep) + 1;
  position = Math.min(position, duration(ep));
  const cards = book.assets
    .map(
      (a, i) =>
        '<button class="asset-card" data-asset="' +
        i +
        '" aria-label="环绕预览 ' +
        esc(a.name) +
        '"><span class="asset-art ' +
        a.kind +
        '"><img src="' +
        esc(resolveImage(a.source, FILM)) +
        '" alt=""></span><span class="asset-caption">' +
        icon(
          a.kind === "actor" ? "cast" : a.kind === "scene" ? "scene" : "lamp",
        ) +
        "<b>" +
        esc(a.name) +
        "</b><small>" +
        (a.layers.length ? a.layers.length + " 层" : "原画") +
        "</small></span></button>",
    )
    .join("");
  app.className = READER ? "reader" : "";
  app.innerHTML =
    '<a class="skip" href="#main">进入舞台</a><header class="topbar"><div class="brand"><span class="brand-mark">' +
    icon("theater") +
    "</span><strong>影戏工坊</strong></div>" +
    btn("library", "book", book.title, "book-switch") +
    '<div class="top-actions">' +
    (READER
      ? btn("printBook", "book", "图文台本")
      : btn(
          "key",
          "key",
          "Gemini 密钥",
          "key-button " + (credentials() ? "key-on" : ""),
          true,
        ) + btn("export", "download", "导出剧册", "primary")) +
    '</div></header><div class="layout"><aside class="rail"><div class="heading-line"><h2>折子目录</h2>' +
    (READER ? "" : btn("new", "plus", "新建一折", "", true)) +
    '</div><nav class="episodes" aria-label="折子目录">' +
    book.episodes
      .map(
        (e, j) =>
          '<button class="chapter ' +
          (ep.id === e.id ? "active" : "") +
          '" data-ep="' +
          j +
          '" aria-current="' +
          (e.id === ep.id ? "page" : "false") +
          '"><span class="num">' +
          String(j + 1).padStart(2, "0") +
          "</span><span><b>" +
          esc(e.title) +
          "</b><small>" +
          (e.original ? "原作" : e.audio ? "配音排练" : "排演稿") +
          " · " +
          time(duration(e)) +
          "</small></span></button>",
      )
      .join("") +
    '</nav><div class="rail-foot">' +
    icon("save") +
    "<span>" +
    esc(saveState) +
    '</span></div></aside><main id="main" class="workspace"><div class="stage-header"><h1>' +
    (READER ? "连台剧册" : "排演台") +
    '</h1><span class="heading-tag">' +
    icon("film") +
    "<small>" +
    ep.cues.length +
    " 镜 · " +
    time(duration(ep)) +
    '</small></span></div><div id="frame"><div class="screen" id="screen"><canvas id="canvas" width="1280" height="720" aria-label="皮影演出舞台"></canvas><div class="hero-title" id="hero"><small>' +
    esc(book.title) +
    "　/　第 " +
    String(index).padStart(2, "0") +
    " 折</small><h2>" +
    esc(ep.title) +
    "</h2>" +
    btn("begin", "play", "开演", "hero-play") +
    '</div></div><div class="stage-controls">' +
    btn("play", "play", "播放", "", true) +
    '<span class="clock" id="now"></span><input type="range" id="seek" aria-label="演出进度" min="0" max="' +
    duration(ep) +
    '" step=".05" value="0">' +
    btn("subs", "subs", "切换字幕", "", true) +
    btn("sound", muted ? "mute" : "sound", "切换静音", "", true) +
    btn("full", "full", "全屏舞台", "", true) +
    "</div></div>" +
    (READER
      ? '<div class="actions">' +
        btn("prev", "left", "上一折") +
        btn("next", "right", "下一折") +
        "</div>"
      : '<nav class="flow" aria-label="制作流程"><div class="step-list">' +
        STEPS.map(([ic, label], i) => btn("step" + i, ic, label, "step")).join(
          "",
        ) +
        '</div></nav><section class="shelf"><div class="heading-line"><h2>素材戏箱</h2>' +
        btn("asset", "plus", "制作素材") +
        '</div><div class="asset-grid">' +
        (cards || '<p class="empty">从一张角色图或布景开始。</p>') +
        "</div></section>") +
    '</main></div><output class="toast" id="toast" aria-live="polite"></output>';
  document.title = book.title + " · 影戏工坊";
  app.querySelectorAll<HTMLButtonElement>("[data-ep]").forEach(
    (b) =>
      (b.onclick = () => {
        select(book.episodes[Number(b.dataset.ep)].id);
        void refresh();
      }),
  );
  app.querySelectorAll<HTMLButtonElement>("[data-asset]").forEach(
    (b) =>
      (b.onclick = () => {
        pause();
        paint();
        ctx.showAsset(book.assets[Number(b.dataset.asset)]);
      }),
  );
  for (const [i] of STEPS.entries()) action("step" + i, () => step(i));
  action("new", () => {
    pause();
    scriptPanel(ctx, true);
  });
  action("asset", () => {
    pause();
    assetForm(ctx);
  });
  action("key", () => settings(ctx));
  action("library", () => (READER ? readerContents() : volumePanel()));
  action("export", volumeExport);
  action("printBook", () => {
    pause();
    printBook(book, FILM);
  });
  action("prev", () => jump(-1));
  action("next", () => jump(1));
  action("play", toggle);
  action("begin", toggle);
  action("subs", () => {
    caption = !caption;
    el('[data-act="subs"]').setAttribute("aria-pressed", String(caption));
    paint();
  });
  action("sound", () => {
    muted = !muted;
    if (audio) audio.muted = muted;
    el('[data-act="sound"]').innerHTML = icon(muted ? "mute" : "sound");
  });
  action("full", async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await el("#frame").requestFullscreen();
  });
  el('[data-act="subs"]').setAttribute("aria-pressed", String(caption));
  el("#now").textContent = time(position) + " / " + time(duration(ep));
  el<HTMLInputElement>("#seek").oninput = (e) => {
    poster = false;
    position = Number((e.target as HTMLInputElement).value);
    if (audio) audio.currentTime = position;
    start = performance.now() - position * 1000;
    paint();
  };
  const link = soundtrack(ep, FILM);
  if (link) {
    audio = new Audio(link);
    audio.preload = "auto";
    audio.muted = muted;
  }
  const fresh = new Scene(el<HTMLCanvasElement>("#canvas"), ep, book, FILM);
  await fresh.load();
  if (seq !== renderSeq) return;
  scene = fresh;
  paint();
}
/** 在剧册中翻到相邻折子。 */
async function jump(offset: number): Promise<void> {
  const i = book.episodes.indexOf(current()) + offset;
  if (i >= 0 && i < book.episodes.length) {
    select(book.episodes[i].id);
    await refresh();
  } else notify(offset < 0 ? "已是第一折" : "已是末折");
}
/** 阅读版以原目录顺序列出全部折子。 */
function readerContents(): void {
  const p = panel(
    book.title,
    "book",
    book.episodes.map((e, i) => btn("open" + i, "play", e.title)).join(""),
  );
  book.episodes.forEach((e, i) =>
    on(p, "open" + i, async () => {
      p.close();
      select(e.id);
      await refresh();
    }),
  );
}
/** 从戏箱选择一个原画或已拆素材。 */
function pickAsset(): void {
  const p = panel(
    "选择分层素材",
    "layers",
    '<div class="asset-grid">' +
      book.assets
        .map(
          (a, i) =>
            '<button data-act="a' +
            i +
            '" class="asset-card"><span class="asset-art ' +
            a.kind +
            '"><img src="' +
            esc(resolveImage(a.source, FILM)) +
            '" alt=""></span><span class="asset-caption"><b>' +
            esc(a.name) +
            "</b><small>" +
            esc(KINDS[a.kind]) +
            "</small></span></button>",
        )
        .join("") +
      '</div><div class="actions">' +
      btn("new", "image", "设计素材") +
      btn("next", "video", "前往成片", "primary") +
      "</div>",
    true,
  );
  book.assets.forEach((a, i) =>
    on(p, "a" + i, () => {
      p.close();
      ctx.showAsset(a);
    }),
  );
  on(p, "new", () => {
    p.close();
    assetForm(ctx);
  });
  on(p, "next", () => {
    p.close();
    finishPanel();
  });
}
/** 以本地自包含文件封装整册，密钥和编辑表单均不进入输出。 */
function editionFile(): Blob {
  const safe = (s: string): string => s.replace(/</g, "\\u003c");
  const doc =
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
    esc(book.title) +
    '</title><style id="skin">' +
    el("#skin").textContent +
    '</style></head><body><div id="app"></div><script type="application/json" id="film">' +
    safe(JSON.stringify(FILM)) +
    "</" +
    'script><script type="application/json" id="edition">' +
    safe(JSON.stringify(book)) +
    "</" +
    'script><script id="runtime">' +
    el("#runtime").textContent +
    "</" +
    "script></body></html>";
  return new Blob([doc], { type: "text/html;charset=utf-8" });
}
/** 导出交互图册，或把全册按当前目录连续录制成视频。 */
function volumeExport(): void {
  pause();
  paint();
  const p = panel(
    "整册导出",
    "edition",
    '<div class="export-cover"><span>' +
      icon("book") +
      "</span><div><h3>" +
      esc(book.title) +
      "</h3><small>" +
      book.episodes.length +
      " 折 · " +
      book.assets.length +
      ' 件素材</small></div></div><div class="actions">' +
      btn("press", "book", "图文台本") +
      btn("movie", "video", "全册视频") +
      btn("book", "download", "下载离线剧册", "primary") +
      "</div>",
  );
  on(p, "book", () => {
    download(editionFile(), book.title + "－剧册.html");
    p.close();
    notify("已导出，可离线播放或重新导入编辑");
  });
  on(p, "press", () => {
    p.close();
    printBook(book, FILM);
  });
  on(p, "movie", () => {
    p.close();
    renderPanel(book.episodes);
  });
}
/** 录制期间显示进度；关闭或取消会终止采集并释放媒体轨道。 */
function renderPanel(episodes: Episode[]): void {
  pause();
  const total = episodes.reduce((s, e) => s + duration(e), 0);
  const p = panel(
    "生成皮影戏视频",
    "video",
    '<label>视频格式<select id="movie-format"><option value="auto">自动选择</option><option value="mp4">MP4</option><option value="webm">WebM</option></select></label><p class="film-stat">' +
      icon("film") +
      "720p · 24 fps · " +
      time(total) +
      '</p><p class="hint">录制约需 ' +
      time(total) +
      "。请保持此页在前台。" +
      (episodes.some((e) => !soundtrack(e, FILM))
        ? "未配音的折子将保留台词字幕。"
        : "") +
      '</p><canvas id="record-preview" width="1280" height="720" hidden></canvas><progress max="1" value="0"></progress><div class="actions">' +
      btn("cancel", "close", "取消") +
      btn("start", "video", "开始生成", "primary job-button") +
      "</div>",
  );
  on(p, "cancel", () => p.close());
  on(p, "start", () =>
    p.job(async (signal) => {
      p.message("正在准备舞台…");
      const preview = el<HTMLCanvasElement>("#record-preview", p.root);
      preview.hidden = false;
      const result = await recordVideo(
        book,
        episodes,
        FILM,
        (t, d) => {
          el<HTMLProgressElement>("progress", p.root).value = t / d;
          p.message(time(t) + " / " + time(d));
        },
        signal,
        preview,
        el<HTMLSelectElement>("#movie-format", p.root).value as
          | "auto"
          | "mp4"
          | "webm",
      );
      download(
        result.blob,
        (episodes.length === 1 ? episodes[0].title : book.title) +
          "." +
          result.extension,
      );
      p.close();
      notify("影片已生成");
    }),
  );
}
/** 从制作的最后一步进行配音、试映和视频输出。 */
function finishPanel(): void {
  const ep = current(),
    p = panel(
      "成片",
      "video",
      '<div class="export-cover"><span>' +
        icon("theater") +
        "</span><div><h3>" +
        esc(ep.title) +
        "</h3><small>" +
        ep.cues.length +
        " 镜 · " +
        time(duration(ep)) +
        " · " +
        (soundtrack(ep, FILM) ? "已配音" : "字幕版") +
        '</small></div></div><div class="actions">' +
        btn("sound", "music", "配音") +
        btn("preview", "play", "试映") +
        btn("record", "video", "生成视频", "primary") +
        "</div>",
    );
  on(p, "sound", () => {
    p.close();
    audioPanel(ctx);
  });
  on(p, "preview", async () => {
    p.close();
    position = 0;
    if (audio) audio.currentTime = 0;
    await toggle();
  });
  on(p, "record", () => {
    p.close();
    renderPanel([ep]);
  });
}
/** 管理本机剧册、折序，以及从导出文件恢复编辑。 */
function volumePanel(): void {
  pause();
  const p = panel(
    "我的剧册",
    "library",
    '<label>册名<input id="book-title" value="' +
      esc(book.title) +
      '" maxlength="80"></label><div id="order">' +
      book.episodes
        .map(
          (e, i) =>
            '<div class="book-row"><span>' +
            String(i + 1).padStart(2, "0") +
            '</span><b class="row-name">' +
            esc(e.title) +
            "</b>" +
            btn("u" + i, "up", "上移", "", true) +
            btn("d" + i, "lower", "下移", "", true) +
            "</div>",
        )
        .join("") +
      '</div><details class="fold"><summary>切换剧册</summary><div class="panel-tools">' +
      library.map((b, i) => btn("load" + i, "book", b.title)).join("") +
      '</div></details><div class="actions"><label class="file-button">' +
      icon("upload") +
      '导入剧册<input id="import" type="file" accept=".html,.json"></label>' +
      btn("newbook", "plus", "新册") +
      btn("save", "save", "保存", "primary") +
      "</div>",
  );
  const rename = (): void => {
    const title = el<HTMLInputElement>("#book-title", p.root).value.trim();
    if (!title) throw Error("请填写册名。");
    book.title = title;
  };
  const reorder = async (i: number, j: number): Promise<void> => {
    if (j < 0 || j >= book.episodes.length) return;
    rename();
    [book.episodes[i], book.episodes[j]] = [book.episodes[j], book.episodes[i]];
    await changed();
    p.close();
    volumePanel();
  };
  book.episodes.forEach((_, i) => {
    on(p, "u" + i, () => reorder(i, i - 1));
    on(p, "d" + i, () => reorder(i, i + 1));
  });
  const swap = async (b: Book): Promise<void> => {
    p.close();
    pause();
    book = b;
    select(b.episodes[0].id);
    localStorage.setItem("shadow-active-book", book.id);
    if (!library.some((v) => v.id === b.id)) library.push(b);
    await changed();
  };
  library.forEach((b, i) => on(p, "load" + i, () => swap(b)));
  on(p, "save", async () => {
    rename();
    await changed();
    p.close();
  });
  on(p, "newbook", async () => {
    const e = episode("第一折");
    await swap({
      version: 1,
      id: uid(),
      title: "新影戏册",
      episodes: [e],
      assets: [],
    });
    scriptPanel(ctx);
  });
  el<HTMLInputElement>("#import", p.root).onchange = (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    void p.job(async () => {
      const raw = await f.text();
      const json = raw.trimStart().startsWith("{")
        ? raw
        : new DOMParser()
            .parseFromString(raw, "text/html")
            .getElementById("edition")?.textContent;
      if (!json) throw Error("请选择从工坊导出的完整剧册。");
      const copy: unknown = JSON.parse(json);
      if (!validBook(copy, FILM)) throw Error("文件中的剧册格式无效。");
      copy.id = uid();
      await swap(copy);
    });
  };
}
/** 从离线版或当前机器上的剧册启动。 */
async function boot(): Promise<void> {
  if (READER) {
    if (!validBook(EDITION, FILM)) throw Error("剧册数据无效。");
    book = EDITION;
  } else {
    try {
      library = (await books()).filter((b) => validBook(b, FILM));
    } catch {
      saveState = "本机存储不可用，请导出";
    }
    let last = "";
    try {
      last = localStorage.getItem("shadow-active-book") ?? "";
    } catch {
      /* 隐私浏览可继续使用内存。 */
    }
    book = library.find((b) => b.id === last) ?? library[0] ?? seed(FILM);
    if (!library.length) {
      library.push(book);
      try {
        await saveBook(book);
      } catch {
        saveState = "未存入本机，请导出";
      }
    }
  }
  activeId = book.episodes[0].id;
  await refresh();
  el(".workspace").classList.add("shell-enter");
}
window.studioReady = boot().catch((e) => {
  app.textContent = "影戏工坊未能打开：" + String(e?.message ?? e);
  throw e;
});
