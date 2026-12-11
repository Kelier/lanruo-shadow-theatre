import { btn, el, esc, icon, panel } from "./ui";
import type { Film } from "./types";

const REGIONS = [
  {
    name: "华县",
    area: "陕西 · 渭南",
    x: 24,
    y: 55,
    copy: "关中东府的碗碗腔以细腻的唱腔见长。传统戏班五六人，村镇宅院都能搭台。",
    url: "https://www.ihchina.cn/ccr_detail/13401",
  },
  {
    name: "唐山",
    area: "河北 · 冀东",
    x: 70,
    y: 20,
    copy: "当地又称滦州影。艺人以驴皮为料，在蜡板上行刀，刻出人物和衣饰的轮廓。",
    url: "https://www.ihchina.cn/project_details/13392.html",
  },
  {
    name: "海宁",
    area: "浙江 · 钱塘",
    x: 80,
    y: 73,
    copy: "钱塘江畔的皮影重彩绘。人物多作侧面，以线勾形、平涂敷彩，唱词和道白用海宁方言。",
    url: "https://www.ihchina.cn/project_details/13397/",
  },
];
const ROLES = [
  ["生", "书生", "巾帽收住发髻，侧面留出眉眼和鼻梁。"],
  ["旦", "闺门旦", "层叠的花冠和流苏，在幕上露出细小的透光孔。"],
  ["净", "花脸", "浓重的脸纹与冠上的火焰纹连成一体。"],
  ["末", "老者", "长髯垂过胸前，衣领上的细线衬出胡须。"],
  ["丑", "丑角", "鼻上的白斑、微翘的嘴角和软帽勾出喜感。"],
];
const CRAFT = [
  ["选皮", "leaf", "挑选纹理均匀、适于透光的皮料。"],
  ["制皮", "ruler", "刮净、绷平皮料，制成能透过灯光的薄片。"],
  ["画稿", "edit", "沿侧面轮廓画出头、身、手足和衣纹。"],
  ["镂刻", "craft", "划开实线，剔去留白，让灯光穿过花纹。"],
  ["敷彩", "palette", "在薄皮上施色，举到灯前查看浓淡。"],
  ["缀结", "join", "在活动处穿线设铆，装上竹签，逐个试动。"],
];
/** 在暖纸抽屉内查看三地流派与简史。 */
export function historyPanel(): void {
  const p = panel(
    "源流考",
    "regions",
    `<div class="regions-map" aria-label="三地相对方位示意"><svg viewBox="0 0 400 150" preserveAspectRatio="none" aria-hidden="true"><path d="M0 91Q86 119 145 66T291 41T400 9M0 94Q86 122 145 69T291 44T400 12M8 144Q134 119 195 106T400 91"/></svg>${REGIONS.map((v, i) => `<button style="left:${v.x}%;top:${v.y}%" data-place="${i}">${v.name}</button>`).join("")}</div><div class="place-note"></div><div class="chronicle"><span><b>宋</b>汴梁瓦舍演影</span><span><b>2006</b>首批国家级名录</span><span><b>2011</b>人类非遗代表作名录</span></div>`,
    true,
  );
  /** 从图上的位置翻到对应流派。 */
  function select(i: number): void {
    const r = REGIONS[i];
    el(".place-note", p.root).innerHTML =
      `<small>${r.area}</small><h3>${r.name}影戏</h3><p>${r.copy}</p><a href="${r.url}" target="_blank" rel="noreferrer">非遗档案 ${icon("arrow")}</a>`;
    p.root
      .querySelectorAll<HTMLButtonElement>("[data-place]")
      .forEach((b, j) => b.setAttribute("aria-pressed", String(i === j)));
  }
  p.root
    .querySelectorAll<HTMLButtonElement>("[data-place]")
    .forEach((b, i) => (b.onclick = () => select(i)));
  select(0);
}
/** 显示实际纹样的透光程度，并逐工序翻阅。 */
export function craftPanel(film: Film): void {
  const p = panel(
    "造物志",
    "craft",
    `<div class="craft-layout"><div class="craft-image"><img alt="水袖皮影的衣纹" src="${esc(film.assets.qArm?.url)}"></div><div><div class="craft-steps">${CRAFT.map(([name, ic], i) => btn("craft" + i, ic, name)).join("")}</div><p class="craft-note"></p><label class="light-adjust">透光<input type="range" min="0" max="100" value="65"></label></div></div>`,
    true,
  );
  const controls = p.root.querySelectorAll<HTMLButtonElement>(
    ".craft-steps button",
  );
  /** 查看工序中的用刀、用色与组装。 */
  function select(i: number): void {
    controls.forEach((b, j) => b.setAttribute("aria-pressed", String(j === i)));
    el(".craft-note", p.root).textContent = CRAFT[i][2];
  }
  controls.forEach((b, i) => (b.onclick = () => select(i)));
  select(0);
  el<HTMLInputElement>(".light-adjust input", p.root).oninput = (e) => {
    el(".craft-image", p.root).style.setProperty(
      "--transmit",
      String(Number((e.target as HTMLInputElement).value) / 100),
    );
  };
}
/** 以当代示意影偶辨认五种行当，点击可放大局部。 */
export function rolePanel(film: Film): void {
  const p = panel(
    "角色谱",
    "cast",
    `<div class="role-gallery"><button class="role-portrait" aria-label="放大局部纹样"></button><div><div class="role-tabs">${ROLES.map(([name], i) => `<button data-role="${i}">${name}</button>`).join("")}</div><div class="place-note"></div></div></div>`,
    true,
  );
  const art = el<HTMLButtonElement>(".role-portrait", p.root);
  let which = 0,
    zoom = false;
  /** 取图谱对应的侧像，切换纹样放大状态。 */
  function paint(): void {
    const [name, example, copy] = ROLES[which];
    art.style.setProperty("--atlas", "url(" + film.roleAtlas + ")");
    art.style.setProperty("--role-x", which * 25 + "%");
    art.classList.toggle("zoomed", zoom);
    art.setAttribute("aria-pressed", String(zoom));
    art.innerHTML = icon("lens");
    el(".place-note", p.root).innerHTML =
      `<small>行当示意</small><h3>${name} · ${example}</h3><p>${copy}</p>`;
    p.root
      .querySelectorAll<HTMLButtonElement>("[data-role]")
      .forEach((b, i) => b.setAttribute("aria-pressed", String(i === which)));
  }
  p.root.querySelectorAll<HTMLButtonElement>("[data-role]").forEach(
    (b, i) =>
      (b.onclick = () => {
        which = i;
        zoom = false;
        paint();
      }),
  );
  art.onclick = () => {
    zoom = !zoom;
    paint();
  };
  paint();
}
