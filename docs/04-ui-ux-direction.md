# 4. Design direction

## The idea: the drawing set

A construction company's most trusted document is its drawing set. The website borrows how drawings *work*: one house is shown finished, then as a drawing, then as a frame. Heavy lines divide, thin lines annotate, and boxes and shadows are rarely needed.

One typeface, **Archivo**, covers the website and the inbox because its width is adjustable: wide headings on the website, narrower type with even figures in the inbox. It is open source and self-hosted.

## The website: five sections on one page

| Section | Field colour | What is there |
|---|---|---|
| Home | Mist | The white farmhouse with its wooden garage stands in its garden |
| About | Blueprint | It becomes its own drawing, from the roof down, beside the company's figures. The longer text is behind *More about us* |
| Services | Stone | The timber frame rises from the drawing, beside the eight services. Each opens a panel with its details |
| Projects | Paper | Six pictures in a grid, two beside each other on a phone |
| Contact | Paper | The form for a quote request or a question, beside the contact details |

The first three share one stage. **One turn of the wheel, one swipe or one key leads to the next section, all the way**: the change plays for about 1.3 seconds and never stops between two sections. A swipe on a touchpad counts once, however long it rolls out. A change can be turned back while it plays. The same holds for the step from Services to Projects and back. On a phone every swipe counts, also one made during a change, and the page leaves at the speed of the finger. From Projects down the page scrolls freely, because it is there to be read. `frontend/src/areas/public/stage-steps.ts` holds these rules. Backwards, `film-player.ts` decodes the film in groups ahead of time and the story keeps to what the phone can follow, so the way back is as even as the way there.

The page is about 6 screens long on a phone (390 × 844) and 5 at a desk (1440 × 900); before, it was 22 and 19. A test keeps it below 7 and 6.

A project page and a 3D view of each sample house are one click away. Between drawing and house, the picture is split by one crisp line at the exact height being drawn or built. With reduced motion the house switches between finished stages. Without 3D support, the text, colours and navigation still work.

## The inbox: one page

At a desk the list stands beside the chosen message, and each scrolls on its own. On a phone the list leads to the message, and Back returns to the same place in the list. An amber square marks what still needs an answer; the same is said in words for screen readers. The filters are kept in the address, so a reload, a change of language and Back keep them.

*Answer by email* and *Call* open the administrator's own mail program and phone. The page does not send the answer itself, and says "answered" only when an administrator has marked it so.

## Colour

| Token | Value | Use |
|---|---|---|
| Ink | `#111F2A` | Text, primary buttons, footer |
| Blueprint | `#1C4260` | Drawings, About |
| Mist | `#DFE6E9` | Home, chosen message |
| Haze | `#D3DCDF` | 3D view |
| Stone | `#DCD7CC` | Services, quiet pages |
| Paper | `#F5F6F5` | Projects, contact, page background |
| Amber | `#F2B632` | Asking for a quote; a message that waits |

Text is ink on every light field and on amber, and white on blueprint and ink. The houses carry the rest of the colour in the natural tones of their materials.

## Rules

- Space separates things that differ. It is never used to fill a screen.
- Corners of 3 px. No pills, glows, glass effects or decorative gradients.
- Text contrast meets WCAG AA, focus is always visible, and buttons on a touch screen are at least 44 px high.
- Every list has its loading, empty and error state. An empty one says what belongs there.
- A sample is labelled as a sample, on the website and in the inbox.
