# 11. API

Every address with its purpose and audience is listed in the [API reference](api-reference.md). That file is made from the API itself, and a test fails when it is out of date. For every field, open http://localhost:8000/api/docs while the development services run. Production does not publish it.

## Rules that all addresses share

| Rule | Detail |
|---|---|
| Base address | `/api/v1`, on the same address as the website |
| Format | JSON in and out, except files |
| Sign-in | A cookie set by `POST /auth/login`. Scripts cannot read it. There are no tokens to store |
| Changes | Every request other than GET needs the header `X-Corbel-Request: 1` and an `Origin` that belongs to the site. A page elsewhere can send neither |
| References | People and addresses use references such as `REQ-2026-0012`, `PRJ-2025-0001`, `QUO-…`, `RES-…`, `REM-…` |
| Dates | Days as `2026-01-31`, moments in UTC as `2026-01-31T14:00:00Z` |
| Money | Text with two decimals, such as `"1250.00"`, so that nothing is rounded on the way |

## Lists

Lists take `page` (from 1), `page_size` (up to 100, usually 25), `q` for words and `sort` for a column, with a minus in front for the reverse order. Filters repeat for several values: `?status=NEW&status=UNDER_REVIEW`. The answer is always:

```json
{ "items": [], "page": 1, "page_size": 25, "total": 0 }
```

## Desk and search

`GET /desk` answers with everything that waits for the person who asks: the first six of each kind and how many there are. `GET /search?q=` looks through all kinds of records at once, four of each. Both ask the same functions as the full lists, so nobody finds a record they may not open. What a role has no access to is `null` on the desk and missing from the search.

## Two people at once

A record that can be edited carries a `version`. Send back the one you read. If somebody changed the record since, the answer is `409 CHANGED_MEANWHILE` and nothing is written.

## Errors

```json
{ "error": { "code": "VALIDATION_FAILED", "message": "Some values are missing or not valid.", "fields": [{ "field": "email", "code": "missing" }] } }
```

`code` never changes its meaning, so programs should read that. `message` is for people.

| Status | Meaning |
|---|---|
| 401 | Not signed in, or the session ended |
| 403 | This role may not do this, or the request did not come from the site |
| 404 | The record does not exist **or belongs to someone else**. The answer does not say which |
| 409 | The state does not allow it, or somebody was faster |
| 413 | Too large |
| 422 | Values are missing or not valid |
| 429 | Too many attempts. `Retry-After` says how many seconds to wait |
| 503 | A part is not set up, such as the assistant without its key |

## Files

One file per request, sent as the plain body, with its name in the header `X-File-Name` (percent-encoded). Documents may have 20 MB, building models 100 MB. The content must match the kind of file; SVG and HTML are refused. Downloads always pass a permission check.

## Live updates

`GET /events` is a stream of server-sent events. An event only names a kind of record, for example `task`. Fetch the records again through their usual address, which checks permissions as always. No private data travels in the stream.

## The assistant

`POST /assistant/conversations/{key}/messages` answers as a stream: pieces of text, look-ups and prepared actions, then the end. A prepared action has done nothing yet. A client confirms their own; sensitive ones for staff wait for an administrator. [5. AI agents and actions](05-ai-agents.md) has the details.

## An example

```sh
curl -c cookies.txt -H 'Origin: http://localhost:5173' -H 'X-Corbel-Request: 1' \
  -H 'Content-Type: application/json' -d '{"email":"…","password":"…"}' \
  http://localhost:8000/api/v1/auth/login
curl -b cookies.txt 'http://localhost:8000/api/v1/tasks?late=true&sort=deadline'
```
