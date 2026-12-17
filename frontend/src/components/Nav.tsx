import { useState } from 'react';
import type { Route } from '../App';
import { useLang } from '../i18n';
import { Logo } from './Ui';
import { useAuth } from '../auth/AuthContext';
import { USE_MOCK } from '../api/client';

const LINKS: { route: Route; en: string; bn: string }[] = [
  { route: 'home', en: 'Home', bn: 'হোম' },
  { route: 'dashboard', en: 'Regulator', bn: 'নিয়ন্ত্রক' },
  { route: 'trader', en: 'Trader', bn: 'ব্যবসায়ী' },
  { route: 'barometer', en: 'Bazaar Barometer', bn: 'বাজার ব্যারোমিটার' },
];

export default function Nav({ route }: { route: Route }) {
  const { lang, setLang, t } = useLang();
  const [open, setOpen] = useState(false);
  const { user, logout } = useAuth();

  return (
    <header className="nav">
      <a className="brand" href="#/" onClick={() => setOpen(false)}>
        <Logo />
        <span>
          Bazaar<b>Pulse</b>
        </span>
      </a>

      <button className="burger" aria-label={t({ en: 'Menu', bn: 'মেনু' })} aria-expanded={open} onClick={() => setOpen(!open)}>
        <span />
        <span />
        <span />
      </button>

      <nav className={open ? 'links open' : 'links'}>
        {LINKS.map((l) => (
          <a
            key={l.route}
            href={l.route === 'home' ? '#/' : `#/${l.route}`}
            className={route === l.route ? 'active' : ''}
            onClick={() => setOpen(false)}
          >
            {t(l)}
          </a>
        ))}
        {USE_MOCK && <span className="pill sample">{t({ en: 'Mock data', bn: 'নমুনা ডেটা' })}</span>}
        {user ? (
          <button className="nav-auth" onClick={() => { setOpen(false); logout(); }}>
            {t({ en: 'Log out', bn: 'লগ আউট' })}
          </button>
        ) : (
          <a href="#/login" className={route === 'login' ? 'active' : ''} onClick={() => setOpen(false)}>
            {t({ en: 'Log in', bn: 'লগ ইন' })}
          </a>
        )}
        <div className="toggle" role="group" aria-label={t({ en: 'Language', bn: 'ভাষা' })}>
          <button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>
            EN
          </button>
          <button className={lang === 'bn' ? 'on' : ''} onClick={() => setLang('bn')}>
            বাং
          </button>
        </div>
      </nav>
    </header>
  );
}
