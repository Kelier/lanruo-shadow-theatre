import {
  ACTIONS,
  SHOTS,
  KINDS,
  episode,
  parseScript,
  roles,
  uid,
  resolveImage,
  type Cue,
  type Kind,
  type Layer,
  type Asset,
  type Episode,
} from "./book";
import {
  credentials,
  models,
  directorModel,
  DEFAULT_TEXT,
  direct,
  splitImage,
  drawAsset,
} from "./gemini";
import { alignLayers, decode, normalizeImage, Scene } from "./media";
import { Turntable } from "./orbit";
import {
  btn,
  el,
  esc,
  icon,
  on,
  options,
  panel,
  type Panel,
  type Workspace,
} from "./ui";
import { voiceTrack } from "./voice";
export interface Desk extends Workspace {
  edit: () => Episode;
  select: (id: string) => void;
}
const LAYER_NAMES: Record<Kind, string[]> = {
  actor: ["补全的空白底纸", "衣身与双腿", "头部与发饰", "前臂与手"],
  scene: ["天空与远景", "建筑或主景", "前景遮挡"],
  prop: ["补全的背景", "道具主体", "可动装饰"],
};
/** 在收费生成操作附近设置本次密钥，用户可以保留正在编辑的草稿。 */
function inlineKey(p: Panel): void {
  const box = document.createElement("details");
  box.className = "inline-key";
  box.innerHTML =
    "<summary>" +
    icon("key") +
    ' Gemini Key</summary><div class="inline"><input type="password" autocomplete="off" aria-label="本次 Gemini Key" placeholder="只在本页使用">' +
    btn("session-key", "check", "应用密钥") +
    "</div>";
  p.body.prepend(box);
  on(p, "session-key", () => {
    const field = el<HTMLInputElement>("input", box);
    if (!field.value.trim()) throw Error("请输入 Gemini Key。");
    credentials(field.value);
    field.value = "";
    box.open = false;
    p.message("本次会话密钥已更新。");
  });
}
/** 在当前标签页更换、校验或清除动态密钥。 */
export function settings(ctx: Desk): void {
  const p = panel(
    "工作坊设置",
    "key",
    '<label>Gemini API Key<input id="api-key" type="password" autocomplete="off" placeholder="' +
      (credentials() ? "已设置，可输入新 Key" : "输入 Google AI Studio Key") +
      '"></label><p class="hint">密钥只在当前页面内存中使用，刷新后重新输入。</p><label>编排模型<input id="director-model" list="model-list" value="' +
      esc(directorModel()) +
      '"><datalist id="model-list"></datalist></label><div class="actions">' +
      btn("clear", "trash", "清除") +
      btn("connect", "key", "测试连接", "job-button") +
      btn("keep", "check", "应用", "primary job-button") +
      "</div>",
  );
  const apply = (): void => {
    const k = el<HTMLInputElement>("#api-key", p.root).value.trim(),
      m = el<HTMLInputElement>("#director-model", p.root).value.trim();
    if (!k && !credentials()) throw Error("请输入 Gemini Key。");
    credentials(k || undefined, m || DEFAULT_TEXT);
    el<HTMLInputElement>("#api-key", p.root).value = "";
  };
  on(p, "keep", () => {
    apply();
    p.close();
    ctx.notify("已应用本次会话密钥");
    void ctx.refresh();
  });
  on(p, "clear", () => {
    credentials("");
    p.close();
    ctx.notify("已清除密钥");
    void ctx.refresh();
  });
  on(p, "connect", () =>
    p.job(async () => {
      apply();
      p.message("正在查询可用模型…");
      const names = await models();
      el("#model-list", p.root).innerHTML = names
        .map((n) => '<option value="' + esc(n) + '"></option>')
        .join("");
      const input = el<HTMLInputElement>("#director-model", p.root);
      if (!names.includes(input.value))
        input.value =
          names.find((n) => /flash/.test(n) && !n.includes("preview")) ??
          names[0] ??
          input.value;
      credentials(undefined, input.value);
      p.message("已连接，可从列表选择编排模型。");
    }),
  );
}
/** 保留起草、导入、手工编辑三条剧本入口。 */
export function scriptPanel(ctx: Desk, newFold = false): void {
  const ep = newFold ? episode("新折子") : ctx.ep;
  const p = panel(
    newFold ? "新建一折" : "剧本",
    "script",
    '<label>折名<input id="ep-title" maxlength="50" value="' +
      esc(ep.title) +
      '"></label><div class="field-head"><label for="script-input">剧本</label><label class="file-button">' +
      icon("upload") +
      '导入 TXT<input id="script-file" type="file" accept=".txt,text/plain"></label></div><textarea id="script-input" rows="8" placeholder="人物：台词">' +
      esc(ep.script) +
      '</textarea><details class="fold"><summary>' +
      icon("magic") +
      '按题材起草</summary><div class="inline"><input id="premise" placeholder="例如：纸桥渡月，河畔以灯换桥">' +
      btn("write", "magic", "起草", "job-button") +
      '</div></details><div class="actions">' +
      btn("save", "cast", "保存并选角", "primary job-button") +
      "</div>",
  );
  inlineKey(p);
  let generated: Cue[] | undefined,
    generatedText = "";
  el<HTMLInputElement>("#script-file", p.root).onchange = async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (file) {
      if (file.size > 512000) {
        p.message("剧本文件限 500 KB。");
        return;
      }
      el<HTMLTextAreaElement>("#script-input", p.root).value =
        await file.text();
    }
  };
  on(p, "write", () =>
    p.job(async (signal) => {
      const input = el<HTMLInputElement>("#premise", p.root).value.trim();
      if (!input) throw Error("先写一句题材或故事。");
      p.message("Gemini 正在起草…");
      const draft = await direct(input, true, signal);
      if (signal.aborted) return;
      generated = draft.cues;
      generatedText = generated.map((c) => c.who + "：" + c.line).join("\n");
      el<HTMLTextAreaElement>("#script-input", p.root).value = generatedText;
      el<HTMLInputElement>("#ep-title", p.root).value = draft.title;
      p.message("剧本已起草，可以继续修改。");
    }),
  );
  on(p, "save", async () => {
    const script = el<HTMLTextAreaElement>(
        "#script-input",
        p.root,
      ).value.trim(),
      title = el<HTMLInputElement>("#ep-title", p.root).value.trim();
    if (!script || !title) throw Error("请填写折名和剧本。");
    if (newFold || ep.script !== script || title !== ep.title) {
      const target = newFold ? ep : ctx.edit();
      target.title = title;
      if (script !== ep.script || newFold) {
        target.cues =
          generated && script === generatedText
            ? generated
            : parseScript(script);
        target.script = script;
        target.audio = "";
      }
      if (newFold) {
        ctx.book.episodes.push(target);
        ctx.select(target.id);
      }
      await ctx.changed();
    }
    p.close();
    ctx.next(1);
  });
}
/** 绑定表演者、舞台布景和道具。 */
export function castPanel(ctx: Desk): void {
  const ep = ctx.ep,
    people = roles(ep),
    assets = ctx.book.assets;
  const p = panel(
    "角色与布景",
    "cast",
    '<div class="form-sequence">' +
      people
        .map(
          (name, i) =>
            "<label>" +
            esc(name) +
            '<select class="cast-slot" data-index="' +
            i +
            '">' +
            options(
              assets.filter((a) => a.kind === "actor"),
              ep.cast[name] ?? "",
              "暂未选角",
            ) +
            "</select></label>",
        )
        .join("") +
      '<label>本折布景<select id="scene-slot">' +
      options(
        assets.filter((a) => a.kind === "scene"),
        ep.scene,
        "素纸灯幕",
      ) +
      "</select></label><fieldset><legend>道具</legend>" +
      assets
        .filter((a) => a.kind === "prop")
        .map(
          (a) =>
            '<label class="check"><input class="prop-slot" type="checkbox" value="' +
            esc(a.id) +
            '" ' +
            (ep.props.includes(a.id) ? "checked" : "") +
            ">" +
            esc(a.name) +
            "</label>",
        )
        .join("") +
      '</fieldset></div><div class="actions">' +
      btn("make", "image", "设计素材") +
      btn("save", "shots", "保存并分镜", "primary") +
      "</div>",
  );
  const store = async (): Promise<void> => {
    const cast: Record<string, string> = Object.create(null);
    p.root.querySelectorAll<HTMLSelectElement>(".cast-slot").forEach((s, i) => {
      if (s.value) cast[people[i]] = s.value;
    });
    const scene = el<HTMLSelectElement>("#scene-slot", p.root).value,
      props = [
        ...p.root.querySelectorAll<HTMLInputElement>(".prop-slot:checked"),
      ].map((i) => i.value);
    if (
      JSON.stringify(cast) !== JSON.stringify(ep.cast) ||
      scene !== ep.scene ||
      JSON.stringify(props) !== JSON.stringify(ep.props)
    ) {
      const target = ctx.edit();
      target.cast = cast;
      target.scene = scene;
      target.props = props;
      await ctx.changed();
    }
  };
  on(p, "make", async () => {
    await store();
    p.close();
    assetForm(ctx, undefined, () => castPanel(ctx));
  });
  on(p, "save", async () => {
    await store();
    p.close();
    ctx.next(2);
  });
}
/** 手工逐镜编辑，或用 Gemini 生成可继续改动的导演草案。 */
export function shotPanel(ctx: Desk): void {
  let cues = structuredClone(ctx.ep.cues);
  const p = panel(
    "分镜台本",
    "shots",
    '<div class="panel-tools">' +
      btn("direct", "magic", "Gemini 编排", "job-button") +
      btn("add", "plus", "加一镜", "job-button") +
      '</div><div id="shot-list"></div><div class="actions">' +
      btn("save", "layers", "保存并拆层", "primary job-button") +
      "</div>",
    true,
  );
  inlineKey(p);
  const choice = (map: Record<string, string>, value: string): string =>
    Object.entries(map)
      .map(
        ([k, v]) =>
          '<option value="' +
          k +
          '" ' +
          (k === value ? "selected" : "") +
          ">" +
          v +
          "</option>",
      )
      .join("");
  let sceneVersion = 0;
  const drawThumbnails = async (): Promise<void> => {
    const version = ++sceneVersion;
    const sketch: Episode = { ...ctx.ep, original: false, cues };
    const canvas = document.createElement("canvas");
    canvas.width = 240;
    canvas.height = 135;
    const renderer = new Scene(canvas, sketch, ctx.book, ctx.film);
    await renderer.load();
    if (!p.root.open || version !== sceneVersion) return;
    let start = 0;
    for (const [i, c] of cues.entries()) {
      renderer.draw(start + c.seconds * 0.5, false);
      const img = p.root.querySelector<HTMLImageElement>(
        '[data-thumb="' + i + '"]',
      );
      if (img) img.src = canvas.toDataURL("image/jpeg", 0.72);
      start += c.seconds;
    }
  };
  const render = (): void => {
    el("#shot-list", p.root).innerHTML = cues
      .map(
        (c, i) =>
          '<div class="shot-row" data-shot="' +
          i +
          '"><span class="shot-no">' +
          String(i + 1).padStart(2, "0") +
          '<img data-thumb="' +
          i +
          '" alt="分镜构图"></span><div class="shot-body"><div class="shot-top"><input aria-label="说话人" data-k="who" value="' +
          esc(c.who) +
          '"><select aria-label="镜别" data-k="shot">' +
          choice(SHOTS, c.shot) +
          '</select><select aria-label="动作" data-k="action">' +
          choice(ACTIONS, c.action) +
          '</select><label class="seconds"><input aria-label="镜头秒数" data-k="seconds" type="number" step=".1" min=".3" max="600" value="' +
          c.seconds +
          '">秒</label></div><textarea aria-label="台词" data-k="line" rows="1">' +
          esc(c.line) +
          '</textarea><details class="blocking"><summary>调度</summary><div class="panel-tools"><select data-k="sceneId" aria-label="本镜布景">' +
          options(
            ctx.book.assets.filter((a) => a.kind === "scene"),
            c.sceneId ?? "",
            "沿用本折布景",
          ) +
          '</select><select data-k="placement" aria-label="说话人站位">' +
          options(
            [
              { id: "left", name: "台左" },
              { id: "center", name: "台中" },
              { id: "right", name: "台右" },
            ],
            c.placement ?? "",
            "默认走位",
          ) +
          '</select><button type="button" data-back="' +
          i +
          '" aria-label="前移一镜">' +
          icon("up") +
          '</button></div></details></div><button class="icon-only" data-cut="' +
          i +
          '" aria-label="移除本镜">' +
          icon("trash") +
          "</button></div>",
      )
      .join("");
    void drawThumbnails().catch(() => p.message("分镜预览暂不可用。"));
  };
  const read = (): Cue[] =>
    [...p.root.querySelectorAll<HTMLElement>("[data-shot]")].map((row) => {
      const get = (k: string): string =>
        el<HTMLInputElement>('[data-k="' + k + '"]', row).value.trim();
      const seconds = Number(get("seconds"));
      if (
        !get("who") ||
        !get("line") ||
        !Number.isFinite(seconds) ||
        seconds < 0.3 ||
        seconds > 600
      )
        throw Error("请补全每镜的人物、台词和时长。");
      return {
        who: get("who"),
        line: get("line"),
        shot: get("shot") as Cue["shot"],
        action: get("action") as Cue["action"],
        seconds,
        ...(get("sceneId") ? { sceneId: get("sceneId") } : {}),
        ...(get("placement")
          ? { placement: get("placement") as Cue["placement"] }
          : {}),
      };
    });
  render();
  el("#shot-list", p.root).onchange = () => {
    try {
      cues = read();
      void drawThumbnails();
    } catch (e) {
      p.message(String(e));
    }
  };
  el("#shot-list", p.root).onclick = (e) => {
    const move = (e.target as Element).closest<HTMLElement>("[data-back]");
    if (move) {
      const i = Number(move.dataset.back);
      if (i > 0) {
        try {
          cues = read();
          [cues[i], cues[i - 1]] = [cues[i - 1], cues[i]];
          render();
        } catch (err) {
          p.message(String(err));
        }
      }
      return;
    }
    const b = (e.target as Element).closest<HTMLElement>("[data-cut]");
    if (b) {
      try {
        cues = read();
        cues.splice(Number(b.dataset.cut), 1);
        render();
      } catch (err) {
        p.message(String(err));
      }
    }
  };
  on(p, "add", () => {
    cues = read();
    cues.push({
      who: "旁白",
      line: "新台词",
      seconds: 4,
      action: "still",
      shot: "wide",
    });
    render();
  });
  on(p, "direct", () =>
    p.job(async (signal) => {
      p.message("Gemini 正在排镜…");
      const draft = await direct(
        read()
          .map((c) => c.who + "：" + c.line)
          .join("\n") || ctx.ep.script,
        false,
        signal,
      );
      if (signal.aborted) return;
      cues = draft.cues;
      render();
      p.message("分镜已生成，可逐镜修改。");
    }),
  );
  on(p, "save", async () => {
    const next = read();
    if (!next.length) throw Error("至少保留一镜。");
    if (JSON.stringify(next) !== JSON.stringify(ctx.ep.cues)) {
      const target = ctx.edit();
      const rerecord =
        target.cues.some(
          (c, i) =>
            c.line !== next[i]?.line ||
            c.seconds !== next[i]?.seconds ||
            c.who !== next[i]?.who,
        ) || target.cues.length !== next.length;
      target.cues = next;
      target.script = next.map((c) => c.who + "：" + c.line).join("\n");
      if (rerecord) target.audio = "";
      await ctx.changed();
    }
    p.close();
    ctx.next(3);
  });
}
/** 修改样片绑定素材时先派生改编折，保证编辑结果进入新表演。 */
function forkAssetUse(ctx: Desk, a: Asset): void {
  const ep = ctx.ep;
  if (
    ep.original &&
    (ep.scene === a.id ||
      Object.values(ep.cast).includes(a.id) ||
      ep.props.includes(a.id))
  )
    ctx.edit();
}
/** 上传原图或通过原生 Nano3 从设计文字生成原画。 */
export function assetForm(
  ctx: Desk,
  existing?: Asset,
  after?: () => void,
): void {
  const a: Asset = existing
    ? structuredClone(existing)
    : {
        id: uid(),
        name: "",
        kind: "actor",
        note: "",
        source: "",
        width: 0,
        height: 0,
        layers: [],
      };
  const p = panel(
    existing ? "修改素材" : "设计素材",
    "image",
    '<label>名称<input id="asset-name" value="' +
      esc(a.name) +
      '" placeholder="例如：撑伞的摆渡人"></label><label>类型<select id="asset-kind">' +
      Object.entries(KINDS)
        .map(
          ([k, v]) =>
            '<option value="' +
            k +
            '" ' +
            (a.kind === k ? "selected" : "") +
            ">" +
            v +
            "</option>",
        )
        .join("") +
      '</select></label><label>人物原图朝向<select id="facing"><option value="right">向右</option><option value="left" ' +
      (a.facing === "left" ? "selected" : "") +
      '>向左</option></select></label><label>造型与配色<textarea id="asset-note" rows="3" placeholder="侧脸、青衣、竹笠，右手执桨">' +
      esc(a.note) +
      '</textarea></label><div id="asset-image" class="design-image"></div><div class="panel-tools"><label class="file-button">' +
      icon("upload") +
      '导入图片<input id="asset-file" type="file" accept="image/png,image/jpeg,image/webp"></label>' +
      btn("generate", "magic", "Nano3 造影", "job-button") +
      '</div><div class="actions">' +
      btn("save", "check", "收入戏箱", "primary job-button") +
      "</div>",
  );
  inlineKey(p);
  const preview = (): void => {
    const node = el("#asset-image", p.root);
    node.replaceChildren();
    if (a.source) {
      const im = new Image();
      im.src = resolveImage(a.source, ctx.film);
      im.alt = a.name;
      node.append(im);
    }
  };
  const fields = (): void => {
    a.name = el<HTMLInputElement>("#asset-name", p.root).value.trim();
    a.note = el<HTMLTextAreaElement>("#asset-note", p.root).value.trim();
    a.kind = el<HTMLSelectElement>("#asset-kind", p.root).value as Kind;
    a.facing = el<HTMLSelectElement>("#facing", p.root)
      .value as Asset["facing"];
  };
  preview();
  el<HTMLInputElement>("#asset-file", p.root).onchange = async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    await p.job(async (signal) => {
      const im = await normalizeImage(f);
      if (signal.aborted) return;
      a.source = im.url;
      a.width = im.width;
      a.height = im.height;
      a.layers = [];
      if (!el<HTMLInputElement>("#asset-name", p.root).value)
        el<HTMLInputElement>("#asset-name", p.root).value = f.name.replace(
          /\.[^.]+$/,
          "",
        );
      preview();
      p.message("原图已载入。");
    });
  };
  on(p, "generate", () =>
    p.job(async (signal) => {
      fields();
      if (!a.name) throw Error("先给素材起名。");
      p.message("Nano3 正在造影…");
      const url = await drawAsset(a.name, a.kind, a.note, signal);
      const im = await decode(url);
      if (signal.aborted) return;
      a.source = url;
      a.width = im.width;
      a.height = im.height;
      a.layers = [];
      preview();
      p.message("原画已生成。");
    }),
  );
  on(p, "save", async () => {
    fields();
    if (!a.name || !a.source) throw Error("请填写名称，并导入或生成原图。");
    const i = ctx.book.assets.findIndex((v) => v.id === a.id);
    if (i >= 0) {
      forkAssetUse(ctx, a);
      ctx.book.assets[i] = a;
    } else ctx.book.assets.push(a);
    await ctx.changed();
    p.close();
    if (after) after();
    else ctx.showAsset(a);
  });
}
/** 在制作环节选择素材、定义拆层指令，再按模型真实结果替换原图层。 */
export function layerEditor(
  ctx: Desk,
  a: Asset,
  parent?: Layer,
  done?: () => void,
): void {
  const list = parent
    ? /头|帽|发|脸/.test(parent.name)
      ? ["后发与冠带", "脸部与颈部", "头冠与前发"]
      : ["后侧构件", "主体", "前侧装饰"]
    : [...LAYER_NAMES[a.kind]];
  const input = parent
    ? {
        ...a,
        source: parent.url,
        width: parent.w,
        height: parent.h,
        name: parent.name,
      }
    : a;
  const p = panel(
    parent ? "Nano3 细拆部件" : "Nano3 拆层",
    "layers",
    '<div class="split-source"><img alt="" src="' +
      esc(resolveImage(input.source, ctx.film)) +
      '"><div><strong>' +
      esc(input.name) +
      "</strong><p>原图 · " +
      input.width +
      " × " +
      input.height +
      '</p></div></div><label>分层清单<textarea id="layer-names" rows="6">' +
      esc(list.join("\n")) +
      '</textarea></label><p class="hint">每行一层，共 3–6 层。' +
      (parent ? "全部子件使用透明底。" : "第一层为补全的背景。") +
      '</p><div class="actions">' +
      btn("split", "layers", "生成分层", "primary job-button") +
      "</div>",
  );
  inlineKey(p);
  on(p, "split", () =>
    p.job(async (signal) => {
      const names = el<HTMLTextAreaElement>("#layer-names", p.root)
        .value.split(/\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (names.length < 3 || names.length > 6)
        throw Error("清单需要 3–6 层。");
      p.message("Nano3 正在分层与补全，可能需要数分钟…");
      const result = await splitImage(
        resolveImage(input.source, ctx.film),
        input.width,
        input.height,
        names,
        signal,
        Boolean(parent),
      );
      const imgs = await Promise.all(result.map(decode));
      if (signal.aborted) return;
      if (
        imgs.some(
          (im) => im.width !== imgs[0].width || im.height !== imgs[0].height,
        )
      )
        throw Error("返回图层画幅不一致，原素材已保留。");
      const layers = await alignLayers(input, imgs, names, Boolean(parent));
      if (signal.aborted) return;
      forkAssetUse(ctx, a);
      if (parent) parent.children = layers;
      else a.layers = layers;
      await ctx.changed();
      p.close();
      if (done) done();
      else ctx.showAsset(a);
      ctx.notify("分层已收入戏箱");
    }),
  );
}
/** 从任何一项素材打开真实皮影片转台，支持只看一个任意部件。 */
export function orbitPanel(
  ctx: Desk,
  a: Asset,
  initial = -1,
  inspectOnly = false,
): void {
  const p = panel(
    a.name,
    "orbit",
    '<div class="orbit-layout"><div id="turntable" class="turntable" tabindex="0" aria-label="三维转台，拖动或用方向键环绕"><img class="turn-poster" src="' +
      esc(resolveImage(a.source, ctx.film)) +
      '" alt="素材原图"></div><div class="orbit-tools"><div class="field-head"><h3>分层</h3><small>' +
      String(a.layers.length).padStart(2, "0") +
      '</small></div><div id="layers-pick"></div><label>层距<input id="gap" type="range" min="0" max="100" value="40"></label><div class="panel-tools">' +
      btn("turn", "spin", "自动环绕", "", true) +
      btn("reset", "reset", "复位视角", "", true) +
      btn("design", "edit", "修改设计", "", true) +
      btn("joint", "settings", "部件关节", "", true) +
      '</div><p class="hint">拖动环绕 · 滚轮缩放</p></div></div><div class="actions">' +
      btn("split", "layers", "Nano3 拆层", "job-button") +
      btn("film", "video", "前往成片", "primary") +
      "</div>",
    true,
  );
  const host = el("#turntable", p.root);
  let rig: Turntable | undefined,
    spin = false,
    selection = initial;
  const choose = (i: number): void => {
    selection = i;
    const tuning =
      p.root.querySelector<HTMLButtonElement>('[data-act="joint"]');
    if (tuning) tuning.hidden = inspectOnly || i < 0 || a.layers[i]?.base;
    rig?.select(i);
    if (!rig) {
      const img = new Image();
      img.src = resolveImage(i < 0 ? a.source : a.layers[i].url, ctx.film);
      img.className = "turn-poster";
      host.replaceChildren(img);
    }
    for (const n of p.root.querySelectorAll<HTMLButtonElement>("[data-layer]"))
      n.setAttribute(
        "aria-pressed",
        String(Number(n.dataset.layer) === selection),
      );
  };
  const picks = el("#layers-pick", p.root);
  picks.innerHTML = [{ name: "全部部件" }, ...a.layers]
    .map(
      (l, i) =>
        '<button data-layer="' +
        (i - 1) +
        '" aria-pressed="' +
        (i === 0) +
        '">' +
        icon(i === 0 ? "layers" : "box") +
        esc(l.name) +
        "</button>",
    )
    .join("");
  picks.onclick = (e) => {
    const b = (e.target as Element).closest<HTMLElement>("[data-layer]");
    if (b) choose(Number(b.dataset.layer));
  };
  try {
    rig = new Turntable(host, ctx.film);
    const r = rig;
    p.cleanup(() => r.dispose());
    void (async () => {
      try {
        await r.load(a);
        if (p.root.open) {
          r.spread(0.4);
          choose(selection);
        }
      } catch {
        p.message("此素材暂时无法在转台解码。");
      }
    })();
  } catch {
    p.message("设备未启用 WebGL，可逐层查看平面预览。");
    choose(-1);
  }
  el<HTMLInputElement>("#gap", p.root).oninput = (e) =>
    rig?.spread(Number((e.target as HTMLInputElement).value) / 100);
  host.onkeydown = (e) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      rig?.turn(e.key === "ArrowLeft" ? -0.18 : 0.18);
    }
  };
  choose(initial);
  if (inspectOnly)
    for (const id of ["design", "split", "film"])
      el<HTMLButtonElement>('[data-act="' + id + '"]', p.root).hidden = true;
  on(p, "turn", () => {
    spin = !spin;
    rig?.spin(spin);
    el('[data-act="turn"]', p.root).setAttribute("aria-pressed", String(spin));
  });
  on(p, "reset", () => rig?.reset());
  on(p, "joint", () => {
    if (selection >= 0) {
      const l = a.layers[selection];
      p.close();
      const j = panel(
        "部件关节",
        "settings",
        '<label>部件名<input id="joint-name" value="' +
          esc(l.name) +
          '"></label><label>运动<select id="joint-mode">' +
          options(
            [
              { id: "fixed", name: "固定" },
              { id: "arm", name: "手臂 / 水袖" },
              { id: "head", name: "头部 / 颈部" },
            ],
            l.motion ??
              (/手|臂|袖/.test(l.name)
                ? "arm"
                : /头|发|脸/.test(l.name)
                  ? "head"
                  : "fixed"),
            "按名称识别",
          ) +
          '</select></label><label>横向铆点<input id="pivot-x" type="range" min="0" max="100" value="' +
          (l.pivotX ?? 0.48) * 100 +
          '"></label><label>纵向铆点<input id="pivot-y" type="range" min="0" max="100" value="' +
          (l.pivotY ?? (/头|发|脸/.test(l.name) ? 0.84 : 0.23)) * 100 +
          '"></label><div class="actions">' +
          btn("apply", "check", "应用到演出", "primary") +
          "</div>",
      );
      on(j, "apply", async () => {
        const name = el<HTMLInputElement>("#joint-name", j.root).value.trim();
        if (!name) throw Error("请输入部件名。");
        forkAssetUse(ctx, a);
        l.name = name;
        l.motion = (el<HTMLSelectElement>("#joint-mode", j.root).value ||
          undefined) as typeof l.motion;
        l.pivotX = Number(el<HTMLInputElement>("#pivot-x", j.root).value) / 100;
        l.pivotY = Number(el<HTMLInputElement>("#pivot-y", j.root).value) / 100;
        await ctx.changed();
        j.close();
        ctx.showAsset(a);
      });
    }
  });
  on(p, "design", () => {
    p.close();
    assetForm(ctx, a);
  });
  on(p, "split", () => {
    p.close();
    layerEditor(ctx, a);
  });
  on(p, "film", () => {
    p.close();
    ctx.next(4);
  });
}
/** 为新剧目合成可随影片导出的中文配音，并同步镜头时长。 */
export function audioPanel(ctx: Desk): void {
  const p = panel(
    "本折配音",
    "music",
    '<label>Gemini 语音模型<input id="tts-model" value="gemini-3.8-flash-tts"></label><p class="hint">逐句合成，镜头长度跟随配音。也可配入自己的整段录音。</p><label class="file-button">' +
      icon("upload") +
      '导入录音<input id="audio-file" type="file" accept="audio/wav,audio/mpeg,audio/mp4,audio/webm,audio/ogg"></label><div class="actions">' +
      btn("voice", "music", "生成配音", "primary job-button") +
      "</div>",
  );
  inlineKey(p);
  on(p, "voice", () =>
    p.job(async (signal) => {
      const ep = ctx.ep;
      if (!ep.cues.length) throw Error("请先保存剧本。");
      const model = el<HTMLInputElement>("#tts-model", p.root).value.trim();
      if (!model) throw Error("请填写语音模型。");
      const result = await voiceTrack(ep.cues, model, signal, (i) =>
        p.message("正在配音 " + i + " / " + ep.cues.length),
      );
      if (signal.aborted) return;
      const target = ctx.edit();
      target.audio = result.audio;
      target.cues.forEach((c, i) => (c.seconds = result.seconds[i]));
      await ctx.changed();
      p.close();
      ctx.next(4);
    }),
  );
  el<HTMLInputElement>("#audio-file", p.root).onchange = (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    void p.job(async (signal) => {
      if (
        f.size > 80 * 1024 * 1024 ||
        !/^audio\/(wav|x-wav|mpeg|mp3|mp4|webm|ogg)$/.test(f.type)
      )
        throw Error("请选择 80 MB 以内的常见音频。");
      const ac = new AudioContext();
      let length = 0;
      try {
        length = (await ac.decodeAudioData(await f.arrayBuffer())).duration;
      } finally {
        await ac.close();
      }
      const { dataUrl } = await import("./media");
      const audio = await dataUrl(f);
      if (signal.aborted) return;
      const target = ctx.edit();
      const total = target.cues.reduce((s, c) => s + c.seconds, 0);
      if (!total) throw Error("请先保存分镜。");
      target.audio = audio;
      target.cues.forEach((c) => (c.seconds = (c.seconds * length) / total));
      await ctx.changed();
      p.close();
      ctx.next(4);
    });
  };
}
