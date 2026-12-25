# 4. UI and UX direction

See it drawn: open [design-direction.html](design-direction.html). It is a direction board with sample data, not application code.

## The idea: the drawing set

A construction company's most trusted document is its drawing set. The interface borrows how drawings *work*, not just how they look:

- **Levels are the organising line.** Houses are measured from the ground floor up. The client's progress view, the workspace and the model's floor selector all use the same levels, from the foundation to the roof.
- **The house is the progress bar.** Clients see their house from the street, with each level filled as far as its work has come.
- **Line weight means importance.** Heavy lines divide, thin lines annotate. Boxes and shadows are rarely needed.

## Three areas, one family

| | Website | Client portal | Workspace |
|---|---|---|---|
| Feeling | Established builder | A clear letter from the site team | Precise instrument |
| Surface | Clear colour fields, two 3D houses | White, generous spacing | Light tables; dark only around the 3D model |
| Type width | Expanded headings | Normal | Condensed, tabular figures |
| Density | Low | Medium, one question at a time | High, keyboard-friendly |
| Language | Company voice | Plain words: "The windows upstairs are two weeks late" | Trade terms: WBS, lookahead, float |

One typeface, **Archivo**, covers all three because its width is adjustable. The width changes with the area, so they are related but never confused. It is open source and self-hosted.

## The scroll story

The website has one 3D story that changes as the visitor scrolls: a family house is drawn, framed and finished, and a house by a lake follows. The working version is in `frontend/`. The earlier [prototype](../prototypes/home-3d/index.html) and design board show the first palette and simpler models, and are kept only for reference.

| Section | Field colour | What the house does |
|---|---|---|
| Home | Mist | The white farmhouse with its wooden garage stands in its garden |
| About | Blueprint | Becomes its own drawing, from the roof down |
| How we build | Stone | The timber frame rises from the foundations, and a crane lifts the last roof truss |
| Services | Paper | Walls and roof close, then the levels separate |
| 3D house | Haze | The lake house. Visitors lift off its roof and upper floor |
| Contact | Ink | Dusk falls and the lights come on |

Between drawing and house, the page is split by one crisp line at the exact height being drawn or built. The two colours never mix, which keeps the picture clean. Text steps aside while the house moves.

With reduced-motion settings, the house switches between finished stages without travelling. Without 3D support, the text, colours and navigation still work.

## Colour

| Token | Value | Use |
|---|---|---|
| Ink | `#111F2A` | Text, primary buttons, 3D workspace, night |
| Blueprint | `#1C4260` | Brand colour, drawings |
| Mist | `#DFE6E9` | Home field, calm highlights |
| Haze | `#D3DCDF` | 3D house field |
| Stone | `#DCD7CC` | Structure field, quiet sections |
| Paper | `#F5F6F5` | Page background |
| Amber | `#F2B632` | One main action per screen, selected part |

This replaces the earlier cobalt, yellow and coral palette. Text is ink on every light field and on amber, and white on blueprint and ink.

**Materials carry the colour.** The houses use white boards, cedar, fieldstone, brick, slate, dark metal and glass in their natural tones, so the page around them stays quiet.

**The workspace stays neutral.** Strong fields belong to the website. In the workspace, colour is reserved for task status: orange means *delayed*, blue means *in progress*, and action buttons use ink or white, so no button can be mistaken for a status.

Status colours: gray `#8A9299`, blue `#3B7DBF`, orange `#E27A1C`, green `#3F9463`, red `#CB3A2F`, always with a text label or symbol.

## Rules

- 4 px spacing base, 12-column grid, table rows of 36 px (compact) or 44 px.
- Corners of 2 px. No pills, glows, glass effects or decorative gradients.
- Cards only for separate objects that can be moved or opened. Otherwise use rules, tables and columns.
- Every chart answers a named question and links to the records behind it.
- Motion explains a change: a level filling, a part changing status, a panel arriving. It respects reduced-motion settings.
- Text contrast meets WCAG AA; focus is always visible; touch targets are at least 44 px.

## Page structure

**Website:** Home, About, How we build, Services, Projects, 3D house, Contact, Footer. The real version is in `frontend/`. Company details follow the drawing on blueprint, and projects on paper; the house waits behind them. Pointing at a project turns its picture into its line drawing, and opening it makes the picture grow into the project page. Each has a different composition: services as an indexed schedule with a detail pane, projects as an uneven drawing sheet, the 3D house behind the whole page. A published rating stands on its project's page in the owner's own words. The website shows no average: an average of a few chosen ratings would mislead.

**Client portal:** Home, Projects, Requests, Appointments, Remarks, Documents, Messages, Assistant, Your details. Home opens with what needs the client's action, not with counters, and it can be answered there. Four actions follow: write to us, book an appointment, request a quotation, report a problem. On a phone, the main pages are at the bottom of the screen. Each project is shown as a house seen from the street, with every level filled to the point its work has reached. On a project under way or finished, the client can rate the work.

**Workspace:**

| Group | Screens |
|---|---|
| Today | Overview, with what waits for you and the company's figures |
| Intake | Requests, quotations, appointments, remarks, ratings, website messages |
| Delivery | Projects, tasks (board, table, calendar, timeline), command centre, documents |
| People | Clients, team with workload |
| Business | Records, assistant actions, activity log |
| Setup | Services, website, availability, price list, accounts |

The overview is a desk: what waits is handled in place, one matter after the other. *Find or create* (`Ctrl K`) finds any record, opens any page and starts new ones. The menu shows how much waits on each page and keeps Business and Setup folded.

The assistant opens in a column beside any workspace page and knows which record is being viewed.

## Key flows

- **Request:** what do you need, where, details and files, preferred appointment, review, then a reference number. Drafts are kept.
- **Approval:** the administrator sees the request, attachments and client history side by side, decides, then converts it to a project in one confirmed step.
- **Rating:** one to five stars and a few words, permission to publish, and the name to show. An administrator reads it, then puts it on the website. Changed words are read again first.
- **States:** every list has designed loading, empty, error and no-permission states. An empty state says what belongs there and offers the next action.
