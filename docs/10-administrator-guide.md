# 10. Administrator guide

For the person who runs the office side of the platform. Every page named here is in the menu of the workspace.

## The first day

The overview page lists **Before you open** until all three are there:

1. **Website**: the company name, address and contact details. They appear on the website, in every email and on the legal page. *Experience in figures* is optional; enter only figures you can prove, in both languages. Without any, the website leaves that part out.
2. **Services**: what people can ask for. Give each an English and a French name. On the same page, add the **appointment subjects** people can book and how long each takes.
3. **Availability**: the hours in which appointments can be booked, then holidays and absences.

Then invite your colleagues under **Accounts**. Each gets an email and chooses a password; you never see one.

| Role | Can do |
|---|---|
| Administrator | Everything, including accounts, prices, approvals and the activity log |
| Project manager | The requests assigned to them, and their projects: tasks, schedule, costs, files, 3D model, draft quotations |
| Employee | The projects they are on, and updating the tasks assigned to them |

Under **Team**, open each person to set their weekly hours, skills and whether they take appointments. Nobody can book until at least one person does.

## Every day

**The overview is your desk.** It lists the oldest matters of each kind that wait for someone, and most are dealt with right there:

| What waits | What you do on the overview |
|---|---|
| New requests, remarks | Choose the name. The whole matter opens at the side, with its next steps, files and messages |
| Appointments | *Confirm* with one click, or choose the name to move or reject it |
| Tasks to review | *Mark as completed* |
| Ratings that may be shown | Read the words, then publish or keep them for the team |
| Website messages | Answer by email, then *Mark as handled* |

*Next* and *Previous* at the foot of the side panel lead through everything that waits, without going back to a list. Approving, rejecting and opening a project still ask you to confirm.

**Find or create** at the top of every page, or `Ctrl K`, finds projects, clients, requests, quotations, remarks, tasks and colleagues by name or reference. It also opens any page, and starts a project, a task, an appointment or an invitation. The keyboard alone is enough: type, then press Enter.

**The menu** shows how many matters wait on each page. *Business* and *Setup* open when you choose them. In every list, a click anywhere in a row opens the record. On a phone, the four pages used most are at the bottom of the screen.

A project manager and an employee see the same desk with only what they may handle.

## From a request to a finished project

1. A new request appears under **Requests**, on the overview and in your notifications.
2. Open it, start the review and assign a manager. Ask the client for more information if something is missing.
3. Write a **quotation** from the request, using the price list. A preliminary one is an estimate the client cannot accept. Once issued, a quotation cannot change.
4. **Approve** the request, or reject it with a reason the client will read.
5. **Convert** an approved request into a project. The client and the service come along, and the project keeps a link to the request with its files and messages.
6. Add the team, the stages and the tasks. Progress is calculated from the tasks. If you set it by hand, you give a reason, and both stay in the history.
7. **Costs** compares what is recorded with the budget.

If two people change the same record, the second is told and nothing is overwritten.

## What the client sees

A client can write to you, book, ask for a quotation or report a problem from the first page of their account. They answer your questions there too, without looking for the right record. A message always belongs to a project or a request, so it reaches you in the right place.

A client sees their own projects, requests, appointments, remarks and messages, and nothing about anyone else. Everything else is your choice:

| Item | Shown to the client when |
|---|---|
| A file | You release it. You can take it back |
| News about a project | You release it |
| A task or a stage | It is marked as visible to the client |
| The 3D model | You release the model |
| A quotation | It is issued |
| Internal notes, costs, budget, staff workload | Never |

## 3D models

Open **Command centre**, or the model of one project.

- Add a **GLB** or **IFC** file. An IFC file is converted in the background; you are told when it is ready. From Revit, export to IFC first.
- The import report lists parts without a name and what changed since the last revision. Nothing is replaced until you publish the revision. Parts with the same key keep their tasks.
- Select parts and link them to a task. Their colour then follows the task: grey not started, blue in progress, green completed, orange late, red blocked. A part without a task shows as an outline.
- A project without a model says so. It never shows a substitute.

## The assistants

They need a Claude API key in the server's settings. Without one, they say so.

- They can only do what the person asking may do.
- They look things up and write reports by themselves. **Anything sensitive waits for an administrator** under **Assistant actions**: moving tasks between people, changing a budget, sending a quotation, rejecting a request, archiving a project. You see the values before and after, and approve or reject.
- If the record changed since the assistant asked, the approval is refused and must be asked for again.
- For clients, the assistant fills in a request, a remark or an appointment. Only the client's own click sends it.
- Estimates use your price list. A missing price is named as missing. Every estimate is marked as preliminary.
- The log on the same page shows every action, whether it worked and how much of the daily limit is used.

## Publishing a project on the website

Open the project, then **Website**: an address, a summary in both languages and a picture. Only projects under construction or completed can appear. The client's name and the budget are never published.

## Ratings

Clients can rate their own project once the work has begun, and are asked to when it is finished: one to five stars and a few words. They can change or withdraw the rating at any time.

Read them under **Ratings**, with the average and how it spreads. Project managers see the ratings of their projects; only an administrator publishes.

**Show on the website** works when the client has allowed it and the project itself is published. Visitors then see the stars, the words and the name the client chose, on the page of that project. If the client changes the rating, it leaves the website until you have read it again. You cannot edit a rating. Publish the critical ones too: showing only praise can mislead visitors.

A rating on a demonstration project is always marked as a sample.

## People and records

- **Accounts**: deactivate someone who leaves. Their sessions end at once and their work keeps their name.
- **Activity log**: who did what and when. It cannot be edited, not even by an administrator.
- **Records**: every table, searchable, with CSV export for spreadsheets. Each export is written in the activity log.
- **Archive** a project to take it out of every list; it can come back. Only a project made by mistake can be deleted, by typing its reference, and never once it documents work with a client or money.

## When something looks wrong

| You see | Reason |
|---|---|
| "Someone else changed this in the meantime" | Close the panel, look at their change, then make yours |
| No free times to book | No opening hours, everyone is away, or nobody takes appointments (**Team**) |
| A quotation cannot be issued | The client has no account yet, or the request is already decided |
| A person did not get the invitation | Ask them to look in the junk folder. If it is not there, they choose *Forgot your password* on the sign-in page and enter that address: the invitation is sent again |
| Progress does not move | It was set by hand. Choose *Calculated from the tasks* in the project |
