import { createContext, useContext, useEffect, useState } from 'react';
import Nav from './components/Nav';
import Landing from './pages/Landing';
import Dashboard from './pages/Dashboard';
import Trader from './pages/Trader';
import Barometer from './pages/Barometer';
import { useLang } from './i18n';

export type Route = 'home' | 'dashboard' | 'trader' | 'barometer';

/** Demo state shared by all screens: has the "export ban" scenario been triggered? */
type SimCtx = { shocked: boolean; setShocked: (v: boolean) => void };
const Sim = createContext<SimCtx>({ shocked: false, setShocked: () => {} });
export const useSim = () => useContext(Sim);

function routeFromHash(): Route {
  const h = window.location.hash.replace('#/', '');
  return h === 'dashboard' || h === 'trader' || h === 'barometer' ? h : 'home';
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
          {route === 'dashboard' && <Dashboard />}
          {route === 'trader' && <Trader />}
          {route === 'barometer' && <Barometer />}
        </main>
        <footer className="foot">
          <span>
            {t({
              en: 'BazaarPulse · Team Harbinger · Aethermind 2026 Round 1 prototype',
              bn: 'বাজারপালস · টিম হারবিঞ্জার · অ্যাথারমাইন্ড ২০২৬ প্রথম রাউন্ডের প্রোটোটাইপ',
            })}
          </span>
          <span>
            {t({
              en: 'Static frontend · all figures are sample data · MIT licence',
              bn: 'স্ট্যাটিক ফ্রন্টএন্ড · সব সংখ্যা নমুনা ডেটা · MIT লাইসেন্স',
            })}
          </span>
        </footer>
      </div>
    </Sim.Provider>
  );
}
