# 7. Roadmap, risks and decisions

## Roadmap

A phase ends when its exit test passes, not when its code is written. Each ends with the quality audit from the brief and a short report to you.

| Phase | Delivers | Exit test |
|---|---|---|
| 1-2. Analysis and design | These documents | Your approval |
| 3. Design system and website | Tokens, components, full one-page site, demonstration model and renders | Works from 360 px to wide desktop; keyboard usable; visual audit with you |
| 4. Database and sign-in | Docker setup, all migrations, seed, authentication, roles, permission tests | Migrations run up and down; one client cannot reach another's records |
| 5. Client portal | Requests, uploads, bookings, complaints, tracking, notifications | A submitted request exists in PostgreSQL; two simultaneous bookings yield one |
| 6. Admin workspace | Every management module, analytics, documents | Request to project to task to client update, with no fake data |
| 7. 3D command center | Viewer, linking, live status, IFC import | Completing a task recolours its parts in a second open browser |
| 8. AI agents | Runner, five agents, approvals, action log | Every tool passes permission and failure tests; nothing sensitive runs unapproved |
| 9. Integration | End-to-end tests for all six user types | All acceptance workflows pass |
| 10. Final audit | Security, design, database and accessibility fixes; guides | All 17 acceptance criteria checked with evidence |

Two ordering details:

- The website comes before the database, so in Phase 3 its content comes from typed fixtures and its forms are visibly inactive. They connect in Phases 4 and 5. Nothing will pretend to submit.
- Phases 6 to 10 were built in one go, as you asked on 2026-12-24, without a review after each.

## Risks

| Risk | Impact | Response |
|---|---|---|
| Scope is very large | Many half-finished modules | Finish each workflow end to end before starting the next |
| 13.4 GB free on C: | Builds or Docker fail midway | Free some space before Phase 4; use small images |
| Client data exposure | Severe | Separate client schemas, scope checks in services, automated cross-client tests on every endpoint |
| AI acts on hostile text | Wrong or harmful action | User-level permissions, human approval, attack tests |
| AI cost grows | Unexpected bill | Per-user limits, step limits, usage shown to administrators |
| Large BIM files | Slow or crashing viewer | Import checks, compression, component limits |
| IFC conversion quality | Missing or merged parts | Trial first in Phase 7; GLB import does not depend on it |
| Search visibility of a React site | Website ranks poorly | Not solved. Google reads such pages; other search engines and link previews see only the title and description. See [9. Deployment](09-deployment.md) |
| Library version conflicts | Broken install | Pinned versions and lock files |
| No real company content | Site looks fictional | Labelled placeholders, editable in the dashboard; no invented statistics shown as fact |

## Dependencies on you

| Needed | By |
|---|---|
| Company name, language, currency | Phase 3 |
| Logo, project photos, real figures, contact details, if they exist | Phase 3; placeholders otherwise |
| Docker Desktop running | Phase 4 |
| Anthropic API key, placed in `.env` by you, not sent in chat | Phase 8 |
| SMTP account, domain, hosting | Deployment |

## Decisions for your review

| # | Decision | My recommendation |
|---|---|---|
| 1 | Company name | **Decided 2026-12-24:** keep "Corbel" for now. Not checked for trademarks |
| 2 | Interface languages | **Decided 2026-12-24:** English and French (Canadian usage) |
| 3 | Currency and time zone | **Decided 2026-12-24:** Canadian dollar. Time zone assumed to be America/Toronto until you confirm |
| 4 | Project progress | Calculated from tasks, with a recorded manual override |
| 5 | Requests without an account | Allowed on the public site, linked after the email is verified |
| 6 | Local database | PostgreSQL 18 in Docker on port 5433, leaving your installed server alone |
| 7 | AI provider | Claude, called from our backend, model configurable |
| 8 | Imagery | Original renders of our own house models, replaced by your photographs when available |

The plan was approved on 2026-12-24, which accepts recommendations 4 to 8.

## Phase 3 result

Built in `frontend/`: the full bilingual one-page site, six project pages, a 3D explorer, and privacy, legal and client-login pages.

| Check | Result |
|---|---|
| Unit tests | 51 pass |
| Browser tests in Edge, production build | 41 pass, including keyboard use, reduced motion and no-WebGL |
| Widths from 360 to 2560 px | Nothing cut off, both languages |
| Automated accessibility rules, WCAG 2.2 AA | No violations found |
| Scroll speed, Intel UHD 630, full scroll in 15 seconds | Median 8.3 ms per frame, 95% within 25 ms, about 8 brief hitches of 50 to 110 ms. These hitches were the lag you noticed; see the next section |

