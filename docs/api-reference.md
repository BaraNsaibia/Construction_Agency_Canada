# API reference

Made from the API by `backend/tests/reference.py`; do not edit it by hand. [11. API](11-api.md) explains the rules that all addresses share. With the development services running, http://localhost:8000/api/docs also shows every field.

All addresses begin with `/api/v1`. **Who** says which role may use an address at all. Which records they then see is narrower: a client sees their own, an employee their projects.

## System

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/health` | Whether the API and its database answer. | Anyone |

## Account

| | Address | What it does | Who |
|---|---|---|---|
| `POST` | `/auth/register` | Opens a client account and emails a confirmation link. The answer never says whether the address is known. | Anyone |
| `POST` | `/auth/login` | Starts a session in a cookie that scripts cannot read. | Anyone |
| `POST` | `/auth/logout` | Ends this session. | Signed in |
| `POST` | `/auth/verify-email` | Confirms the address of a client, with the emailed link and their password. | Anyone |
| `POST` | `/auth/forgot-password` | Emails a link for a new password. The answer never says whether the address is known. | Anyone |
| `POST` | `/auth/reset-password` | Sets a password with an emailed link, also the first one of an invited employee, and ends all sessions. | Anyone |
| `POST` | `/auth/change-password` | Changes the password of the signed-in person and ends their other sessions. | Signed in |
| `GET` | `/auth/me` | The signed-in person. | Signed in |
| `PATCH` | `/auth/me` | Changes one's own name, language and contact details. | Signed in |
| `GET` | `/auth/sessions` | Where this person is signed in. | Signed in |
| `DELETE` | `/auth/sessions/{session_id}` | Ends one of one's own sessions. | Signed in |

## Website

| | Address | What it does | Who |
|---|---|---|---|
| `POST` | `/public/requests` | A quote request from a visitor without an account. | Anyone |
| `POST` | `/public/contact` | A question from the website. | Anyone |
| `GET` | `/public/site` | Company details, opening hours, services and published projects. | Anyone |
| `GET` | `/public/projects/{slug}/image` | The picture of a published project. | Anyone |

## Client portal

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/portal/projects` | One's own projects. | Client |
| `GET` | `/portal/projects/{reference}` | One project with what has been released to the client: progress, stages, news and visible tasks. | Client |
| `PUT` | `/portal/projects/{reference}/rating` | Rates one's own project from 1 to 5 stars, or changes that rating. A changed one leaves the website. | Client |
| `DELETE` | `/portal/projects/{reference}/rating` | Takes one's own rating back, from the website as well. | Client |
| `GET` | `/portal/requests` | One's own requests. | Client |
| `POST` | `/portal/requests` | Sends a construction request. | Client |
| `GET` | `/portal/requests/{reference}` | One request with its history, files and issued quotations. | Client |
| `POST` | `/portal/requests/{reference}/withdraw` | Withdraws a request that is not decided yet. | Client |
| `POST` | `/portal/requests/{reference}/files` | Adds a file to a request: the plain bytes, with the name in X-File-Name. | Client |
| `GET` | `/portal/appointment-types` | What can be booked, and how long it takes. | Client |
| `GET` | `/portal/availability` | Free times between two dates, from real opening hours, absences and bookings. | Client |
| `GET` | `/portal/reservations` | One's own appointments. | Client |
| `POST` | `/portal/reservations` | Books a free time. Of two people who choose the same one, only the first gets it. | Client |
| `POST` | `/portal/reservations/{reference}/cancel` | Cancels a pending appointment, or asks to cancel a confirmed one. | Client |
| `POST` | `/portal/reservations/{reference}/reschedule` | Moves an appointment to another free time. | Client |
| `GET` | `/portal/complaints` | One's own remarks and complaints. | Client |
| `POST` | `/portal/complaints` | Sends a remark, complaint, technical problem or suggestion. | Client |
| `GET` | `/portal/complaints/{reference}` | One remark with its history and files. | Client |
| `POST` | `/portal/complaints/{reference}/files` | Adds a file to a remark. | Client |
| `GET` | `/portal/documents` | Files released to this client, and the ones they sent. | Client |
| `GET` | `/portal/documents/{document_id}/content` | Always sent as a download, so a file can never run as a page of our site. | Client |
| `POST` | `/portal/quotations/{reference}/accept` | Accepts an issued quotation that is still valid. | Client |
| `POST` | `/portal/quotations/{reference}/decline` | Declines an issued quotation. | Client |
| `GET` | `/portal/messages` | One's own conversations, the newest first. | Client |
| `GET` | `/portal/projects/{reference}/messages` | The conversation about one's own project, request or remark. | Client |
| `POST` | `/portal/projects/{reference}/messages` | Writes to the people responsible. | Client |
| `GET` | `/portal/requests/{reference}/messages` | The conversation about one's own project, request or remark. | Client |
| `POST` | `/portal/requests/{reference}/messages` | Writes to the people responsible. | Client |
| `GET` | `/portal/complaints/{reference}/messages` | The conversation about one's own project, request or remark. | Client |
| `POST` | `/portal/complaints/{reference}/messages` | Writes to the people responsible. | Client |
| `GET` | `/portal/projects/{reference}/model` | The released building model with the state of each part, without names or internal tasks. | Client |
| `GET` | `/portal/projects/{reference}/model/file` | The 3D file of the released model. | Client |

