import * as Dialog from '@radix-ui/react-dialog';
import { useRef, type ReactNode } from 'react';
import type { FieldName } from '../building/colour.ts';
import { useLocale } from '../i18n/index.tsx';

interface Props { title: string; hideTitle?: boolean; field: FieldName | 'white'; full?: boolean; className?: string; open: boolean; onOpenChange: (open: boolean) => void;
  /** Where focus goes on close. By default, back to what opened the panel, or to the page if that is gone. */
  returnTo?: () => HTMLElement | null;
  children: ReactNode }

/** Panel that slides over the page. Focus is kept inside and returned on close. */
export function Sheet({ title, hideTitle, field, full, className = '', open, onOpenChange, returnTo, children }: Props) {
  const { t } = useLocale(), opener = useRef<HTMLElement>(null);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="sheet-overlay" />
        <Dialog.Content className={`sheet field ${full ? 'full' : ''} ${className}`} data-field={field} aria-describedby={undefined}
          onOpenAutoFocus={() => { opener.current = document.activeElement as HTMLElement; }}
          onCloseAutoFocus={(e) => { e.preventDefault(); const back = returnTo?.() ?? opener.current; (back?.isConnected ? back : document.getElementById('content'))?.focus({ preventScroll: true }); }}>
          <div className="flex items-start justify-between gap-6 p-(--gutter) pb-0 max-lg:pt-5">
            <Dialog.Title className={hideTitle ? 'sr-only' : 'title-3'}>{title}</Dialog.Title>
            <Dialog.Close className="button line ml-auto shrink-0">{t.nav.close}</Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
