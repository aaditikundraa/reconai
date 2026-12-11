// Indian-context formatting helpers: ₹ with lakh/crore grouping, DD-MMM-YYYY dates.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Groups an integer string the Indian way: 4,20,000 / 1,25,00,000 */
function groupIndian(intPart: string): string {
  if (intPart.length <= 3) return intPart;
  const last3 = intPart.slice(-3);
  let rest = intPart.slice(0, -3);
  const parts: string[] = [];
  while (rest.length > 2) {
    parts.unshift(rest.slice(-2));
    rest = rest.slice(0, -2);
  }
  if (rest) parts.unshift(rest);
  return `${parts.join(",")},${last3}`;
}

/** ₹4,20,000.00 (decimals optional) */
export function inr(amount: number, opts: { decimals?: boolean; sign?: boolean } = {}): string {
  const decimals = opts.decimals ?? true;
  const neg = amount < 0;
  const abs = Math.abs(amount);
  const fixed = abs.toFixed(decimals ? 2 : 0);
  const [i, d] = fixed.split(".");
  const body = `₹${groupIndian(i)}${d ? "." + d : ""}`;
  if (neg) return `−${body}`;
  if (opts.sign && amount > 0) return `+${body}`;
  return body;
}

/** Compact: ₹4.2 L, ₹1.25 Cr, ₹85.0 K, ₹950 */
export function inrShort(amount: number): string {
  const neg = amount < 0;
  const a = Math.abs(amount);
  let s: string;
  if (a >= 1e7) s = `₹${trim(a / 1e7)} Cr`;
  else if (a >= 1e5) s = `₹${trim(a / 1e5)} L`;
  else if (a >= 1e3) s = `₹${trim(a / 1e3)} K`;
  else s = `₹${Math.round(a)}`;
  return neg ? `−${s}` : s;
}

function trim(n: number): string {
  const v = n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2);
  return v.replace(/\.?0+$/, "");
}

/** 2026-12-10 → 10-Dec-2026 */
export function fmtDate(iso: string | undefined): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  if (!y || !m || !d) return iso;
  return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
}

/** ISO datetime → 11-Dec-2026 14:32 */
export function fmtDateTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  const dd = String(dt.getDate()).padStart(2, "0");
  const hh = String(dt.getHours()).padStart(2, "0");
  const mm = String(dt.getMinutes()).padStart(2, "0");
  return `${dd}-${MONTHS[dt.getMonth()]}-${dt.getFullYear()} ${hh}:${mm}`;
}

export function pct(n: number, digits = 1): string {
  return `${n.toFixed(digits)}%`;
}

export function daysBetween(aIso: string, bIso: string): number {
  const a = Date.UTC(+aIso.slice(0, 4), +aIso.slice(5, 7) - 1, +aIso.slice(8, 10));
  const b = Date.UTC(+bIso.slice(0, 4), +bIso.slice(5, 7) - 1, +bIso.slice(8, 10));
  return Math.round((b - a) / 86400000);
}

export function addDays(iso: string, days: number): string {
  const d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)));
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Parse many date shapes into ISO yyyy-mm-dd. Returns "" when not a date. */
export function parseDateLoose(v: string): string {
  const s = (v || "").trim();
  if (!s) return "";
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[-/ ]([A-Za-z]{3})[-/ ](\d{4})/);
  if (m) {
    const mi = MONTHS.findIndex((x) => x.toLowerCase() === m![2].toLowerCase());
    if (mi >= 0) return `${m[3]}-${String(mi + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  m = s.match(/^(\d{4})(\d{2})(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return "";
}

export function parseAmount(v: string): number {
  if (v === undefined || v === null) return NaN;
  const s = String(v).replace(/[₹,\s]/g, "").replace(/^INR/i, "");
  if (!s) return NaN;
  return Number(s);
}

export function plural(n: number, word: string, pluralWord?: string): string {
  return `${n} ${n === 1 ? word : pluralWord ?? word + "s"}`;
}