## Notifications

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/notifications` | One's own notifications. | Signed in |
| `GET` | `/notifications/unread` | How many are unread. | Signed in |
| `POST` | `/notifications/read` | Marks some or all as read. | Signed in |

## Live updates

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/events` | Server-sent events. Each message names a kind of record to fetch again. | Signed in |

## Projects, staff

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/projects` | Projects this person may see. Administrators see all, others the ones they work on. | Staff |
| `POST` | `/projects` | Opens a project. | Administrator |
| `GET` | `/projects/{reference}` | One project with its team, stages, news and history. | Staff |
| `PATCH` | `/projects/{reference}` | Changes the details, dates or budget. Refused if someone else changed them first. | Manager, administrator |
| `POST` | `/projects/{reference}/status` | Plans, starts, pauses, completes or cancels a project. | Manager, administrator |
| `POST` | `/projects/{reference}/progress` | Sets progress by hand with a reason, or returns to the value calculated from the tasks. | Manager, administrator |
| `POST` | `/projects/{reference}/archive` | Takes a project out of every list, for the client as well. Nothing is lost. | Administrator |
| `POST` | `/projects/{reference}/restore` | Brings an archived project back. | Administrator |
| `POST` | `/projects/{reference}/delete` | Deletes a project made by mistake, after typing its reference. Refused once it documents work or money. | Administrator |
| `PUT` | `/projects/{reference}/members/{employee_id}` | Adds a person to the team or changes their role in it. | Manager, administrator |
| `DELETE` | `/projects/{reference}/members/{employee_id}` | Takes a person off the team. | Manager, administrator |
| `POST` | `/projects/{reference}/milestones` | Adds a stage. | Manager, administrator |
| `PATCH` | `/projects/{reference}/milestones/{key}` | Changes a stage or marks it as reached. | Manager, administrator |
| `DELETE` | `/projects/{reference}/milestones/{key}` | Removes a stage. | Manager, administrator |
| `POST` | `/projects/{reference}/updates` | Writes news about a project, released to the client or kept inside. | Manager, administrator |
| `PATCH` | `/projects/{reference}/updates/{key}` | Changes news, or releases it to the client. | Manager, administrator |
| `DELETE` | `/projects/{reference}/updates/{key}` | Removes news. | Manager, administrator |
| `GET` | `/projects/{reference}/costs` | Recorded costs against the budget. | Manager, administrator |
| `POST` | `/projects/{reference}/costs` | Records a cost. | Manager, administrator |
| `DELETE` | `/projects/{reference}/costs/{key}` | Removes a cost entry. | Manager, administrator |
| `GET` | `/projects/{reference}/files` | The files of a project and its tasks. | Staff |
| `POST` | `/projects/{reference}/files` | Adds a file: the plain bytes, with the name in X-File-Name. | Staff |

## Requests, staff

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/requests` | Construction requests. A project manager sees the ones assigned to them. | Manager, administrator |
| `GET` | `/requests/{reference}` | One request with its history, files, quotations and the steps that are possible now. | Manager, administrator |
| `POST` | `/requests/{reference}/approve` | Approves a request and tells the client. | Administrator |
| `POST` | `/requests/{reference}/reject` | Rejects a request, with the reason the client will read. | Administrator |
| `POST` | `/requests/{reference}/assign` | Makes a project manager responsible for a request. | Administrator |
| `POST` | `/requests/{reference}/convert` | Turns an approved request into a project. Both change together, or neither does. | Administrator |
| `POST` | `/requests/{reference}/status` | Starts the review, or asks the client for more information. | Manager, administrator |

