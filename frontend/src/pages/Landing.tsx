import { useLang } from '../i18n';
import { Card, PulseLine, Tag } from '../components/Ui';

const STATS = [
  {
    tone: 'r' as const,
    big: { en: 'Tk 3.5 cr', bn: '৩.৫ কোটি টাকা' },
    text: {
      en: 'extra paid by consumers every day during the late-2025 onion price spike (CAB estimate)',
      bn: '২০২৫ সালের শেষে পেঁয়াজের দাম বাড়ার সময় ভোক্তারা প্রতিদিন যত টাকা বেশি দিয়েছেন (ক্যাবের হিসাব)',
    },
  },
  {
    tone: 'a' as const,
    big: { en: '~90%', bn: '~৯০%' },
    text: {
      en: 'of edible oil is imported, and 4 business groups bring in about 80% of it',
      bn: 'ভোজ্যতেল আমদানি করা হয়, যার প্রায় ৮০% আনে মাত্র ৪টি ব্যবসায়ী গ্রুপ',
    },
  },
  {
    tone: 'a' as const,
    big: { en: '>95%', bn: '>৯৫%' },
    text: {
      en: 'of the ~20 lakh tonnes of sugar Bangladesh uses each year is imported',
      bn: 'বাংলাদেশে বছরে ব্যবহৃত প্রায় ২০ লাখ টন চিনির আমদানিনির্ভরতা',
    },
  },
];

const STEPS = [
  {
    h: { en: 'Log', bn: 'লগ' },
    p: {
      en: 'Cold storages, importers and shops record stock in and out in seconds.',
      bn: 'হিমাগার, আমদানিকারক ও দোকান কয়েক সেকেন্ডে মজুদ প্রবেশ ও বের লিখে রাখে।',
    },
  },
  {
    h: { en: 'Fuse', bn: 'একত্র' },
    p: {
      en: 'One live national ledger: stock by commodity, district and holder.',
      bn: 'একটি লাইভ জাতীয় খতিয়ান: পণ্য, জেলা ও মজুদদার অনুযায়ী মজুদ।',
    },
  },
  {
    h: { en: 'Predict · AI', bn: 'পূর্বাভাস · এআই' },
    p: {
      en: 'AI forecasts shortfalls, flags hoarding and reads the news for export shocks.',
      bn: 'এআই ঘাটতির পূর্বাভাস দেয়, মজুদদারি শনাক্ত করে এবং রপ্তানি-শকের খবর পড়ে।',
    },
  },
  {
    h: { en: 'Act', bn: 'পদক্ষেপ' },
    p: {
      en: 'Regulators release stock and time imports early. Citizens see real supply.',
      bn: 'নিয়ন্ত্রকেরা আগেভাগে মজুদ ছাড়েন ও আমদানি করেন। নাগরিকেরা আসল সরবরাহ দেখেন।',
    },
  },
];

const ROLES = [
  {
    href: '#/dashboard',
    tone: 'g' as const,
    tag: { en: 'For regulators', bn: 'নিয়ন্ত্রকদের জন্য' },
    h: { en: 'Regulator dashboard', bn: 'নিয়ন্ত্রক ড্যাশবোর্ড' },
    p: {
      en: 'Days of supply, hoarding alerts, and a one-click export-ban simulation.',
      bn: 'কত দিনের সরবরাহ আছে, মজুদদারির সতর্কতা এবং এক ক্লিকে রপ্তানি-নিষেধাজ্ঞার সিমুলেশন।',
    },
  },
  {
    href: '#/trader',
    tone: 'b' as const,
    tag: { en: 'For traders', bn: 'ব্যবসায়ীদের জন্য' },
    h: { en: 'Trader stock entry', bn: 'ব্যবসায়ীর মজুদ এন্ট্রি' },
    p: {
      en: 'Scan a lot, log stock in or out, get a free digital stock receipt.',
      bn: 'লট স্ক্যান করুন, মজুদ প্রবেশ বা বের লিখুন, বিনামূল্যে ডিজিটাল মজুদ রসিদ নিন।',
    },
  },
  {
    href: '#/barometer',
    tone: 'a' as const,
    tag: { en: 'For citizens', bn: 'নাগরিকদের জন্য' },
    h: { en: 'Bazaar Barometer', bn: 'বাজার ব্যারোমিটার' },
    p: {
      en: 'Check real supply, fair prices and rumours. Report overcharging.',
      bn: 'আসল সরবরাহ, ন্যায্য দাম ও গুজব যাচাই করুন। বেশি দাম রিপোর্ট করুন।',
    },
  },
];

