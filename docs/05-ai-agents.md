# 5. AI agents and actions

## Principle

The language model decides *which* approved action to request. Our backend decides whether it is allowed, performs it, and reports what happened. The model never touches the database, never writes SQL, and never does the arithmetic behind an estimate.

```mermaid
sequenceDiagram
  actor U as Signed-in user
  participant R as Agent runner
  participant L as Claude
  participant T as Tool registry
  participant S as Domain service
  U->>R: Question or instruction
  R->>L: Conversation and permitted tools
  L-->>R: Request tool with arguments
  R->>T: Validate schema, role and scope
  alt Read or routine action
    T->>S: Run as this user
    S-->>R: Real result or real error
    R->>L: Result
    L-->>U: Answer with record references
  else Sensitive action
    T->>T: Save pending approval with preview
    T-->>U: Approval card, nothing executed
    U->>S: Administrator approves
    S-->>U: Actual outcome
  end
```

## How it is built

- **One runner, five agent definitions.** An agent is a prompt, a list of tools and an output format. Adding a sixth needs no new loop.
- **Each tool declares** its name, input schema, required permission, risk class and the domain service it calls. It is the same service the buttons in the interface use.
- **The acting user comes from the session**, never from model output. The client support tools have no `client_id` parameter, so the model cannot ask for another client's data.
- **We run the loop ourselves** on the Messages API. Anthropic's guidance recommends this over the SDK's automatic tool runner when a person must approve actions. Its hosted Managed Agents product was the alternative; I set it aside because tools must run inside our permission checks and transactions.
- **Limits:** 12 steps and a time limit for each answer, and a daily token limit for each person and for the whole company. The limits are settings.

## Risk classes

| Class | Behaviour |
|---|---|
| **Read** | Runs immediately, within the user's scope |
| **Routine write** | Runs immediately, is logged, and shows a result card. Limited to things the user could do themselves in one click |
| **Approval** | Never runs from the conversation. Creates a pending approval showing before and after values |

A client's own request, remark or appointment is prepared by the assistant and sent by the client's click on the summary card, within an hour.

An approval stores the exact arguments and the record's version, and expires after three days. If the record changed after the proposal, the approval is refused and must be proposed again. Only a signed-in administrator can approve; there is no approval tool, so an agent cannot approve its own request.

## Agents and tools

| Agent | Users | Looks things up | Does by itself | Waits for an administrator |
|---|---|---|---|---|
| **1. Project management** | Administrator, manager | `find_projects`, `get_project_details`, `get_project_tasks`, `get_overdue_tasks`, `analyze_project_progress`, `analyze_project_performance`, `suggest_task_priorities`, `suggest_task_reassignments` | `generate_project_report` | `apply_task_reassignment`, `archive_project` |
| **2. Client support** | Client | `get_services`, `get_client_projects`, `get_request_status`, `get_client_appointments`, `get_client_remarks`, `get_available_appointments` | Only after the client's click: `create_service_request`, `create_complaint`, `create_reservation` | None |
| **3. Scheduling** | Administrator, manager | `get_reservations`, `check_availability`, `suggest_schedule`, `get_employee_availability`, `find_schedule_conflicts`, `find_clients`, `get_overdue_tasks` | `create_appointment` (not yet confirmed) | `update_appointment` |
| **4. Estimation** | Administrator, manager | `find_requests`, `get_service_request`, `search_prices`, `calculate_estimated_cost`, `generate_material_breakdown`, `compare_project_budget` | `generate_estimation_report`, `draft_quotation` | `issue_quotation`, `update_project_budget`, `reject_request` |
| **5. Business intelligence** | Administrator | `get_dashboard_statistics`, `analyze_project_performance`, `get_monthly_requests`, `get_project_distribution`, `analyze_client_activity` | `generate_business_report` | None |

Every tool in the brief keeps its name. The others were added so that a suggestion and its execution are separate, visible steps, and so that the assistant can find a record when someone names it loosely.

The **central assistant** in the workspace combines agents 1, 3, 4 and 5, filtered to the user's role. It sits in a column beside every page and knows which record is open. **Assistant actions** in the menu holds what waits for a decision, the log and the saved reports. Reports are stored in `ai_reports` with the figures they were made from and can be printed.

## The brief's example questions

| Question | Answered by |
|---|---|
| Show me all delayed construction projects | `analyze_project_performance` |
| Which tasks must be completed this week? | `get_project_tasks` with a deadline range |
| How many requests are waiting for approval? | `get_dashboard_statistics` |
| Summarize the progress of Project A | `get_project_details`, `analyze_project_progress` |
| Which employees have the highest workload? | `get_employee_availability`, with hours against capacity |
| Generate this week's construction report | `generate_project_report` |
| Show me projects that exceed their estimated budget | `compare_project_budget` |

## Traceable, honest answers

- Every figure links to the record or filtered list it came from.
- Action cards are drawn from `ai_action_logs`, not from the model's wording. If the backend fails, the card says so whatever the text claims.
- A tool failure returns a real error to the model and the user.
- Estimates are computed in Python from `cost_items`. Missing prices are listed as missing, never filled in. Every estimate says it is preliminary and requires professional validation.

## Protection against hostile text

Complaint text, request descriptions and file names are written by outsiders and could contain instructions aimed at the assistant. They are passed as labelled data, but the real protection is structural: the agent has only the user's own permissions, and sensitive actions need a person. The tests include such attacks.

## Model, cost and data handling

| Setting | Value |
|---|---|
| Model | Claude Opus 5.6 (`claude-opus-5-6`), changed with `ASSISTANT_MODEL` |
| Price | $4 per million input tokens, $20 per million output tokens |
| Typical question | Roughly $0.13 before caching, assuming 3 steps, 24,000 input and 1,500 output tokens in total. This is an assumption: no paid question has been asked yet |
| Cheaper option | Claude Sonnet 5.6 at half the price, if quality holds on our test questions |
| Data retention | Opus 5.6 requires 30-day retention by Anthropic. The privacy page says so |
| Declined requests | A server-side fallback model is enabled, so a safety refusal does not end the conversation abruptly |

Incomplete, refused or malformed responses never trigger a tool.

**Without an API key,** the assistant shows "not configured" and the rest of the platform works normally. It never returns canned answers.

## Testing

Each tool is tested directly, without a model, for permission, scope, bad input, failure and logging. The runner and the screens are tested with scripted answers from a stand-in for the Claude API that exists only in the test services.

**Not tested yet:** whether the real model chooses the right tools and words its answers well. That needs an API key and costs money. Ask the seven example questions above first, and compare each answer with the page it links to.