## Quotations, staff

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/quotations` | Quotations. A project manager sees the ones of their requests. | Manager, administrator |
| `POST` | `/requests/{reference}/quotations` | Starts a draft quotation for a request. | Manager, administrator |
| `GET` | `/quotations/{reference}` | One quotation with its lines and totals, calculated by the database. | Manager, administrator |
| `PATCH` | `/quotations/{reference}` | Changes a draft. | Manager, administrator |
| `DELETE` | `/quotations/{reference}` | Deletes a draft. | Manager, administrator |
| `POST` | `/quotations/{reference}/issue` | Sends a quotation to the client. From here on it cannot change. | Administrator |

## Documents, staff

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/documents` | Files of the projects, requests, remarks and tasks this person may see. | Staff |
| `GET` | `/documents/{document_id}/content` | The file itself, after a permission check. | Staff |
| `PATCH` | `/documents/{document_id}` | Changes the title or category. | Staff |
| `DELETE` | `/documents/{document_id}` | Deletes a file. Its title stays in the activity log. | Staff |
| `POST` | `/documents/{document_id}/release` | Lets the client see a file. | Manager, administrator |
| `POST` | `/documents/{document_id}/withhold` | Takes a file back from the client. | Manager, administrator |

## Reservations, staff

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/reservations` | Appointments. Administrators see all, others their own calendar. | Staff |
| `POST` | `/reservations` | Books an appointment for a client. | Administrator |
| `GET` | `/reservations/{reference}` | One appointment. | Staff |
| `POST` | `/reservations/{reference}/move` | Moves an appointment to another free time and tells the client. | Staff |
| `POST` | `/reservations/{reference}/{step}` | Confirms, rejects or cancels an appointment, or keeps one that the client wanted to cancel. | Staff |

## Availability, staff

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/availability` | Free times between two dates. | Staff |
| `GET` | `/appointment-types` | Every appointment subject, also the ones not offered now. | Staff |
| `POST` | `/appointment-types` | Adds an appointment subject. | Administrator |
| `PATCH` | `/appointment-types/{code}` | Changes an appointment subject or stops offering it. | Administrator |
| `GET` | `/working-hours` | Opening hours of the company and of people with hours of their own. | Administrator |
| `PUT` | `/working-hours` | Replaces the hours of the company or of one person. | Administrator |
| `GET` | `/closures` | Closed days and absences to come. | Administrator |
| `POST` | `/closures` | Adds a closed period, and names the appointments that fall into it. | Administrator |
| `DELETE` | `/closures/{closure_id}` | Removes a closed period. | Administrator |

## Complaints, staff

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/complaints` | Remarks and complaints this person may see. | Staff |
| `GET` | `/complaints/{reference}` | One remark with its history and files. | Staff |
| `PATCH` | `/complaints/{reference}` | Sets the category, the project or the person responsible. | Manager, administrator |
| `POST` | `/complaints/{reference}/status` | Moves a remark forward and tells the client. | Staff |

## Ratings, staff

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/ratings` | Ratings by clients. Administrators see all, managers those of the projects they run. | Manager, administrator |
| `GET` | `/ratings/summary` | The average and how many clients gave each number of stars, among the ratings this person may see. | Manager, administrator |
| `POST` | `/ratings/{rating_id}/publish` | Shows a rating on the website. Refused without the client's consent. | Administrator |
| `POST` | `/ratings/{rating_id}/withhold` | Takes a rating off the website. | Administrator |

