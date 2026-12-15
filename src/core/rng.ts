// Injectable, seedable random number generator (mulberry32).
// Its whole state is one 32-bit number so it can live inside saved game state.

export interface Rng {
  /** Returns a float in [0, 1). */
  next(): number;
  /** Current internal state, for serialization. */
  getState(): number;
}

export function createRng(seed: number): Rng {
  let s = seed >>> 0;
  return {
    next() {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    getState() {
      return s;
    },
  };
}

/** True with the given probability (clamped to [0.02, 0.98] so nothing is certain). */
export function chance(rng: Rng, probability: number): boolean {
  const p = Math.min(0.98, Math.max(0.02, probability));
  return rng.next() < p;
}

/** Integer in [min, max] inclusive. */
export function randInt(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng.next() * (max - min + 1));
}

/** Test helper: an RNG that returns the given values in order, then repeats the last. */
export function scriptedRng(values: number[]): Rng {
  let i = 0;
  return {
    next() {
      const v = values[Math.min(i, values.length - 1)] ?? 0;
      i++;
      return v;
    },
    getState() {
      return i;
    },
  };
}
