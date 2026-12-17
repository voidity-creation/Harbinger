import type { Commodity } from '../../api/types';
import DivisionCard from './DivisionCard';
import ForecastCard from './ForecastCard';
import PriceCard from './PriceCard';
import './dashboard.css';

/** The everyday picture of the selected commodity: what is coming, where it is short, what it costs. */
export default function Outlook({ commodity, shocked, refresh }: { commodity: Commodity; shocked: boolean; refresh: unknown }) {
  return (
    <div className="grid ol">
      <ForecastCard commodity={commodity} shocked={shocked} refresh={refresh} />
      <DivisionCard commodity={commodity} refresh={refresh} />
      <PriceCard commodity={commodity} refresh={refresh} />
    </div>
  );
}
