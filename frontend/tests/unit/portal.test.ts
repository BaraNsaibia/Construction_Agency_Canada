import { describe, expect, it } from 'vitest';
import { fileProblem } from '../../src/api/upload.ts';
import { addMonths, companyDay, formats, monthDays, parseMoney } from '../../src/areas/portal/formats.ts';
import { translatePath } from '../../src/i18n/paths.ts';

describe('portal helpers', () => {
  it.each([['85000', '85000'], ['$85,000.50', '85000.50'], ['85 000,50 $', '85000.50'], ['85\u00a0000 $', '85000'], ['1.250.000,5', '1250000.5'], ['about ten', undefined], ['-5', undefined], ['', undefined]])('reads the amount %s', (typed, amount) => {
    expect(parseMoney(typed)).toBe(amount);
  });
  it('shows whole weeks from Monday', () => {
    const days = monthDays('2026-12');
    expect(days[0]).toBe('2026-11-30');
    expect(days.at(-1)).toBe('2027-01-03');
    for (const month of ['2026-02', '2027-02', '2027-08', '2028-02']) { const n = monthDays(month).length; expect(n % 7).toBe(0); expect(n).toBeLessThanOrEqual(42); }
    expect(addMonths('2026-12', 1)).toBe('2027-01');
  });
  it('keeps calendar days and company time apart', () => {
    expect(companyDay('2026-12-25T03:00:00Z')).toBe('2026-12-24');
    expect(formats('en').day('2026-12-25')).toBe('December 25, 2026');
    expect(formats('fr').day('2026-12-25')).toBe('25 décembre 2026');
  });
  it('never moves a calendar day, and puts a moment on the day it had in company time', () => {
    const f = formats('en');
    expect(f.brief('2025-12-19')).toBe('Dec 19, 2025');
    expect(f.brief('2025-12-19T02:00:00Z')).toBe('Dec 18, 2025');
    expect(f.day('2025-12-19T02:00:00Z')).toBe('December 18, 2025');
    // Still 2024 in Toronto.
    expect(f.brief('2025-01-01T02:00:00Z')).toBe('Dec 31, 2024');
  });
  it('refuses files that the server would refuse', () => {
    expect(fileProblem({ name: 'Plan.PDF', size: 10 })).toBeUndefined();
    expect(fileProblem({ name: 'page.svg', size: 10 })).toBe('wrongType');
    expect(fileProblem({ name: 'plan.pdf', size: 21 * 1024 * 1024 })).toBe('tooLarge');
  });
  it('finds the same page in the other language', () => {
    expect(translatePath('/portal/requests/new', 'fr')).toBe('/fr/portail/demandes/nouvelle');
    expect(translatePath('/portal/requests/REQ-2026-0001', 'fr')).toBe('/fr/portail/demandes/REQ-2026-0001');
    expect(translatePath('/fr/portail/rendez-vous/RES-2026-0003/deplacer', 'en')).toBe('/portal/appointments/RES-2026-0003/move');
  });
});
