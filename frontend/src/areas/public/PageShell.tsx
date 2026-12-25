import type { ReactNode } from 'react';
import { FIELD, type FieldName } from '../../building/colour.ts';
import { SiteFooter } from './SiteFooter.tsx';
import { SiteHeader } from './SiteHeader.tsx';

/** Ordinary page: a header on a flat field, content, footer. */
export function PageShell({ field, children }: { field: FieldName; children: ReactNode }) {
  const dark = field === 'blueprint' || field === 'ink';
  return (
    <div style={{ '--head': FIELD[field] } as React.CSSProperties} className={dark ? '[&>header]:[--ink:#fff]' : ''}>
      <SiteHeader />
      <main id="content" tabIndex={-1} className="outline-none">{children}</main>
      <SiteFooter />
    </div>
  );
}
