import { useSite } from '../content/live-site.ts';
import { useLocale } from '../i18n/index.tsx';

/** Pages promise emails in several places. A demonstration without a mail service has to say that none will come. */
export function NoEmail({ className }: { className?: string }) {
  const { t } = useLocale(), { sendsEmail } = useSite();
  return sendsEmail ? null : <p className={className}>{t.sample.noEmail}</p>;
}
