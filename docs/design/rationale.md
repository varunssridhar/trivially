# Why Trivially looks the way it does

Trivially's look came out of a fast back-and-forth: I worked with Claude as a design partner, reacting to real mockups instead of debating adjectives. These are the calls that shaped it, what I pushed back on, and why. The build spec is in `ui-spec.md`.

## 1. React to options, don't describe a style

We started with two complete directions on the same screens: a bright, Wordle-like daily habit and a dark, late-night quiz show with a game-show host voice. Picking between finished screens is faster and more honest than agreeing on words like "fun" or "clean."

**My call:** the playful direction. A daily habit needs warmth and room for personality, and a quiz-show host voice gets tiring in a game you open every morning.

## 2. No AI slop

The first playful version used violet buttons, Inter type and soft white cards. I asked why the purple. The honest answer: no reason. That combination is the default look of a thousand SaaS and AI products, and it reads as generated because nothing in it comes from the product.

**The rule that came out of it:** every visual choice has to come from Trivially's own world. No purple or indigo, no gradients, no glass, no sparkle icons, no emoji as icons, no generic card layout.

## 3. The vibe is bar trivia

I gave the direction one phrase: **bar trivia.** Everything else follows from the real objects of a trivia night:

| Object | Becomes |
| --- | --- |
| The back bar | A dark green-black page |
| The specials chalkboard in a wood frame | The day's lineup, the countdown, the host's aside |
| The paper answer sheet | The card you read and answer on; your typed answer appears in chalky handwriting |
| The bar sign | Bungee, a typeface designed for signage, on the logo, buttons and scores |
| The scorekeeper's tally | The streak counter, instead of the flame every app uses |
| The host marking sheets | A rubber stamp: "Correct" |
| Coasters on the table | The final score grid |
| The host's voice | "Start round", "Lock it in", "The host adds…" |

One deliberate exception: the question itself is set in Atkinson Hyperlegible, a font designed for readability. The personality lives in the frame; reading the question must stay effortless.

## 4. A mascot we own

For difficulty I wanted characters with personality and first suggested Princess Peach for Easy and Ken Jennings's face for the top tier. That would mean using Nintendo's character and a real person's likeness in a product with paid features, so we designed our own instead.

We compared two original sets, an evolving lightbulb and an evolving brain. **I picked the lightbulb:** it stays readable at pill size, where the brains blurred together, and its brightness *is* the difficulty, so the icon explains itself. It doubles as the logo.

## 5. Clarity first, then personality

I first wanted the tiers themselves to be jokes ("Yawn", "Now we're cooking"). I then settled on **plain labels for meaning and a joke for flavor**: Easy, Medium, Hard, Nightmare, each with a bar-talk tagline (Gimme, Tip of my tongue, Phone a friend, I'm Ken Jennings).

I chose bar talk over a kitchen-heat scale (Warming up, Getting spicy) because it's the language of trivia itself: "tip of my tongue" is exactly what a medium question feels like, and hosts already sort questions into gimmes and stumpers.

## 6. Explain on demand, not everywhere

A permanent legend for the bulbs would take space on every screen to explain something players learn in two rounds. Instead, a "?" on the lineup opens a key, and it opens on its own once, on a player's first visit. The key also says that ratings start as a guess and are then set by how many players actually got the question right.

## 7. Small choices, on purpose

- **Yellow for every action.** One action color, taken from the bulb, makes the next step obvious on every screen.
- **Thick ink borders and hard shadows on buttons and key cards only.** They match the icon style; used everywhere, they'd become a trend instead of a system.
- **Right and wrong differ in lightness and shape, not just green versus red**, so they work for colorblind players.
- **The home screen changes with your day:** not played, in progress, played today. Once you've played, it becomes "Bar's closed. Next round in 9h 12m" plus an invitation to free play, instead of a dead end.
- **The streak rewards showing up, not winning.** 0 out of 5 still counts, so the habit stays forgiving.

## 8. Cut after playing it

On paper every question showed its difficulty four ways: the bulb, the plain label, the tagline, and the label again on the final score and in the review. Playing on a phone, that was too much; the same fact repeated until it stopped being a hint and became clutter.

**My call:** each screen keeps at most one difficulty signal. The home lineup and the question show only the bulb (the bulb on the question opens the key), the final score and review show none, and the taglines live in the bulb key. The host can still use a tagline now and then as a reaction after an answer, which only works because it is rare.
