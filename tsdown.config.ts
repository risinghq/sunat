import { defineConfig } from "tsdown";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    document: "src/document.ts",
    pdf: "src/pdf/index.ts",
  },
  format: "esm",
  platform: "neutral",
  dts: true,
});
