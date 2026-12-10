/** 金額はすべて「円」の整数で扱う。小数の誤差を盤面に持ち込まないため。 */
export type Yen = number;

export const MAN = 10_000;

/** 円未満を四捨五入して整数の円にする。 */
export function yen(value: number): Yen {
  if (!Number.isFinite(value)) {
    throw new RangeError(`金額が有限の数ではありません: ${value}`);
  }
  return Math.round(value);
}

/** 万円単位の数を円に直す。 */
export function man(value: number): Yen {
  return yen(value * MAN);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** 画面表示用。1万円未満は切り捨てて「123万円」「1億2,345万円」の形にする。 */
export function formatYen(value: Yen): string {
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  if (abs < MAN) return `${sign}${abs.toLocaleString("ja-JP")}円`;
  const totalMan = Math.floor(abs / MAN);
  const oku = Math.floor(totalMan / 10_000);
  const rest = totalMan % 10_000;
  if (oku === 0) return `${sign}${rest.toLocaleString("ja-JP")}万円`;
  if (rest === 0) return `${sign}${oku}億円`;
  return `${sign}${oku}億${rest.toLocaleString("ja-JP")}万円`;
}
