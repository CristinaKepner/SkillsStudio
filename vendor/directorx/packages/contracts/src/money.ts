import { z } from "zod";

const MAX_MICROS = 9_000_000_000_000;

/** Money is CNY in integer micros (millionths of a yuan). No floating-point arithmetic on amounts. */
export const Money = z.strictObject({
  currency: z.literal("CNY"),
  micros: z.int().min(0).max(MAX_MICROS),
});
export type Money = z.infer<typeof Money>;

export const ZERO: Money = Object.freeze({ currency: "CNY", micros: 0 }) as Money;

export function micros(n: number): Money {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError(`invalid micros: ${n}`);
  return { currency: "CNY", micros: n };
}

/** From a decimal yuan literal in code or a price table. Rounds half up to the micro. */
export function yuan(amount: number): Money {
  return micros(Math.round(amount * 1_000_000));
}

export function add(...xs: Money[]): Money {
  return micros(xs.reduce((s, m) => s + m.micros, 0));
}

export function sub(a: Money, b: Money): Money {
  return micros(Math.max(0, a.micros - b.micros));
}

export function gt(a: Money, b: Money): boolean {
  return a.micros > b.micros;
}

/** Multiply by a rational factor and round up to the micro, so a computed price is never under-stated. */
export function mulCeil(m: Money, numerator: number, denominator = 1): Money {
  return micros(Math.ceil((m.micros * numerator) / denominator));
}

/** ¥1.23 · two decimals by default; small amounts keep enough digits to stay non-zero. */
export function format(m: Money, digits = 2): string {
  const y = m.micros / 1_000_000;
  if (m.micros > 0 && y < 0.01) return `¥${y.toFixed(4)}`;
  return `¥${y.toFixed(digits)}`;
}
