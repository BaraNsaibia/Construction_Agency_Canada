import type { AccountText } from './types.ts';

export const en: AccountText = {
  drawing: 'Line drawing of a brick bungalow',
  labels: { email: 'Email', password: 'Password', newPassword: 'New password', currentPassword: 'Current password', optional: 'optional', show: 'Show', hide: 'Hide', passwordHint: 'At least 12 characters. A short sentence works well.' },
  login: { title: 'Administration', text: 'Sign in to read what visitors have sent. Visitors do not need an account.', submit: 'Sign in', forgot: 'Forgot your password?', ended: 'Your session has ended. Sign in again to continue.', changed: 'Your password is set. You can sign in with it now.' },
  forgot: { title: 'Forgot your password?', text: 'Enter your address and we will send you a link to choose a new one.', submit: 'Send the link', sentTitle: 'Check your email', sent: 'If this address belongs to an administrator, a link is on its way. It works for one hour.', back: 'Back to sign in' },
  reset: { title: 'Choose a password', text: 'Every device that is signed in now will be signed out.', submit: 'Save password' },
  link: { title: 'This link is not complete', text: 'Open the link in our email again, or ask for a new one.', again: 'Ask for a new link' },
  account: { loading: 'Loading', retry: 'Try again', password: 'Password', savePassword: 'Change password', passwordSaved: 'Your password is changed. Other devices were signed out.' },
  errors: {
    NO_EMAIL: 'This demonstration sends no emails, so this does not work here. The administrator’s password is kept in the settings of the hosting service.',
    WRONG_CREDENTIALS: 'The email address or password is not correct.', LINK_INVALID: 'This link has expired or was already used. Ask for a new one.', VALIDATION_FAILED: 'Please correct the marked fields.',
    UNREACHABLE: 'We cannot reach our server right now. Please try again in a moment.', NOT_FOUND: 'We cannot find this message.', OTHER: 'Something went wrong on our side. Nothing was saved. Please try again.',
    TOO_MANY_ATTEMPTS: (m) => `Too many attempts. Please try again in ${m} ${m === 1 ? 'minute' : 'minutes'}.`,
  },
  fields: { missing: 'Please fill in this field.', email: 'Enter an address such as name@example.com.', phone: 'Use digits, spaces and the signs + ( ) - only.', password_too_short: 'Use at least 12 characters.', password_too_long: 'Use at most 128 characters.', password_too_common: 'This password is too easy to guess.', password_contains_email: 'Do not use your email address in it.', wrong_password: 'This password is not correct.', invalid: 'This value is not accepted.' },
};
