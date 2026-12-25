# 12. Demonstration on Render

This puts the whole platform online with sample records, so that somebody can sign in and try it. It costs nothing. It is not for real clients: use [Deployment](09-deployment.md) for them.

One container runs the website, the API and the worker. Render adds the address, the certificate and a PostgreSQL database. `render.yaml` describes both.

## Put it online

1. In Render, choose **New > Blueprint**.
2. Choose this repository. Render finds `render.yaml` by itself.
3. Choose **Apply** (or **Deploy Blueprint**). The first build takes several minutes.
4. Open the service **construction-agency-canada-app**. Its address is at the top. If the name is taken, Render adds a few letters to it.

## Sign in

The passwords are made up by Render. Open the service, then **Environment**, and show the value.

| Person | Address | Password under **Environment** |
|---|---|---|
| Administrator | `admin@corbel.example` | `SEED_ADMIN_PASSWORD` |
| Client | `client@corbel.example` | `SEED_CLIENT_PASSWORD` |
| Project manager | `manager@corbel.example` | `SEED_CLIENT_PASSWORD` |
| Site supervisor | `site@corbel.example` | `SEED_CLIENT_PASSWORD` |

Give a visitor the client's password, not the administrator's. The accounts are made at the first start. To change a password later, sign in and use the account page: a new value under **Environment** changes nothing.

## What the free plan does

| Limit | What you see |
|---|---|
| The service sleeps after 15 minutes without a visitor | The next visitor waits about a minute. Open the site before you show it |
| Files are forgotten when it sleeps | Sample files come back by themselves. A file somebody uploaded is gone and cannot be opened again |
| The mail ports are blocked | No emails. The pages say so, and signing up, password links and invitations are closed |
| The database expires after 30 days | Render writes to you first. To start again, delete the database, then sync the Blueprint |
| One free database for each Render workspace | A second one is refused |
| 512 MB of memory | Large IFC files may fail to convert. GLB files need no conversion |

The assistants say that they are not set up, because there is no Claude API key. Add `ANTHROPIC_API_KEY` under **Environment** only if you accept that everybody with an account can spend from it.

A mail service that offers port 2525 also works on the free plan. Set `SMTP_HOST`, `SMTP_PORT=2525`, `SMTP_USER`, `SMTP_PASSWORD` and `MAIL_FROM` under **Environment**.

## The older static site

A static site can only show the pages. To let people sign in there too, add this first in its **Redirects/Rewrites**, with the address of the new service:

| Source | Destination | Action |
|---|---|---|
| `/api/*` | `https://construction-agency-canada-app.onrender.com/api/*` | Rewrite |
| `/*` | `/index.html` | Rewrite |

`OTHER_SITES` in `render.yaml` names the static site, because the API refuses requests from sites it does not know. This way has not been tried. The address of the service itself is the safer one to give away.

## How it was tried

The container ran on this computer with 512 MB of memory, a tenth of a processor and a database user without special rights, behind a server that stands in for Render's. The first start took 84 seconds, waking up 42 seconds, and it used about 200 MB. It has not run on Render itself yet.
