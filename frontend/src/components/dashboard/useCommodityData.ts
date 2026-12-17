import { useEffect, useState } from 'react';

/**
 * Loads something for one commodity, and again whenever the dashboard refreshes.
 * While a new answer loads the old one stays visible, but never for a different commodity.
 */
export function useCommodityData<T>(commodityId: string, refresh: unknown, load: (id: string) => Promise<T>) {
  const [state, setState] = useState<{ id: string; data: T | null; error: string; status: number }>({ id: '', data: null, error: '', status: 0 });
  useEffect(() => {
    let current = true; // ignore a slow answer for a commodity that is no longer selected
    load(commodityId)
      .then((data) => current && setState({ id: commodityId, data, error: '', status: 200 }))
      .catch((e: Error & { status?: number }) => current && setState({ id: commodityId, data: null, error: e.message, status: e.status ?? 0 }));
    return () => { current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commodityId, refresh]);
  const mine = state.id === commodityId;
  return { data: mine ? state.data : null, error: mine ? state.error : '', status: mine ? state.status : 0, loading: !mine };
}
