import { btn, el } from "./ui";
/** 在有方向传感器的触屏设备上按需开灯，关灯、换素材或隐藏页面即停止监听。 */
export function attachTiltLamp(sheet: HTMLElement): () => void {
  if (
    !matchMedia("(pointer:coarse)").matches ||
    typeof DeviceOrientationEvent === "undefined"
  )
    return () => {};
  sheet.insertAdjacentHTML(
    "beforeend",
    btn("tilt", "motionSensor", "倾斜灯光", "tilt-lamp", true),
  );
  const control = el<HTMLButtonElement>("[data-act=tilt]", sheet);
  let active = false,
    alive = true,
    frame = 0,
    zero: number | undefined,
    px = 0.5,
    py = 0.5;
  /** 将设备角度限制在纸面范围内，只在浏览器绘制帧里更新。 */
  function move(e: DeviceOrientationEvent): void {
    if (e.gamma === null || e.beta === null) return;
    zero ??= e.beta;
    px = Math.max(0.05, Math.min(0.95, 0.5 + e.gamma / 65));
    py = Math.max(0.05, Math.min(0.95, 0.5 + (e.beta - zero) / 65));
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        sheet.style.setProperty("--lx", px * sheet.clientWidth + "px");
        sheet.style.setProperty("--ly", py * sheet.clientHeight + "px");
      });
  }
  /** 原位关闭传感器，系统减少动态效果时也生效。 */
  function off(): void {
    active = false;
    zero = undefined;
    cancelAnimationFrame(frame);
    frame = 0;
    window.removeEventListener("deviceorientation", move);
    sheet.classList.remove("tilting");
    control.setAttribute("aria-pressed", "false");
  }
  const reduced = matchMedia("(prefers-reduced-motion:reduce)");
  const sync = (): void => {
    control.hidden =
      document.documentElement.dataset.motion === "off" ||
      document.documentElement.dataset.mantle !== "dark" ||
      reduced.matches;
    if (control.hidden || document.hidden) off();
  };
  off();
  sync();
  control.onclick = async () => {
    if (active) {
      off();
      return;
    }
    const sensor = DeviceOrientationEvent as typeof DeviceOrientationEvent & {
      requestPermission?: () => Promise<string>;
    };
    try {
      if (
        sensor.requestPermission &&
        (await sensor.requestPermission()) !== "granted"
      ) {
        control.title = "设备未授予方向权限";
        return;
      }
      if (!alive || control.hidden) return;
      active = true;
      sheet.classList.add("tilting");
      control.setAttribute("aria-pressed", "true");
      window.addEventListener("deviceorientation", move);
    } catch {
      control.title = "此设备无法启用倾斜灯光";
    }
  };
  document.addEventListener("visibilitychange", sync);
  document.addEventListener("theatre-atmosphere", sync);
  reduced.addEventListener("change", sync);
  return () => {
    alive = false;
    off();
    document.removeEventListener("visibilitychange", sync);
    document.removeEventListener("theatre-atmosphere", sync);
    reduced.removeEventListener("change", sync);
  };
}
