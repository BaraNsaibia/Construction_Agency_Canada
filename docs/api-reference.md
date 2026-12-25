# API reference

Made from the API by `backend/tests/reference.py`; do not edit it by hand. [11. API](11-api.md) explains the rules that all addresses share. With the development services running, http://localhost:8000/api/docs also shows every field.

All addresses begin with `/api/v1`. **Who** says who may use an address.

## System

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/health` | Whether the API and its database answer. | Anyone |

## Website

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/public/site` | The company, its services, its opening hours and its published projects. | Anyone |
| `POST` | `/public/requests` | A quote request from a visitor. | Anyone |
| `POST` | `/public/contact` | A question from a visitor. | Anyone |

## Account

| | Address | What it does | Who |
|---|---|---|---|
| `POST` | `/auth/login` | Starts a session in a cookie that scripts cannot read. | Anyone |
| `POST` | `/auth/logout` | Ends this session. | Administrator |
| `POST` | `/auth/forgot-password` | Emails a link for a new password. The answer never says whether the address is known. | Anyone |
| `POST` | `/auth/reset-password` | Sets a password with an emailed link, also the first one of an invited administrator, and ends all sessions. | Anyone |
| `POST` | `/auth/change-password` | Changes the password of the signed-in person and ends their other sessions. | Administrator |
| `GET` | `/auth/me` | The signed-in person. | Administrator |

## Inbox

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/inbox` | Quote requests and questions from the website, newest first. | Administrator |
| `GET` | `/inbox/{reference}` | One of them. | Administrator |
| `PUT` | `/inbox/{reference}/handled` | Marks a message as handled, or puts it back among those that wait for an answer. | Administrator |
