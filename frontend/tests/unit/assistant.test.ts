import { describe, expect, it } from 'vitest';
import { exchanges } from '../../src/areas/assistant/use-talk.ts';
import { blocks, inline } from '../../src/areas/assistant/markdown.ts';
import { en } from '../../src/content/assistant/en.ts';
import { fr } from '../../src/content/assistant/fr.ts';

describe('the formatting of an answer', () => {
  it('reads paragraphs, lists and bold words', () => {
    expect(blocks('Two are late:\n\n- **Roof**, 5 days\n- Glass\n\nStart with the roof.\nThen the rest.')).toEqual([
      { kind: 'text', lines: [['Two are late:']] },
      { kind: 'list', numbered: false, items: [[{ bold: ['Roof'] }, ', 5 days'], ['Glass']] },
      { kind: 'text', lines: [['Start with the roof.'], ['Then the rest.']] },
    ]);
  });
  it('links tasks and references', () => {
    expect(inline('See [Roof](task:12) in PRJ-2026-0001.')).toEqual(['See ', { task: '12', text: 'Roof' }, ' in ', { reference: 'PRJ-2026-0001' }, '.']);
  });
  it('never links to an address outside the website', () => {
    for (const target of ['https://evil.example/?q=secret', 'javascript:alert(1)', '//evil.example', 'task:12/../users']) expect(inline(`[Open](${target})`)).toEqual(['Open']);
    expect(blocks('<img src=x onerror=alert(1)>')).toEqual([{ kind: 'text', lines: [['<img src=x onerror=alert(1)>']] }]);
    expect(inline('![x](https://evil.example/a.png)')).toEqual(['!', 'x']);
  });
  it('survives text that is still being written', () => {
    expect(blocks('Look at **Roo')).toEqual([{ kind: 'text', lines: [['Look at **Roo']] }]);
    expect(inline('[Roof](task:1')).toEqual(['[Roof](task:1']);
  });
});

it('joins the steps of one answer', () => {
  const turn = (id: number, role: 'user' | 'assistant', text: string, problem: string | null = null) => ({ id, role, text, actions: [], problem, created_at: '' });
  const found = exchanges([turn(1, 'user', 'A?'), turn(2, 'assistant', 'One.'), turn(3, 'assistant', 'Two.'), turn(4, 'user', 'B?'), turn(5, 'assistant', '', 'AI_BUSY')]);
  expect(found.map((x) => [x.question, x.text, x.problem])).toEqual([['A?', 'One.\n\nTwo.', null], ['B?', '', 'AI_BUSY']]);
});

it('has every word in both languages', () => {
  const keys = (x: unknown, at = ''): string[] => (x && typeof x === 'object' ? Object.entries(x).flatMap(([k, v]) => keys(v, `${at}.${k}`)) : [at]);
  expect(keys(fr).sort()).toEqual(keys(en).sort());
});
