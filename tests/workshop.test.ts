import { afterEach, expect, jest, test } from "@jest/globals";
import { episode, parseScript, validBook, type Book } from "../src/book";
import { credentials, splitImage } from "../src/gemini";
import type { Film } from "../src/types";
const FILM: Film = { assets: {}, audio: "", beats: [], cost: "0" };
const IMAGE = "data:image/png;base64,aGVsbG8=";
afterEach(() => {
  credentials("");
  jest.restoreAllMocks();
});
test("逐镜保留人物、旁白和台词的顺序", () => {
  const cues = parseScript(
    "阿绫：月亮借了我的灯。\n\n风起。\n船夫: 明夜再来。",
  );
  expect(cues.map((c) => c.who)).toEqual(["阿绫", "旁白", "船夫"]);
  expect(cues[2].line).toBe("明夜再来。");
});
test("剧册接受本机素材并拒绝断开的场景绑定", () => {
  const e = episode("归舟", "船夫：收篙。");
  const b: Book = {
    id: "volume",
    version: 1,
    title: "月下",
    assets: [],
    episodes: [e],
  };
  expect(validBook(b, FILM)).toBe(true);
  e.cues[0].sceneId = "丢失的布景";
  expect(validBook(b, FILM)).toBe(false);
});
test("原生分层使用本次 Key、原画幅和有序的三层清单", async () => {
  credentials("first-key");
  credentials("replacement-key");
  const send = jest.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(
      JSON.stringify({
        steps: [
          {
            type: "model_output",
            content: [1, 2, 3].map(() => ({
              type: "image",
              mime_type: "image/png",
              data: "aGVsbG8=",
            })),
          },
        ],
      }),
    ),
  );
  const result = await splitImage(
    IMAGE,
    1600,
    900,
    ["远景", "纸桥", "柳枝"],
    new AbortController().signal,
  );
  const [url, options] = send.mock.calls[0];
  const headers = new Headers(options?.headers);
  const body = JSON.parse(String(options?.body));
  expect(url).toBe(
    "https://generativelanguage.googleapis.com/v1beta/interactions",
  );
  expect(headers.get("x-goog-api-key")).toBe("replacement-key");
  expect(headers.has("api-revision")).toBe(false);
  expect(body.model).toBe("gemini-nano-banana-3");
  expect(body.response_format.aspect_ratio).toBe("16:9");
  expect(body.input[0].data).toBe("aGVsbG8=");
  expect(result).toHaveLength(3);
});
test("只返回部分图层时保留现有工程并报告数量", async () => {
  credentials("fixture");
  jest.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(
      JSON.stringify({
        steps: [
          {
            type: "model_output",
            content: [{ type: "image", data: "aGVsbG8=" }],
          },
        ],
      }),
    ),
  );
  await expect(
    splitImage(
      IMAGE,
      400,
      300,
      ["背景", "衣身", "头"],
      new AbortController().signal,
    ),
  ).rejects.toThrow("预期 3 层");
});
test("清除 Key 后不发出计费请求", async () => {
  const send = jest.spyOn(globalThis, "fetch");
  credentials("");
  await expect(
    splitImage(
      IMAGE,
      400,
      300,
      ["背景", "衣身", "头"],
      new AbortController().signal,
    ),
  ).rejects.toThrow("Key");
  expect(send).not.toHaveBeenCalled();
});

test("二次拆得到的子件可入册，外部子件图片在导入时被拒绝", () => {
  const layer = {
    name: "头",
    base: false,
    url: IMAGE,
    x: 15,
    y: 25,
    w: 30,
    h: 40,
  };
  const child = { ...layer, name: "巾帽", x: 1, y: 1, w: 12, h: 18 };
  const book: Book = {
    id: "nested",
    version: 1,
    title: "试偶",
    episodes: [episode("一折")],
    assets: [
      {
        id: "puppet",
        kind: "actor",
        name: "影偶",
        note: "",
        source: IMAGE,
        width: 100,
        height: 100,
        layers: [{ ...layer, children: [child] }],
      },
    ],
  };
  expect(validBook(book, FILM)).toBe(true);
  child.url = "https://example.invalid/hat.png";
  expect(validBook(book, FILM)).toBe(false);
});
test("父件二次拆分要求全部透明并使用父件的输入图像", async () => {
  credentials("fixture");
  const send = jest
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(
      new Response(
        JSON.stringify({
          steps: [
            {
              type: "model_output",
              content: [1, 2, 3].map(() => ({
                type: "image",
                mime_type: "image/png",
                data: "aGVsbG8=",
              })),
            },
          ],
        }),
      ),
    );
  await splitImage(
    IMAGE,
    100,
    150,
    ["后发", "脸", "冠"],
    new AbortController().signal,
    true,
  );
  const req = JSON.parse(String(send.mock.calls[0][1]?.body));
  expect(req.input[1].text).toContain("Every output is on true alpha");
  expect(req.input[1].text).not.toContain("fully inpainted opaque background");
});
