import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { resolveImage, type Asset, type Layer } from "./book";
import type { Film } from "./types";
import { decode } from "./media";

/** 用透明纹理的轮廓生成侧壁，保留镂空区域，正反两面共享皮影片花纹。 */
function leather(img: HTMLImageElement, w: number, h: number): THREE.Group {
  const group = new THREE.Group(),
    texture = new THREE.Texture(img);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({
      map: texture,
      alphaTest: 0.14,
      side: THREE.DoubleSide,
    }),
  );
  const back = face.clone();
  const thick = 0.009;
  face.position.z = thick;
  back.position.z = -thick;
  group.add(face, back);
  const mask = document.createElement("canvas");
  const scale = 100 / Math.max(img.width, img.height);
  mask.width = Math.max(1, Math.round(img.width * scale));
  mask.height = Math.max(1, Math.round(img.height * scale));
  const c = mask.getContext("2d", { willReadFrequently: true })!;
  c.drawImage(img, 0, 0, mask.width, mask.height);
  const pixels = c.getImageData(0, 0, mask.width, mask.height).data,
    verts: number[] = [];
  const solid = (x: number, y: number): boolean =>
    x >= 0 &&
    x < mask.width &&
    y >= 0 &&
    y < mask.height &&
    pixels[(y * mask.width + x) * 4 + 3] > 80;
  const edge = (x1: number, y1: number, x2: number, y2: number): void => {
    const a = (x1 / mask.width - 0.5) * w,
      b = (0.5 - y1 / mask.height) * h,
      d = (x2 / mask.width - 0.5) * w,
      e = (0.5 - y2 / mask.height) * h;
    verts.push(
      a,
      b,
      thick,
      a,
      b,
      -thick,
      d,
      e,
      thick,
      d,
      e,
      thick,
      a,
      b,
      -thick,
      d,
      e,
      -thick,
    );
  };
  for (let y = 0; y < mask.height; y++)
    for (let x = 0; x < mask.width; x++)
      if (solid(x, y)) {
        if (!solid(x - 1, y)) edge(x, y, x, y + 1);
        if (!solid(x + 1, y)) edge(x + 1, y, x + 1, y + 1);
        if (!solid(x, y - 1)) edge(x, y, x + 1, y);
        if (!solid(x, y + 1)) edge(x, y + 1, x + 1, y + 1);
      }
  const side = new THREE.BufferGeometry();
  side.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  group.add(
    new THREE.Mesh(
      side,
      new THREE.MeshBasicMaterial({ color: 0x86552d, side: THREE.DoubleSide }),
    ),
  );
  return group;
}
/** 单素材转台，支持整体、单层、分层间距、缩放和任意方位环绕。 */
export class Turntable {
  private renderer: THREE.WebGLRenderer;
  private camera = new THREE.PerspectiveCamera(34, 1, 0.01, 100);
  private scene = new THREE.Scene();
  private control: OrbitControls;
  private stack = new THREE.Group();
  private observer: ResizeObserver;
  private sequence = 0;
  private raf = 0;
  private focus = -1;
  private gap = 0.32;
  private layers: Layer[] = [];
  private centers: THREE.Vector3[] = [];
  private extent: number[] = [];
  constructor(
    private host: HTMLElement,
    private film: Film,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    host.replaceChildren(this.renderer.domElement);
    this.control = new OrbitControls(this.camera, this.renderer.domElement);
    this.control.enablePan = false;
    this.control.enableDamping = true;
    this.control.minDistance = 0.25;
    this.control.maxDistance = 14;
    this.control.autoRotateSpeed = 1.6;
    this.scene.add(this.stack);
    this.camera.position.set(0.85, 0.26, 4.7);
    this.observer = new ResizeObserver(() => {
      const w = Math.max(1, host.clientWidth),
        h = Math.max(1, host.clientHeight);
      this.renderer.setSize(w, h);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    });
    this.observer.observe(host);
    this.tick();
  }
  /** 浏览器在面板关闭时停止转台和指针监听。 */
  dispose(): void {
    this.sequence++;
    cancelAnimationFrame(this.raf);
    this.observer.disconnect();
    this.control.dispose();
    this.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.host.replaceChildren();
  }
  /** 回收上一份模型和共享贴图。 */
  private clear(): void {
    const geometries = new Set<THREE.BufferGeometry>(),
      materials = new Set<THREE.MeshBasicMaterial>();
    this.stack.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        geometries.add(o.geometry);
        materials.add(o.material);
      }
    });
    for (const geo of geometries) geo.dispose();
    for (const m of materials) {
      m.map?.dispose();
      m.dispose();
    }
    this.stack.clear();
  }
  /** 更新轨道相机。 */
  private tick = (): void => {
    this.control.update();
    this.renderer.render(this.scene, this.camera);
    this.raf = requestAnimationFrame(this.tick);
  };
  /** 注册单素材的每一层。 */
  async load(a: Asset): Promise<void> {
    const seq = ++this.sequence;
    this.clear();
    this.layers = a.layers.length
      ? a.layers
      : [
          {
            name: a.name,
            base: false,
            x: 0,
            y: 0,
            w: a.width,
            h: a.height,
            url: a.source,
          },
        ];
    const images = await Promise.all(
      this.layers.map((l) => decode(resolveImage(l.url, this.film))),
    );
    if (seq !== this.sequence) return;
    const scale = 2 / Math.max(a.width, a.height);
    this.centers = [];
    this.extent = [];
    this.layers.forEach((l, i) => {
      // 原生分层常返回全画幅 PNG，裁去透明边才能在独看一层时准确取景。
      const img = images[i],
        c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0);
      const pix = ctx.getImageData(0, 0, c.width, c.height).data;
      let x0 = c.width,
        y0 = c.height,
        x1 = -1,
        y1 = -1;
      for (let y = 0; y < c.height; y++)
        for (let x = 0; x < c.width; x++)
          if (pix[(y * c.width + x) * 4 + 3] > 90) {
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x);
            y0 = Math.min(y0, y);
            y1 = Math.max(y1, y);
          }
      if (x1 < x0) {
        x0 = 0;
        y0 = 0;
        x1 = c.width - 1;
        y1 = c.height - 1;
      }
      const node = leather(img, l.w * scale, l.h * scale);
      node.position.set(
        (l.x + l.w / 2 - a.width / 2) * scale,
        (a.height / 2 - l.y - l.h / 2) * scale,
        0,
      );
      this.stack.add(node);
      this.centers.push(
        new THREE.Vector3(
          node.position.x + ((x0 + x1) / 2 / c.width - 0.5) * l.w * scale,
          node.position.y + (0.5 - (y0 + y1) / 2 / c.height) * l.h * scale,
          0,
        ),
      );
      this.extent.push(
        Math.max(
          ((x1 - x0 + 1) / c.width) * l.w,
          ((y1 - y0 + 1) / c.height) * l.h,
        ) * scale,
      );
    });
    this.select(-1);
  }
  /** 按选中部件的实际外缘设置相机距离。 */
  select(index: number): void {
    this.focus = index;
    this.reflow();
    this.reset();
  }
  /** 沿真实 Z 轴调节所有纸层的间距。 */
  spread(value: number): void {
    this.gap = value;
    this.reflow();
  }
  /** 分层操作只调整深度，保留像素坐标。 */
  private reflow(): void {
    this.stack.children.forEach((p, i) => {
      p.visible = this.focus < 0 || i === this.focus;
      p.position.z =
        this.focus < 0
          ? (i - (this.layers.length - 1) / 2) * (0.023 + this.gap * 0.52)
          : 0;
    });
  }
  /** 从微侧的默认视角重新看清当前素材。 */
  reset(): void {
    const center = this.centers[this.focus] ?? new THREE.Vector3();
    const size = this.extent[this.focus] ?? 2.3;
    this.control.target.copy(center);
    const d = Math.max(0.45, (size * 1.95) / Math.min(1, this.camera.aspect));
    this.camera.position
      .copy(center)
      .add(new THREE.Vector3((this.focus < 0 ? 0.5 : 0.24) * d, 0.12 * d, d));
    this.control.update();
  }
  /** 切换可随时停止的自动环绕。 */
  spin(on: boolean): void {
    this.control.autoRotate = on;
  }
  /** 让键盘用户也能旋转模型。 */
  turn(angle: number): void {
    const delta = this.camera.position.clone().sub(this.control.target);
    delta.applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    this.camera.position.copy(this.control.target).add(delta);
    this.control.update();
  }
}