## Conversations, staff

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/projects/{reference}/notes` | Internal notes about this record. Clients never see them. | Staff |
| `POST` | `/projects/{reference}/notes` | Adds an internal note. | Staff |
| `GET` | `/projects/{reference}/messages` | The conversation with the client about this record. | Staff |
| `POST` | `/projects/{reference}/messages` | Answers the client. | Staff |
| `GET` | `/requests/{reference}/notes` | Internal notes about this record. Clients never see them. | Staff |
| `POST` | `/requests/{reference}/notes` | Adds an internal note. | Staff |
| `GET` | `/requests/{reference}/messages` | The conversation with the client about this record. | Staff |
| `POST` | `/requests/{reference}/messages` | Answers the client. | Staff |
| `GET` | `/complaints/{reference}/notes` | Internal notes about this record. Clients never see them. | Staff |
| `POST` | `/complaints/{reference}/notes` | Adds an internal note. | Staff |
| `GET` | `/complaints/{reference}/messages` | The conversation with the client about this record. | Staff |
| `POST` | `/complaints/{reference}/messages` | Answers the client. | Staff |

## Tasks, staff

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/tasks` | Tasks of the projects this person may see, with filters for board, table and calendar. | Staff |
| `POST` | `/tasks` | Adds a task to a project. | Manager, administrator |
| `GET` | `/tasks/{task_id}` | One task with what it waits for, what waits for it, its files and its building parts. | Staff |
| `PATCH` | `/tasks/{task_id}` | Changes a task. Refused if someone else changed it first. | Manager, administrator |
| `DELETE` | `/tasks/{task_id}` | Deletes a task. Refused once costs are recorded on it. | Manager, administrator |
| `POST` | `/tasks/{task_id}/status` | Moves a task and sets its completion. Progress and building model follow at once. | Staff |
| `POST` | `/tasks/{task_id}/files` | Adds a file or photo to a task. | Staff |
| `GET` | `/projects/{reference}/schedule` | Tasks, stages and links of a project for the timeline. | Staff |

## Building models, staff

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/models` | Projects with a building model, and how their parts stand. | Staff |
| `GET` | `/projects/{reference}/model` | The building model: revisions, parts, their tasks and their state. | Staff |
| `GET` | `/projects/{reference}/model/revisions/{revision}/file` | The 3D file of a revision. | Staff |
| `POST` | `/projects/{reference}/model/files` | A GLB is ready at once. An IFC file is converted in the background. | Manager, administrator |
| `POST` | `/projects/{reference}/model/revisions/{revision}/publish` | Makes a revision the current one. Parts with the same key keep their tasks. | Manager, administrator |
| `DELETE` | `/projects/{reference}/model/revisions/{revision}` | Deletes a revision that is not the current one. | Manager, administrator |
| `PUT` | `/projects/{reference}/model/release` | Shows the model to the client, or takes it back. | Manager, administrator |
| `POST` | `/projects/{reference}/model/links` | Links chosen parts to a task, or unlinks them. | Manager, administrator |
| `PATCH` | `/projects/{reference}/model/components` | Corrects the name, kind or level of chosen parts. | Manager, administrator |
| `GET` | `/projects/{reference}/model/components/{component_id}` | One building part with its tasks, people and dates. | Staff |

## Clients, staff

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/clients` | Clients. A project manager sees the ones of their projects and requests. | Manager, administrator |
| `GET` | `/clients/{client_id}` | One client with their projects, requests, appointments and remarks. | Manager, administrator |
| `PATCH` | `/clients/{client_id}` | Changes the contact details of a client. | Administrator |

