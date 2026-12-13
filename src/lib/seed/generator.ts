/**
 * Deterministic sample-data generator for Northwind Bank.
 *
 * Produces the four source files (bank statement, UPI/IMPS switch, general ledger, card settlement)
 * plus a "changed format" switch file, with the 8 break types deliberately planted. The planted
 * breaks are returned as a `truth` manifest so tests can check the engine finds each of them.
 *
 * Run `npm run seed` to (re)write the CSVs in public/sample-data/.
 */
import type { BreakType, ProcessCode } from "../types";
import { BUSINESS_DATE, PROCESS_MAP } from "../constants";
import { addDays } from "../format";

export interface BankRow { txn_date: string; value_date: string; amount: string; dr_cr: "DR" | "CR"; narration: string; bank_ref: string }
export interface SwitchRow { txn_datetime: string; amount: string; rrn: string; utr: string; status: string; merchant_id: string }
export interface GlRow { posting_date: string; gl_account: string; amount: string; dr_cr: "DR" | "CR"; voucher_no: string; description: string }
export interface CardRow { settlement_date: string; merchant_id: string; gross: string; fees: string; net: string; batch_id: string }

export interface TruthEntry { source: "bank" | "switch" | "gl" | "card"; row: number; type: BreakType; group: string }

export interface SeedData {
  bank: BankRow[];
  switchRows: SwitchRow[];
  gl: GlRow[];
  card: CardRow[];
  switchV2: Record<string, string>[];
  truth: TruthEntry[];
  /** internal transaction key per row (same key = same underlying transaction); used by the results scripts to spot false matches */
  keys: { bank: string[]; switchRows: string[]; gl: string[]; card: string[] };
}

/** Optional knobs for the results scripts. The defaults reproduce the shipped demo data exactly. */
export interface SeedOptions {
  /** multiplier on clean (unbroken) volume, e.g. 0.9 = 10% fewer rows */
  volume?: number;
  /** per-break-type multiplier on how many breaks are planted */
  breakMix?: Partial<Record<BreakType, number>>;
}

type Tagged<T> = T & { _t?: BreakType; _g?: string; _k: string };

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MERCHANTS = ["SWIGGY", "ZOMATO", "BIGBASKET", "RELIANCE RETAIL", "DMART", "CROMA", "NYKAA", "MYNTRA", "IRCTC", "BOOKMYSHOW", "URBAN COMPANY", "CHAI POINT", "APOLLO PHARMACY", "TATA CLIQ", "LENSKART", "BLINKIT"];
const PSPS = ["PAYTM", "PHONEPE", "GPAY", "BHIM", "CRED"];
const PEOPLE = ["RAHUL VERMA", "PRIYA SHARMA", "ANKIT GUPTA", "SNEHA IYER", "VIKAS JAIN", "POOJA NAIR", "ROHAN DAS", "KAVYA REDDY", "ARJUN SINGH", "NEHA KAPOOR", "SAURABH MISHRA", "DIVYA PILLAI"];
const COMPANIES = ["ACME TRADERS PVT LTD", "SHREE GANESH ENTERPRISES", "BHARAT STEEL WORKS", "LOTUS PHARMA LTD", "INDUS LOGISTICS", "SURYA TEXTILES", "KRISHNA AGRO FOODS", "NAVKAR IMPEX", "OM SAI CONSTRUCTIONS", "GLOBAL TECH SOLUTIONS"];

