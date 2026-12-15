import { useLang } from '../i18n';

export default function Loading({ label }: { label?: string }) {
  const { t } = useLang();
  return (
    <div className="loading" role="status">
      <span className="spinner" />
      <span>{label ?? t({ en: 'Loading…', bn: 'লোড হচ্ছে…' })}</span>
    </div>
  );
}
