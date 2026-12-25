# 3. Database design

> **Since 25 December 2026 the application uses only a part of these tables.** The client portal and the project workspace were removed; their tables and whatever is stored in them were left untouched. In use are `users`, `roles`, `employees`, `sessions`, `auth_tokens`, `rate_limit_counters`, `activity_logs`, `company_settings`, `services`, `availability_rules`, `projects`, `project_ratings`, `service_requests` and `contact_submissions`. Migration 0015 added `handled_at` and `handled_by` to `service_requests`; requests that had been decided before count as answered. The rest of this page describes the whole design.

PostgreSQL 18. All 22 tables from the brief are present, plus 21 supporting tables the requirements imply (listed at the end). Diagrams show key columns only; every table also has `created_at`, and mutable ones have `updated_at`.

## People and client intake

```mermaid
erDiagram
  roles ||--o{ users : grants
  users ||--o| clients : "is a"
  users ||--o| employees : "is a"
  users ||--o{ sessions : opens
  clients |o--o{ service_requests : submits
  services ||--o{ service_requests : categorises
  employees |o--o{ service_requests : manages
  service_requests ||--o{ request_status_history : records
  service_requests ||--o{ quotations : receives
  quotations ||--|{ quotation_lines : contains
  service_requests |o--o| projects : "converts to"
  appointment_types ||--o{ reservations : defines
  clients ||--o{ reservations : books
  employees ||--o{ reservations : hosts
  clients ||--o{ complaints : raises
  projects |o--o{ complaints : concerns
  employees |o--o{ complaints : handles

  users {
    bigint id PK
    smallint role_id FK
    citext email UK
    text password_hash
    timestamptz email_verified_at
    boolean is_active
  }
  clients {
    bigint id PK
    bigint user_id FK, UK
    text company_name
    text phone
  }
  employees {
    bigint id PK
    bigint user_id FK, UK
    text job_title
    text[] skills
    numeric weekly_capacity_hours
  }
  service_requests {
    bigint id PK
    text reference UK
    bigint client_id FK "null for website visitors"
    bigint service_id FK
    text status
    numeric estimated_budget
    bigint manager_id FK
  }
  reservations {
    bigint id PK
    text reference UK
    bigint client_id FK
    bigint host_employee_id FK
    tstzrange during
    text status
  }
  complaints {
    bigint id PK
    text reference UK
    bigint client_id FK
    bigint project_id FK
    text category
    text status
    bigint assignee_id FK
  }
```

## Projects, schedule and 3D

```mermaid
erDiagram
  clients ||--o{ projects : owns
  projects ||--o{ project_members : staffs
  employees ||--o{ project_members : "joins"
  projects ||--o{ project_milestones : targets
  projects ||--o{ tasks : contains
  project_milestones |o--o{ tasks : groups
  employees |o--o{ tasks : "assigned to"
  tasks ||--o{ task_dependencies : precedes
  projects ||--o{ project_progress_history : tracks
  projects ||--o{ cost_entries : incurs
  projects ||--o| project_ratings : "rated by its client"
  projects ||--o{ building_models : "visualised by"
  building_models ||--o{ building_components : contains
  building_components ||--o{ component_task_links : "built by"
  tasks ||--o{ component_task_links : "builds"

  projects {
    bigint id PK
    text reference UK
    text slug UK
    bigint client_id FK
    text status
    numeric budget
    numeric progress_pct
    date start_date
    date deadline
    boolean is_public
    int version
  }
  tasks {
    bigint id PK
    bigint project_id FK
    bigint assignee_id FK
    text status
    text priority
    date start_date
    date deadline
    date completed_on
    smallint completion_pct
    numeric weight
    boolean client_visible
    int version
  }
  project_ratings {
    bigint id PK
    bigint project_id FK, UK
    smallint stars "1 to 5"
    text comment
    boolean may_publish "consent of the client"
    text public_name
    timestamptz published_at
    int version
  }
  task_dependencies {
    bigint predecessor_id PK, FK
    bigint successor_id PK, FK
    bigint project_id FK
  }
  building_models {
    bigint id PK
    bigint project_id FK
    text file_key
    int revision
    boolean is_demonstration
  }
  building_components {
    bigint id PK
    bigint model_id FK
    bigint project_id FK
    text element_key "node name in the GLB"
    text category
    text level
  }
  component_task_links {
    bigint component_id PK, FK
    bigint task_id PK, FK
    bigint project_id FK
  }
```

## Communication, documents, AI and audit

