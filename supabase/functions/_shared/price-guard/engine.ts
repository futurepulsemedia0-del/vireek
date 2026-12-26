// Pure price-grounding rules shared by the live guard and the post-call verifier. No I/O.

export interface GuardItem {
  pricing_model: string;
  price_cents: number;
  price_max_cents: number | null;
}

export interface Amount { cents: number; text: string; index: number }

const NUM = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?`;
const UNIT = String.raw`(?:dollars?|euros?|pounds|dirhams?|riyals?|liras?|bucks|usd)`;
const SMALL: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const WORD = `(?:${[...Object.keys(SMALL), "hundred", "thousand"].sort((a, b) => b.length - a.length).join("|")})`;

function wordsToNumber(phrase: string): number {
  let total = 0;
  let group = 0;
  for (const w of phrase.toLowerCase().split(/[\s-]+/)) {
    if (w === "hundred") group = (group || 1) * 100;
    else if (w === "thousand") { total += (group || 1) * 1000; group = 0; }
    else group += SMALL[w] ?? 0;
  }
  return total + group;
}

/** Money amounts in `text`: "$1500", "1,500 dollars", "eighty-nine dollars" (number words: English only). */
export function extractAmounts(text: string): Amount[] {
  const found: Amount[] = [];
  const add = (match: RegExpMatchArray, value: number) => {
    const index = match.index ?? 0;
    const end = index + match[0].length;
    const overlaps = found.some((f) => index < f.index + f.text.length && end > f.index);
    const cents = Math.round(value * 100);
    if (!overlaps && Number.isFinite(cents) && cents > 0) found.push({ cents, text: match[0], index });
  };
  const numeric = (s: string) => Number(s.replace(/,/g, ""));
  for (const m of text.matchAll(new RegExp(`[$€£]\\s?(${NUM})`, "g"))) add(m, numeric(m[1]));
  for (const m of text.matchAll(new RegExp(`(?<![\\d.,])(${NUM})\\s?${UNIT}\\b`, "gi"))) add(m, numeric(m[1]));
  const words = new RegExp(`\\b((?:(?:a|${WORD})[\\s-]+(?:and[\\s-]+)?)*${WORD})[\\s-]+${UNIT}\\b`, "gi");
  for (const m of text.matchAll(words)) add(m, wordsToNumber(m[1]));
  return found.sort((a, b) => a.index - b.index);
}

/** An AI may say only what is configured: no rounding. Ranges allow any value inside the range. */
export function isAllowedAmount(
  cents: number,
  context: string,
  items: readonly GuardItem[],
  extraCents: readonly number[] = [],
): boolean {
  if (extraCents.includes(cents)) return true;
  return items.some((item) => {
    const base = item.price_cents;
    if (item.pricing_model === "range") return cents >= base && cents <= (item.price_max_cents ?? base);
    if (item.pricing_model === "hourly" && /\bhours?\b/i.test(context)) {
      return base > 0 && cents % base === 0 && cents / base <= 8;
    }
    return cents === base;
  });
}

/** Sentences about money the caller already owes or mentioned are not price quotes. */
const NOT_A_QUOTE = /\b(balance|invoice|owed?|past due|deposit|refund|you paid|payment of|budget|you said|you mentioned|deductible)\b/i;

export function findUngroundedQuotes(line: string, items: readonly GuardItem[], extraCents: readonly number[]): Amount[] {
  return line
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !NOT_A_QUOTE.test(sentence))
    .flatMap((sentence) => extractAmounts(sentence).filter((a) => !isAllowedAmount(a.cents, sentence, items, extraCents)));
}
