// src/lib/sidecar/valueParsers.ts
//
// Locale-aware money and date parsing for incumbent exports. Pure and deterministic.
//  - Money is returned as INTEGER cents (the repo-wide convention). No floating point is ever used for the
//    amount: digits are handled as strings and rounded half away from zero at the third decimal.
//  - Dates are DATE-ONLY ('YYYY-MM-DD'). A time or UTC offset in the source is ignored on purpose: converting
//    "2026-03-01T23:30:00-08:00" through a timezone would move the invoice to another day.
//  - Ambiguous input (01/02/2026) is never guessed silently: detectDateOrder / detectDecimalSeparator report
//    their confidence so the wizard can force the owner to choose.

export interface ParseFail {
  ok: false;
  code: 'empty' | 'invalid_number' | 'out_of_range' | 'invalid_date' | 'date_format_mismatch' | 'date_out_of_range';
}
export type MoneyResult = { ok: true; cents: number } | ParseFail;
export type DateResult = { ok: true; iso: string } | ParseFail;
export type DecimalHint = 'auto' | '.' | ',';
export type DateOrder = 'ymd' | 'dmy' | 'mdy';

const fail = (code: ParseFail['code']): ParseFail => ({ ok: false, code });

// ----------------------------------------------------------------------------- money

const CURRENCY_CODES = /\b(?:USD|CAD|EUR|GBP|AUD|MXN|CHF)\b/gi;

function groupsValid(intPart: string, sep: string): boolean {
  const escaped = sep === '.' ? '\\.' : sep;
  return new RegExp(`^\\d{1,3}(?:${escaped}\\d{3})+$`).test(intPart) || /^\d+$/.test(intPart);
}

/**
 * "1,234.56", "1.234,56", "$ 1 234,56", "(45.00)", "45.00-", "−12", "USD 9.995" -> cents.
 * decimal='auto' follows the US convention for a lone separator (',' = thousands, '.' = decimal); pass the
 * column's detected separator to override. When both separators occur, the LAST one is the decimal mark.
 */
export function parseMoneyToCents(raw: string, decimal: DecimalHint = 'auto'): MoneyResult {
  let s = raw.normalize('NFKC').trim();
  if (s === '') return fail('empty');
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1).trim();
  }
  s = s.replace(CURRENCY_CODES, '').replace(/[$€£¥]/g, '').replace(/[\s'’_]/g, '');
  if (/^[-−]/.test(s)) {
    negative = !negative;
    s = s.slice(1);
  } else if (s.startsWith('+')) {
    s = s.slice(1);
  }
  if (/[-−]$/.test(s)) {
    negative = !negative;
    s = s.slice(0, -1);
  }
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return fail('invalid_number');

  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  let decSep: '.' | ',' | null = null;
  if (lastDot >= 0 && lastComma >= 0) {
    decSep = lastDot > lastComma ? '.' : ',';
  } else if (lastDot >= 0 || lastComma >= 0) {
    const sep: '.' | ',' = lastDot >= 0 ? '.' : ',';
    const occurrences = s.split(sep).length - 1;
    if (occurrences > 1) decSep = null; // "1.234.567" can only be thousands
    else if (decimal === 'auto') decSep = sep === '.' ? '.' : s.length - s.lastIndexOf(',') - 1 === 3 ? null : ',';
    else decSep = sep === decimal ? sep : null;
  }

  let intPart = s;
  let fracPart = '';
  if (decSep !== null) {
    const at = s.lastIndexOf(decSep);
    intPart = s.slice(0, at);
    fracPart = s.slice(at + 1);
    const thousands = decSep === '.' ? ',' : '.';
    if (intPart.includes(decSep)) return fail('invalid_number');
    if (intPart.includes(thousands) && !groupsValid(intPart, thousands)) return fail('invalid_number');
  } else if (/[.,]/.test(s)) {
    const sep = s.includes(',') ? ',' : '.';
    if (!groupsValid(s, sep)) return fail('invalid_number');
  }
  if (!/^\d*$/.test(fracPart)) return fail('invalid_number');
  const intDigits = intPart.replace(/[.,]/g, '') || '0';
  if (intDigits.replace(/^0+(?=\d)/, '').length > 13) return fail('out_of_range');

  const frac2 = fracPart.slice(0, 2).padEnd(2, '0');
  const roundUp = fracPart.length > 2 && (fracPart[2] as string) >= '5' ? 1 : 0;
  const cents = Number(intDigits) * 100 + Number(frac2) + roundUp;
  return { ok: true, cents: negative && cents !== 0 ? -cents : cents };
}

export interface DecimalDetection {
  separator: '.' | ',';
  confidence: 'certain' | 'assumed' | 'conflict';
}

/** Looks at a column's sample values and reports which character is the decimal mark. */
export function detectDecimalSeparator(samples: readonly string[]): DecimalDetection {
  let commaDecimal = 0;
  let dotDecimal = 0;
  for (const raw of samples) {
    const v = raw.replace(/[^\d.,]/g, '');
    if (/\d,\d{1,2}$/.test(v) || /\d\.\d{3},\d{1,2}$/.test(v)) commaDecimal++;
    else if (/\d\.\d{1,2}$/.test(v) || /\d,\d{3}\.\d{1,2}$/.test(v)) dotDecimal++;
  }
  if (commaDecimal > 0 && dotDecimal > 0) return { separator: commaDecimal > dotDecimal ? ',' : '.', confidence: 'conflict' };
  if (commaDecimal > 0) return { separator: ',', confidence: 'certain' };
  if (dotDecimal > 0) return { separator: '.', confidence: 'certain' };
  return { separator: '.', confidence: 'assumed' };
}

// ----------------------------------------------------------------------------- dates

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11,
  dec: 12, december: 12,
};

