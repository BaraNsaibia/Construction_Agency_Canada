import type { AccountText } from './types.ts';

export const en: AccountText = {
  drawing: 'Line drawing of a brick bungalow',
  labels: { fullName: 'Full name', email: 'Email', password: 'Password', newPassword: 'New password', currentPassword: 'Current password', phone: 'Phone', company: 'Company', language: 'Language of our emails', optional: 'optional', show: 'Show', hide: 'Hide', passwordHint: 'At least 12 characters. A short sentence works well.' },
  login: { title: 'Sign in', text: 'For clients and staff.', submit: 'Sign in', forgot: 'Forgot your password?', noAccount: 'New client?', register: 'Create an account', ended: 'Your session has ended. Sign in again to continue.', changed: 'Your password is set. You can sign in with it now.' },
  register: { title: 'Create your account', text: 'Follow your requests and your project in one place.', submit: 'Create account', haveAccount: 'Already have an account?', login: 'Sign in', sentTitle: 'Check your email', sent: 'We have sent a message to the address you gave. Open the link in it to finish. If nothing arrives within a few minutes, look in your junk folder.' },
  verify: { title: 'Confirm your email', text: 'Enter the password you chose. It shows that the account is yours, not only the address.', submit: 'Confirm and sign in' },
  forgot: { title: 'Forgot your password?', text: 'Enter your address and we will send you a link to choose a new one.', submit: 'Send the link', sentTitle: 'Check your email', sent: 'If this address has an account, a link is on its way. It works for one hour.', back: 'Back to sign in' },
  reset: { title: 'Choose a password', text: 'Every device that is signed in now will be signed out.', submit: 'Save password' },
  link: { title: 'This link is not complete', text: 'Open the link in our email again, or ask for a new one.', again: 'Ask for a new link' },
  account: {
    loading: 'Loading', retry: 'Try again',
    details: 'Your details', saveDetails: 'Save details', saved: 'Your details are saved.', languages: { en: 'English', fr: 'French' },
    password: 'Password', savePassword: 'Change password', passwordSaved: 'Your password is changed. Other devices were signed out.',
    devices: 'Where you are signed in', devicesText: 'End any session you do not recognize, then change your password.', thisDevice: 'This device', unknownDevice: 'Unknown device', lastSeen: 'Last used', end: 'End session', endLabel: (device) => `End session: ${device}`,
  },
  errors: {
    NO_EMAIL: 'This demonstration sends no emails, so this does not work here. Please use one of the demonstration accounts.',
    WRONG_CREDENTIALS: 'The email address or password is not correct.', EMAIL_NOT_VERIFIED: 'Confirm your email address first. Use the link in the latest message we sent you.', ACCOUNT_CLOSED: 'This account has been deactivated. Please contact us.',
    LINK_INVALID: 'This link has expired or was already used. Ask for a new one.', WRONG_PASSWORD: 'This is not the password chosen for this account.', VALIDATION_FAILED: 'Please correct the marked fields.',
    UNREACHABLE: 'We cannot reach our server right now. Please try again in a moment.', OTHER: 'Something went wrong on our side. Nothing was saved. Please try again.',
    SLOT_TAKEN: 'This time is no longer free. Please choose another one.', REQUEST_DECIDED: 'This request has already been decided.', CONVERSATION_CLOSED: 'This conversation is closed.', APPOINTMENT_FIXED: 'This appointment can no longer be changed here. Please call us.', FILE_TYPE_REFUSED: 'This type of file is not accepted.', FILE_TOO_LARGE: 'This file is larger than 20 MB.', TOO_MANY_FILES: 'You can add at most 20 files here.', NOT_RATEABLE_YET: 'You can rate a project once the work has started.', NOT_FOUND: 'We cannot find this record in your account.',
    TOO_MANY_ATTEMPTS: (m) => `Too many attempts. Please try again in ${m} ${m === 1 ? 'minute' : 'minutes'}.`,
  },
  fields: { in_the_past: 'This date has already passed.', missing: 'Please fill in this field.', email: 'Enter an address such as name@example.com.', phone: 'Use digits, spaces and the signs + ( ) - only.', password_too_short: 'Use at least 12 characters.', password_too_long: 'Use at most 128 characters.', password_too_common: 'This password is too easy to guess.', password_contains_email: 'Do not use your email address in it.', wrong_password: 'This password is not correct.', invalid: 'This value is not accepted.' },
};