```mermaid
erDiagram
  users ||--o{ messages : writes
  users ||--o{ notifications : receives
  users ||--o{ activity_logs : causes
  users ||--o{ ai_conversations : opens
  ai_conversations ||--o{ ai_messages : contains
  ai_conversations ||--o{ ai_action_logs : executes
  ai_action_logs ||--o| ai_approvals : "waits for"
  users |o--o{ ai_approvals : decides
  projects |o--o{ documents : files
  service_requests |o--o{ documents : attaches
  complaints |o--o{ documents : attaches
  tasks |o--o{ documents : attaches
  projects |o--o{ messages : discusses
  complaints |o--o{ messages : answers
  complaints |o--o{ internal_notes : annotates

  documents {
    bigint id PK
    text storage_key UK
    text category
    text mime_type
    bigint size_bytes
    text sha256
    timestamptz released_to_client_at
  }
  ai_action_logs {
    bigint id PK
    text agent
    text tool
    jsonb arguments
    text outcome
    jsonb result
    bigint acting_user_id FK
  }
  ai_approvals {
    bigint id PK
    bigint action_id FK, UK
    jsonb preview
    int expected_version
    text decision
    bigint decided_by FK
    timestamptz expires_at
  }
  activity_logs {
    bigint id PK
    bigint user_id FK
    text action
    text entity_type
    bigint entity_id
    jsonb changes
  }
```

## Rules enforced by the database

Fifteen migrations in `backend/migrations`. Rules marked **tested** have automated tests that run against PostgreSQL 18.

| Rule | Mechanism | Status |
|---|---|---|
| A staff member cannot have two overlapping live bookings, even if two clients click at once | Exclusion constraint on host and time range, limited to PENDING and CONFIRMED | Tested |
| Cancelling a booking frees its slot; back-to-back bookings are allowed | Same constraint, half-open ranges | Tested |
| A 3D component links only to tasks of its own project | Composite foreign keys carrying `project_id` | Tested |
| Task dependencies cannot form a loop | Trigger with recursive query and per-project lock | Tested |
| Component status always matches its tasks | Calculated by a view, never stored | Tested |
| A project has at most one rating, given by its own client | Unique `project_id`; composite foreign key carrying `client_id` | Tested |
| No rating is published without the client's consent, or stays published after its words change | Check constraint and trigger | Tested |
| A request becomes at most one project | Unique `source_request_id` on projects | Tested |
| A document, message or internal note has exactly one owner record | Check constraint | Built; tested for messages |
| A complaint or booking can only name a project of the same client | Composite foreign keys carrying `client_id` | Tested |
| A client cannot have two overlapping live bookings | Second exclusion constraint | Tested |
| A client account never becomes a staff account, or the reverse | Triggers on accounts and profiles | Tested |
| Clients cannot write internal notes; only administrators can decide AI approvals | Triggers | Tested |
| The activity log and histories cannot be edited | Triggers, and the API's account has no such permission | Tested |
| The API cannot create, change or drop tables | Separate restricted database account | Tested |
| Two people cannot silently overwrite each other | `version` column; a stale save returns a conflict | Tested |

## Decisions worth reviewing

**Progress is calculated.** Project progress is the weighted average of its tasks, with weight defaulting to planned duration. An administrator can override it with a reason, which is recorded in `project_progress_history`. An override changes the headline percentage only. It does not recolour the 3D model, because components report their own tasks.

**"Delayed" is calculated.** It means the deadline has passed and the task is not complete, so it needs no nightly job and cannot be stale.

**Internal notes have their own table.** A shared messages table with an "internal" flag is one forgotten filter away from exposing a private note to a client.

**Website visitors can submit requests without an account.** The request is attached to their account only after they register with the same address *and verify it*. Otherwise anyone could claim someone else's request by typing their email.

**Projects are archived, not erased.** Permanent deletion is only for a project made by mistake: archived, its reference typed, and without a client request, messages, appointments, remarks, notes, a rating, costs or documents.

**Statuses are text with check constraints**, not PostgreSQL enums, which are awkward to change in migrations.

## Transactions that must be all-or-nothing

- **Convert request to project:** lock the request, confirm it is APPROVED, create the project and members, link documents, write status history, notify, log.
- **Book or reschedule:** check working hours and exceptions, write the reservation, let the constraint settle races, notify.
- **Update a task:** save the task, recalculate progress, write history, notify, log.
- **Approve an AI action:** lock the approval, check expiry and version, run the service, record the real result.

## Supporting tables added

| Purpose | Tables |
|---|---|
| Sign-in | `sessions`, `auth_tokens`, `rate_limit_counters` |
| Bookings | `appointment_types`, `availability_rules`, `availability_exceptions` |
| Intake and money | `contact_submissions`, `request_status_history`, `quotations`, `quotation_lines`, `cost_items`, `cost_entries` |
| Communication | `project_updates`, `internal_notes`, `complaint_status_history` |
| AI | `ai_conversations`, `ai_messages`, `ai_approvals`, `ai_reports` |
| Ratings | `project_ratings` |
| Configuration | `company_settings` |

`cost_items` holds the administrator's price references with source and date. `cost_entries` holds actual spending. Without them, the estimation agent would have nothing honest to calculate from.

## Seed data

Company details, opening hours, eight services, six houses for the website, four of them with a sample rating, and one administrator. All of it carries a visible label on the website. The inbox starts empty. The seed leaves a database that already holds a company alone, and refuses to run in production.
