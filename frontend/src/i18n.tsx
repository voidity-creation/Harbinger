import { createContext, useContext, useState, type ReactNode } from 'react';

export type Lang = 'en' | 'bn';
/** A piece of text in both languages. */
export type Txt = { en: string; bn: string };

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
      return (localStorage.getItem('bp-lang') as Lang) || 'en';
    } catch {
      return 'en';
    }
  });

  const setLang = (l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem('bp-lang', l);
    } catch {
      /* storage unavailable: keep in memory only */
    }
    document.documentElement.lang = l;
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
