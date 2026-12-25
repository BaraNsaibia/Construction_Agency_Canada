import { NavLink } from 'react-router';
import { Icon, type IconName } from './Icon.tsx';

export interface Tab { to: string; label: string; icon: IconName; end?: boolean; /** How many things wait there. */ count?: number; about?: string }

/** The pages that people open most, within reach of the thumb. Everything else is behind Menu. Only below the width at which the menu stands beside the page. */
export const TabBar = ({ tabs, label, menu, onMenu }: { tabs: Tab[]; label: string; menu: string; onMenu: () => void }) => (
  <nav className="tab-bar lg:hidden" aria-label={label}>
    {tabs.map((x) => (
      <NavLink key={x.to} to={x.to} end={x.end} aria-description={x.count ? x.about : undefined}>
        <span className="relative"><Icon name={x.icon} />{!!x.count && <span className="count" aria-hidden="true">{x.count > 99 ? '99+' : x.count}</span>}</span>{x.label}
      </NavLink>
    ))}
    <button type="button" aria-haspopup="dialog" onClick={onMenu}><Icon name="menu" />{menu}</button>
  </nav>
);
