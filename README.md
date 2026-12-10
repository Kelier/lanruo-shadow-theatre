# 兰若寺初遇

据《聊斋志异·聂小倩》改编的 90 秒皮影折子。页面支持播放、字幕、逐句跳转和交互拆层。

使用 Node.js 22 安装依赖并构建。

```sh
npm ci
npm run build
```

用浏览器打开 `dist/index.html` 即可观看。时间轴与素材位置在 `assets/film.json`，动作和镜头在 `src/stage.ts`。图片和混音都随仓库提供，构建与播放无需模型密钥。
