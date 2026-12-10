import { defineConfig } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "life",
    compatibilityDate: "2026-12-10",
    entrypoint,
    assets: {
      // 画面の遷移はクライアント側で行う。/api/* だけWorkerで処理する。
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*"],
    },
    observability: { enabled: true },
  },
});
