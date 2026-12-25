import { Link } from 'react-router';
import { useSite } from '../content/live-site.ts';
import { useLocale } from '../i18n/index.tsx';

export const Mark = () => <svg width="24" height="24" viewBox="0 0 22 22" aria-hidden="true"><path d="M0 0H22V6H14V12H7V22H0Z" fill="currentColor" /></svg>;

export function Logo() {
  const { to } = useLocale(), { name } = useSite();
  return <Link to={{ pathname: to('home'), hash: '#home' }} className="flex items-center gap-[11px] text-[1.375rem] font-[750] [font-stretch:122%]"><Mark /><span>{name}</span></Link>;
}
