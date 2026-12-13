/**
 * "Similar past cases": TF-IDF + cosine similarity over a resolved-case library.
 *
 * Each case becomes a bag of features:
 *   - words of the narration (digits and reference numbers dropped, so "NEFT CR UTR NWBKN…" → neft, utr …)
 *   - the break type, counted 3× so the kind of problem dominates
 *   - an amount band, counted 2× (₹10 K / ₹1 L / ₹10 L boundaries)
 *   - the process
 * Feature weights are term frequency × inverse document frequency over the library, so words that appear in
 * every case ("cr", "dr") count for little and distinctive ones ("reversal", "chargeback") count for a lot.
 * Similarity is the cosine of the two weight vectors (0–1), shown as a percentage.
 */
import type { BreakType, ProcessCode } from "./types";

export interface CaseLike {
  narration: string;
  breakType: BreakType;
  amount: number;
  process: ProcessCode;
}

const STOP = new Set(["the", "and", "for", "from", "with", "via", "ref", "txn", "no", "to", "by", "of", "a", "in"]);

export function amountBand(amount: number): string {
  if (amount < 10000) return "lt10k";
  if (amount < 100000) return "10k-1l";
  if (amount < 1000000) return "1l-10l";
  return "gt10l";
}

export const BAND_LABEL: Record<string, string> = { lt10k: "under ₹10 K", "10k-1l": "₹10 K–₹1 L", "1l-10l": "₹1 L–₹10 L", gt10l: "above ₹10 L" };

/** Narration words: letters only, 2+ chars, without stop words; reference-like tokens (mixed letters+digits) are dropped. */
export function tokenize(text: string): string[] {
  return (text || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2 && !/\d/.test(w) && !STOP.has(w));
}

export function features(c: CaseLike): string[] {
  const bt = `bt:${c.breakType}`;
  const band = `amt:${amountBand(c.amount)}`;
  return [...tokenize(c.narration), bt, bt, bt, band, band, `proc:${c.process}`];
}

export type Vector = Map<string, number>;

export interface Index<T> {
  items: T[];
  idf: Map<string, number>;
  vectors: Vector[];
}

function tf(feats: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const f of feats) m.set(f, (m.get(f) ?? 0) + 1);
  return m;
}

function weigh(counts: Map<string, number>, idf: Map<string, number>, fallbackIdf: number): Vector {
  const v: Vector = new Map();
  for (const [k, n] of counts) v.set(k, (1 + Math.log(n)) * (idf.get(k) ?? fallbackIdf));
  return v;
}

export function cosine(a: Vector, b: Vector): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const [k, x] of a) {
    na += x * x;
    const y = b.get(k);
    if (y) dot += x * y;
  }
  for (const y of b.values()) nb += y * y;
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

export function buildIndex<T extends CaseLike>(items: T[]): Index<T> {
  const counts = items.map((c) => tf(features(c)));
  const df = new Map<string, number>();
  for (const c of counts) for (const k of c.keys()) df.set(k, (df.get(k) ?? 0) + 1);
  const N = items.length;
  const idf = new Map<string, number>();
  for (const [k, d] of df) idf.set(k, Math.log((1 + N) / (1 + d)) + 1); // smoothed idf, always > 0
  return { items, idf, vectors: counts.map((c) => weigh(c, idf, Math.log(1 + N) + 1)) };
}

export interface SimilarCase<T> {
  item: T;
  score: number; // 0..1
  shared: string[]; // human-readable overlapping features
}

export function topSimilar<T extends CaseLike>(query: CaseLike, index: Index<T>, k = 3): SimilarCase<T>[] {
  const N = index.items.length;
  const q = weigh(tf(features(query)), index.idf, Math.log(1 + N) + 1);
  return index.items
    .map((item, i) => ({ item, score: cosine(q, index.vectors[i]) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
    .map((r) => ({ ...r, shared: sharedFeatures(query, r.item) }));
}

function sharedFeatures(a: CaseLike, b: CaseLike): string[] {
  const out: string[] = [];
  if (a.breakType === b.breakType) out.push("same break type");
  if (amountBand(a.amount) === amountBand(b.amount)) out.push(`amount ${BAND_LABEL[amountBand(a.amount)]}`);
  if (a.process === b.process) out.push("same process");
  const words = new Set(tokenize(a.narration));
  const common = [...new Set(tokenize(b.narration))].filter((w) => words.has(w)).slice(0, 3);
  if (common.length) out.push(`words: ${common.join(", ")}`);
  return out;
}