## Employees, staff

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/employees` | The team, with hours planned against capacity. | Manager, administrator |
| `GET` | `/employees/{employee_id}` | One employee with their tasks, projects and appointments. | Manager, administrator |
| `PATCH` | `/employees/{employee_id}` | Changes job, skills, capacity and whether they take appointments. | Administrator |

## Setup, staff

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/services` | Every service, also the ones not offered now. | Staff |
| `POST` | `/services` | Adds a service. | Administrator |
| `PATCH` | `/services/{code}` | Changes a service or stops offering it. | Administrator |
| `GET` | `/company` | The company details, or nothing in a new installation. | Administrator |
| `PATCH` | `/company` | Enters or changes the company details. | Administrator |
| `GET` | `/cost-items` | The price list used by quotations and estimates. | Manager, administrator |
| `POST` | `/cost-items` | Adds a price with its source and date. | Administrator |
| `PATCH` | `/cost-items/{code}` | Changes a price. | Administrator |
| `GET` | `/enquiries` | Questions sent from the website. | Administrator |
| `POST` | `/enquiries/{enquiry_id}/handled` | Marks a question as handled, or open again. | Administrator |
| `GET` | `/projects/{reference}/website` | How a project appears on the public website. | Administrator |
| `PUT` | `/projects/{reference}/website` | Publishes a project on the website, or takes it down. | Administrator |

## Analytics, staff

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/analytics/overview` | The figures of the overview page, counted in the database for what this person may see. | Staff |

## Desk, staff

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/desk` | What waits for a decision or an answer, for what this person may see. | Staff |
| `GET` | `/search` | Records of every kind that match some words, a few of each. Nothing for fewer than two characters. | Staff |

## Assistant

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/assistant` | Whether the assistants are set up, and which ones this person may use. | Signed in |
| `GET` | `/assistant/conversations` | One's own conversations with the assistant. | Signed in |
| `POST` | `/assistant/conversations` | Starts a conversation. | Signed in |
| `GET` | `/assistant/conversations/{key}` | One conversation with its answers, look-ups and prepared actions. | Signed in |
| `POST` | `/assistant/conversations/{key}/messages` | Asks a question. The answer comes as server-sent events: `text`, `step`, `action`, and `done` at the end. | Signed in |
| `POST` | `/assistant/actions/{key}/confirm` | Sends what the assistant prepared, as the person who asked for it. | Signed in |
| `POST` | `/assistant/actions/{key}/decline` | Drops an action that was only prepared. | Signed in |
| `GET` | `/assistant/actions` | What the assistants did. A project manager sees what they asked for themselves. | Manager, administrator |
| `POST` | `/assistant/approvals/{key}/approve` | Carries out what an assistant asked for, if the record has not changed since. | Administrator |
| `POST` | `/assistant/approvals/{key}/reject` | Refuses what an assistant asked for. | Administrator |
| `GET` | `/assistant/reports` | Reports written by the assistants. | Manager, administrator |
| `GET` | `/assistant/reports/{key}` | One report, with figures taken from the database. | Manager, administrator |

## Accounts, administrators only

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/users` | Every account. | Administrator |
| `POST` | `/users` | Invites a member of staff by email. They choose their own password. | Administrator |
| `POST` | `/users/{user_id}/activate` | Lets a person sign in again. | Administrator |
| `POST` | `/users/{user_id}/deactivate` | Stops a person from signing in and ends their sessions at once. | Administrator |
| `POST` | `/users/{user_id}/role` | Changes the role of a member of staff. | Administrator |

## Records explorer, administrators only

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/records/{table}` | Rows of one table, without anything secret. | Administrator |
| `GET` | `/records/{table}/export` | Every matching row as CSV. The export is written in the activity log. | Administrator |
| `GET` | `/records/{table}/{key}` | One row with every column that may be shown. | Administrator |

## Activity log, administrators only

| | Address | What it does | Who |
|---|---|---|---|
| `GET` | `/activity` | Who did what, and when. | Administrator |
