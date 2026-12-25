/** The little formatting an answer may use: paragraphs, lists, bold words and links to records.
 *  Everything else stays text. An address outside this website never becomes a link. */
export type Inline = string | { bold: Inline[] } | { task: string; text: string } | { reference: string };
export type Block = { kind: 'text'; lines: Inline[][] } | { kind: 'list'; numbered: boolean; items: Inline[][] };

const PARTS = /\*\*(.+?)\*\*|\[([^\]]+)\]\(((?:[^()\s]|\([^()]*\))*)\)|\b((?:PRJ|REQ|QUO|RES|REM)-\d{4}-\d{4,})\b/;

export function inline(text: string): Inline[] {
  const found: Inline[] = [];
  let rest = text;
  for (let m = rest.match(PARTS); m; m = rest.match(PARTS)) {
    if (m.index) found.push(rest.slice(0, m.index));
    const [whole, bold, label, target, reference] = m;
    if (bold !== undefined) found.push({ bold: inline(bold) });
    else if (reference) found.push({ reference });
    else if (/^task:\d+$/.test(target)) found.push({ task: target.slice(5), text: label });
    else found.push(...inline(label));
    rest = rest.slice(m.index! + whole.length);
  }
  if (rest) found.push(rest);
  return found;
}

export function blocks(text: string): Block[] {
  const found: Block[] = [];
  let open: Block | null = null;
  for (const raw of text.split('\n')) {
    const line = raw.trim(), item = line.match(/^(?:[-*•]|(\d+)[.)])\s+(.*)$/);
    if (!line) { if (open?.kind === 'text') open = null; continue; }
    if (item) {
      const numbered = item[1] !== undefined;
      if (open?.kind !== 'list' || open.numbered !== numbered) found.push(open = { kind: 'list', numbered, items: [] });
      open.items.push(inline(item[2]));
    } else if (open?.kind === 'list' && /^\s/.test(raw)) open.items.at(-1)!.push(' ', ...inline(line));
    else {
      if (open?.kind !== 'text') found.push(open = { kind: 'text', lines: [] });
      open.lines.push(inline(line.replace(/^#{1,6}\s+/, '')));
    }
  }
  return found;
}