export function generateSeed(seed = 20261210, opts: SeedOptions = {}): SeedData {
  const vol = (n: number) => Math.max(1, Math.round(n * (opts.volume ?? 1)));
  const mix = (t: BreakType, n: number) => Math.max(1, Math.round(n * (opts.breakMix?.[t] ?? 1)));
  const rnd = mulberry32(seed);
  const pick = <T,>(arr: T[]) => arr[Math.floor(rnd() * arr.length)];
  const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
  const digits = (n: number) => Array.from({ length: n }, () => Math.floor(rnd() * 10)).join("");
  const money = (lo: number, hi: number, paise = true) => {
    // log-uniform distribution looks like real payment amounts
    const v = Math.exp(Math.log(lo) + rnd() * (Math.log(hi) - Math.log(lo)));
    return paise ? Math.round(v * 100) / 100 : Math.round(v);
  };
  const fmt = (n: number) => n.toFixed(2);
  const julian = (iso: string) => {
    const d = new Date(iso + "T00:00:00Z");
    const start = Date.UTC(d.getUTCFullYear(), 0, 0);
    return String(Math.floor((d.getTime() - start) / 86400000)).padStart(3, "0");
  };
  const usedRefs = new Set<string>();
  const uniq = (f: () => string) => {
    let r = f();
    while (usedRefs.has(r)) r = f();
    usedRefs.add(r);
    return r;
  };
  const rrn = (date: string) => uniq(() => `${date.slice(3, 4)}${julian(date)}${digits(8)}`);
  const neftUtr = (date: string) => uniq(() => `NWBKN${date.slice(2, 4)}${julian(date)}${digits(6)}`);
  const rtgsUtr = (date: string) => uniq(() => `NWBKR5${date.replace(/-/g, "")}${digits(8)}`);
  const internalRef = () => uniq(() => `S${digits(8)}`);
  const time = () => `${String(int(0, 23)).padStart(2, "0")}:${String(int(0, 59)).padStart(2, "0")}:${String(int(0, 59)).padStart(2, "0")}`;
  const ddmon = (iso: string) => `${iso.slice(8, 10)}${["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"][+iso.slice(5, 7) - 1]}`;

  const bank: Tagged<BankRow>[] = [];
  const sw: Tagged<SwitchRow>[] = [];
  const gl: Tagged<GlRow>[] = [];
  const card: Tagged<CardRow>[] = [];
  let voucherSeq = 10001;
  let k = 0;
  const key = () => `k${++k}`;
  const voucher = (date: string) => `JV${date.slice(2, 4)}${date.slice(5, 7)}${date.slice(8, 10)}${voucherSeq++}`;
  const T = BUSINESS_DATE;
  let groupSeq = 0;
  const group = () => `G${++groupSeq}`;

  // ---------- helpers that emit one "clean" transaction across all the right sources ----------
  interface Opts { date?: string; amount?: number; breakType?: BreakType; noGl?: boolean; noSwitch?: boolean; g?: string }

  const upiOrImps = (process: ProcessCode, o: Opts = {}) => {
    const date = o.date ?? T;
    const isIn = process === "UPI_IN" || process === "IMPS_IN";
    const isUpi = process.startsWith("UPI");
    const amount = o.amount ?? (isUpi ? money(150, isIn ? 90000 : 40000) : money(1000, 200000));
    const r = rrn(date);
    const utr = digits(12);
    const merchant = pick(MERCHANTS);
    const person = pick(PEOPLE);
    const mid = `${isIn ? "M" : "P"}${isUpi ? "UPI" : "IMP"}${digits(6)}`;
    const narration = isUpi
      ? isIn ? `UPI/${r}/${pick(PSPS)}/${merchant}` : `UPI/${r}/P2P/${person}`
      : `IMPS/${isIn ? "P2A" : "P2P"}/${r}/${person}`;
    const kk = key();
    const b: Tagged<BankRow> = { _k: kk, txn_date: date, value_date: date, amount: fmt(amount), dr_cr: isIn ? "CR" : "DR", narration, bank_ref: r };
    bank.push(b);
    let s: Tagged<SwitchRow> | undefined;
    if (!o.noSwitch) {
      s = { _k: kk, txn_datetime: `${date} ${time()}`, amount: fmt(amount), rrn: r, utr, status: "SUCCESS", merchant_id: mid };
      sw.push(s);
    }
    let g: Tagged<GlRow> | undefined;
    if (!o.noGl) {
      g = {
        _k: kk,
        posting_date: date,
        gl_account: PROCESS_MAP[process].gl,
        amount: fmt(amount),
        dr_cr: isIn ? "CR" : "DR",
        voucher_no: voucher(date),
        description: isUpi ? `UPI ${isIn ? "CR SETTL" : "DR"} RRN ${r} ${isIn ? merchant : person}` : `IMPS ${isIn ? "CR" : "DR"} RRN ${r} ${person}`,
      };
      gl.push(g);
    }
    return { b, s, g, r, amount };
  };

  const neftRtgs = (process: ProcessCode, o: Opts = {}) => {
    const date = o.date ?? T;
    const isRtgs = process === "RTGS";
    const isIn = process === "NEFT_IN" || (isRtgs && rnd() < 0.5);
    const amount = o.amount ?? (isRtgs ? money(200000, 4500000) : money(5000, 900000));
    const utr = isRtgs ? rtgsUtr(date) : neftUtr(date);
    const party = pick(COMPANIES);
    const kk = key();
    const b: Tagged<BankRow> = {
      _k: kk,
      txn_date: date,
      value_date: date,
      amount: fmt(amount),
      dr_cr: isIn ? "CR" : "DR",
      narration: `${isRtgs ? "RTGS" : "NEFT"}/${utr}/${party}`,
      bank_ref: utr,
    };
    bank.push(b);
    let g: Tagged<GlRow> | undefined;
    if (!o.noGl) {
      g = {
        _k: kk,
        posting_date: date,
        gl_account: PROCESS_MAP[process].gl,
        amount: fmt(amount),
        dr_cr: isIn ? "CR" : "DR",
        voucher_no: voucher(date),
        description: `${isRtgs ? "RTGS" : "NEFT"} ${isIn ? "CR" : "DR"} UTR ${utr} ${party}`,
      };
      gl.push(g);
    }
    return { b, g, utr, amount, isIn };
  };

  const otherProcess = (process: ProcessCode, o: Opts = {}) => {
    const date = o.date ?? T;
    const prefix: Record<string, string> = { ATM: "NFS", POS: "POS", NACH: "ACH", CTS: "CTS", BBPS: "BBPS", AEPS: "AEPS" };
    const ranges: Record<string, [number, number]> = { ATM: [150000, 1500000], POS: [20000, 400000], NACH: [2000, 60000], CTS: [10000, 500000], BBPS: [5000, 150000], AEPS: [3000, 90000] };
    const amount = o.amount ?? money(...ranges[process]);
    const ref = uniq(() => `${prefix[process]}${date.replace(/-/g, "").slice(2)}${digits(5)}`);
    const isIn = process === "ATM" || process === "POS" || process === "AEPS" || (process === "CTS" && rnd() < 0.5);
    const kk = key();
    const label: Record<string, string> = { ATM: "ATM/NFS SETTL", POS: "POS ACQ SETTL", NACH: "NACH/ACH DR", CTS: "CTS CLG", BBPS: "BBPS SETTL", AEPS: "AEPS SETTL" };
    const b: Tagged<BankRow> = { _k: kk, txn_date: date, value_date: date, amount: fmt(amount), dr_cr: isIn ? "CR" : "DR", narration: `${label[process]}/${ref}`, bank_ref: ref };
    bank.push(b);
    let g: Tagged<GlRow> | undefined;
    if (!o.noGl) {
      g = { _k: kk, posting_date: date, gl_account: PROCESS_MAP[process].gl, amount: fmt(amount), dr_cr: isIn ? "CR" : "DR", voucher_no: voucher(date), description: `${process} SETTL REF ${ref}` };
      gl.push(g);
    }
    return { b, g, ref, amount };
  };

  const batchSeq: Record<string, number> = { RP: 1, VS: 1 };
  const cardSettlement = (process: "RUPAY" | "VISA", o: { date?: string; hideBatch?: boolean; n?: number } = {}) => {
    const date = o.date ?? T;
    const p = process === "RUPAY" ? "RP" : "VS";
    const batch = `${p}${date.slice(5, 7)}${date.slice(8, 10)}-${String(batchSeq[p]++).padStart(2, "0")}`;
    const n = o.n ?? int(3, 6);
    let total = 0;
    const kk = key();
    const rows: Tagged<CardRow>[] = [];
    for (let i = 0; i < n; i++) {
      const gross = money(8000, 90000);
      const fees = Math.round(gross * (process === "RUPAY" ? 0.006 : 0.0175) * 1.18 * 100) / 100;
      const net = Math.round((gross - fees) * 100) / 100;
      total = Math.round((total + net) * 100) / 100;
      const r: Tagged<CardRow> = { _k: kk, settlement_date: date, merchant_id: `${p}M${digits(6)}`, gross: fmt(gross), fees: fmt(fees), net: fmt(net), batch_id: batch };
      rows.push(r);
      card.push(r);
    }
    const ref = o.hideBatch ? internalRef() : batch;
    const narration = o.hideBatch
      ? `${process === "RUPAY" ? "RUPAY" : "VISA"} SETTLEMENT CR ${ddmon(date)} MERCHANT POOL`
      : `${process === "RUPAY" ? "RUPAY SETTL" : "VISA SETTL"} CR BATCH ${batch}`;
    const b: Tagged<BankRow> = { _k: kk, txn_date: date, value_date: date, amount: fmt(total), dr_cr: "CR", narration, bank_ref: ref };
    bank.push(b);
    gl.push({ _k: kk, posting_date: date, gl_account: PROCESS_MAP[process].gl, amount: fmt(total), dr_cr: "CR", voucher_no: voucher(date), description: `${process} SETTL CR REF ${ref}` });
    return { b, rows, total };
  };

  // ------------------------------------------------ clean volume ------------------------------------------------
  for (let i = 0; i < vol(112); i++) upiOrImps("UPI_IN");
  for (let i = 0; i < vol(66); i++) upiOrImps("UPI_OUT");
  for (let i = 0; i < vol(36); i++) upiOrImps("IMPS_IN");
  for (let i = 0; i < vol(28); i++) upiOrImps("IMPS_OUT");
  for (let i = 0; i < vol(22); i++) neftRtgs("NEFT_IN");
  for (let i = 0; i < vol(16); i++) neftRtgs("NEFT_OUT");
  for (let i = 0; i < vol(8); i++) neftRtgs("RTGS");
  for (let i = 0; i < vol(16); i++) cardSettlement("RUPAY");
  for (let i = 0; i < vol(12); i++) cardSettlement("VISA");
  for (const p of ["ATM", "POS", "NACH", "CTS", "BBPS", "AEPS"] as ProcessCode[]) for (let i = 0; i < vol(5); i++) otherProcess(p);

  // ------------------------------------------------ planted breaks ------------------------------------------------
  const tag = (row: { _t?: BreakType; _g?: string } | undefined, t: BreakType, g: string) => {
    if (row) {
      row._t = t;
      row._g = g;
    }
  };

  // 1. Reference mismatch: bank uses its own internal ref; RRN only inside narration (sometimes truncated / reformatted)
  for (let i = 0; i < mix("REFERENCE_MISMATCH", 26); i++) {
    const proc: ProcessCode = i % 4 === 3 ? "IMPS_IN" : "UPI_IN";
    const date = i < 3 ? addDays(T, -int(1, 2)) : T;
    const x = upiOrImps(proc, { date });
    const g = group();
    x.b.bank_ref = internalRef();
    if (i % 3 === 2) {
      // truncated RRN (last 10 digits only)
      x.b.narration = proc === "UPI_IN" ? `UPI/${x.r.slice(2)}/${pick(PSPS)}/${pick(MERCHANTS)}` : `IMPS/P2A/${x.r.slice(2)}/${pick(PEOPLE)}`;
    } else if (i % 3 === 1) {
      x.b.narration = proc === "UPI_IN" ? `UPI-CR-${x.r}-${pick(PSPS)}@ybl` : `IMPS P2A REF ${x.r} ${pick(PEOPLE)}`;
    }
    tag(x.b, "REFERENCE_MISMATCH", g);
  }

  // 2. One-to-many: bank credit = sum of 3–6 merchant settlements, but the bank narration carries no batch id
  const otm: { proc: "RUPAY" | "VISA"; date: string; n: number }[] = [
    { proc: "RUPAY", date: T, n: 4 },
    { proc: "RUPAY", date: T, n: 5 },
    { proc: "VISA", date: T, n: 3 },
    { proc: "VISA", date: T, n: 6 },
    { proc: "RUPAY", date: addDays(T, -1), n: 4 },
    { proc: "VISA", date: addDays(T, -3), n: 5 }, // large & aged: ~₹2.4 L, 4 days old
    { proc: "RUPAY", date: addDays(T, -2), n: 3 },
  ];
  for (const o of otm) {
    const x = cardSettlement(o.proc, { date: o.date, hideBatch: true, n: o.n });
    const g = group();
    tag(x.b, "ONE_TO_MANY", g);
    x.rows.forEach((r) => tag(r, "ONE_TO_MANY", g));
  }
  // force the aged Visa pool to be large
  {
    const x = card.filter((r) => r._t === "ONE_TO_MANY" && r.settlement_date === addDays(T, -3));
    const targetEach = [52340.5, 47815.25, 49120.0, 45230.75, 46102.4];
    let total = 0;
    x.forEach((r, i) => {
      const gross = targetEach[i % targetEach.length];
      const fees = Math.round(gross * 0.0175 * 1.18 * 100) / 100;
      const net = Math.round((gross - fees) * 100) / 100;
      r.gross = fmt(gross);
      r.fees = fmt(fees);
      r.net = fmt(net);
      total = Math.round((total + net) * 100) / 100;
    });
    const b = bank.find((r) => r._t === "ONE_TO_MANY" && r.txn_date === addDays(T, -3))!;
    b.amount = fmt(total);
    const gRow = gl.find((r) => r._k === b._k)!;
    gRow.amount = fmt(total);
  }

  // 3. Reversal on a different date: NEFT outward returned 1–3 days later
  for (let i = 0; i < mix("REVERSAL", 5); i++) {
    const back = int(1, 3);
    const origDate = addDays(T, -back);
    const x = neftRtgs("NEFT_OUT", { date: origDate, noGl: true });
    x.b.dr_cr = "DR";
    const g = group();
    tag(x.b, "REVERSAL", g);
    const reason = pick(["BENEFICIARY A/C CLOSED", "INVALID ACCOUNT NO", "NAME MISMATCH", "A/C DOES NOT EXIST"]);
    const rev: Tagged<BankRow> = {
      _k: key(),
      txn_date: T,
      value_date: T,
      amount: x.b.amount,
      dr_cr: "CR",
      narration: `NEFT RTN/${x.utr}/${reason}`,
      bank_ref: `RTN${x.utr.slice(-8)}`,
    };
    tag(rev, "REVERSAL", g);
    bank.push(rev);
  }

  // 4. Timing difference: bank value date T+1 vs GL posting T
  for (let i = 0; i < mix("TIMING", 12); i++) {
    const proc: ProcessCode = i < 8 ? "NEFT_IN" : "RTGS";
    const x = neftRtgs(proc);
    x.b.value_date = addDays(T, 1);
    const g = group();
    tag(x.b, "TIMING", g);
    tag(x.g, "TIMING", g);
  }
  // GL posted on T after the last NEFT batch; bank leg arrives in tomorrow's statement
  for (let i = 0; i < 4; i++) {
    const x = neftRtgs("NEFT_OUT");
    const idx = bank.indexOf(x.b);
    bank.splice(idx, 1);
    if (x.g) x.g.description = `${x.g.description} LATE BATCH N24`;
    tag(x.g, "TIMING", group());
  }

  // 5. Missing in GL: present in bank and switch, never posted to the GL
  for (let i = 0; i < mix("MISSING_IN_GL", 14); i++) {
    const proc: ProcessCode = pick(["UPI_IN", "UPI_IN", "UPI_OUT", "IMPS_IN", "IMPS_OUT"]);
    const x = upiOrImps(proc, { noGl: true, date: i < 4 ? addDays(T, -int(1, 6)) : T });
    tag(x.b, "MISSING_IN_GL", group());
  }
  {
    // large & aged: UPI ₹2,15,000 15 days old; RTGS ₹12,50,000 9 days old
    const a = upiOrImps("UPI_IN", { noGl: true, date: addDays(T, -14), amount: 215000 });
    tag(a.b, "MISSING_IN_GL", group());
    const b = neftRtgs("RTGS", { noGl: true, date: addDays(T, -8), amount: 1250000 });
    tag(b.b, "MISSING_IN_GL", group());
  }

  // 6. Duplicate: the same entry posted twice in the GL
  const dupOf = (g: Tagged<GlRow> | undefined, gr: string) => {
    if (!g) return;
    const d: Tagged<GlRow> = { ...g, _k: key(), voucher_no: voucher(g.posting_date) };
    tag(d, "DUPLICATE", gr);
    tag(g, "DUPLICATE", gr);
    gl.push(d);
  };
  for (let i = 0; i < mix("DUPLICATE", 10); i++) {
    const proc: ProcessCode = pick(["UPI_IN", "UPI_OUT", "IMPS_IN", "IMPS_OUT"]);
    const x = upiOrImps(proc, { date: i < 4 ? addDays(T, -int(1, 7)) : T });
    dupOf(x.g, group());
  }
  {
    const x = upiOrImps("IMPS_IN", { date: addDays(T, -11), amount: 560000 }); // ₹5.6 L, 12 days old
    dupOf(x.g, group());
    const y = otherProcess("ATM", { date: addDays(T, -5) });
    dupOf(y.g, group());
  }

  // 7. Amount difference: MDR + 18% GST deducted before credit (e.g. ₹10,000 vs ₹9,982.30)
  for (let i = 0; i < mix("AMOUNT_DIFF", 15); i++) {
    const gross = i === 0 ? 10000 : money(2000, 150000, false);
    const x = upiOrImps("UPI_IN", { amount: gross, date: i < 3 ? addDays(T, -int(1, 2)) : T });
    const fee = Math.round(gross * 0.0015 * 100) / 100;
    const gst = Math.round(fee * 0.18 * 100) / 100;
    x.b.amount = fmt(gross - fee - gst);
    tag(x.b, "AMOUNT_DIFF", group());
  }
  {
    // large & aged RTGS with charges deducted
    const x = neftRtgs("RTGS", { date: addDays(T, -16), amount: 800000 });
    x.b.dr_cr = "CR";
    if (x.g) x.g.dr_cr = "CR";
    const fee = 1200;
    x.b.amount = fmt(800000 - fee - fee * 0.18);
    tag(x.b, "AMOUNT_DIFF", group());
  }

  // 8. Unknown / suspense: vague credits that end up in NEFT suspense (₹4.2 L total in 2190) or general suspense
  const unknown = (date: string, amount: number, narration: string) => {
    const b: Tagged<BankRow> = { _k: key(), txn_date: date, value_date: date, amount: fmt(amount), dr_cr: "CR", narration, bank_ref: internalRef() };
    tag(b, "UNKNOWN_SUSPENSE", group());
    bank.push(b);
  };
  unknown(addDays(T, -5), 300000, "NEFT CR - REMITTER DETAILS NOT AVAILABLE");
  unknown(addDays(T, -2), 85000, "NEFT/CR/UNKNOWN REMITTER");
  unknown(T, 35000, "NEFT INWARD MISC CREDIT");
  unknown(addDays(T, -19), 475000, "BY CLG MISC CR");
  unknown(addDays(T, -4), 12450, "CASH DEP ADJ CR");
  unknown(T, 6800, "BY TRANSFER - DETAILS AWAITED");

  // ------------------------------------------------ switch-only noise ------------------------------------------------
  for (let i = 0; i < 18; i++) {
    const r = rrn(T);
    sw.push({ _k: key(), txn_datetime: `${T} ${time()}`, amount: fmt(money(100, 20000)), rrn: r, utr: digits(12), status: pick(["FAILED", "FAILED", "DECLINED", "TIMEOUT"]), merchant_id: `MUPI${digits(6)}` });
  }

  // ------------------------------------------------ ordering + truth ------------------------------------------------
  const byDate = <T extends object>(arr: Tagged<T>[], f: (r: Tagged<T>) => string) => {
    const withRand = arr.map((r) => ({ r, s: f(r) + String(rnd()).slice(2, 8) }));
    withRand.sort((a, b) => (a.s < b.s ? -1 : a.s > b.s ? 1 : 0));
    return withRand.map((x) => x.r);
  };
  const bankS = byDate(bank, (r) => r.txn_date);
  const swS = byDate(sw, (r) => r.txn_datetime.slice(0, 10));
  const glS = byDate(gl, (r) => r.posting_date);
  const cardS = byDate(card, (r) => r.settlement_date + r.batch_id);


  const strip = <T extends object>(arr: Tagged<T>[]): T[] =>
    arr.map((r) => {
      const { _t, _g, _k, ...rest } = r as Tagged<T> & Record<string, unknown>;
      void _t; void _g; void _k;
      return rest as unknown as T;
    });

  // ------------------------------------------------ three-way breaks (Phase 2) ------------------------------------------------
  // Appended after ordering so every earlier record keeps its row number / id.
  // Switch + GL but no bank credit: NPCI settlement for these RRNs has not reached the bank account yet.
  const tw: [string, string, number, string, string][] = [
    ["2026-12-10 14:02:11", "634410550101", 182500, "MUPI771204", "SWIGGY"],
    ["2026-12-10 16:45:39", "634410550188", 64250, "MUPI771377", "BIGBASKET"],
    ["2026-12-10 18:20:05", "634410550243", 312000, "MIMP551902", "KAVYA TRADERS"],
  ];
  tw.forEach(([dt, r, amt, mid, name], i) => {
    const imps = mid.startsWith("MIMP");
    swS.push({ _k: `tw-s${i}`, txn_datetime: dt, amount: fmt(amt), rrn: r, utr: `9${r.slice(1)}`, status: "SUCCESS", merchant_id: mid } as Tagged<SwitchRow>);
    glS.push({ _k: `tw-g${i}`, posting_date: dt.slice(0, 10), gl_account: imps ? "2103" : "2101", amount: fmt(amt), dr_cr: "CR", voucher_no: `JV2612109${80 + i}`, description: `${imps ? "IMPS" : "UPI"} CR RRN ${r} ${name}` } as Tagged<GlRow>);
  });
  // Bank-only UPI credits: money arrived with an RRN that neither the switch nor the GL knows about.
  const bo: [string, number, string][] = [
    ["634410559917", 145000, "GPAY/RAHUL MEHTA"],
    ["634410559962", 27800, "PHONEPE/ANITA DSOUZA"],
  ];
  bo.forEach(([r, amt, who], i) =>
    bankS.push({ _k: `tw-b${i}`, txn_date: T, value_date: T, amount: fmt(amt), dr_cr: "CR", narration: `UPI/${r}/${who}`, bank_ref: r } as Tagged<BankRow>),
  );

  const truth: TruthEntry[] = [];
  const collect = <T extends object>(arr: Tagged<T>[], source: TruthEntry["source"]) =>
    arr.forEach((r, i) => {
      if (r._t) truth.push({ source, row: i + 1, type: r._t, group: r._g! });
    });
  collect(bankS, "bank");
  collect(swS, "switch");
  collect(glS, "gl");
  collect(cardS, "card");

  const switchRows = strip(swS);
  // "Changed format" switch file: 3 columns renamed, columns reordered, DD/MM/YYYY timestamps
  const switchV2 = switchRows.map((r) => {
    const [d, t] = r.txn_datetime.split(" ");
    return {
      "Retrieval Ref No": r.rrn,
      "Txn Amount (INR)": r.amount,
      status: r.status,
      "Transaction Timestamp": `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)} ${t}`,
      merchant_id: r.merchant_id,
      utr: r.utr,
    };
  });

  const keyOf = <T extends object>(arr: Tagged<T>[]) => arr.map((r) => r._k.replace(/^tw-[sg]/, "tw-sg"));
  const keys = { bank: keyOf(bankS), switchRows: keyOf(swS), gl: keyOf(glS), card: keyOf(cardS) };
  return { bank: strip(bankS), switchRows, gl: strip(glS), card: strip(cardS), switchV2, truth, keys };
}

export const SAMPLE_FILES = [
  { file: "bank_statement.csv", source: "bank" as const },
  { file: "switch_file.csv", source: "switch" as const },
  { file: "general_ledger.csv", source: "gl" as const },
  { file: "card_settlement.csv", source: "card" as const },
];
