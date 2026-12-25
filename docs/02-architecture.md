# 2. Architecture

A website with one form, and one page behind a sign-in where administrators read what people sent through it.

```mermaid
flowchart LR
  V[Visitor] --> W[Website]
  A[Administrator] --> I[Inbox]
  W & I --> R[FastAPI application]
  R --> DB[(PostgreSQL)]
  K[Worker] --> DB
  K --> M[SMTP email]
```

## What it is made of

| Concern | Choice | Reason |
|---|---|---|
| Frontend | React 19, TypeScript 5, Vite 8, Tailwind 4, Radix dialogs | One code base. The inbox and the 3D viewer load only when they are opened |
| Server state | TanStack Query | Asks for new messages every 30 seconds while the inbox is in view |
| API types | Generated from FastAPI's OpenAPI schema | The frontend cannot drift from the backend |
| Scroll story | A film made beforehand, in two parts of 128 pictures | Scrolling stays smooth on weak graphics chips |
| 3D houses | Three.js, React Three Fiber | Only on the page where a visitor turns a house |
| Backend | FastAPI, Pydantic 2, SQLAlchemy 2 async, Alembic, psycopg 3 | |
| Emails | Procrastinate, which queues in PostgreSQL | An email is queued in the same transaction as the message it is about |

```text
backend/app/
  core/            settings, database session, errors, request guard, attempt limits
  modules/
    website/       what the website shows: company, services, hours, projects
    inbox/         the form, the list of messages, their emails
    auth/ users/   sign-in, passwords, sessions
    audit/         the activity log
  worker/          sends the emails, clears expired sessions
  seed.py          sample content, for development and demonstrations
  first_admin.py   invites an administrator
frontend/src/
  areas/public/    website        areas/account/   sign-in pages       areas/office/   inbox
  building/        the houses and the scroll story, described in code
  content/         every text, in English and French
```

## Who may do what

| | Visitor | Administrator |
|---|---|---|
| See the website, send a request or a question | Yes | Yes |
| Read messages, mark them as answered | No | Yes |
| Change their own password | | Yes |

There is no registration. Accounts of other kinds that an earlier version made can no longer sign in, and their open sessions do not count. `backend/tests/test_access.py` tries every address of the API as a visitor, as such an old account and as an administrator.

## Security

- **Sessions on the server.** The browser holds a random token in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie; the database stores only its hash. A session ends after 7 days, or after 12 hours without use.
- **Passwords** are hashed with Argon2id. Links to set one work once, for a limited time, and end all sessions. No answer reveals whether an address has an account.
- **Requests from other sites** are refused: `SameSite` cookie, `Origin` check and a header that only our pages send.
- **Attempt limits** on sign-in, password links and the form, counted in PostgreSQL. The form takes 10 messages in an hour from one internet address, and 5 in a day from one email address.
- **Injection:** parameterised queries only, React's escaping and a strict Content Security Policy.
- **The activity log** can only grow: the API's database account may not change or delete its lines, nor change any table's structure.
- **Settings** come from the environment. The application refuses to start in production with development values.
