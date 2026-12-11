import { mkdir, readFile, writeFile } from "node:fs/promises";
import { iconPaths } from "./build-icons.mjs";
import { build } from "esbuild";

/** 将素材内嵌为数据地址，使发布后的演出也能离线打开。 */
async function dataUrl(path, mimeType) {
  const bytes = await readFile(path);
  return "data:" + mimeType + ";base64," + bytes.toString("base64");
}

const [template, filmSpec, audio, bundle] = await Promise.all([
  readFile("src/workshop.html", "utf8"),
  readFile("assets/film.json", "utf8"),
  dataUrl("assets/mix.mp3", "audio/mpeg"),
  build({
    entryPoints: ["src/workshop.ts"],
    bundle: true,
    define: { __ICON_PATHS__: JSON.stringify(iconPaths()) },
    minify: true,
    target: "es2022",
    write: false,
  }),
]);
const film = JSON.parse(filmSpec);
for (const [name, sprite] of Object.entries(film.assets)) {
  sprite.url = await dataUrl("assets/art/" + name + ".webp", "image/webp");
}
const rehearsal = {
  ...film.rehearsal,
  audio: await dataUrl("assets/bridge.mp3", "audio/mpeg"),
};
const payload = JSON.stringify({
  rehearsal,
  roleAtlas: await dataUrl("assets/role-atlas.webp", "image/webp"),
  beats: film.beats,
  assets: film.assets,
  audio,
  cost: film.cost,
}).replaceAll("<", "\\u003c");
const css = (
  await Promise.all(
    ["src/style.css", "src/curtain.css"].map((file) => readFile(file, "utf8")),
  )
).join("\n");
const html = template
  .replace("__STYLE__", () => css)
  .replace("__JS__", () =>
    bundle.outputFiles[0].text.replace(/<\/script/gi, "<\\/script"),
  )
  .replace("__DATA__", () => payload);
await mkdir("dist", { recursive: true });
await writeFile("dist/index.html", html);
