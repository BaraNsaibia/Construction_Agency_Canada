# 2. Architecture, API and permissions

## Shape of the system

One backend application, one database, one frontend codebase with three separate areas. A set of microservices would add deployment work and break the simple transactions this product depends on.

```mermaid
flowchart LR
  subgraph Browser
    W[Public website]
    P[Client portal]
    A[Admin and staff workspace]
  end
  subgraph Backend[FastAPI application]
    R[REST routers] --> S[Domain services]
    AI[Assistant runner] --> S
    HUB[Live update hub]
    S --> DB[(PostgreSQL)]
    DB -- LISTEN/NOTIFY --> HUB
  end
  K[Background worker] --> DB
  K --> M[SMTP email]
  S --> F[(Private file storage)]
  K --> F
  AI --> L[Claude API]
  W & P & A --> R
  HUB --> P & A
```

**The central rule:** every change goes through a domain service. REST routes, background jobs and AI tools call the same function, so permission checks, validation, history and notifications cannot be skipped by any of them.

## Technology choices

| Concern | Choice | Reason |
|---|---|---|
| Frontend | React 19.3, TypeScript 5, Vite 8, Tailwind 4, Radix dialogs | As briefed. Of shadcn/ui only the Radix dialog underneath it was needed; everything else is drawn for this product |
| Server state | TanStack Query | Caching, retries and refetch after real-time events |
| API types | Generated from FastAPI's OpenAPI schema | The frontend cannot drift from the backend |
| Forms | Plain React with one shared form helper | The server checks every value and names the fields, so a second set of rules in the browser would only drift |
| Motion | CSS, plus a pre-rendered film for the scroll story | The film shows finished pictures, so scrolling stays smooth on weak graphics chips. See [6. 3D](06-3d-bim-strategy.md) |
| 3D | Three.js, React Three Fiber | Loads only on pages where the visitor turns a house |
| Backend | FastAPI, Pydantic 2, SQLAlchemy 2 async, Alembic, psycopg 3 | As briefed |
| Background jobs | Procrastinate, which queues in PostgreSQL | Jobs commit with the data that caused them; no Redis |
| Real time | Server-sent events fed by PostgreSQL `NOTIFY` | Updates only travel from server to browser, so a one-way stream is enough: it uses the ordinary session check and the browser reconnects by itself. `NOTIFY` is [delivered only on commit](https://www.postgresql.org/docs/current/sql-notify.html), so nobody is told about a change that rolled back |
| Files | Local private volume behind a storage interface | Can move to S3-compatible storage without changing callers |
| Email | Mailpit in development, SMTP in production | Verification and reset flows can be tested for real |

## Module structure

```text
backend/
  app/
    core/            settings, database session, errors, request guard, attempt limits, file storage
    modules/
      auth/  users/  clients/  employees/  catalog/  public/
      requests/  quotations/  projects/  tasks/  building/
      reservations/  complaints/  conversations/  documents/
      notifications/  analytics/  records/  audit/
      assistant/     runner, actions and approvals, agents, tools/
        router.py  schemas.py  service.py  models.py
    realtime/        live update hub
    worker/          email, reminders, deadline notices, IFC conversion
    seed.py          demonstration records, development only
    first_admin.py   invites the first administrator of a new installation
  migrations/   tests/
frontend/
  src/
    areas/           public/  account/  portal/  workspace/  model/  assistant/   (loaded when opened)
    building/        the demonstration houses and the scroll story, described in code
    api/             types generated from the API, client
    components/  content/  i18n/  styles/
  scripts/           make pictures, film, GLB files and seed content
  tests/             unit/  e2e/
infra/               web server, database account, backup and restore, settings example
```

`router` handles HTTP and `service` holds the rules, permission scope, queries and transactions. Where a service grew too large it is split by subject, for example `projects/manage.py`. Files stay under 500 lines.

## Authentication

- **Server-side sessions**, not JWTs. The browser holds a random token in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie; the database stores only its hash. Deactivating an account ends its sessions immediately, which a JWT cannot guarantee.
- Argon2id password hashing.
- Email verification and password reset use single-use, hashed, expiring tokens. A reset ends all other sessions.
- Responses never reveal whether an email address is registered.
- CSRF: `SameSite` cookie, `Origin` check and a CSRF header on every state-changing call.
- Public registration always creates a CLIENT. Staff accounts are created by an administrator.

## Permission model

Two checks on every operation: **may this role do this?** and **is this record in their scope?** Out-of-scope records return 404, so their existence is not disclosed.

| Capability | Admin | Project manager | Employee | Client |
|---|---|---|---|---|
| Accounts, roles, services, availability | Manage | None | None | None |
| Client records | Manage | Clients of own projects | None | Own profile |
| Employees | Manage | View; assign within own projects | Own profile | None |
| Projects | Manage | Manage own; cannot delete | View assigned | View own, released parts |
| Budgets and costs | Manage | View and record costs on own | None | Issued quotations only |
| Tasks | Manage | Manage on own projects | Update progress on assigned | View client-visible |
| Requests | Manage | Assigned requests | None | Create; view own |
| Quotations | Approve and issue | Draft | None | View issued |
| Reservations | Manage | Own calendar | Own calendar | Book; view own |
| Complaints | Manage | On own projects | Assigned only | Create; view own |
| Internal notes | Yes | On own projects | On assigned items | **Never** |
| Documents | Manage | On own projects | Assigned projects, by category | Released to them |
| 3D model | Manage and link | View and link on own | View assigned | Released view of own project |
| AI assistant | All admin-side agents | Project, scheduling, estimation, own scope | None | Support agent, own data |
| Approve sensitive AI actions | **Yes** | No | No | No |
| Audit log | View | None | None | None |

Client responses use **separate schemas** that contain no internal fields. A private field cannot leak because someone forgot to remove it; it was never there.

## API

All 187 addresses, with their purpose and audience, are in the [API reference](api-reference.md), and the rules they share in [11. API](11-api.md). Status changes are named actions, not a generic field edit, because each has its own rules, history and notifications.

## Real-time updates

Each event carries only a topic, for example "request". The browser then refetches through the normal authorised endpoint. Private data never travels in the stream, and a missed event is repaired by a refetch when the tab is looked at again. A hidden tab closes its stream.

**Worked example.** A manager marks "Pour level 2 slab" complete:

1. One transaction updates the task, recalculates project progress, adds a progress-history row and an audit entry, and creates notifications.
2. On commit, PostgreSQL notifies the hub.
3. The admin board, the 3D model and the client's portal each refetch what they are allowed to see.

## Security controls

- **Uploads:** one file per request, sent as the plain request body with its name in a header; 20 MB each (100 MB for building models) and 20 per record; an allowlist checked against file content rather than extension, random stored names, no direct public path, downloads through an authorised endpoint with `nosniff`. SVG and HTML uploads are refused.
- **Injection:** parameterised queries only; React escaping; a strict Content Security Policy.
- **Rate limits:** login, registration, reset, contact, uploads and AI, counted in PostgreSQL so they survive restarts.
- **Audit:** `activity_logs` is append-only for the application's database user. Its visitor addresses come from the web server alone; a forged header is ignored.
- **Secrets:** environment variables only. The application refuses to start in production with development defaults.
- **Backups:** nightly database and files, with checksums, retention and a tested restore script. See [9. Deployment](09-deployment.md).
