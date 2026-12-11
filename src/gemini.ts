import { ACTIONS, SHOTS, type Cue, type Kind } from "./book";
const API = "https://generativelanguage.googleapis.com/v1beta";
const NANO_MODEL = "gemini-nano-banana-3";
export const DEFAULT_TEXT = "gemini-3.8-flash";
const RATIOS = [
  "1:1",
  "2:3",
  "3:2",
  "3:4",
  "4:3",
  "4:5",
  "5:4",
  "9:16",
  "16:9",
  "21:9",
];
interface ImageBlock {
  type: string;
  data?: string;
  mime_type?: string;
}
interface Interaction {
  status?: string;
  steps?: { type: string; content?: ImageBlock[] }[];
  error?: { message?: string };
}
interface TextResult {
  candidates?: {
    content?: {
      parts?: {
        text?: string;
        thought?: boolean;
        inlineData?: { data: string; mimeType: string };
      }[];
    };
  }[];
}
let key = "",
  textModel = DEFAULT_TEXT;
/** 密钥仅保留在模块内存，切换或清除立即影响后续请求。 */
export function credentials(value?: string, model?: string): boolean {
  if (value !== undefined) key = value.trim();
  if (model) textModel = model.trim();
  return !!key;
}
/** 返回当前选择的文本编排模型。 */
export function directorModel(): string {
  return textModel;
}
/** 只向固定的 Google 主机发送用户输入的密钥；不记录请求内容。 */
async function call<T>(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  if (!key) throw Error("请先在右上角设置 Gemini Key。");
  const response = await fetch(API + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "x-goog-api-key": key,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(420000)])
      : AbortSignal.timeout(420000),
    cache: "no-store",
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  const json = await response.json();
  if (!response.ok) {
    const error = Array.isArray(json) ? json[0]?.error : json.error;
    const detail = String(error?.message ?? response.statusText)
      .split(key)
      .join("•••");
    throw Error("Google " + response.status + " · " + detail.slice(0, 260));
  }
  return json as T;
}
/** 由当前密钥查询可用于文本编排的模型。 */
export async function models(): Promise<string[]> {
  const data = await call<{
    models?: { name: string; supportedGenerationMethods?: string[] }[];
  }>("/models?pageSize=1000");
  return (data.models ?? [])
    .filter(
      (m) =>
        m.supportedGenerationMethods?.includes("generateContent") &&
        !/image|tts|audio|embedding|robotics/i.test(m.name),
    )
    .map((m) => m.name.replace(/^models\//, ""));
}
/** 以演员、台词、动作和镜别的固定结构接收 Gemini 产出的分镜。 */
export async function direct(
  input: string,
  write: boolean,
  signal: AbortSignal,
): Promise<{ title: string; cues: Cue[] }> {
  const task = write
    ? "按题材创作完整原创中国皮影戏短折，有开端、转折、收束。"
    : "严格保留原剧本的全部台词和次序，为每句提供分镜。";
  const prompt =
    task +
    "返回 JSON 对象 title 与 cues 数组。每个 cue 包含 who（人物名或旁白）、line、action（" +
    Object.keys(ACTIONS).join("/") +
    "）、shot（" +
    Object.keys(SHOTS).join("/") +
    "）、seconds（2至30）。\n原料：\n" +
    input;
  const data = await call<TextResult>(
    "/models/" + encodeURIComponent(textModel) + ":generateContent",
    {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json" },
    },
    signal,
  );
  const raw =
    data.candidates?.[0].content?.parts
      ?.filter((p) => !p.thought)
      .map((p) => p.text ?? "")
      .join("") ?? "";
  const json = JSON.parse(raw.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, ""));
  if (!Array.isArray(json.cues) || !json.cues.length)
    throw Error("未收到完整分镜，请保留原稿并重试。");
  const cues: Cue[] = json.cues.map((v: Partial<Cue>) => {
    if (
      !v ||
      typeof v.line !== "string" ||
      !v.line.trim() ||
      typeof v.who !== "string" ||
      !v.who.trim()
    )
      throw Error("分镜缺少角色或台词。");
    return {
      line: v.line.trim(),
      who: v.who.trim(),
      action: v.action && Object.hasOwn(ACTIONS, v.action) ? v.action : "still",
      shot: v.shot && Object.hasOwn(SHOTS, v.shot) ? v.shot : "wide",
      seconds: Math.max(2, Math.min(30, Number(v.seconds) || 4)),
    };
  });
  return { title: String(json.title || "无题折子"), cues };
}
/** 按原画幅选择模型接受的最接近的比例。 */
function aspect(w: number, h: number): string {
  const distance = (s: string): number => {
    const [x, y] = s.split(":").map(Number);
    return Math.abs(Math.log(w / h / (x / y)));
  };
  return RATIOS.reduce((a, b) => (distance(a) < distance(b) ? a : b));
}
/** 只提取正式模型输出层，保留服务端规定的层叠顺序。 */
export function images(result: Interaction): string[] {
  if (result.error) throw Error(result.error.message ?? "模型任务失败。");
  return (result.steps ?? [])
    .filter((step) => step.type === "model_output")
    .flatMap((step) =>
      (step.content ?? [])
        .filter(
          (p) =>
            p.type === "image" &&
            p.data &&
            /^image\/(png|jpeg|webp)$/.test(p.mime_type ?? "image/png"),
        )
        .map(
          (p) => "data:" + (p.mime_type ?? "image/png") + ";base64," + p.data,
        ),
    );
}
/** 将一张图在同一次 Nano3 推理中拆成三至六张对齐的 RGBA 图层。 */
export async function splitImage(
  source: string,
  w: number,
  h: number,
  names: string[],
  signal: AbortSignal,
  detail = false,
): Promise<string[]> {
  if (names.length < 3 || names.length > 6) throw Error("请指定 3 至 6 层。");
  const [, mime, data] =
    source.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/) ?? [];
  if (!data) throw Error("请重新导入原图。");
  const prompt =
    "Decompose the supplied image into exactly " +
    names.length +
    " separate full-canvas registered PNG layers. Restore occluded parts, preserve coordinates, size, cutwork and colors. " +
    (detail
      ? "This input is a single isolated puppet component. Split only this component. Every output is on true alpha transparency, including the first. Preserve the original silhouette and registration. "
      : "Layer one is a fully inpainted opaque background. The other layers must be isolated on true alpha transparency. ") +
    "Back to front ordered layers: " +
    names.map((name, i) => i + 1 + ". " + name).join("\n");
  const result = await call<Interaction>(
    "/interactions",
    {
      model: NANO_MODEL,
      input: [
        { type: "image", mime_type: mime, data },
        { type: "text", text: prompt },
      ],
      generation_config: { thinking_level: "high" },
      response_format: {
        type: "image",
        aspect_ratio: aspect(w, h),
        mime_type: "image/png",
        image_size: "1K",
      },
    },
    signal,
  );
  const layers = images(result);
  if (layers.length !== names.length)
    throw Error(
      "模型返回 " +
        layers.length +
        " 层，预期 " +
        names.length +
        " 层。原素材已保留。",
    );
  return layers;
}
/** 按用户的角色或场景设计生成可继续分层的原画。 */
export async function drawAsset(
  name: string,
  kind: Kind,
  note: string,
  signal: AbortSignal,
): Promise<string> {
  const base =
    "Original traditional Chinese shadow theatre, hand carved translucent leather, engraved intricate pierced detail, ink contours, warm amber backlight. No lettering. ";
  const subject =
    kind === "scene"
      ? "Wide theatrical side-on stage set without actors. "
      : "One complete isolated " +
        (kind === "actor" ? "articulated full-body profile puppet" : "prop") +
        " on a clean ivory background. ";
  const result = await call<Interaction>(
    "/interactions",
    {
      model: NANO_MODEL,
      input: base + subject + name + "。" + note,
      response_format: {
        type: "image",
        mime_type: "image/png",
        image_size: "1K",
        aspect_ratio: kind === "scene" ? "16:9" : "4:3",
      },
    },
    signal,
  );
  const image = images(result)[0];
  if (!image) throw Error("模型未返回原画。");
  return image;
}

/** 生成单句标准 24 kHz PCM 配音，供视频合成与剧册离线播放。 */
export async function speechLine(
  line: string,
  voice: string,
  model: string,
  signal: AbortSignal,
): Promise<string> {
  const result = await call<Interaction>(
    "/interactions",
    {
      model,
      input: [
        {
          type: "user_input",
          content: [
            {
              type: "text",
              text: line,
              annotations: [
                {
                  type: "speech_metadata",
                  style: "克制、清晰的中国皮影戏对白。",
                },
              ],
            },
          ],
        },
      ],
      response_format: {
        type: "audio",
        mime_type: "audio/l16",
        sample_rate: 24000,
      },
      generation_config: { speech_config: [{ voice }] },
    },
    signal,
  );
  const pcm = result.steps
    ?.filter((s) => s.type === "model_output")
    .flatMap((s) => s.content ?? [])
    .find((c) => c.type === "audio" && c.data);
  if (!pcm?.data || (pcm.mime_type && !/^audio\/l16/i.test(pcm.mime_type)))
    throw Error("配音模型未返回 24 kHz PCM 音轨。");
  return pcm.data;
}
