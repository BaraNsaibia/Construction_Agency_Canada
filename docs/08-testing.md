# 8. Testing

The commands are in the [README](../README.md#tests).

| Kind | Runs against | Checks |
|---|---|---|
| Server, `backend/tests` | A real PostgreSQL 18 in memory | Who may use each address, sign-in, the form, the inbox, emails, migrations, sample content, speed |
| Units, `frontend/tests/unit` | Nothing | Both languages are complete, emails lead to pages that exist, the houses, the scroll story |
| Browser, `frontend/tests/e2e` | The production build in Microsoft Edge under the production security policy, with the real API, worker, database and a test mailbox | Whole workflows, down to the stored row and the email |

Emails go to a test mailbox instead of the internet. Nothing else is a stand-in. Do not run the server and browser tests at the same time: they share the port of the test database.

## Results of the last full run

31 December 2026, on Windows 11. The server has not changed since its tests ran on 25 December.

| Check | Result |
|---|---|
| Server tests | 57 passed |
| Unit tests | 65 passed |
| Browser tests | 91 passed |
| Types, linter and formatter | No remarks |

## What is proven where

| Matter | Test |
|---|---|
| A quote request reaches the inbox, both sides get an email, and the emailed link leads through the sign-in to that message | `inbox.spec.ts` |
| Mark as answered, put back; a refusal by the server is shown and nothing changes | `inbox.spec.ts`, `test_inbox.py` |
| Search, filters, pages; new messages appear by themselves | `inbox.spec.ts` |
| Only administrators read messages. Accounts of the earlier client portal cannot sign in | `test_access.py`, `test_auth.py`, `account.spec.ts` |
| Invitation, change and replacement of a password | `account.spec.ts`, `test_auth.py` |
| The five sections, a service leading to the form, projects, language, no WebGL, reduced motion | `site.spec.ts` |
| On a phone no swipe back up is lost, and a slow phone shows the way back as fully as the way there | `steps.spec.ts` |
| One turn of the wheel, swipe or key leads to the next section, all the way. Wherever the page is let go, it comes to rest at a section | `steps.spec.ts`, `turns.test.ts` |
| The page stays short | `site.spec.ts` |
| Nothing is cut off from 360 to 2560 px, also held sideways; buttons fit a thumb | `quality.spec.ts`, `phone.spec.ts` |
| Accessibility rules, every section and page, both languages | `quality.spec.ts`, `inbox.spec.ts`, `account.spec.ts` |
| Weak connection, lost graphics memory, silent video decoder | `phone.spec.ts` |

`test_speed.py` fills the inbox with 20,000 messages. Every view, also a search through all of them, must answer within 0.8 seconds.

Besides these tests, 1,517 random inputs were sent to the scroll story: wheel, touchpad, fingers, keys, links, scroll bar, panels and changes of the window's size, at random moments. The page was looked at 503 times, 4 seconds after the last one. It stood exactly at a section each time. The version before this change stood between two sections in 23 of 42 cases.

## Not tested

- Chrome, Firefox and Safari. All browser tests use Microsoft Edge.
- Real phones and screen readers. Automated accessibility rules find no violations, which is not the same.
- A real mail service.
- An attack by a security professional.
