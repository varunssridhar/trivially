# Design

- `ui-spec.md`: what to build for the milestone 1 web app: tokens, components, screens, behavior. Start here.
- `rationale.md`: why it looks this way, and the decisions behind it.
- `screens/`: the reference designs, one file per screen, copied from the design canvas.
- The four difficulty bulbs are in `public/icons/`.

## Using the reference screens

Each file in `screens/` is a self-contained HTML mockup at phone size (390 × 844) with every style inline, so exact colors, sizes, spacing and copy can be read straight from the markup. They were made in a design tool, so:

- Treat them as pictures to match, not code to copy. Build real components with the tokens in `ui-spec.md`.
- The `<x-dc>` wrapper, `support.js` and the `<script type="text/x-dc">` block belong to the design tool; ignore them.
- Links between screens use the design tool's file names (`Main.dc.html` is screen 1, `Question.dc.html` is screen 5, and so on).
- The data in them (dates, streaks, scores, "9% got the nightmare") is sample data.
- Screens 01, 05, 06 and 07 predate the cut to one difficulty signal per screen (see `ui-spec.md`); where they show a difficulty label or tagline, the spec wins.
