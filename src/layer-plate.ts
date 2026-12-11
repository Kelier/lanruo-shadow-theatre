import { attachTiltLamp } from "./tilt-lamp";
import { resolveImage, type Asset, type Layer } from "./book";
import { btn, el, esc, icon } from "./ui";
import type { Film } from "./types";

type Mode = "parts" | "whole" | "puppet";
export interface PlateActions {
  turn: (asset: Asset, layer: number) => void;
  split?: (asset: Asset, layer?: Layer) => void;
}
interface Bounds {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** 求出部件集合的真实外框，空集合回到原图画幅。 */
function bounds(parts: Layer[], width: number, height: number): Bounds {
  if (!parts.length) return { x: 0, y: 0, w: width, h: height };
  const x = Math.min(...parts.map((p) => p.x)),
    y = Math.min(...parts.map((p) => p.y));
  return {
    x,
    y,
    w: Math.max(...parts.map((p) => p.x + p.w)) - x,
    h: Math.max(...parts.map((p) => p.y + p.h)) - y,
  };
}
/** 用坐标和缩放把同一张透明件在装配位置与图版格之间移动。 */
export function layerPlate(
  root: HTMLElement,
  asset: Asset,
  film: Film,
  actions: PlateActions,
  initialParent?: Layer,
): () => void {
  let parent: Layer | undefined = initialParent,
    selected = -1,
    mode: Mode = asset.layers.length ? "parts" : "whole";
  let openness = mode === "parts" ? 1 : 0,
    pose = 0,
    dragStart = 0,
    dragPose = 0,
    dragging = false;
  let parts: Layer[] = [],
    width = asset.width,
    height = asset.height;
  const hidden = new Set<number>();
  const source = (): string => resolveImage(parent?.url ?? asset.source, film);
  const label = (): string => parent?.name ?? asset.name;
  root.innerHTML = `<div class="plate-title"><div><small>${esc({ actor: "角色", scene: "布景", prop: "道具" }[asset.kind])}</small><h1>${esc(asset.name)}</h1></div><div class="plate-modes" aria-label="检视模式">${btn("whole", "image", "合影")}${btn("parts", "layers", "拆件")}${btn("puppet", "puppet", "试演")}</div></div>
  <div class="light-table"><figure class="source-sheet"><figcaption>原画</figcaption><img class="source-image" alt="${esc(asset.name)}原画"><div class="source-foot"><span class="imprint" aria-hidden="true">影</span><small class="dimensions"></small></div></figure>
  <section class="parts-sheet"><div class="board-heading"><strong id="plate-path"></strong><small id="part-count"></small></div><div class="part-board" tabindex="0" role="group" aria-label="部件图版，左右键调节拆合，试演时可拖动"></div><div class="board-caption"></div></section></div>
  <div class="plate-controls"><label class="spread-control">${icon("layers")}<span>拆合</span><input type="range" min="0" max="100" step="1" aria-label="拆件展开程度"></label><div class="part-actions"></div></div><div class="sequence-bar"><button data-walk aria-label="演示拆解"></button><output aria-live="polite"></output><button data-stop hidden aria-label="停止演示"></button></div>`;
  const board = el(".part-board", root),
    caption = el(".board-caption", root);
  const range = el<HTMLInputElement>(".spread-control input", root);
  const buttons = el(".part-actions", root);
  let stopTimer = 0,
    tourFrame = 0,
    beat = -1;
  const walk = el<HTMLButtonElement>("[data-walk]", root),
    stop = el<HTMLButtonElement>("[data-stop]", root);
  const status = el<HTMLElement>(".sequence-bar output", root);
  const reduced = (): boolean =>
    document.documentElement.dataset.motion === "off" ||
    matchMedia("(prefers-reduced-motion: reduce)").matches;
  /** 中止导览，保留眼前的部件位置。 */
  function endTour(): void {
    clearTimeout(stopTimer);
    cancelAnimationFrame(tourFrame);
    beat = -1;
    walk.innerHTML = icon("play") + "<span>演示拆解</span>";
    walk.ariaLabel = "演示拆解";
    stop.hidden = true;
    status.textContent = "";
    root.classList.remove("tour-active");
  }
  /** 一次只呈现一个拆件层级，关闭动态效果时由用户逐页推进。 */
  function nextBeat(): void {
    clearTimeout(stopTimer);
    beat++;
    const detail = asset.layers.find((p) => p.children?.length);
    if (beat === 0) {
      parent = undefined;
      rebuild();
      setMode("whole");
    } else if (beat === 1) setMode("parts");
    else if (beat === 2 && detail) {
      parent = detail;
      rebuild();
    } else if (beat === (detail ? 3 : 2)) {
      parent = undefined;
      rebuild();
      setMode("puppet");
      if (reduced()) {
        pose = 0.55;
        position();
      } else {
        const start = performance.now();
        const move = (time: number): void => {
          if (beat < 0) return;
          pose = Math.sin((time - start) / 350) * 0.62;
          position();
          if (time - start < 2150) tourFrame = requestAnimationFrame(move);
        };
        tourFrame = requestAnimationFrame(move);
      }
    } else {
      endTour();
      return;
    }
    root.classList.add("tour-active");
    stop.hidden = false;
    stop.innerHTML = icon("stop");
    walk.innerHTML = icon("right") + "<span>下一步</span>";
    walk.ariaLabel = "下一步";
    status.textContent =
      beat === 0
        ? "原画合影"
        : beat === 1
          ? "按叠放顺序拆件"
          : parent
            ? parent.name + " · 局部细拆"
            : "重组试演";
    if (!reduced())
      stopTimer = window.setTimeout(nextBeat, beat === 0 ? 1500 : 2300);
  }
  endTour();
  walk.disabled = !asset.layers.length;
  walk.onclick = nextBeat;
  stop.onclick = endTour;
  const cancelManual = (event: Event): void => {
    if (beat >= 0 && !(event.target as Element).closest(".sequence-bar"))
      endTour();
  };
  root.addEventListener("pointerdown", cancelManual, true);
  root.addEventListener("keydown", cancelManual, true);
  const systemMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const stopMotion = (): void => {
    if (reduced() && beat >= 0) endTour();
  };
  document.addEventListener("theatre-atmosphere", stopMotion);
  systemMotion.addEventListener("change", stopMotion);
  const img = el<HTMLImageElement>(".source-image", root);
  /** 仅更新当前姿态与部件位置，素材节点一直复用。 */
  function position(): void {
    const w = board.clientWidth,
      h = board.clientHeight;
    if (!w || !h) return;
    const count = parts.length,
      cols = count < 3 ? Math.max(1, count) : count <= 6 ? 3 : w < 330 ? 3 : 4;
    const rows = Math.max(1, Math.ceil(count / cols));
    const cw = w / cols,
      ch = h / rows;
    const visibleParts = parts.filter((p) => !p.base);
    const box = bounds(
      asset.kind === "scene" ? parts : visibleParts,
      width,
      height,
    );
    const scale = Math.min((w - 30) / box.w, (h - 18) / box.h);
    const bx = (w - box.w * scale) / 2 - box.x * scale,
      by = (h - box.h * scale) / 2 - box.y * scale;
    board.dataset.mode = mode;
    board.style.setProperty("--grid-opacity", String(openness));
    parts.forEach((p, i) => {
      const col = i % cols,
        row = Math.floor(i / cols);
      const cs = Math.min((cw - 26) / p.w, Math.max(16, ch - 42) / p.h);
      let x = bx + p.x * scale,
        y = by + p.y * scale;
      const tx = col * cw + (cw - p.w * cs) / 2,
        ty = row * ch + Math.max(4, (ch - 28 - p.h * cs) / 2);
      const k = openness,
        s = scale + (cs - scale) * k;
      const art = el<HTMLElement>('[data-piece="' + i + '"]', board);
      const hand =
        p.motion === "arm" || (!p.motion && /臂|手|袖|灯/.test(p.name));
      const head =
        p.motion === "head" || (!p.motion && /头|脸|帽|发/.test(p.name));
      const rig = mode === "puppet" && !p.base;
      let angle = rig ? pose * (hand ? 37 : head ? 14 : 0) : 0;
      if (mode === "puppet" && asset.kind === "scene") {
        x += pose * (i - (parts.length - 1) / 2) * 18;
        angle = 0;
      }
      // 灯柄与宁采臣的手共享挂点；手臂被竹签抬起时，灯笼仍向下悬垂。
      const arm = parts.find((l) => l.url === "@nArm");
      if (rig && p.url === "@lamp" && arm) {
        const ax = arm.x + arm.w * (arm.pivotX ?? 7 / 287),
          ay = arm.y + arm.h * (arm.pivotY ?? 14 / 155);
        const theta = (pose * 37 * Math.PI) / 180,
          gx = 831 - ax,
          gy = 350 - ay;
        x += (Math.cos(theta) * gx - Math.sin(theta) * gy - gx) * scale;
        y += (Math.sin(theta) * gx + Math.cos(theta) * gy - gy) * scale;
        angle = 0;
      }
      const px =
          p.w *
          (p.pivotX ??
            (p.url === "@nArm"
              ? 7 / 287
              : p.url === "@qArm"
                ? 327 / 290
                : 0.48)),
        py =
          p.h *
          (p.pivotY ??
            (p.url === "@nArm"
              ? 14 / 155
              : p.url === "@qArm"
                ? 14 / 196
                : head
                  ? 0.84
                  : 0.23));
      art.style.transform = `translate(${x + (tx - x) * k}px,${y + (ty - y) * k}px) scale(${s}) translate(${px}px,${py}px) rotate(${angle}deg) translate(${-px}px,${-py}px)`;
      art.style.opacity = hidden.has(i)
        ? "0"
        : p.base && asset.kind !== "scene"
          ? String(k)
          : "1";
      const tile = el<HTMLElement>('[data-tile="' + i + '"]', board);
      tile.style.setProperty("--cell", String(i + 1));
      Object.assign(tile.style, {
        left: col * cw + "px",
        top: row * ch + "px",
        width: cw + "px",
        height: ch + "px",
        opacity: String(k),
      });
      tile.tabIndex = k >= 0.5 ? 0 : -1;
      tile.style.pointerEvents = k >= 0.5 ? "auto" : "none";
      tile.setAttribute("aria-pressed", String(i === selected));
      tile.classList.toggle("muted-layer", hidden.has(i));
      const rod = art.querySelector<HTMLElement>(".bamboo");
      if (rod) rod.hidden = !rig;
    });
  }
  /** 选择整图、平铺拆件或可拨动的皮影。 */
  function setMode(value: Mode): void {
    mode = value;
    openness = value === "parts" ? 1 : 0;
    range.value = String(openness * 100);
    updateTools();
    position();
  }
  /** 同步有歧义操作的短标签、选中状态与逐级返回。 */
  function updateTools(): void {
    for (const b of root.querySelectorAll<HTMLButtonElement>(
      ".plate-modes button",
    )) {
      b.setAttribute("aria-pressed", String(b.dataset.act === mode));
      b.disabled = !asset.layers.length && b.dataset.act !== "whole";
    }
    const p = parts[selected];
    caption.innerHTML =
      mode === "puppet"
        ? `<span>${icon("puppet")} ${asset.kind === "scene" ? "拖动看景深" : "拖动竹签"}</span><label>动作<input type="range" aria-label="试演关节角度" min="-100" max="100" value="${Math.round(pose * 100)}"></label>`
        : `<span>${icon(mode === "parts" ? "layers" : "image")} ${mode === "parts" ? "后景至前景" : "原位合影"}</span><small>${p ? esc(p.name) : ""}</small>`;
    const angle = caption.querySelector<HTMLInputElement>("input");
    if (angle)
      angle.oninput = () => {
        pose = Number(angle.value) / 100;
        position();
      };
    buttons.innerHTML =
      (p
        ? btn(
            "visible",
            hidden.has(selected) ? "eyeoff" : "eye",
            hidden.has(selected) ? "显示部件" : "隐藏部件",
            "",
            true,
          )
        : "") +
      btn("orbit", "orbit", p ? "环绕" + p.name : "环绕预览") +
      (p && !p.base && !parent && (p.children?.length || actions.split)
        ? btn(
            "detail",
            p.children?.length ? "layers" : "needle",
            p.children?.length ? "展开子件" : "细拆部件",
            "accent",
          )
        : "") +
      (!parent && !p && actions.split
        ? btn("split", "magic", "Nano3 拆层", "accent")
        : "");
    el("#plate-path", root).innerHTML = parent
      ? btn("back", "left", asset.name) + " / " + esc(parent.name)
      : "部件图版";
    el("#part-count", root).textContent = asset.layers.length
      ? parts.length + " 层"
      : "待拆层";
    range.disabled = !asset.layers.length;
    root.querySelectorAll<HTMLButtonElement>(".part-actions button").forEach(
      (b) =>
        (b.onclick = () => {
          const id = b.dataset.act;
          if (id === "visible") {
            if (hidden.has(selected)) hidden.delete(selected);
            else hidden.add(selected);
            position();
            updateTools();
          }
          if (id === "split") actions.split?.(asset);
          if (id === "detail" && p) {
            if (p.children?.length) {
              parent = p;
              rebuild();
            } else actions.split?.(asset, p);
          }
          if (id === "orbit") {
            const target = parent
              ? {
                  ...asset,
                  name: parent.name,
                  width,
                  height,
                  source: parent.url,
                  layers: parts,
                }
              : asset;
            actions.turn(target, selected);
          }
        }),
    );
    const back = root.querySelector<HTMLButtonElement>('[data-act="back"]');
    if (back)
      back.onclick = () => {
        parent = undefined;
        rebuild();
      };
  }
  /** 更换拆解层级，重置局部显隐与选择。 */
  function rebuild(): void {
    width = parent?.w ?? asset.width;
    height = parent?.h ?? asset.height;
    parts = parent?.children ?? asset.layers;
    if (!parts.length)
      parts = [
        {
          name: asset.name,
          url: asset.source,
          w: width,
          h: height,
          x: 0,
          y: 0,
          base: false,
        },
      ];
    img.dataset.crop = parent ? "part" : asset.kind;
    img.style.objectPosition =
      !parent && asset.kind === "actor"
        ? asset.facing === "left"
          ? "46% center"
          : "61% center"
        : "center";
    img.src = source();
    img.alt = label() + "原画";
    el(".dimensions", root).textContent =
      Math.round(width) + " × " + Math.round(height);
    selected = -1;
    pose = 0;
    hidden.clear();
    board.innerHTML =
      parts
        .map(
          (p, i) =>
            `<div class="cut-piece" data-piece="${i}" style="width:${p.w}px;height:${p.h}px"><img alt="" draggable="false" src="${esc(resolveImage(p.url, film))}">${!p.base && /头|手|臂|袖|发髻/.test(p.name) ? '<i class="bamboo" hidden></i>' : ""}</div>`,
        )
        .join("") +
      parts
        .map(
          (p, i) =>
            `<button class="part-tile" data-tile="${i}" aria-label="选择${esc(p.name)}"><span class="layer-index">${String(i + 1).padStart(2, "0")}</span><span class="tile-name">${esc(p.name)} ${p.children?.length ? icon("layers") : ""}</span></button>`,
        )
        .join("");
    setMode(asset.layers.length ? "parts" : "whole");
  }
  root
    .querySelectorAll<HTMLButtonElement>(".plate-modes button")
    .forEach((b) => (b.onclick = () => setMode(b.dataset.act as Mode)));
  board.onclick = (e) => {
    const t = (e.target as Element).closest<HTMLElement>("[data-tile]");
    if (t) {
      const i = Number(t.dataset.tile);
      selected = i === selected ? -1 : i;
      position();
      updateTools();
    }
  };
  range.oninput = () => {
    openness = Number(range.value) / 100;
    mode = openness ? "parts" : "whole";
    updateTools();
    position();
  };
  board.onkeydown = (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const d = e.key === "ArrowLeft" ? -0.1 : 0.1;
    if (mode === "puppet") {
      pose = Math.max(-1, Math.min(1, pose + d));
      updateTools();
      position();
    } else if (asset.layers.length) {
      range.value = String(
        Math.round(Math.max(0, Math.min(1, openness + d)) * 100),
      );
      range.dispatchEvent(new Event("input"));
    }
  };
  board.onpointerdown = (e) => {
    if (mode !== "puppet") return;
    dragging = true;
    dragStart = e.clientX;
    dragPose = pose;
    board.setPointerCapture(e.pointerId);
  };
  board.onpointermove = (e) => {
    if (!dragging) return;
    pose = Math.max(
      -1,
      Math.min(1, dragPose + ((e.clientX - dragStart) * 3) / board.clientWidth),
    );
    const angle = caption.querySelector<HTMLInputElement>("input");
    if (angle) angle.value = String(pose * 100);
    position();
  };
  board.onlostpointercapture = () => {
    dragging = false;
  };
  const releaseLamp = attachTiltLamp(el(".source-sheet", root));
  const resize = new ResizeObserver(position);
  resize.observe(board);
  rebuild();
  return () => {
    clearTimeout(stopTimer);
    cancelAnimationFrame(tourFrame);
    releaseLamp();
    resize.disconnect();
    root.removeEventListener("pointerdown", cancelManual, true);
    root.removeEventListener("keydown", cancelManual, true);
    systemMotion.removeEventListener("change", stopMotion);
    document.removeEventListener("theatre-atmosphere", stopMotion);
  };
}
