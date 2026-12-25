# 8. Testing

## Running the tests

The commands are in the [README](../README.md#tests). Three kinds of tests exist:

| Kind | Runs against | Checks |
|---|---|---|
| Server, `backend/tests` | A real PostgreSQL 18 in memory. No part of the database is imitated | Rules, permissions, transactions, migrations, email, files, assistants, speed |
| Website units, `frontend/tests/unit` | Nothing | Both languages are complete, models carry the keys the database expects, dates, scroll story |
| Browser, `frontend/tests/e2e` | The production build in Microsoft Edge under the production security policy, with the real API, worker, database and a test mailbox | Whole workflows, as each kind of user, down to the stored row and the email |

Only two things are stand-ins. Emails go to a test mailbox instead of the internet. The Claude API is replaced by scripted answers, because real ones cost money and differ each time. The stand-in exists only in the test services.

Do not run the server and browser tests at the same time. They share the port of the test database.

## Results of the last full run

25 December 2026, on Windows 11, one run after the other.

| Check | Result |
|---|---|
| Server tests | 209 passed. One of them in a second run, after the test itself was corrected |
| Unit tests of the website | 79 passed |
| Browser tests | 107 passed, in 5.9 minutes. Two of them in a second run, after the tests themselves were corrected |
| Types, linter and formatter | No remarks |
| Packages with known weaknesses (`npm audit`, `pip-audit`) | 0 |

In one earlier run, the test in which a client registers failed because the browser had logged one unexpected message. The message was not saved, and the failure did not return in 21 further runs. If it comes back, start with the requests still open while a person signs out.

## The workflows of the brief

| Workflow | Test |
|---|---|
| Client submissions | `portal.spec.ts`: a request in four steps, compared with its row in PostgreSQL |
| Administrator notifications | The same test; `test_a_request_is_saved_complete_and_everyone_concerned_is_told` |
| Request approval, project creation, task assignment | `workspace.spec.ts`: one request becomes a quotation, then a project with work in it |
| Client progress updates | `test_news_milestones_and_files_reach_the_client_only_when_released`, `test_progress_follows_the_tasks` |
| Ratings | `ratings.spec.ts`: a client rates a finished house, an administrator publishes, the website shows it; changed words leave the website |
| 3D synchronization | `model.spec.ts`: completing a task recolours its parts in a second open browser |
| Assistant actions | `assistant.spec.ts`: a proposal changes nothing until an administrator approves it |

## Seen as each kind of user

| User | What is checked |
|---|---|
| Visitor | Every section, both languages, keyboard, phone menu, reduced motion, no WebGL, requests without an account |
| Visitor on a phone | `phone.spec.ts`: size of buttons and type, filters, days, touching a part in 3D, held sideways, with and without the film |
| Client | Registration to quotation; another client's records look as if they did not exist |
| Employee | Own projects and tasks; neither budgets nor clients |
| Project manager | Own projects only; proposes, does not decide |
| Administrator | Decisions, setup, accounts, records, log, an installation that is still empty |
| Assistant | Every tool: permission, scope, bad input, failure, log. Hostile text reaches nothing |

`test_access.py` also tries **every** API address as a visitor and as each role. A new address fails the test until someone states who may use it.

## The 17 acceptance criteria

| # | Criterion | Evidence |
|---|---|---|
| 1 | The public website works | `site.spec.ts`, `quality.spec.ts` |
| 2 | Clients register and sign in | `account.spec.ts`; 20 tests in `test_auth.py` |
| 3 | Real construction requests | `portal.spec.ts`; 11 tests in `test_intake.py` |
| 4 | Appointments | `portal.spec.ts`: two clients choose the same time, one gets it; 13 tests in `test_reservations.py` |
| 5 | Remarks and complaints | `portal.spec.ts`; `test_a_remark_follows_its_steps_and_the_client_hears_of_each` |
| 6 | Administrators see what was submitted | `portal.spec.ts`; `test_website_messages_are_worked_off` |
| 7 | Administrators manage projects | `workspace.spec.ts`; `test_delivery.py` |
| 8 | Administrators manage employees and tasks | `workspace.spec.ts`; `test_admin.py`; `test_the_workload_of_the_team` |
| 9 | Dashboard figures come from PostgreSQL | `test_every_figure_equals_the_list_behind_it` |
| 10 | The 3D model shows project information | `model.spec.ts`; `test_parts_follow_their_tasks` |
| 11 | Assistants carry out authorised actions | `test_assistant_actions.py`, `assistant.spec.ts`. **With scripted answers; the real model has not been asked yet** |
| 12 | Sensitive steps need approval | `test_sensitive_steps_always_wait_for_a_person`; `test_only_an_administrator_can_approve_an_assistant_action` (enforced by the database) |
| 13 | Important workflows are tested | The tables above |
| 14 | Responsive | Website from 360 to 2560 px; portal and workspace on a phone and at a desk. In a browser window, not on real devices |
| 15 | Original, professional design | [4. Design direction](04-ui-ux-direction.md). For you to judge |
| 16 | Nothing simulated or decorative | Every list, figure and button uses the API. Demonstration records carry a label and never reach production |
| 17 | Maintainable code | One service for each subject, no file over 500 lines, types generated from the API, formatter and linter without remarks |

## Speed

`test_speed.py` fills a separate database with years of work: 2,000 clients, 600 projects, 36,000 tasks, 60,000 model parts, 30,000 files and 250,000 log entries. It then opens every list and overview as each role. The slowest answer, a word search through all tasks, took 0.32 seconds. Most take about 0.03. The test fails above 0.8 seconds.

The scroll story, on the weaker graphics chip of this computer (Intel UHD 630), from top to bottom in 15 seconds: median 8.3 ms per picture, 99% within 9 ms, none above 33 ms. Upwards, 99% within 17 ms, none above 25 ms.

The same story as a phone sees it, at 390 × 844, flicked with a finger. The processor was slowed down six times to stand in for a modest phone. The film has 128 pictures for each change; a jump is the number of pictures passed over at once.

| Movement | Before | Now |
|---|---|---|
| Normal flick | 15 pictures, jumps up to 13 | 53 pictures, jumps up to 14 |
| Hard flick through several chapters | 6 pictures, jumps up to 90 | 29 pictures, jumps up to 5 |
| Flick back | 17 pictures, jumps up to 38 | 48 pictures, jumps up to 16 |
| Timber frame to open house | 11 pictures, jumps up to 13 | 56 pictures, jumps up to 12 |
| Lake house to dusk | 10 pictures, jumps up to 23 | 53 pictures, jumps up to 11 |

Without the slowdown, each shows about 100 pictures. These figures come from this computer, not from a phone.

## Not tested

- The real Claude model. It needs your key and costs money.
- Chrome, Firefox and Safari. All browser tests use Microsoft Edge.
- Real phones and tablets, and screen readers. Automated accessibility rules find no violations, which is not the same.
- A public server, with real visitors and a real mail service.
- Large IFC files from a real project.
- An attack by a security professional.
