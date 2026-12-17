import { useState, type FormEvent } from 'react';
import { useAuth } from './AuthContext';
import { errorText, useLang } from '../i18n';
import { USE_MOCK } from '../api/client';
import { Card, Logo } from '../components/Ui';

const DEMO = [
  { role: { en: 'Trader', bn: 'ব্যবসায়ী' }, email: 'trader1@bazaarpulse.demo' },
  { role: { en: 'Regulator', bn: 'নিয়ন্ত্রক' }, email: 'regulator@bazaarpulse.demo' },
];

export default function LoginPage() {
  const { login } = useAuth();
  const { t } = useLang();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const user = await login(email.trim(), password);
      window.location.hash = user.role === 'trader' ? '#/trader' : '#/dashboard';
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page login-page">
      <Card className="login-card">
        <div className="login-head">
          <Logo size={40} />
          <div>
            <h1 className="h1" style={{ fontSize: 26 }}>{t({ en: 'Log in', bn: 'লগ ইন' })}</h1>
            <div className="muted small">{t({ en: 'For traders and regulators', bn: 'ব্যবসায়ী ও নিয়ন্ত্রকদের জন্য' })}</div>
          </div>
        </div>
        <form className="form" onSubmit={submit}>
          <label>
            {t({ en: 'Email', bn: 'ইমেইল' })}
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
          </label>
          <label>
            {t({ en: 'Password', bn: 'পাসওয়ার্ড' })}
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          </label>
          {error && <div className="err" role="alert">{t(errorText(error))}</div>}
          <button className="btn primary" type="submit" disabled={busy}>
            {busy ? t({ en: 'Logging in…', bn: 'লগ ইন হচ্ছে…' }) : t({ en: 'Log in', bn: 'লগ ইন' })}
          </button>
        </form>
        <div className="demo-box">
          <div className="f-l">{t({ en: 'Demo accounts (password: demo1234)', bn: 'ডেমো অ্যাকাউন্ট (পাসওয়ার্ড: demo1234)' })}</div>
          {DEMO.map((d) => (
            <button key={d.email} type="button" className="chip" onClick={() => { setEmail(d.email); setPassword('demo1234'); }}>
              {t(d.role)} · {d.email}
            </button>
          ))}
          {USE_MOCK && (
            <div className="muted small" style={{ marginTop: 8 }}>
              {t({ en: 'Mock mode: no backend needed.', bn: 'মক মোড: ব্যাকএন্ড লাগবে না।' })}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
