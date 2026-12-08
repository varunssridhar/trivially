# Question packs

A pack is a JSON file of hand-written questions. Import one with:

```sh
pnpm import:pack data/packs/my-pack.json --dry-run   # check the file only
pnpm import:pack data/packs/my-pack.json             # verify and insert
```

(The command is `import:pack` because `pnpm import` is a built-in pnpm command.)

## Format

```json
{
  "name": "Space oddities",
  "author": "Your name",
  "questions": [
    {
      "text": "Which planet in our solar system spins tipped over on its side?",
      "canonical_answer": "Uranus",
      "accepted_answers": ["Uranus"],
      "category": "Science & Nature",
      "difficulty": 2,
      "source_url": "https://science.nasa.gov/uranus/",
      "as_of": null,
      "time_sensitive": false,
      "why_fact": "Because of that tilt, each pole takes turns facing toward the Sun and away from it for years at a time."
    }
  ]
}
```

`author` is stored as each question's attribution. `name` is used in the import summary and report only.

| Field | Required | Rules |
| --- | --- | --- |
| `text` | yes | The question, answerable without choices, with one correct answer |
| `canonical_answer` | yes | The best form of the answer |
| `accepted_answers` | yes | 1 to 6 answers a player might type. The canonical answer is added first if it is missing, and counts toward the 6. Only true variants of the canonical answer, never broader or adjacent ones. Don't invent variants when there is only one natural form |
| `category` | yes | One of the 15 below, spelled exactly |
| `difficulty` | yes | Share of adults who would get it: 1 Easy (over 70%), 2 Medium (40–70%), 3 Hard (15–40%), 4 I'm Ken Jennings (under 15%) |
| `source_url` | yes | An `http(s)` link where the answer can be checked |
| `as_of` | if `time_sensitive` | `YYYY-MM-DD`, the date the answer was true |
| `time_sensitive` | no | `true` if the answer can change. Defaults to `false` |
| `why_fact` | no | One sentence shown after answering. Avoid specific numbers or dates unless you are certain |

Unknown fields are rejected, so a typo can't be silently ignored.

Categories: General Knowledge, Books & Comics, Film & Theatre, Music, TV & Animation, Games, Science & Nature, Computers, Mythology, Sports, Geography, History & Politics, Art, Celebrities, Animals.

## What the import does

1. Validates the whole file. If anything is wrong, it lists every problem and imports nothing.
2. Skips duplicates: questions whose text matches one already in the database (ignoring case, accents and punctuation), or an earlier one in the same pack. Reworded duplicates are not detected.
3. Verifies each question: a second model answers it without seeing your answers. A match inserts it as `approved`; anything else as `draft`.
4. Fact-checks `why_fact`. If the model can't confirm it, the question is still imported, without the fact.
5. Inserts with source `curated`, license `original` and your name as attribution. Reasons for drafts and dropped facts go to `data/import-report.json`.
