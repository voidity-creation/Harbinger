import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type Lang = 'en' | 'bn';
/** A piece of text in both languages. */
export type Txt = { en: string; bn: string };

/** Dates like 14 Dec / ১৪ ডিসেম্বর. Accepts '2026-12-14' and full timestamps. */
export function dayText(value: string, lang: Lang): string {
  const d = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  return d.toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric', month: lang === 'bn' ? 'long' : 'short' });
}

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

type LangCtx = {
  lang: Lang;
  setLang: (l: Lang) => void;
  /** Pick the text for the current language. */
  t: (txt: Txt) => string;
  /** Format a number with thousands separators, in Bangla digits when Bangla is on. */
  n: (value: number, decimals?: number) => string;
};

const Ctx = createContext<LangCtx | null>(null);

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    try {
      return localStorage.getItem('bp-lang') === 'bn' ? 'bn' : 'en';
    } catch {
      return 'en';
    }
  });

  // tells the browser and screen readers which language the page is in, also right after loading
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = (l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem('bp-lang', l);
    } catch {
      /* storage unavailable: keep in memory only */
    }
  };

  const t = (txt: Txt) => txt[lang];

  const n = (value: number, decimals = 0) => {
    const s = value.toLocaleString('en-IN', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    return lang === 'bn' ? s.replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]) : s;
  };

  return <Ctx.Provider value={{ lang, setLang, t, n }}>{children}</Ctx.Provider>;
}

export function useLang() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useLang must be used inside LangProvider');
  return ctx;
}

/** "৯৫.৫" → "95.5", so people can type numbers with a Bangla keyboard. */
export const toEnglishDigits = (s: string): string => s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
export const toBanglaDigits = (s: string): string => s.replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);

/**
 * The backend sends error messages in English. This adds the Bangla version.
 * $1, $2 … are the parts in (brackets) of the pattern, written with Bangla digits.
 */
const ERRORS: [RegExp, string][] = [
  [/^Cannot reach the server/, 'সার্ভারে সংযোগ করা যাচ্ছে না। ব্যাকএন্ড চালু আছে কি?'],
  [/^Wrong email or password/, 'ইমেইল বা পাসওয়ার্ড ভুল'],
  [/password must be|email must be/, 'সঠিক ইমেইল ও পাসওয়ার্ড লিখুন'],
  [/^Please log in first/, 'আগে লগ ইন করুন'],
  [/^Your session has expired/, 'আপনার সেশনের মেয়াদ শেষ। আবার লগ ইন করুন'],
  [/^Your account is not allowed/, 'আপনার অ্যাকাউন্টের এটি ব্যবহারের অনুমতি নেই'],
  [/^This account is not linked to a business/, 'এই অ্যাকাউন্ট কোনো ব্যবসার সঙ্গে যুক্ত নয়'],
  [/^Business not found/, 'ব্যবসাটি পাওয়া যায়নি'],
  [/^Stock-out of ([\d.]+) t exceeds current stock of ([\d.]+) t/, '$1 টন বের করা যাবে না, বর্তমান মজুদ $2 টন'],
  [/lotCode may only contain/, 'লট আইডিতে শুধু ইংরেজি অক্ষর, সংখ্যা ও ড্যাশ (৩–৩০টি) ব্যবহার করুন'],
  [/^The AI service is not reachable/, 'এআই সেবায় সংযোগ করা যাচ্ছে না, তাই শিরোনামটি যাচাই বা সংরক্ষণ হয়নি। এক মিনিট পর আবার চেষ্টা করুন।'],
  [/^Event \d+ already has alerts/, 'এই সংবাদের সতর্কবার্তা আগে থেকেই আছে। সেখানেই ব্যবস্থা নিন।'],
  [/^Alert \d+ is already/, 'এই সতর্কবার্তায় আগেই ব্যবস্থা নেওয়া হয়েছে'],
  [/^No contracted .* so there is nothing to lose/, 'এই মুহূর্তে সেখান থেকে কোনো আমদানি অর্ডারে নেই, তাই হারানোর কিছু নেই।'],
  [/^This price looks like a typing mistake/, 'দামটি ভুল লেখা হয়েছে মনে হচ্ছে। ১ কেজি বা ১ লিটারের দাম লিখুন।'],
  [/^Too many reports/, 'এই সংযোগ থেকে অনেক বেশি রিপোর্ট এসেছে। কয়েক মিনিট পর আবার চেষ্টা করুন।'],
];

export function errorText(message: string): Txt {
  for (const [pattern, bn] of ERRORS) {
    const m = pattern.exec(message);
    if (m) return { en: message, bn: bn.replace(/\$(\d)/g, (_, i) => toBanglaDigits(m[Number(i)] ?? '')) };
  }
  return { en: message, bn: message ? 'অনুরোধটি সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।' : '' };
}
