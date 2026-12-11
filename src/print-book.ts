import { ACTIONS, SHOTS, duration, type Book, type Episode } from "./book";
import { Scene } from "./media";
import type { Film } from "./types";
import { btn, el, esc, on, panel, time } from "./ui";
const PRINT_STYLE = `
@page{size:A4;margin:16mm}*{box-sizing:border-box}html{background:#efe9d9;color:#302c22;font:14px/1.5 "Songti SC","STSong","Microsoft YaHei",serif}body{margin:0}.leaf{max-width:780px;background:#fffaf0;margin:14px auto;padding:30px;break-after:page}.leaf:last-child{break-after:auto}.leaf>header{display:flex;gap:8px;align-items:baseline;justify-content:space-between;border-bottom:2px solid #874333;margin:0 0 15px;padding-bottom:8px}h1,h2,p{margin:0}h1{font-size:42px}h2{font-size:26px}small{color:#615c4b}.cover{border:1px solid #b2a17a;padding:24px}.cover img{display:block;width:100%;margin:15px 0}.toc{display:flex;justify-content:space-between;padding:9px 0;border-bottom:1px solid #cfc1a5}.frames{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px 15px}article{break-inside:avoid}article img{width:100%;display:block}article small{display:block;margin:5px 0;color:#82513b}article p{overflow-wrap:anywhere}footer{margin-top:22px;border-top:1px solid #cfc1a5;padding-top:8px;color:#7c735d;text-align:right}@media print{html,.leaf{background:white}.leaf{max-width:none;margin:0;padding:0}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}@media(max-width:520px){.leaf{padding:13px}.cover{padding:12px}h1{font-size:27px}.frames{gap:12px 8px}h2{font-size:19px}}`;
/** 原作的对白时码和可编辑剧本的均由各自实际播放时钟决定。 */
function timestamps(ep: Episode, film: Film): number[] {
  if (ep.original) return film.beats.map((b) => (b.start + b.end) / 2);
  let t = 0;
  return ep.cues.map((c) => {
    const middle = t + c.seconds / 2;
    t += c.seconds;
    return middle;
  });
}
/** 把整册各镜的真实舞台画面排成可预览、可打印的 A4 分镜册。 */
export function printBook(book: Book, film: Film): void {
  const p = panel(
    "图文台本",
    "book",
    '<iframe id="press-preview" title="整册分镜图文预览"></iframe><div class="actions">' +
      btn("print", "download", "打印 / 存为 PDF", "primary") +
      "</div>",
    true,
  );
  const frame = el<HTMLIFrameElement>("#press-preview", p.root),
    button = el<HTMLButtonElement>('[data-act="print"]', p.root);
  button.disabled = true;
  on(p, "print", () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
  });
  void p.job(async (signal) => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 360;
    let cover = "",
      page = 1;
    const pages: string[] = [];
    for (const [index, ep] of book.episodes.entries()) {
      p.message("正在排印第 " + (index + 1) + " 折…");
      const renderer = new Scene(canvas, ep, book, film);
      await renderer.load();
      signal.throwIfAborted();
      const times = timestamps(ep, film);
      if (!cover) {
        renderer.draw(ep.original ? 39.88 : (times[0] ?? 0), false);
        cover = canvas.toDataURL("image/jpeg", 0.86);
      }
      const cards: string[] = [];
      for (const [i, c] of ep.cues.entries()) {
        renderer.draw(times[i], false);
        cards.push(
          '<article><img alt="分镜画面" src="' +
            canvas.toDataURL("image/jpeg", 0.79) +
            '"><small>' +
            String(i + 1).padStart(2, "0") +
            "　" +
            esc(SHOTS[c.shot]) +
            " · " +
            esc(ACTIONS[c.action]) +
            "</small><p><strong>" +
            esc(c.who) +
            "</strong>　" +
            esc(c.line) +
            "</p></article>",
        );
      }
      for (let at = 0; at < Math.max(1, cards.length); at += 4) {
        pages.push(
          '<section class="leaf"><header><h2>' +
            esc(ep.title) +
            "</h2><small>第 " +
            (index + 1) +
            " 折　" +
            time(duration(ep)) +
            '</small></header><div class="frames">' +
            cards.slice(at, at + 4).join("") +
            "</div><footer>" +
            esc(book.title) +
            "　/　" +
            String(++page).padStart(2, "0") +
            "</footer></section>",
        );
      }
    }
    const toc = book.episodes
      .map(
        (e, i) =>
          '<div class="toc"><b>' +
          String(i + 1).padStart(2, "0") +
          "　" +
          esc(e.title) +
          "</b><small>" +
          e.cues.length +
          " 镜 · " +
          time(duration(e)) +
          "</small></div>",
      )
      .join("");
    frame.onload = async () => {
      const doc = frame.contentDocument;
      if (!doc) return;
      await Promise.all(
        [...doc.images].map((im) => im.decode().catch(() => {})),
      );
      if (!signal.aborted) {
        button.disabled = false;
        p.message("");
      }
    };
    frame.srcdoc =
      '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>' +
      esc(book.title) +
      "</title><style>" +
      PRINT_STYLE +
      '</style></head><body><section class="leaf"><div class="cover"><small>皮影戏 · 分镜台本</small><h1>' +
      esc(book.title) +
      '</h1><img alt="剧册封面" src="' +
      cover +
      '">' +
      toc +
      "</div></section>" +
      pages.join("") +
      "</body></html>";
  });
}
