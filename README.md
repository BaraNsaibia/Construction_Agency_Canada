# Corbel

Construction management platform: public website, client portal, staff workspace, 3D command centre and AI assistants, in English and French. PostgreSQL holds everything.

| Guide | For |
|---|---|
| This page | Running it on your computer |
| [Administrator guide](docs/10-administrator-guide.md) | The first day and daily work in the office |
| [Deployment](docs/09-deployment.md) | Putting it on a server, backups, updates |
| [Demonstration on Render](docs/12-render.md) | Showing it to somebody online, free of charge |
| [Testing](docs/08-testing.md) | What is tested, the evidence for each requirement, what is not tested |
| [API](docs/11-api.md) and its [reference](docs/api-reference.md) | Connecting other software |
| [Architecture](docs/02-architecture.md), [database](docs/03-database.md), [design](docs/04-ui-ux-direction.md), [assistants](docs/05-ai-agents.md), [3D and BIM](docs/06-3d-bim-strategy.md) | How it is made and why |
| [Roadmap, results and open matters](docs/07-roadmap-and-risks.md) | What was decided, found and left open |

| Folder | Contents |
|---|---|
| `frontend/` | Website, client portal and workspace: React, TypeScript, Vite |
| `backend/` | API, background worker, database migrations and seed: FastAPI, SQLAlchemy, Alembic |
| `infra/` | Web server, database account, backup and restore, settings for production |
| `compose.yaml` | Development services |
| `compose.test.yaml` | Throwaway services for automated tests |
| `render.yaml` | The demonstration on Render. See [Demonstration on Render](docs/12-render.md) |
| `compose.production.yaml` | Production services. See [Deployment](docs/09-deployment.md) |
| `prototypes/` | The first draft of the home page, kept for reference |

## Start it on your computer

You need Docker Desktop and Node.js 24. Run these from this folder in PowerShell.

1. Create `.env` with random passwords. An existing file is never replaced.

   ```powershell
   node scripts/create-env.mjs
   ```

2. Start the database, API, worker and test mailbox. Migrations run by themselves.

   ```powershell
   docker compose up -d --build --wait db api worker mail
   ```

3. Add the local administrator and labelled demonstration records. Running it again adds samples from newer versions and changes nothing that exists.

   ```powershell
   docker compose run --rm seed
   ```

4. Start the website.

   ```powershell
   npm --prefix frontend install
   ```

   ```powershell
   npm --prefix frontend run dev
   ```

| Address | What it is |
|---|---|
| http://localhost:5173 | Website and sign-in |
| http://localhost:8025 | Every email the system sends. Nothing leaves your computer |
| http://localhost:8000/api/docs | API reference, development only |
| `127.0.0.1:5433` | PostgreSQL. A server you already have on port 5432 is not used |

Uploaded files are kept in the Docker volume `corbel_files`. They are only served through the API, after a permission check.

### Accounts

| Person | Address | Password in `.env` |
|---|---|---|
| Administrator | value of `SEED_ADMIN_EMAIL` | `SEED_ADMIN_PASSWORD` |
| Client | `client@corbel.example` | `SEED_CLIENT_PASSWORD` |
| Project manager | `manager@corbel.example` | `SEED_CLIENT_PASSWORD` |
| Site supervisor | `site@corbel.example` | `SEED_CLIENT_PASSWORD` |

The seed refuses to run when `APP_ENV` is `production`.

### The assistants

They need a Claude API key. Without one they say that they are not set up, and everything else works.

1. Create a key in the [Claude Console](https://platform.claude.com). Questions are billed to that account.
2. Add it to `.env` as `ANTHROPIC_API_KEY=…`. Never commit it or send it to anybody.
3. Restart the API:

   ```powershell
   docker compose up -d api worker
   ```

Optional: `ASSISTANT_MODEL`, `ASSISTANT_EFFORT`, `ASSISTANT_DAILY_TOKENS` for each person and `ASSISTANT_DAILY_TOKENS_ALL` for everyone.

### Everyday commands

Stop everything and keep the data:

```powershell
docker compose down
```

Read the API's messages:

```powershell
docker compose logs -f api worker
```

`docker compose down -v` also **deletes the local database and uploaded files**. Use it only to start again from nothing.

## Tests

Server tests use a real PostgreSQL that lives in memory on port 5434.

```powershell
python -m venv backend/.venv; backend/.venv/Scripts/pip install -e "backend[dev]"
```

```powershell
docker compose -f compose.test.yaml up -d --wait db
```

```powershell
cd backend; .venv/Scripts/python -m pytest; cd ..
```

Website tests. The browser tests need Microsoft Edge and start their own API, database and mailbox.

```powershell
npm --prefix frontend test
```

```powershell
npm --prefix frontend run test:e2e
```

## Changing the database

Each migration is a small file in `backend/migrations/versions` that runs a pair of SQL files, `.up.sql` and `.down.sql`. Add a new pair; never edit one that has run on a database you want to keep. The API's own account cannot change tables.

After changing the API, refresh the types the website uses with `npm --prefix frontend run api:types`, and the reference with `.venv/Scripts/python -m tests.reference` from `backend/`.

## Production

Follow [Deployment](docs/09-deployment.md). The API refuses to start with `APP_ENV=production` while cookies, addresses or email are not secure, and the demonstration records cannot be added there.
