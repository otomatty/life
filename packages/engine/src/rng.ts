/**
 * 再現できる乱数。状態は32bit整数1つなので、セーブやDurable Objectsでの同期にそのまま載せられる。
 * アルゴリズムは mulberry32。ゲームの演出用であり、暗号用途には使わない。
 */
export class Rng {
  #state: number;

  constructor(seed: number) {
    this.#state = seed >>> 0;
  }

  get state(): number {
    return this.#state;
  }

  /** [0, 1) の一様乱数 */
  next(): number {
    this.#state = (this.#state + 0x6d2b79f5) >>> 0;
    let t = this.#state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** [min, max] の整数 */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  chance(probability: number): boolean {
    return this.next() < probability;
  }

  /** 標準正規分布（Box-Muller法） */
  normal(): number {
    let u = 0;
    while (u === 0) u = this.next();
    const v = this.next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new RangeError("空の配列からは選べません");
    return items[Math.floor(this.next() * items.length)] as T;
  }

  /** 重み付きで1つ選ぶ。重みがすべて0以下なら undefined。 */
  weighted<T>(items: readonly T[], weightOf: (item: T) => number): T | undefined {
    let total = 0;
    for (const item of items) total += Math.max(0, weightOf(item));
    if (total <= 0) return undefined;
    let r = this.next() * total;
    for (const item of items) {
      r -= Math.max(0, weightOf(item));
      if (r < 0) return item;
    }
    return items[items.length - 1];
  }
}

/** 文字列から種を作る（部屋IDなどから決定的に盤面を作るため）。FNV-1a。 */
export function seedFromString(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** 1つの種から用途別の独立した種を作る。市場とイベントの乱数を分けて、比較シミュレーションを公平にする。 */
export function deriveSeed(seed: number, stream: string): number {
  return seedFromString(`${seed >>> 0}:${stream}`);
}
