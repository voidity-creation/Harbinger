import { useEffect, type ReactNode } from 'react';
import { useAuth } from './AuthContext';
import type { Role } from '../api/types';
import Loading from '../components/Loading';
import { useLang } from '../i18n';

/** Shows children only to logged-in users with one of the given roles. Otherwise sends them to the login page. */
export default function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user, loading } = useAuth();
  const { t } = useLang();
  const allowed = !!user && roles.includes(user.role);

  useEffect(() => {
    if (!loading && !user) window.location.hash = '#/login';
  }, [loading, user]);

  if (loading) return <div className="page"><Loading /></div>;
  if (!user) return null;
  if (!allowed) {
    return (
      <div className="page">
        <div className="errorbox">
          <b>{t({ en: 'This page is not available for your account.', bn: 'আপনার অ্যাকাউন্টের জন্য এই পাতা নয়।' })}</b>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}