export default function Landing() {
  const { t, n } = useLang();

  return (
    <div className="page landing">
      <section className="hero">
        <div className="hero-text">
          <div className="hero-tags">
            <Tag tone="g">Aethermind 2026</Tag>
            <Tag tone="b">{t({ en: 'Daily Goods (FMCG) & Retail', bn: 'নিত্যপণ্য (FMCG) ও খুচরা' })}</Tag>
            <Tag tone="a">{t({ en: 'UN SDG Target 2.c', bn: 'জাতিসংঘ এসডিজি লক্ষ্য ২.গ' })}</Tag>
          </div>
          <div className="team">
            {t({ en: 'Team Name:', bn: 'টিমের নাম:' })} <b>Harbinger</b>
          </div>
          <h1>
            Bazaar<span>Pulse</span>
          </h1>
          <p className="lead">
            {t({ en: 'AI that sees essential-goods shortages ', bn: 'এআই যা নিত্যপণ্যের ঘাটতি বাজারে পৌঁছানোর ' })}
            <em>{t({ en: 'before', bn: 'আগেই' })}</em>
            {t({ en: ' they hit the bazaar.', bn: ' দেখতে পায়।' })}
          </p>
          <div className="cta">
            <a className="btn primary" href="#/dashboard">
              {t({ en: 'Open regulator dashboard', bn: 'নিয়ন্ত্রক ড্যাশবোর্ড খুলুন' })} →
            </a>
            <a className="btn ghost" href="#/barometer">
              {t({ en: 'Check today’s supply', bn: 'আজকের সরবরাহ দেখুন' })}
            </a>
          </div>
        </div>
        <PulseLine className="hero-pulse" />
      </section>

      <section className="section">
        <h2 className="h2">
          {t({ en: 'Prices explode ', bn: 'সরবরাহ ফুরানোর ' })}
          <span className="warn">{t({ en: 'before', bn: 'আগেই' })}</span>
          {t({
            en: ' supply runs out, because nobody can see the stock.',
            bn: ' দাম লাফিয়ে বাড়ে, কারণ মজুদ কেউ দেখতে পায় না।',
          })}
        </h2>
        <div className="grid g3">
          {STATS.map((s, i) => (
            <Card key={i} className="stat">
              <div className={`big c-${s.tone}`}>{t(s.big)}</div>
              <p>{t(s.text)}</p>
            </Card>
          ))}
        </div>
        <p className="src">
          {t({
            en: 'Sources: Consumers Association of Bangladesh via UNB (Nov 2025); The Daily Star; Bangladesh Trade and Tariff Commission.',
            bn: 'সূত্র: কনজ্যুমারস অ্যাসোসিয়েশন অব বাংলাদেশ, ইউএনবি (নভেম্বর ২০২৫); দ্য ডেইলি স্টার; বাংলাদেশ ট্রেড অ্যান্ড ট্যারিফ কমিশন।',
          })}
        </p>
      </section>

      <section className="section">
        <h2 className="h2">{t({ en: 'How it works', bn: 'যেভাবে কাজ করে' })}</h2>
        <div className="grid g4 steps">
          {STEPS.map((s, i) => (
            <Card key={i} className={i === 2 ? 'step ai' : 'step'}>
              <div className="n">{n(i + 1)}</div>
              <h3>{t(s.h)}</h3>
              <p>{t(s.p)}</p>
            </Card>
          ))}
        </div>
      </section>

      <section className="section">
        <h2 className="h2">{t({ en: 'Choose a view', bn: 'একটি ভিউ বেছে নিন' })}</h2>
        <div className="grid g3">
          {ROLES.map((r) => (
            <a key={r.href} href={r.href} className="card role">
              <Tag tone={r.tone}>{t(r.tag)}</Tag>
              <h3>{t(r.h)}</h3>
              <p>{t(r.p)}</p>
              <span className="go">{t({ en: 'Open', bn: 'খুলুন' })} →</span>
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}
