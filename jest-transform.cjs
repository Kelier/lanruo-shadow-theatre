const { transformSync } = require("esbuild");
module.exports = {
  /** 将严格模式 TypeScript 测试转换为 Jest 可执行模块。 */
  process(source, filename) {
    return transformSync(source, {
      loader: "ts",
      format: "cjs",
      target: "es2022",
      sourcefile: filename,
      sourcemap: "inline",
    });
  },
};
