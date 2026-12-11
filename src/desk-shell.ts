import { type Book, type Asset, resolveImage, KINDS } from "./book";
import { btn, esc, icon } from "./ui";
import type { Film } from "./types";
/** 用有断口的菱花纹作工坊印记。 */
export const SEAL =
  '<svg viewBox="0 0 38 40" width="34" height="36" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 4h32v32H3zM6 8h9l4 5 4-5h9M7 12l12 16 12-16M6 19l13 13 13-13M13 6l6 6 6-6M7 30h5m14 0h5"/><path d="M8 14l11 6 11-6M10 24l9-3 9 3"/></svg>';
/** 生成影戏工作台的可访问主导航。 */
export function masthead(book: Book, reader: boolean, keyed: boolean): string {
  return `<header class="topbar"><div class="brand"><span class="press-mark">${SEAL}</span><strong>影戏工坊</strong></div><nav class="house-nav" aria-label="幕布导航">${btn("bench", "layers", "分层台")}${btn("stage", "theater", "影戏台")}${btn("history", "regions", "源流考")}${btn("craft", "craft", "造物志")}${btn("roles", "cast", "角色谱")}</nav><div class="top-actions">${btn("theme", "sun", "切换明暗幕", "", true)}${btn("ambient", "motion", "背景动效", "", true)}${reader ? btn("printBook", "book", "图文台本") : btn("key", "key", "Gemini 密钥", "key-button " + (keyed ? "key-on" : ""), true) + btn("export", "download", "导出剧册", "primary")}</div></header>${reader ? "" : `<div class="desk-context"><button data-act="deskBook">${icon("book")}<span>${esc(book.title)}</span>${icon("down")}</button><span class="context-rule"></span></div>`}`;
}
/** 将真实的原画和部件数呈现为可切换的素材戏箱。 */
export function benchMarkup(
  book: Book,
  film: Film,
  current: Asset | undefined,
  reader = false,
): string {
  return `<section id="bench-view" aria-label="资产分层工作台"><aside class="asset-drawer"><div class="drawer-heading"><h2>素材戏箱</h2>${reader ? "" : btn("benchAdd", "plus", "制作素材", "", true)}</div><div class="drawer-list">${book.assets.map((a, i) => `<button class="asset-tab" data-bench-asset="${i}" aria-pressed="${a.id === current?.id}"><span class="drawer-thumb ${a.kind}"><img alt="" src="${esc(resolveImage(a.source, film))}"></span><span><b>${esc(a.name)}</b><small>${KINDS[a.kind]} · ${a.layers.length ? a.layers.length + " 层" : "原画"}</small></span></button>`).join("")}</div></aside><main class="bench-main" id="bench-main"><div id="layer-desk">${current ? "" : '<div class="empty"><h2>戏箱待开</h2>' + (reader ? "" : btn("emptyAdd", "image", "导入第一张原画")) + "</div>"}</div><nav ${reader ? "hidden" : ""} class="maker-strip" aria-label="制作流程">${[
    ["script", "剧本"],
    ["cast", "角色"],
    ["shots", "分镜"],
    ["layers", "分层"],
    ["video", "成片"],
  ]
    .map(([ic, name], i) => btn("make" + i, ic, name))
    .join('<i aria-hidden="true"></i>')}</nav></main></section>`;
}
