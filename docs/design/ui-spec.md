# UI spec: milestone 1 web app

What to build for the Daily 5 on the web, in the bar trivia look. The reference screens in `screens/` show exact layout, sizes and copy; this file is the rules behind them. Where the two disagree, this file wins (screens 1, 5, 6 and 7 predate the difficulty cut below and still show the old labels and taglines). Why it looks this way: `rationale.md`.

## Principles

- **Phone first, one column everywhere.** Design at 390 px wide. The column is fluid on phones and stops at 480 px on wider screens, centered horizontally on the back-bar color, which fills the window. On screens taller than the content, center the column vertically too, so it doesn't hug the top. No separate desktop layout.
- **Keyboard-friendly on laptops.** A round can be played without the mouse (see Behavior).
- **Every element comes from a trivia night:** the bar wall, the chalkboard, the answer sheet, the bar sign, the coaster. If a new element doesn't map to one, rethink it.
- **Questions must be effortless to read.** Personality lives in the frame (headers, stamps, the host's asides, copy), never in the question text.
- **The browser never receives an answer before it's submitted** (see `docs/decisions.md`). The answer and fun fact arrive only in the response to a submitted answer.

## Tokens

Define these once as CSS variables (or Tailwind theme values) and use nothing else.

### Color

| Token | Hex | Use |
| --- | --- | --- |
| `--bar` | `#15201A` | Page background (the back bar) |
| `--chalkboard` | `#24332B` | Chalkboard panels |
| `--wood` | `#7A5233` | 6 px frame around chalkboards only |
| `--paper` | `#F4EFE4` | Answer-sheet cards |
| `--ink` | `#1A1915` | Text on paper and on yellow; button borders |
| `--chalk` | `#EEEADF` | Text on bar and chalkboard |
| `--chalk-quiet` | `#AEB9B1` | Secondary text on dark surfaces |
| `--ink-quiet` | `#5E574A` | Secondary text on paper |
| `--bulb` | `#FFC83D` | Every primary action, the logo, highlights |
| `--rule` | `#4A5A50` | Dashed dividers and empty states on dark surfaces |
| `--right` | `#3FB66B` | Correct fill (progress, coasters) |
| `--right-ink` | `#1F7A45` | "Correct" stamp on paper |
| `--wrong` | `#C0392B` | "Wrong" stamp, missed coaster (dashed outline) |

Right and wrong differ in lightness as well as hue, and wrong is always shown as an outline or stamp, never by color alone.

### Type

Load from Google Fonts with `next/font`.

| Role | Font | Where |
| --- | --- | --- |
| Sign | Bungee (one weight, all caps by design) | Logo, buttons, screen titles, scores, labels like "Round 2 of 5" |
| Chalk | Caveat Brush | Taglines, dates, the host's asides, the player's own typed answer |
| Body | Atkinson Hyperlegible (400, 700) | Questions, explanations, everything else |

Sizes in use: question 25 px bold (line height 1.25); body 15 to 16 px; small labels 12 to 13 px uppercase with 1 px letter spacing; scores 44 to 64 px Bungee; buttons 16 to 18 px Bungee.

### Shape

- Paper cards: radius 4 px, no border, no shadow.
- Chalkboards: radius 6 px, 6 px `--wood` border.
- Primary button: height 56 px, radius 8 px, 2 px `--ink` border, `--bulb` fill, `--ink` text, hard shadow `4px 4px 0` (`--ink` on paper, `#0A0F0C` on the bar). Pressed state: shadow 0 and translate 4 px.
- Secondary button: 2 px `--chalk` outline, no fill, no shadow.
- Spacing: 20 px page padding, 18 px between blocks, 8 px steps inside.
- No gradients, glass, blur, glow, emoji or soft drop shadows.

## Components

- **Header:** small bulb + "TRIVIALLY" in Bungee `--bulb`; streak pill on the right.
- **Streak pill:** tally-mark icon + count in Bungee, 2 px `--chalk` outline, at least 44 px tall. Hidden on the question and result screens.
- **Mode toggle:** Daily 5 / Free play, a pill with the selected half filled `--chalk`. Free play is visible but not built in milestone 1: tapping it shows "Free play opens soon" and changes nothing.
- **Chalkboard:** `--chalkboard` panel in a wood frame. Used for the lineup, the countdown and the host's aside.
- **Answer sheet:** `--paper` card holding the question, the answer field and the result.
- **Answer field:** underline only (2 px `--ink`), typed text in Caveat Brush at 30 px so it looks handwritten. Real `<input>` with a visible label.
- **Stamp:** Bungee word in a 3 px bordered box, rotated −8°, top right of the answer sheet. "Correct" in `--right-ink`, "Wrong" in `--wrong`.
- **Progress bar:** 5 segments, 10 px tall; answered = `--right` or a `--wrong` outline, current = `--bulb`, upcoming = `--rule` outline.
- **Coasters:** circles with a 2 px `--ink` border. Right = `--right` fill; wrong = dashed `--wrong` outline. 52 px on the final score, 26 px on the home "played today" state.
- **Bulb icons:** `public/icons/bulb-{easy,medium,hard,nightmare}.svg`. 24 px in lists, 56 px on the question screen, 48 px in the key. Whenever a bulb is the difficulty signal it carries the plain label for screen readers (`aria-label="Easy"` etc.). On the question screen the bulb is a button that opens the bulb key (`aria-haspopup="dialog"`); in the lineup it is just an icon.

## Difficulty

| Value | Label | Tagline (Caveat Brush) | Key description |
| --- | --- | --- | --- |
| 1 | Easy | Gimme | Most of the bar gets it. |
| 2 | Medium | Tip of my tongue | About half the bar gets it. |
| 3 | Hard | Phone a friend | A few sharp tables get it. |
| 4 | Nightmare | I'm Ken Jennings | Almost nobody. Bragging rights. |

The plain label is the meaning: it is the bulb's `aria-label` and it names the tier in the key. The tagline is personality and lives in the bulb key only.

**One difficulty signal per screen, at most.** Showing a tier as a bulb, a label and a tagline on the same question was too much on a phone (see `rationale.md`, "Cut after playing it"). So:

| Screen | Difficulty signal |
| --- | --- |
| Home lineup | The small bulb beside each category. No label, no tagline. |
| Question | The bulb, which opens the key. No label, no tagline. |
| Answer result | None, except the host's occasional reaction (see Copy voice). |
| Final score, review answers | None. The coasters are labelled with the category and the review header is position and category. |
| Bulb key | All of it: bulb, label, tagline and description. |

## Screens

| # | Screen | File | When |
| --- | --- | --- | --- |
| 1 | Home, not played | `01-home-not-played` | No daily round today. Chalkboard lineup (position, category and the small bulb), "?" opens the key, Start round, text opt-in row marked "soon", Open Trivia DB credit |
| 2 | Home, in progress | `02-home-in-progress` | Round started, not finished. Lineup becomes progress (answered rows checked, current row outlined in `--bulb` with "You're here"), Resume round, streak-at-risk note after 6 pm New York time |
| 3 | Home, played today | `03-home-played-today` | Round done. Countdown to midnight New York time on the chalkboard, tonight's score as coasters (taps through to screen 7), "Still thirsty?" free-play card (shows "soon" in milestone 1), text opt-in row |
| 4 | Bulb key | `04-bulb-key` | Bottom sheet over home. Opens from "?" and automatically on a player's first visit only |
| 5 | Question | `05-question` | Back arrow, "Round N of 5", progress bar, the bulb (opens the key) beside the category, answer sheet with question and field, Lock it in, "No idea. Pass." |
| 6 | Answer result | `06-answer-result` | Stamp, "You wrote" in chalk, canonical answer, the grader's one-line reason, sometimes the host's one-line reaction, "The host adds…" chalkboard with `why_fact` (hidden if null), Next question, Appeal the call, Flag this question |
| 7 | Final score | `07-final-score` | Score card with coasters labelled by category, streak / best / one stat, Share my scorecard, Review answers, countdown, "Text me tomorrow's 5" |
| 8 | Bulbs and bar kit | `08-bulbs-and-bar-kit` | Reference only, not a screen |

Routes: `/` renders screen 1, 2 or 3 from `getRoundState`. `/play` renders screens 5 and 6 for the current position. The final score is `/play` after the fifth answer and is reachable later from screen 3.

## Behavior

- **Keyboard flow:** the answer field is focused when a question opens; Enter locks the answer in; on the result screen, Enter goes to the next question (focus moves to Next question). Tab order follows the visual order, and focus is always visible (2 px `--bulb` outline).
- **Lock it in** is disabled until something is typed. Enter submits. While grading, the button reads "Checking…"; an LLM ruling can take a couple of seconds.
- **Pass** submits an empty answer (graded as `skip`).
- **Appeal the call** writes an `appeals` row and **Flag this question** a `question_flags` row (reason "flag"). Both confirm inline ("Noted. The host will review it."). No appeal flow beyond that in milestone 1.
- **Share my scorecard** copies plain text to the clipboard (Web Share API where available), e.g. `Trivially · Dec 7 · 4/5` with one line of 🟢 / ⭕️. Emoji are fine in the shared text; they're what the other apps render. Confirm with a small "Copied" toast.
- **Review answers** lists the five questions with the player's answer, the canonical answer and right or wrong. Each card's header is the position and category only ("1 · Art").
- **Streak** shows on home and the final score only. The at-risk note appears on the in-progress home state after 6 pm New York time.
- **Text opt-in** and **Free play** are visible placeholders that say "soon" and do nothing else.
- Respect `prefers-reduced-motion`: the only motion is the stamp landing (a short scale-in) and the button press.

## Copy voice

A friendly bar host: short, warm, a little cheeky, never mean. Buttons are verbs from a trivia night ("Start round", "Lock it in", "Next question"). Reasons from the grader are plain and kind ("Close enough: one letter off"). Wrong answers are never mocked.

**The host's reaction.** On the answer result screen the host sometimes uses the tier's tagline as a one-line reaction, in Caveat Brush under the grader's reason. Only these three cases get one; every other result has none, so it stays a treat:

| Result | Reaction |
| --- | --- |
| Correct Hard | Didn't even need to phone a friend. |
| Correct Nightmare | I'm Ken Jennings energy. |
| Wrong Easy | That was a gimme… |

The Easy one is gentle, never mocking, and it only follows a wrong answer, not a pass ("No idea. Pass." gets no reaction).

## Accessibility

- Text contrast at least 4.5:1 on every surface; the palette above passes.
- Every tap target at least 44 px.
- Real `<button>`, `<a>`, `<input>` and `<label>` elements; icon-only buttons get `aria-label`.
- The stamp's result is also announced in text ("Correct" or "Wrong") through an `aria-live` region.
