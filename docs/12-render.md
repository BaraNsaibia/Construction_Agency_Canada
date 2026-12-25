# 12. Demonstration on Render

This puts the website and its inbox online with sample content. It costs nothing. It is not for real clients: use [Deployment](09-deployment.md) for them.

One container runs the website, the API and the worker. Render adds the address, the certificate and a PostgreSQL database. `render.yaml` describes both.

## Put it online

1. In Render, choose **New > Blueprint**.
2. Choose this repository. Render finds `render.yaml` by itself.
3. Choose **Apply** (or **Deploy Blueprint**). The first build takes several minutes.
4. Open the service **construction-agency-canada-app**. Its address is at the top. If the name is taken, Render adds a few letters to it.

## Sign in

Choose **Administration** at the foot of the website. The address is `admin@corbel.example`. Render made up the password: open the service, then **Environment**, and show the value of `SEED_ADMIN_PASSWORD`.

The account is made at the first start. To change the password later, sign in and choose **Password**: a new value under **Environment** changes nothing. `SEED_CLIENT_PASSWORD` may still be listed there from an earlier version. It opens nothing, and can be deleted.

## What the free plan does

| Limit | What you see |
|---|---|
| The service sleeps after 15 minutes without a visitor | The next visitor waits about a minute. Open the site before you show it |
| The mail ports are blocked | No emails, neither to visitors nor to you: look into the inbox. The pages say so, and password links are closed |
| The database expires after 30 days | Every message in it is lost. Render writes to you first. To start again, delete the database, then sync the Blueprint |
| One free database for each Render workspace | A second one is refused |

A mail service that offers port 2525 also works on the free plan. Set `SMTP_HOST`, `SMTP_PORT=2525`, `SMTP_USER`, `SMTP_PASSWORD` and `MAIL_FROM` under **Environment**.

## The older static site

A static site can only show the pages. For the form and the sign-in to work there too, add this first in its **Redirects/Rewrites**, with the address of the new service:

| Source | Destination | Action |
|---|---|---|
| `/api/*` | `https://construction-agency-canada-app.onrender.com/api/*` | Rewrite |
| `/*` | `/index.html` | Rewrite |

`OTHER_SITES` in `render.yaml` names the static site, because the API refuses requests from sites it does not know. This way has not been tried. The address of the service itself is the safer one to give away.

## How it was tried

The container ran on this computer with 512 MB of memory, a tenth of a processor and a database user without special rights, behind a server that stands in for Render's. The first start took 84 seconds, waking up 42 seconds, and it used about 200 MB. Since then it runs on Render.
