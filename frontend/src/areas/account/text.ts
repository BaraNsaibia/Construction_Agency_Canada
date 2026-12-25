import { ApiError } from '../../api/client.ts';
import { en } from '../../content/account/en.ts';
import { fr } from '../../content/account/fr.ts';
import type { AccountText } from '../../content/account/types.ts';
import { useLocale } from '../../i18n/index.tsx';
import type { Lang } from '../../i18n/paths.ts';

const TEXTS: Record<Lang, AccountText> = { en, fr };
export const useAccountText = (): AccountText => TEXTS[useLocale().lang];

/** The workspace knows more refusals than the other pages. It brings their texts along when it loads. */
export function addErrors(lang: Lang, errors: Record<string, string>, fields: Record<string, string>) {
  const own = TEXTS[lang];
  TEXTS[lang] = { ...own, errors: { ...own.errors, ...errors }, fields: { ...own.fields, ...fields } };
}

export function errorText(t: AccountText, error: unknown): string {
  if (!(error instanceof ApiError)) return t.errors.OTHER;
  if (error.code === 'TOO_MANY_ATTEMPTS') return t.errors.TOO_MANY_ATTEMPTS(Math.max(1, Math.ceil(error.waitSeconds / 60)));
  return t.errors[error.code as 'OTHER'] ?? t.errors.OTHER;
}

/** Messages for the fields that the API refused. Codes that say little become a hint about the field itself. */
export function fieldTexts(t: AccountText, error: ApiError): Record<string, string> {
  const own = (name: string) => (name === 'email' || name === 'phone' ? t.fields[name] : t.fields.invalid);
  // One line of a list is refused as figures.0.label_fr, and the form has one field for the whole list.
  return Object.fromEntries(Object.entries(error.fields).flatMap(([name, code]) => [name, name.split('.')[0]].map((key) => [key, t.fields[code as 'missing'] ?? own(name)])));
}
