import { createContext, useContext, useEffect, useState } from 'react';
import Nav from './components/Nav';
import Landing from './pages/Landing';
import Dashboard from './pages/Dashboard';
import LiveDashboard from './pages/LiveDashboard';
import Trader from './pages/Trader';
import Barometer from './pages/Barometer';
import LiveBarometer from './pages/LiveBarometer';
import { useLang } from './i18n';
import LoginPage from './auth/LoginPage';
import RequireRole from './auth/RequireRole';
import { USE_MOCK } from './api/client';

export type Route = 'home' | 'dashboard' | 'trader' | 'barometer' | 'login';

/** Demo state shared by all screens: has the "export ban" scenario been triggered? */
type SimCtx = { shocked: boolean; setShocked: (v: boolean) => void };
const Sim = createContext<SimCtx>({ shocked: false, setShocked: () => {} });
export const useSim = () => useContext(Sim);

function routeFromHash(): Route {
  const h = window.location.hash.replace('#/', '');
  return h === 'dashboard' || h === 'trader' || h === 'barometer' || h === 'login' ? h : 'home';
}

export default function App() {
  const [route, setRoute] = useState<Route>(routeFromHash);
  const [shocked, setShocked] = useState(false);
  const { t, lang } = useLang();

  useEffect(() => {
    const onHash = () => {
      setRoute(routeFromHash());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  return (
    <Sim.Provider value={{ shocked, setShocked }}>
      <div className={`app lang-${lang}`}>
        <Nav route={route} />
        <main>
          {route === 'home' && <Landing />}
          {/* Mock mode: the original sample-data demo. Real backend: live numbers, radar, simulator, alerts. */}
          {route === 'dashboard' && USE_MOCK && <Dashboard />}
          {route === 'dashboard' && !USE_MOCK && (
            <RequireRole roles={['regulator', 'admin']}>
              <LiveDashboard />
            </RequireRole>
          )}
          {route === 'trader' && (
            <RequireRole roles={['trader']}>
              <Trader />
            </RequireRole>
          )}
          {route === 'login' && <LoginPage />}
          {route === 'barometer' && (USE_MOCK ? <Barometer /> : <LiveBarometer />)}
        </main>
        <footer className="foot">
          <span>
            {t({
              en: 'BazaarPulse · Team Harbinger · Aethermind 2026',
              bn: 'বাজারপালস · টিম হারবিঞ্জার · অ্যাথারমাইন্ড ২০২৬',
            })}
          </span>
          <span>
            {t({
              en: 'Demo data for illustration · MIT licence',
              bn: 'প্রদর্শনের জন্য ডেমো ডেটা · MIT লাইসেন্স',
            })}
          </span>
        </footer>
      </div>
    </Sim.Provider>
  );
}
