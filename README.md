# ProofWatch

A static site that tracks major results in mathematics and theoretical computer science made by or with AI systems, and shows how well verified each one is.

No build step and no packages. All content is in [`data/results.json`](data/results.json).

## Files

| File | What it does |
|---|---|
| `index.html` | The single page |
| `assets/ladder.js` | The verification rules, shared by the site and the feed script |
| `assets/app.js` | Reads the JSON and draws the views |
| `assets/style.css` | Layout, light and dark mode |
| `data/results.json` | All content |
| `scripts/build-feed.js` | Checks the JSON and writes `feed.xml` |

## Run it locally

Browsers block `fetch` on files opened from disk, so use a small web server from the project folder:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Add or update a result

1. Open `data/results.json`.
2. Add an object to `results` (copy an existing one), or edit one.
3. Set `site.lastUpdated` to today.
4. Regenerate the feed (below) and read the warnings.
5. Commit and push.

| Field | Allowed values and notes |
|---|---|
| `id` | Unique; `a-z`, `0-9`, `-`. It is the page address (`/#id`), so don't change it later. Not `open`, `how` or `results`. |
| `title` | Plain text (used in the feed, search and browser tab) |
| `titleMath` | Optional. Title with TeX between `$…$`. Double every backslash: `$\\omega = 9/4$` |
| `summary`, `whyItMatters` | Plain language; `$…$` works |
| `field` | `algebraic complexity`, `number theory`, `quantum complexity`, `algorithms`, `cryptography`, `other` |
| `problemAge` | e.g. `Open since 1859`, or `TODO` |
| `aiInvolvement` | `AI-generated proof`, `AI-assisted`, `human-led with AI tools`, or `TODO` |
| `who` | `labs` (list), `model`, `humans` (list); use `TODO` if unknown |
| `dateReported` | `YYYY-MM-DD`. Date of the earliest source you list. |
| `status` | `reported`, `claimed`, `lean-verified`, `expert-reviewed`, `peer-reviewed` |
| `disputed` | `{ "flag": true, "reason": "…", "url": "https://…" }`. Hidden unless both reason and link are present. |
| `sources` | `type`, `title`, `url`, `date`, `supports` (a status) |
| `timeline` | `date`, `status` (a status or `disputed`), `note` |

### Upgrading a status

Do all three:

1. Add a source whose `supports` is the new status.
2. Add a timeline entry with the date.
3. Change `status`.

Which source types can back which status:

| Status | `type` must be |
|---|---|
| reported | any |
| claimed | `blog`, `preprint` or `paper` |
| lean-verified | `lean-repo` |
| expert-reviewed | `expert-comment` |
| peer-reviewed | `paper` |

If `status` has no qualifying link, the site shows the highest step below it that has one, and the script warns you. The code can check that a link exists, not what is behind it. Open every link yourself: is the expert named and independent? Does the Lean repository prove the statement you think it does?

### Open problems

Edit `openProblems`. A `note` is shown only if `noteUrl` is a real link. Update `checked` when you re-check an entry. These can go out of date quickly.

## Regenerate the feed

Needs Node.js 18 or newer.

```bash
node scripts/build-feed.js
```

It stops without writing on errors (bad date, unknown status, duplicate id) and prints warnings for anything the site will hide or downgrade.

## Deploy to GitHub Pages

1. Create a GitHub repository and push this folder to its `main` branch.
2. In `data/results.json` set:
   - `site.repo` to `your-username/your-repo` (turns on the correction button)
   - `site.url` to `https://your-username.github.io/your-repo/` (gives feed items their links)
3. Run `node scripts/build-feed.js`, then commit and push.
4. On GitHub: **Settings → Pages → Build and deployment → Deploy from a branch**, choose `main` and `/ (root)`.
5. Wait a minute or two, then open the address from step 2.

The empty `.nojekyll` file tells GitHub Pages to serve the files as they are.

## Honesty rules

- ProofWatch reports the status of claims; it does not judge whether a proof is correct.
- Never upgrade a status without a source link.
- Keep "AI-generated" and "AI-assisted" separate.
- Don't fill in a `TODO` from memory. Fill it from a source you have opened.
