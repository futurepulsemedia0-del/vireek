/** Locale-bound formatters for the Overview page. `locale` is the full BCP-47 tag from `useFormat().locale`. */
export interface OvFmt {
  nf: (n: number, o?: Intl.NumberFormatOptions) => string;
  money: (n: number) => string;
  pct: (n: number, d?: number) => string;
  dfmt: (d: Date, o: Intl.DateTimeFormatOptions) => string;
  tfmt: (hh: number, mm?: number) => string;
  time: (d: Date) => string;
  dur: (s: number) => string;
  rtf: Intl.RelativeTimeFormat;
}

export function makeFmt(locale: string, currency = 'USD'): OvFmt {
  const nf = (n: number, o?: Intl.NumberFormatOptions) => new Intl.NumberFormat(locale, o).format(n);
  const dfmt = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, o).format(d);
  const hm: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hour12: false };
  return {
    nf,
    money: (n) => nf(n, { style: 'currency', currency, maximumFractionDigits: 0 }),
    pct: (n, d = 0) => nf(n / 100, { style: 'percent', maximumFractionDigits: d, minimumFractionDigits: d }),
    dfmt,
    tfmt: (hh, mm = 0) => dfmt(new Date(2026, 0, 1, hh, mm), hm),
    time: (d) => dfmt(d, hm),
    dur: (s) => nf(Math.floor(s / 60)) + ':' + nf(s % 60, { minimumIntegerDigits: 2 }),
    rtf: new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }),
  };
}
