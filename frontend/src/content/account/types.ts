interface Page { title: string; text: string }

/** Every sentence of the sign-in pages. Both languages must provide all of it. */
export interface AccountText {
  drawing: string;
  labels: { email: string; password: string; newPassword: string; currentPassword: string; optional: string; show: string; hide: string; passwordHint: string };
  login: Page & { submit: string; forgot: string; ended: string; changed: string };
  forgot: Page & { submit: string; sentTitle: string; sent: string; back: string };
  reset: Page & { submit: string };
  link: { title: string; text: string; again: string };
  account: { loading: string; retry: string; password: string; savePassword: string; passwordSaved: string };
  errors: Record<'NO_EMAIL' | 'WRONG_CREDENTIALS' | 'LINK_INVALID' | 'VALIDATION_FAILED' | 'UNREACHABLE' | 'NOT_FOUND' | 'OTHER', string> & { TOO_MANY_ATTEMPTS: (minutes: number) => string };
  fields: Record<'missing' | 'email' | 'phone' | 'password_too_short' | 'password_too_long' | 'password_too_common' | 'password_contains_email' | 'wrong_password' | 'invalid', string>;
}
