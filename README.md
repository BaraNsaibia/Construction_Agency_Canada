# Corbel

Website of a house builder, in English and French, with one form and one inbox. Visitors ask for a quote or ask a question; administrators read and answer.

Until commit `64f6795` this was a complete platform with a client portal, a project workspace, a 3D command centre and AI assistants. It was reduced on 25 December 2026, and all of it is kept in the history.

| Guide | For |
|---|---|
| This page | Running it on your computer |
| [Administrator guide](docs/10-administrator-guide.md) | Reading and answering messages |
| [Deployment](docs/09-deployment.md) | Putting it on a server, backups, updates |
| [Demonstration on Render](docs/12-render.md) | Showing it to somebody online, free of charge |
| [Testing](docs/08-testing.md) | What is tested, and what is not |
| [API](docs/11-api.md) and its [reference](docs/api-reference.md) | Connecting other software |
| [Architecture](docs/02-architecture.md), [database](docs/03-database.md), [design](docs/04-ui-ux-direction.md) | How it is made and why |

| Folder | Contents |
|---|---|
| `frontend/` | Website and inbox: React, TypeScript, Vite |
| `backend/` | API, email worker, database migrations and sample content: FastAPI, SQLAlchemy, Alembic |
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

3. Add the local administrator and the sample content of the website. Running it again changes nothing.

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

### Sign in

Choose **Administration** at the foot of the website. The address is the value of `SEED_ADMIN_EMAIL` in `.env`, the password that of `SEED_ADMIN_PASSWORD`. The seed refuses to run when `APP_ENV` is `production`. A `.env` from an earlier version may hold settings that nothing reads any more.

### Everyday commands

Stop everything and keep the data:

```powershell
docker compose down
```

Read the API's messages:

```powershell
docker compose logs -f api worker
```

`docker compose down -v` also **deletes the local database**. Use it only to start again from nothing.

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

Follow [Deployment](docs/09-deployment.md). The API refuses to start with `APP_ENV=production` while cookies, addresses or email are not secure, and the sample content cannot be added there.
