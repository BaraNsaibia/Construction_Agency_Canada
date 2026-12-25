import { ApiError } from '../../api/client.ts';
import { en } from '../../content/account/en.ts';
import { fr } from '../../content/account/fr.ts';
import type { AccountText } from '../../content/account/types.ts';
import { useLocale } from '../../i18n/index.tsx';
import type { Lang } from '../../i18n/paths.ts';

const TEXTS: Record<Lang, AccountText> = { en, fr };
export const useAccountText = (): AccountText => TEXTS[useLocale().lang];

export function errorText(t: AccountText, error: unknown): string {
  if (!(error instanceof ApiError)) return t.errors.OTHER;
  if (error.code === 'TOO_MANY_ATTEMPTS') return t.errors.TOO_MANY_ATTEMPTS(Math.max(1, Math.ceil(error.waitSeconds / 60)));
  return t.errors[error.code as 'OTHER'] ?? t.errors.OTHER;
}

/** Messages for the fields that the API refused. Codes that say little become a hint about the field itself. */
export function fieldTexts(t: AccountText, error: ApiError): Record<string, string> {
  const own = (name: string) => (/email|phone/.exec(name)?.[0] as 'email' | 'phone' | undefined) ?? 'invalid';
  return Object.fromEntries(Object.entries(error.fields).map(([name, code]) => [name, t.fields[code as 'missing'] ?? t.fields[own(name)]]));
}
