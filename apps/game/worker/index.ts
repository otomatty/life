import { generateMarketPath, REGIME_LABEL } from "@life/engine";
import { Hono } from "hono";

const app = new Hono();

app.get("/api/health", (c) => c.json({ ok: true }));

/**
 * 計算エンジンがWorkers上で動くことの確認用。指定した種の景気の流れを返す。
 * 対戦部屋（Durable Objects）を作るまでの仮のAPI。CPU時間の少ない処理だけを置く。
 */
app.get("/api/market", (c) => {
  const seed = Number(c.req.query("seed") ?? "1");
  const years = Number(c.req.query("years") ?? "53");
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return c.json({ error: "seed は0以上の整数にしてください" }, 400);
  }
  if (!Number.isInteger(years) || years < 1 || years > 100) {
    return c.json({ error: "years は1〜100の整数にしてください" }, 400);
  }
  const path = generateMarketPath(seed, { years });
  return c.json(
    path.map((y) => ({
      year: y.index + 1,
      regime: REGIME_LABEL[y.regime],
      worldIndex: Math.round(y.returns.worldIndex * 1000) / 10,
      inflation: Math.round(y.inflation * 1000) / 10,
      policyRate: Math.round(y.policyRate * 1000) / 10,
    })),
  );
});

export default app;
