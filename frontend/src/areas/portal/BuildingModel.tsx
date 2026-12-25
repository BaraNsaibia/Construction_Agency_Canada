import { useMemo, useState } from 'react';
import type { Schemas } from '../../api/client.ts';
import { Loaded } from '../account/Loaded.tsx';
import { useModelText, useNames } from '../model/Panels.tsx';
import { Stage, useSelection } from '../model/Stage.tsx';
import { Tree } from '../model/Tree.tsx';
import { useBuilding, usePortal } from './use-portal.ts';

function Room({ model, reference }: { model: Schemas['ClientModel']; reference: string }) {
  const { t } = usePortal(), m = useModelText(), names = useNames(model.parts, model.level_names), [selected, select] = useSelection();
  const part = useMemo(() => model.parts.find((p) => selected.has(p.key)), [model.parts, selected]);
  return (
    <div className="client-model">
      <Stage url={`/api/v1/portal/projects/${reference}/model/file?revision=${model.revision}`} parts={model.parts} names={names} selected={selected} onSelect={(keys) => select(keys, false)} />
      <p role="status" className="client-model-said">
        {part ? <><b>{part.name === part.key ? names.kind(part.category) : part.name}</b><span>{names.level(part.level)}</span><span className="state"><i data-state={part.status} aria-hidden="true" />{m.state[part.status]}</span></> : t.project.modelHint}
      </p>
      <details className="mt-5"><summary className="text-link cursor-pointer">{t.project.modelList}</summary><div className="mt-4 max-w-xl"><Tree parts={model.parts} names={names} selected={selected} onSelect={(keys) => select(keys, false)} several={false} /></div></details>
    </div>
  );
}

/** The building in 3D, once the team has shared it. The file is several megabytes, so it waits for a click. */
export function BuildingModel({ reference }: { reference: string }) {
  const { t } = usePortal(), m = useModelText(), [open, setOpen] = useState(false), query = useBuilding(open ? reference : null);
  if (!open) return <button type="button" className="button mt-7" onClick={() => setOpen(true)}>{t.project.openModel}</button>;
  return <div className="mt-8"><Loaded query={query}>{(model) => <>{model.is_demonstration && <p className="mb-3 text-base">{m.sample}</p>}<Room key={model.revision} model={model} reference={reference} /></>}</Loaded></div>;
}
