import { errorText, useLang } from '../i18n';

export default function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useLang();
  return (
    <div className="errorbox" role="alert">
      <div>
        <b>{t({ en: 'Something went wrong', bn: 'কিছু একটা সমস্যা হয়েছে' })}</b>
        <div className="muted small">{t(errorText(message))}</div>
      </div>
      {onRetry && (
        <button className="btn ghost sm" onClick={onRetry}>
          ↻ {t({ en: 'Try again', bn: 'আবার চেষ্টা করুন' })}
        </button>
      )}
    </div>
  );
}
