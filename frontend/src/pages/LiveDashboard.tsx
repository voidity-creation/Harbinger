import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/endpoints';
import type { AlertItem, Commodity, OverviewItem, RadarEvent, RadarImpact, SimulationResult } from '../api/types';
import AlertList from '../components/shock/AlertList';
import Radar from '../components/shock/Radar';
import Simulator from '../components/shock/Simulator';
import Outlook from '../components/dashboard/Outlook';
import ReportsPanel from '../components/reports/ReportsPanel';
import '../components/shock/shock.css';
import ErrorBox from '../components/ErrorBox';
import Loading from '../components/Loading';
import { STATUS_TONE, Tag } from '../components/Ui';
import { STATUS_TEXT } from '../data';
import { useLang } from '../i18n';

interface Data {
  commodities: Commodity[];
  overview: OverviewItem[];
  alerts: AlertItem[];
  events: RadarEvent[];
}

const REFRESH_MS = 60_000; // new alerts from the hourly jobs appear without reloading the page

/** Regulator dashboard with real numbers from the backend (shown when VITE_USE_MOCK=false). */
export default function LiveDashboard() {
  const { t, n } = useLang();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState('');
  const [result, setResult] = useState<SimulationResult | null>(null);

  const load = useCallback(async () => {
    try {
      const [commodities, overview, alerts, events] = await Promise.all([api.commodities(), api.overview(), api.alerts(), api.radarEvents()]);
      setData({ commodities, overview, alerts, events });
      setSelected((s) => s || (commodities.find((c) => c.id === 'sugar') ?? commodities[0])?.id || '');
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  if (!data) return <div className="page dash">{error ? <ErrorBox message={error} onRetry={load} /> : <Loading />}</div>;

  const current = data.commodities.find((c) => c.id === selected);
  const pick = (id: string) => {
    setSelected(id);
    setResult(null);
  };
  const showResult = async (r: SimulationResult) => {
    setSelected(r.commodityId);
    setResult(r);
    await load();
  };
  const onImpact = async (impacts: RadarImpact[]) => {
    const sim = impacts.map((i) => i.simulation).find((s) => s && s.pipelineLostT > 0);
    if (sim) await showResult(sim);
    else await load();
  };
  const shocks = data.overview.flatMap((o) => (o.activeShock && !o.activeShock.simulated ? [o.activeShock] : []));

  return (
    <div className="page dash">
      <div className="page-head">
        <div>
          <div className="kicker">{t({ en: 'Ministry of Commerce · national view', bn: 'বাণিজ্য মন্ত্রণালয় · জাতীয় চিত্র' })}</div>
          <h1 className="h1">{t({ en: 'Regulator dashboard', bn: 'নিয়ন্ত্রক ড্যাশবোর্ড' })}</h1>
        </div>
      </div>
      {error && <div style={{ marginBottom: 18 }}><ErrorBox message={error} onRetry={load} /></div>}

      {shocks.map((shock) => (
        <div className="radar" role="status" key={shock.alertId}>
          <div className="radar-dot" />
          <div>
            <div className="radar-h">{t({ en: 'ACTIVE SHOCK', bn: 'সক্রিয় শক' })}</div>
            <div className="radar-q">{t({ en: shock.title, bn: shock.titleBn })}</div>
            <div className="radar-s">{t({ en: shock.body, bn: shock.bodyBn })}</div>
          </div>
        </div>
      ))}

      <div className="grid g3 kpis sk-kpis">
        {data.overview.map((o) => {
          const c = data.commodities.find((x) => x.id === o.commodityId);
          if (!c) return null;
          const tone = STATUS_TONE[o.status];
          return (
            <button key={o.commodityId} className={`card kpi ${selected === o.commodityId ? 'sel' : ''}`} aria-pressed={selected === o.commodityId} onClick={() => pick(o.commodityId)}>
              <div className="kpi-top">
                <span className="kpi-name">{t({ en: c.nameEn, bn: c.nameBn })}</span>
                <Tag tone={tone}>{t(STATUS_TEXT[o.status])}</Tag>
              </div>
              <div className={`kpi-val c-${tone}`}>
                {n(o.daysOfSupply, 1)}
                <small>{t({ en: ' days of supply', bn: ' দিনের সরবরাহ' })}</small>
              </div>
              <div className="meter"><i className={`bg-${tone}`} style={{ width: `${Math.min(100, (o.daysOfSupply / 90) * 100)}%` }} /></div>
              <div className="kpi-sub">
                {t({ en: 'Stock', bn: 'মজুদ' })} {n(o.stockT)} {t({ en: 't', bn: 'টন' })} · {t({ en: 'On order', bn: 'অর্ডারে' })} {n(o.pipelineT)} {t({ en: 't', bn: 'টন' })}
              </div>
              {o.activeShock && (
                <div className="sk-note">
                  {o.activeShock.simulated
                    ? t({ en: 'Simulation running: the number above is the real one, without the shock.', bn: 'সিমুলেশন চলছে: উপরের সংখ্যাটি শক ছাড়া প্রকৃত সংখ্যা।' })
                    : t({ en: 'Includes imports that may not arrive. See the alert.', bn: 'যে আমদানি নাও আসতে পারে তা সহ। সতর্কবার্তা দেখুন।' })}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {current && <Outlook commodity={current} shocked={data.overview.some((o) => o.commodityId === current.id && !!o.activeShock && !o.activeShock.simulated)} refresh={data} />}

      <div className="grid sk-main">
        {current && (
          <Simulator
            commodity={current}
            result={result}
            onResult={(r) => void showResult(r)}
            hasSimulation={data.alerts.some((a) => a.simulated)}
            onReset={async () => {
              await api.resetSimulation();
              setResult(null);
              await load();
            }}
          />
        )}
        <Radar events={data.events} commodities={data.commodities} onImpact={onImpact} />
      </div>

      {current && <ReportsPanel commodity={current} refresh={data} />}

      <AlertList alerts={data.alerts} onChanged={load} />
    </div>
  );
}
