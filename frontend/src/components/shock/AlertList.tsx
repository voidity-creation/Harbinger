import { useState } from 'react';
import { api } from '../../api/endpoints';
import type { AlertAction, AlertItem } from '../../api/types';
import { errorText, useLang } from '../../i18n';
import { ACTION_TEXT, DONE_TEXT } from './text';

/** Alerts stored in the database. Every action is saved with the name of the person who did it. */
export default function AlertList({ alerts, onChanged }: { alerts: AlertItem[]; onChanged: () => Promise<void> }) {
  const { t, n, lang } = useLang();
  const [tab, setTab] = useState<'open' | 'done'>('open');
  const [busy, setBusy] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<number, string>>({});

  const open = alerts.filter((a) => a.status === 'open');
  const done = alerts.filter((a) => a.status !== 'open');
  // most urgent first; inside one level the newest first (the order the backend sends)
  const shown = tab === 'open' ? [...open].sort((a, b) => Number(b.level === 'red') - Number(a.level === 'red')) : done;

  const act = async (id: number, action: AlertAction) => {
    setBusy(id);
    setErrors((e) => ({ ...e, [id]: '' }));
    try {
      await api.actOnAlert(id, action);
    } catch (e) {
      setErrors((x) => ({ ...x, [id]: (e as Error).message }));
    }
    await onChanged(); // also after an error: a colleague may have acted already
    setBusy(null);
  };

  return (
    <section>
      <div className="sk-alert-head">
        <h2 className="h2 sm">{t({ en: 'Alerts', bn: 'সতর্কবার্তা' })}</h2>
        <div className="toggle" role="group" aria-label={t({ en: 'Which alerts', bn: 'কোন সতর্কবার্তা' })}>
          <button className={tab === 'open' ? 'on' : ''} aria-pressed={tab === 'open'} onClick={() => setTab('open')}>{t({ en: 'Open', bn: 'খোলা' })} ({n(open.length)})</button>
          <button className={tab === 'done' ? 'on' : ''} aria-pressed={tab === 'done'} onClick={() => setTab('done')}>{t({ en: 'Handled', bn: 'নিষ্পন্ন' })} ({n(done.length)})</button>
        </div>
      </div>
      {shown.length === 0 && <p className="hint">{tab === 'open' ? t({ en: 'No open alerts.', bn: 'কোনো খোলা সতর্কবার্তা নেই।' }) : t({ en: 'Nothing handled yet.', bn: 'এখনও কিছু নিষ্পন্ন হয়নি।' })}</p>}
      <div className="grid g3 alerts">
        {shown.map((a) => (
          <article key={a.id} className={`card alert ${a.status === 'open' ? `al-${a.level}` : ''}`}>
            <div className="al-h">{a.level === 'red' ? '⚠ ' : '● '}{t({ en: a.title, bn: a.titleBn })}</div>
            <p>{t({ en: a.body, bn: a.bodyBn })}</p>
            {a.reasons.length > 0 && (
              <details>
                <summary>{t({ en: 'Why?', bn: 'কেন?' })}</summary>
                <ul className="clean">{(lang === 'bn' ? a.reasonsBn : a.reasons).map((r) => <li key={r}>{r}</li>)}</ul>
              </details>
            )}
            <div className="al-foot">
              {a.confidence !== null && <span className="conf">{t({ en: 'AI confidence', bn: 'এআই নির্ভরযোগ্যতা' })} {n(a.confidence * 100)}%</span>}
              {a.status !== 'open' && a.action && (
                <span className="done">✓ {t(DONE_TEXT[a.action])}{a.actionedByName ? ` · ${a.actionedByName}` : ''}{a.status === 'dismissed' && a.action !== 'dismiss' ? ` · ${t({ en: 'closed', bn: 'বন্ধ' })}` : ''}</span>
              )}
              {a.allowedActions.length > 0 && (
                <span className="sk-actions">
                  {a.allowedActions.map((x, i) => (
                    <button key={x} className={i === 0 && a.status === 'open' ? 'btn tiny' : 'sk-link'} disabled={busy !== null} onClick={() => act(a.id, x)}>
                      {a.status === 'actioned' ? t({ en: 'Close: shock is over', bn: 'বন্ধ করুন: শক শেষ' }) : t(ACTION_TEXT[x])}
                    </button>
                  ))}
                </span>
              )}
            </div>
            {errors[a.id] && <div className="err" role="alert">{t(errorText(errors[a.id]))}</div>}
          </article>
        ))}
      </div>
    </section>
  );
}
