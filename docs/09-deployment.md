# 9. Deployment

Everything runs on one Linux server with Docker. I tried this whole guide on this computer with an empty database, a mail server that insists on encryption, and a certificate made locally. It has not been run on a public server yet.

```mermaid
flowchart LR
  V[Visitors] -- HTTPS --> W[web: Caddy, the built website]
  W -- inside network --> A[api]
  A --> D[(db: PostgreSQL)]
  K[worker: email, reminders, IFC files] --> D
  B[backup: every night] --> D
  A & K --> F[(files)]
  B --> F
  A --> C[Claude API]
  K --> M[Your mail service]
```

Only the web server can be reached from outside. The database has no open port.

## What you need

| Need | Detail |
|---|---|
| A server | Linux, 2 processors, 4 GB of memory, 40 GB of disk. The trial used about 350 MB of memory at rest; building the images and converting IFC files need more |
| Docker Engine 27 or later, with Compose | Older versions cannot give the outer network IPv6, and IPv6 visitors would then share one attempt limit |
| A domain name | Its DNS entry must point to the server before the first start, because the certificate is requested then |
| Ports 80 and 443 open | Port 80 only forwards to HTTPS |
| A mail service | Any SMTP account with encryption. Without it nobody can confirm an address or open an invitation |
| A Claude API key | Optional. Without one the assistants say they are not set up |

## First installation

Run these on the server, in the project folder.

1. Make the settings file and fill it in. Each line is explained in it.

   ```sh
   cp infra/production.env.example production.env && chmod 600 production.env
   ```

2. Start. This builds the images, creates the database, runs the migrations and gets the certificate.

   ```sh
   docker compose -f compose.production.yaml --env-file production.env up -d --build --wait
   ```

3. Invite the first administrator. They choose their own password through the emailed link.

   ```sh
   docker compose -f compose.production.yaml --env-file production.env run --rm api python -m app.first_admin --name "Ada Roy" --email ada@example.com
   ```

   Add `--language fr` for a French invitation. If the email does not arrive, correct the mail settings, repeat step 2, then repeat this command: it sends the invitation again. Once an administrator has opened the account, the command refuses, and further people are invited on the **Accounts** page.

4. Sign in and follow **Before you open** on the overview page. [The administrator guide](10-administrator-guide.md) takes it from there.

The demonstration records never reach production: the seed refuses to run there.

## Check it

| Check | Expected |
|---|---|
| `docker compose -f compose.production.yaml --env-file production.env ps` | `web`, `db`, `api`, `worker` and `backup` are up |
| Open `http://` and your address | You land on `https://` |
| `https://` your address `/api/v1/health` | `{"status":"ok"}` |
| Ask for a new password on the sign-in page | The email arrives, with links to your address |
| Sign in, then open **Your account** | The list of sessions shows your own address, not `172.…` |

The last one matters. Attempt limits count per address, so if everyone shows the same one, everyone shares one limit.

## Updates

1. Make a backup (below).
2. Put the new version of the project in place.
3. Repeat step 2 of the installation. Migrations run before the new API starts; visitors notice a pause of a few seconds.

To go back, put the previous version in place **and restore the backup**. An older version does not know a newer database.

## Backups

One is made every night at the hour in `BACKUP_HOUR_UTC` and kept for `BACKUP_KEEP_DAYS`. Each is a dated folder with the database, the uploaded files and their checksums.

**Copy the folder to another place**, for example with your provider's storage tool. A backup on the same server is lost with the server. It contains personal data, so keep it as private as the database.

Make one now:

```sh
docker compose -f compose.production.yaml --env-file production.env exec backup sh /scripts/backup.sh
```

See whether last night's worked:

```sh
docker compose -f compose.production.yaml --env-file production.env logs --tail 5 backup
```

### Restore

This **replaces the whole database and all files** with the ones in the backup. Name the folder.

```sh
docker compose -f compose.production.yaml --env-file production.env stop api worker
```

```sh
docker compose -f compose.production.yaml --env-file production.env run --rm restore 2026-01-31T070000Z --replace-everything
```

```sh
docker compose -f compose.production.yaml --env-file production.env up -d --wait
```

A damaged backup is refused before anything is touched. If the database part fails, the database stays as it was. Try a restore on a spare machine once before you rely on it.

## Search engines

The website asks not to be listed until `SEARCH_ENGINES=all` is set in `production.env` and step 2 is repeated. Change it once the content is yours and a lawyer has approved the privacy and legal pages.

The pages are drawn in the browser. Google reads such pages; some other search engines and link previews only see the title and description.

## Before you open to the public

- [ ] The legal page has the registered company name and licence number. The privacy page states how long records are kept. Both texts are drafts.
- [ ] A French speaker has read the French texts.
- [ ] The office is in the time zone of Toronto and Montréal. Elsewhere, change `time_zone` in the table `company_settings` and `timeZone` in `frontend/src/content/site.ts` together.
- [ ] Uploaded files are checked by type, size and content, not for viruses. Add a scanner if clients you do not know will send files.
- [ ] Two-step sign-in is not built. Until it is, administrators need long, unique passwords.
- [ ] Someone reads the logs, or connects them to a monitoring service: `docker compose … logs api worker`.

## When something is wrong

| You see | Usual reason |
|---|---|
| `web` starts, the browser warns about the certificate | The DNS entry does not lead here yet, or port 80 is closed. `logs web` says which |
| The API does not start | A setting is missing or unsafe. It names the setting: `logs api` |
| No email arrives | `logs worker` shows the answer of the mail server. Failed emails are tried again by themselves |
| "This request did not come from our site" | The address in the browser differs from `SITE_ADDRESS`, for example with or without `www` |
| "Too many attempts" for everybody | See the last check above |
| The assistant says it is not set up | `ANTHROPIC_API_KEY` is empty or refused. Add it to `production.env`, repeat step 2 |
