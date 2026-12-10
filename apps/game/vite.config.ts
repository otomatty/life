import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [cloudflare()],
  build: {
    target: "es2023",
    // 初回の転送量の予算（docs/design.md）。超えたら警告を出す。
    chunkSizeWarningLimit: 600,
  },
});