Left for later phases:

- The request form was closed until the API could store requests. It opened in Phase 5.
- Services and projects were typed files. Since Phase 6 they come from the database.
- Pre-rendering for search engines was not built. The site asks search engines not to index it until launch.
- Real phones, other browsers and screen readers have not been tried.
- French text needs a read-through by a native speaker, and the legal pages need a lawyer.

## Phase 4 result

Built: PostgreSQL in Docker with 40 tables, the API, a background worker for email, labelled seed data, and account pages in both languages. The site's "Client login" now works.

| Check | Result |
|---|---|
| Migrations up, down, up and down again | Nothing left behind |
| Server tests on a real PostgreSQL | 72 pass |
| Every API route tried by a visitor and by each of the four roles | Only the intended roles get in |
| One client asking for another's project or request | Same "not found" answer as for a record that does not exist |
| Website unit tests | 54 pass |
| Browser tests in Edge, with the real API, database and email | 56 pass |
| Known vulnerabilities in installed packages | None reported |

What the audit found and fixed:

| Seen as | Finding | Fix |
|---|---|---|
| Backend developer | A sign-in with the old password could finish just after a password reset and stay open | The password is checked again under a lock |
| Backend developer | Two relationships had no index; an oversized upload sent in pieces got the wrong error | Both corrected |
| Designer | The footer still offered "Client login" when signed in | Shows "My account" |
| Client | The privacy page said the site had no accounts or cookies | Rewritten for accounts |
| Administrator | A sample request from 2025 was numbered 2026 | Numbered by its own year |

Security choices worth knowing:

- Confirming an email address needs the password as well as the link. Otherwise someone could register your address, wait for you to click, and share the account.
- Registering, or asking for a password reset, gives the same answer whether or not the address is known. The email says which it was.
- Clients stay signed in for up to 30 days, or 7 days without use. Staff: 7 days, or 12 hours without use.
- An administrator never sets or sees an employee's password. The employee chooses it through an emailed link.

Left for later phases:

- Inviting staff, changing roles and reading the activity log work in the API only. Their screens come in Phase 6.
- Two-step sign-in for administrators is not in the brief. I recommend adding it before launch.
- Account pages have been tried in Edge only, not with a screen reader. French needs a native read-through and the privacy text a lawyer.

## Phase 5 result

Built: the client portal in both languages (home, projects, requests, appointments, remarks, documents, messages, account details), the website's request and question forms, file storage, notifications on the page and by email, and live updates.

| Check | Result |
|---|---|
| A request sent through the browser, compared field by field with its row in PostgreSQL | Identical, and the stored file has the same checksum |
| Six people booking overlapping times at once | Exactly one booking |
| Two browsers choosing the same time | The second is told, and the time disappears from its list |
| One client opening another's project, request or remark | Same "not found" page as for a record that does not exist |
| Server tests on a real PostgreSQL | 106 pass |
| Website unit tests | 66 pass |
| Browser tests in Edge, with the real API, database and email | 60 pass |
| 25 portal pages, both languages: automated accessibility rules and 360 px width | No violations, nothing cut off |
| Known vulnerabilities in installed packages | None reported |

What the audit found and fixed:

| Seen as | Finding | Fix |
|---|---|---|
| Client | An unfinished request could appear for the next person signing in on the same tab | Drafts belong to one account |
| Client | Files beyond the twentieth were dropped without a word | The form says so |
| Designer | Level labels in the building drawing were too small on phones | Larger |
| Frontend developer | The notifications button's spoken name did not match its visible text | Corrected |
| Product manager | The privacy page did not mention requests, files or messages | Rewritten |

Choices worth knowing:

- Live updates use server-sent events instead of WebSocket. They only travel from server to browser, which is all this needs. See [2. Architecture](02-architecture.md).
- A pending appointment can be cancelled at once. For a confirmed one, the client asks and the office decides. Changes need 24 hours' notice.
- A request sent from the website joins an account only when that address is confirmed afterwards. Someone who already has an account sends requests from inside it.
- The preferred time in a quote request is a wish. Only an appointment holds a time.

Left for later phases:

- Phase 6: screens for the office to confirm appointments, answer, change statuses, set hours and holidays, and release documents. Until then these work through the API only, and administrators' emails carry no link.
- Text written by the office appears in the language it was written in. Sample records are in English.
- Uploaded files are checked by type and size, not for viruses. Add a scanner before launch.
- HEIC photos can be downloaded but not previewed in the page.
- Tried in Edge only, not with a screen reader. French needs a native read-through and the privacy text a lawyer, who should also set how long records are kept.

