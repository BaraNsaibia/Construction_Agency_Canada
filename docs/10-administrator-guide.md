# 10. Administrator guide

Everything people send through the form on the website arrives in one place: **Messages**.

## Sign in

Choose **Administration** at the foot of the website. If you forget your password, the sign-in page emails you a link for a new one. To change it, choose **Password** at the top of the page; every other device is then signed out.

## Read and answer

1. Messages are listed with the newest first. An amber square means that nobody has answered yet. New ones appear by themselves within half a minute, and you also get an email with a link.
2. Choose a message. You see what the person wrote and how to reach them. A **quote request** also has a service, a place and a reference; the person received the same reference by email.
3. **Answer by email** opens your own mail program with the address, the subject and a greeting filled in. **Call** opens your phone.
4. When you have answered, choose **Mark as answered**. Your colleagues see who did it and when. **Put back with the ones to answer** undoes it.

Nothing is marked by itself: opening your mail program does not count as an answer.

| To find | Use |
|---|---|
| What still waits | **To answer** |
| Only quote requests, or only questions | The list that says **All kinds** |
| A person, place, reference or word | **Search** |

Messages marked "sample" were added for the demonstration. Nobody waits for an answer to them.

## Another administrator

Whoever can run commands on the server invites them. They choose their own password through the emailed link:

```sh
docker compose -f compose.production.yaml --env-file production.env run --rm api python -m app.first_admin --name "Ada Roy" --email ada@example.com
```

Everybody who administers sees all messages.

## Content of the website

Services, projects, figures, opening hours and contact details are stored in the database, and have no page for changing them. Ask the person who looks after the website.
