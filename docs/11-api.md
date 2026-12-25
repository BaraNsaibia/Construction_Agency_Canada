# 11. API

Every address with its purpose and audience is listed in the [API reference](api-reference.md). That file is made from the API itself, and a test fails when it is out of date. For every field, open http://localhost:8000/api/docs while the development services run. Production does not publish it.

| Rule | Detail |
|---|---|
| Base address | `/api/v1`, on the same address as the website |
| Format | JSON in and out |
| Sign-in | A cookie set by `POST /auth/login`. Scripts cannot read it. There are no tokens to store |
| Changes | Every request other than GET needs the header `X-Corbel-Request: 1` and an `Origin` that belongs to the site. A page elsewhere can send neither |
| References | `REQ-2026-0012` for a quote request, `Q-12` for a question |
| Dates | Moments in UTC as `2026-01-31T14:00:00Z` |

`GET /inbox` takes `page` (from 1), `page_size` (up to 100, usually 25), `q` for words, `kind` (`REQUEST` or `QUESTION`) and `handled` (`true` or `false`). `total` counts what matches, `waiting` everything that still needs an answer.

## Errors

```json
{ "error": { "code": "VALIDATION_FAILED", "message": "Some values are missing or not valid.", "fields": [{ "field": "email", "code": "missing" }] } }
```

`code` never changes its meaning, so programs should read that. `message` is for people.

| Status | Meaning |
|---|---|
| 401 | Not signed in, or the session ended |
| 403 | The request did not come from the site |
| 404 | Not found |
| 413 | Too large |
| 422 | Values are missing or not valid |
| 429 | Too many attempts. `Retry-After` says how many seconds to wait |

## An example

```sh
curl -c cookies.txt -H 'Origin: http://localhost:5173' -H 'X-Corbel-Request: 1' \
  -H 'Content-Type: application/json' -d '{"email":"…","password":"…"}' \
  http://localhost:8000/api/v1/auth/login
curl -b cookies.txt 'http://localhost:8000/api/v1/inbox?handled=false'
```