## The scroll story, made again

You found the transitions good but laggy and not sharp enough. The building was drawn live, so its sharpness and speed depended on the graphics chip. It is now rendered beforehand into a film, and the page only shows finished pictures.

| Full scroll in 15 seconds, Intel UHD 630 | Before | Now |
|---|---|---|
| Pictures that took longer than 34 ms | About 8, up to 108 ms | 1, at the start (83 ms) |
| 95% of pictures within | 25 ms | 17 ms |

Each picture is averaged from 64 light samples, at 2048 × 1152, and at 2560 × 1440 where the page comes to rest. The film weighs about 21 MB for a computer and 9 MB for a phone, loaded in five parts, each when it is needed. If the building changes, it must be rendered again.

## Phase 6 result

Built: the workspace in both languages, with requests, quotations, appointments, remarks, website messages, projects, tasks as board, table, calendar and timeline, documents, clients, team, records with export, activity log, services, website, availability, price list and accounts.

| Seen as | Finding | Fix |
|---|---|---|
| Backend developer | A half-changed task was sent to the database too early and refused | Changes are written together |
| Designer | List rows stopped at 400 px | They fill their column |
| Administrator | After saving, a white strip covered the page for three seconds | One line at the foot of the window |

## Phase 7 result

Built: the 3D command centre, model import from GLB and IFC, revisions, and the shared model for clients. Completing a task recolours its parts in a second open browser. An IFC file goes from upload to linked tasks. [6. 3D and BIM](06-3d-bim-strategy.md) has the measured speed and limits.

## Phase 8 result

Built: five assistants with 44 tools, the central assistant beside every workspace page, approvals, confirmation by clients, action log, and reports. **No question has been put to the real Claude model yet.** That needs your key.

| Seen as | Finding | Fix |
|---|---|---|
| Employee | The cursor jumped back to the assistant when an answer finished | It stays where you type |
| Project manager | An answer could appear twice for a moment | Shown once |
| Client | The assistant's card headings skipped a level for screen readers | Corrected |

## Phase 9 result

All tests and the evidence for each workflow are in [8. Testing](08-testing.md). The production setup was tried from an empty database, including a real backup and restore.

| Seen as | Finding | Fix |
|---|---|---|
| Administrator | A new, empty installation could not be filled in | The website page and the overview lead through the first steps |
| Visitor | Behind the web server everybody shared one attempt limit | Each visitor counts alone, and forged addresses are ignored |
| Product manager | Company figures such as years in business were fixed in the code | They come from the database and only appear when entered |

## Phase 10 result

| Audit | What was checked | Found and fixed |
|---|---|---|
| UI and UX | Every page by automated rules; the main pages by eye, on a desk and a phone | The overview called a project "on time" when it was up to 10% behind. A long activity list left half the page empty |
| Responsive | 360 to 2560 px for the website; phone and desk for the rest | On phones, the closing text and its button were readable at only one scroll position. Footer links broke badly |
| Functional | All workflows, as every kind of user | The command centre showed deadlines one day early |
| After an update | A browser that had the site open before | The home page crashed on company data kept from the older version. A copy now only counts for the version that wrote it. If a page still breaks, a clear page with a reload button appears instead of a technical message |
| Code quality | Formatter, linter, type checkers, unused code and styles, file length | Two look-alike date functions became one. No unused code. Longest file: 393 lines |
| Security | Every address as every role, known weaknesses in packages, secrets, headers, uploads, sign-in limits | None open beyond the list below |
| Database | Relationships, indexes, migrations up and down, speed with years of data | Every relationship is indexed. Slowest list: 0.32 seconds |
| Assistants | Permission, scope, bad input, failure, hostile text, approval | See Phase 8 |
| 3D | Loading, selecting, status, a missing or damaged file, no 3D support | See the deadlines above |

## Houses and ratings

Your client builds houses only. The office building, the bridge, the foundry and the round library are gone, from the website, the 3D explorer, the command centre and the sample records.