function daysInMonth(y: number, m: number): number {
  if (m === 2) return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28;
  return [4, 6, 9, 11].includes(m) ? 30 : 31;
}

function build(y: number, m: number, d: number): DateResult {
  if (y < 1900 || y > 2100) return fail('date_out_of_range');
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return fail('invalid_date');
  return { ok: true, iso: `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` };
}

const fullYear = (yy: string): number => (yy.length === 4 ? Number(yy) : Number(yy) < 70 ? 2000 + Number(yy) : 1900 + Number(yy));

const RE_YMD = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/;
const RE_NUM = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?:[T\s].*)?$/;
const RE_DMON = /^(\d{1,2})[\s-]+([A-Za-z]{3,9})\.?,?[\s-]+(\d{2}|\d{4})$/;
const RE_MOND = /^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/;
const RE_SERIAL = /^(\d{5})(?:\.\d+)?$/;

/** Parses one date to 'YYYY-MM-DD'. `order` only matters for numeric d/m/y shapes; it is never guessed here. */
export function parseDateOnly(raw: string, order: DateOrder): DateResult {
  const s = raw.normalize('NFKC').trim();
  if (s === '') return fail('empty');
  let m = RE_YMD.exec(s);
  if (m) return build(Number(m[1]), Number(m[2]), Number(m[3]));
  m = RE_NUM.exec(s);
  if (m) {
    if (order === 'ymd') return fail('date_format_mismatch');
    const a = Number(m[1]);
    const b = Number(m[2]);
    return order === 'dmy' ? build(fullYear(m[3] as string), b, a) : build(fullYear(m[3] as string), a, b);
  }
  m = RE_DMON.exec(s);
  if (m) {
    const mon = MONTHS[(m[2] as string).toLowerCase()];
    return mon ? build(fullYear(m[3] as string), mon, Number(m[1])) : fail('invalid_date');
  }
  m = RE_MOND.exec(s);
  if (m) {
    const mon = MONTHS[(m[1] as string).toLowerCase()];
    return mon ? build(Number(m[3]), mon, Number(m[2])) : fail('invalid_date');
  }
  m = RE_SERIAL.exec(s);
  if (m) {
    const serial = Math.floor(Number(s)); // Excel 1900 system; the fictitious 1900-02-29 is below the supported window
    if (serial < 20000 || serial > 80000) return fail('date_out_of_range');
    const ms = Date.UTC(1899, 11, 30) + serial * 86_400_000;
    return { ok: true, iso: new Date(ms).toISOString().slice(0, 10) };
  }
  return fail('invalid_date');
}

export interface DateOrderDetection {
  order: DateOrder;
  /** certain: evidence or nothing ambiguous · ambiguous: every numeric date fits both orders · conflict: evidence for both */
  status: 'certain' | 'ambiguous' | 'conflict';
}

/** Chooses DMY vs MDY from a column's samples using values that can only be one of them (a part > 12). */
export function detectDateOrder(samples: readonly string[]): DateOrderDetection {
  let iso = 0;
  let dmy = 0;
  let mdy = 0;
  let both = 0;
  for (const raw of samples) {
    const s = raw.trim();
    if (RE_YMD.test(s)) {
      iso++;
      continue;
    }
    const m = RE_NUM.exec(s);
    if (!m) continue;
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a > 12 && b <= 12) dmy++;
    else if (b > 12 && a <= 12) mdy++;
    else if (a <= 12 && b <= 12 && a !== b) both++;
  }
  if (dmy > 0 && mdy > 0) return { order: dmy >= mdy ? 'dmy' : 'mdy', status: 'conflict' };
  if (dmy > 0) return { order: 'dmy', status: 'certain' };
  if (mdy > 0) return { order: 'mdy', status: 'certain' };
  if (both > 0) return { order: 'mdy', status: 'ambiguous' };
  return { order: iso > 0 ? 'ymd' : 'mdy', status: 'certain' };
}
