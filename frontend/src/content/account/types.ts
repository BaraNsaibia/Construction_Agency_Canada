interface Page { title: string; text: string }

/** Every sentence of the account pages. Both languages must provide all of it. */
export interface AccountText {
  drawing: string;
  labels: { fullName: string; email: string; password: string; newPassword: string; currentPassword: string; phone: string; company: string; language: string; optional: string; show: string; hide: string; passwordHint: string };
  login: Page & { submit: string; forgot: string; noAccount: string; register: string; ended: string; changed: string };
  register: Page & { submit: string; haveAccount: string; login: string; sentTitle: string; sent: string };
  verify: Page & { submit: string };
  forgot: Page & { submit: string; sentTitle: string; sent: string; back: string };
  reset: Page & { submit: string };
  link: { title: string; text: string; again: string };
  account: {
    loading: string; retry: string;
    details: string; saveDetails: string; saved: string; languages: { en: string; fr: string };
    password: string; savePassword: string; passwordSaved: string;
    devices: string; devicesText: string; thisDevice: string; unknownDevice: string; lastSeen: string; end: string; endLabel: (device: string) => string;
  };
  errors: Record<'NO_EMAIL' | 'WRONG_CREDENTIALS' | 'EMAIL_NOT_VERIFIED' | 'ACCOUNT_CLOSED' | 'LINK_INVALID' | 'WRONG_PASSWORD' | 'VALIDATION_FAILED' | 'UNREACHABLE' | 'SLOT_TAKEN' | 'REQUEST_DECIDED' | 'CONVERSATION_CLOSED' | 'APPOINTMENT_FIXED' | 'FILE_TYPE_REFUSED' | 'FILE_TOO_LARGE' | 'TOO_MANY_FILES' | 'NOT_RATEABLE_YET' | 'NOT_FOUND' | 'OTHER', string> & { TOO_MANY_ATTEMPTS: (minutes: number) => string };
  fields: Record<'missing' | 'in_the_past' | 'email' | 'phone' | 'password_too_short' | 'password_too_long' | 'password_too_common' | 'password_contains_email' | 'wrong_password' | 'invalid', string>;
}