| What changed | Now |
|---|---|
| 3D models | Six houses: a farmhouse, a lake house, a row of townhouses, a stone house with an extension, a brick bungalow and a chalet. See [6. 3D and BIM](06-3d-bim-strategy.md) |
| Scroll story | The same transitions. A farmhouse is drawn, framed and finished; the lake house follows |
| Services | New houses, extensions, renovation, house design, kitchens and bathrooms, finishing, maintenance, advice |
| Kinds of project | Family houses, townhouses, cottages and chalets, renovations and extensions |
| Ratings | Clients rate their own project. See [10. Administrator guide](10-administrator-guide.md#ratings) |

A database that was already in use keeps its services and projects. The migration only renames the kinds of project.

Choices worth knowing:

- A rating needs the client's consent **and** an administrator before anybody else sees it. The database itself refuses to publish one without consent.
- The website shows single ratings, not an average. Only the workspace shows the average, over all ratings.
- A rating on a demonstration project is always marked as a sample, whoever wrote it.
- Films, pictures and models carry a version in their address. Nobody sees old pictures beside new ones after an update.

| Seen as | Finding | Fix |
|---|---|---|
| Project manager | Most of the house was missing in the command centre: two parts of the drawing code clashed | One of them removed. The browser tests fail on such errors |
| Project manager | The large lawn made the house small, and most of the section slider cut only grass | Views and sections go by the house |
| Administrator | On a phone, the list of ratings hid the client's words beside the button that publishes them | The whole rating stands together |
| Employee | A search result clicked within a quarter of a second after typing opened, then the list came back | Following a link cancels the search that is still waiting |
| Visitor | The page stuttered for about 0.1 seconds as the message box came into view | The box grows with its text and has no corner to drag, which caused it |
| Visitor | After an update, a missing picture could have been remembered as missing for a year | Only files that exist are kept that long |

The film weighed about 25 MB for a computer and 9 MB for a phone. [8. Testing](08-testing.md#speed) has the measured speed.

## Phones

| Seen on a phone | Finding | Fix |
|---|---|---|
| Scroll story | A quick flick skipped most of the change: 6 pictures, in jumps of up to 90 | The change plays at a steady pace and catches up. See [8. Testing](08-testing.md#speed) |
| Scroll story | The film was soft on sharp screens, and faded at the sides | A new film with 1.8 times the pixels, from edge to edge |
| Scroll story | Nothing moved until a whole part of the film had arrived | It plays while it arrives. Two parts load at first, the rest after the visitor scrolls |
| Scroll story | The picture jumped when the browser hid its address bar | The stage keeps one height |
| Scroll story, 3D | After a visit to another app the house could stay blank: phones take graphics memory back | Both are made again as soon as the phone allows it |
| Scroll story | On a weak connection, or when the phone's video chip stopped, the film stayed away without a word | Every download is asked for again, and a silent decoder is replaced. The still pictures show meanwhile |
| Website | On a slow connection the chosen section slid away when the projects arrived | It stays in its place |
| Held sideways | Text lay on the house | Text on the left, house on the right |
| Pictures | A phone loaded the pictures made for a desk | Smaller copies, about half the weight (`frontend/scripts/small-images.ts`) |
| Forms | An iPhone zooms into fields with small type | All fields have type of 16 pixels |
| Workspace and portal | Small buttons, small type, filters that filled the first screen | Larger ones. Filters wait behind a button that counts those in use |
| Appointments | A week of seven narrow columns | A list of days |
| 3D explorer | The help spoke of a mouse, and the details of a part were out of sight | Help for fingers, and a button with the name of the part that leads to its details |

The film for phones weighs 9.7 MB. A visitor who does not scroll loads less than 4 MB of it.

## Simpler accounts

| Seen in the accounts | Fix |
|---|---|
| Client: answering a question took three pages | The question and the answer open on the first page |
| Client: no way to simply write to the company | *Write to us*, about a project or a request |
| Client: the project page was long | Links at the top lead to each part |
| Administrator: the overview counted what waits, and each number led to a list, then to a record | The matters are on the overview and are handled there, one after the other |
| Administrator: no search across records | *Find or create*, `Ctrl K` |
| Administrator: 21 pages in one menu | Counts beside the pages. What is needed once a month is folded away |
| Lists: only the reference could be clicked | The whole row opens the record |
| Phones: every page was behind the menu | The main pages at the bottom of the screen |
| Overview: eight questions to the server | One |

## Still open

| Matter | Why it matters |
|---|---|
| Real questions to the Claude model | Only scripted answers were tested. Needs your key and costs money |
| Two-step sign-in for administrators | Not in the brief. I recommend it before launch |
| Virus scan of uploaded files | They are checked by type, size and content only |
| Pages for search engines and link previews | See the risk table |
| Native French read-through, lawyer for privacy and legal pages | Both texts are drafts |
| Real phones, other browsers, screen readers | Everything was tried in Microsoft Edge, which can imitate the screen and touch of a phone but not its chip or Safari |
| Company name, time zone, address | "Corbel" is not checked for trademarks; the time zone and address are my assumptions |
