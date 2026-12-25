import { useRef } from 'react';
import { useNavigate } from 'react-router';
import { Render } from '../../../components/Render.tsx';
import { Sheet } from '../../../components/Sheet.tsx';
import type { ServiceId, ServiceText } from '../../../content/types.ts';
import { useLocale } from '../../../i18n/index.tsx';

interface Props { service: { code: string; name: string; summary: string } | null; onClose: () => void; onRequest: (code: string) => void }

export function ServiceSheet({ service: s, onClose, onRequest }: Props) {
  const { t, to } = useLocale(), navigate = useNavigate(), requested = useRef(false);
  if (!s) return null;
  // Services added by the administrator have no picture or longer text here.
  const more = t.services.items[s.code as ServiceId] as ServiceText | undefined;
  return (
    <Sheet title={s.name} field="paper" open returnTo={() => (requested.current ? document.getElementById('request-title') : null)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <div className="px-(--gutter) pt-6 pb-12">
        <p className="text-xl">{s.summary}</p>
        {more && <>
          <div className="field mt-7" data-field={s.code === 'architecture' ? 'blueprint' : 'mist'}><Render name={`service-${s.code}`} alt="" loading="eager" className="block h-auto w-full" /></div>
          <p className="mt-7">{more.description}</p>
          <h3 className="mt-8 mb-2 text-xl">{t.services.includes}</h3>
          <ul>{more.includes.map((x) => <li key={x} className="rule py-2.5">{x}</li>)}</ul>
        </>}
        <button type="button" className="button mt-8" onClick={() => { requested.current = true; onRequest(s.code); void navigate({ pathname: to('home'), hash: '#request' }); }}>{t.services.request}</button>
      </div>
    </Sheet>
  );
}
