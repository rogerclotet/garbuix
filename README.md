# Garbuix

A responsive web application for a Catalan crossword-style word game.

## Features

- 🎮 Interactive crossword puzzle game with Catalan words
- 📚 Uses a general Catalan lexicon from [Softcatalà](https://github.com/Softcatala/catalan-dict-tools)
- 💡 AI clues grounded in [Viccionari](https://ca.wiktionary.org/) definitions
- 🎯 5-15 words per game, all crossing with each other
- 🔤 Guess words without accents, see them properly spelled
- 📱 Fully responsive design
- 🎨 Modern UI with Tailwind CSS and shadcn/ui components
- 🌓 Dark mode with system preference detection and manual toggle

## How to Play

### Garbuix quadrat

`/quadrat` is a daily game on a 4×4 board of letters, listed in the menu with
the other modes. Fifteen words of four letters or more hide in it. Players drag
from letter to letter, horizontally, vertically or diagonally, without reusing
a cell, and release to check the word. The panel above the board shows the word
being formed.

Each letter shows in its corner how many unfound words pass through it, and a
line joins two letters while an unfound word steps between them. Finding a word
lowers its letters' counts and removes lines no other word needs. A letter at
zero dims and no longer accepts a drag, and a drag only follows drawn lines.
Valid dictionary words that are not among the fifteen show as valid but change
nothing, and appear as extras once the board is done.

Words come from the classic generation dictionary: frequency-floored, each with
a Viccionari definition, scored the same way. `src/lib/quadrat-generator.ts`
anneals the board's letters until fifteen words fit, each tracing exactly one
path, together using all sixteen cells, with no two sharing a root and fewer
repeats from the last 45 days of Quadrat. One path per word means the path a
player drags is always the one whose counts drop, and the client recovers a
found word's path from its letters.

Three AI clues a day work like the classic ones and come from the same model and
prompt. A clue's text goes on a random unfound word's row in the list, and the
board lights that word's first letter and first line until it is found. Found
words show their clue as a description.

Boards, progress and clues live in `quadrat_puzzles`, `quadrat_progress` and
`quadrat_word_clues` (migration `0013_quadrat.sql`). Browser saves, account
sync, guest imports and `/quadrat/dies-anteriors` history are separate from the
other modes, and there is no leaderboard. The nightly job runs
`pnpm quadrat:backfill` after the classic puzzle and clues; a board created by a
visit instead gets its clues in the background. The theme is blue.

### Garbuix síl·labes

`/sillabes` is a daily crossword where each cell holds a syllable, available
alongside Garbuix and Mini in the menu. Five connected words share exactly six
different syllables on the keypad. Tap syllables in order and submit a word;
syllables can repeat within a word. Input ignores accents, while the crossword
shows the correct spelling. Hold Pista to reveal a whole syllable, with no limit.

Valid words outside the crossword are accepted as extras and shown in muted text
alongside the five target words after completion. Completion ends play for the day. There
is no leaderboard or audio. The orange theme supports light and dark mode.
Browser saves, account sync, guest imports, and `/sillabes/dies-anteriors` history
are separate from both other modes. Daily rollover uses Europe/Madrid.

The target vocabulary and manually entered divisions live in
`src/data/syllable-words.ts`.
They were written for this mode rather than imported from an external word list.
Dictionary generation checks every division against hyphen-ca and fails on any
mismatch. CI also compares every target with the independently generated
dictionary; the manual entries never override hyphen-ca's output.
Extra words use Softcatalà's dictionary, including words shorter than four letters.
The existing dictionary has no syllable field. `scripts/build-syllable-dictionary.ts`
applies the Catalan patterns from [Jaume Ortolà's hyphen-ca](https://github.com/jaumeortola/hyphen-ca),
the source linked by [Softcatalà's separator](https://www.softcatala.org/sillabes/).
The pattern revision is pinned in the script; downloaded JavaScript is parsed
as data, never executed. Patterns are GPL-3.0. Generated word divisions are
written to the gitignored `src/data/catalan-syllables.json` and bundled on the
server, so play requires no external syllabification service. Guess validation
checks the chosen syllable boundaries, not only the concatenated letters.

The pinned patterns are a build-time data dependency used only by Síl·labes;
Mini's extra-word dictionary uses the original word list without syllable divisions.
The five crossword targets use the validated curated divisions, while hyphen-ca
also supplies the extra-word dictionary. Daily Síl·labes boards are generated on
the first request for that date and stored with their accepted guesses; they are
not part of the regular game's nightly pre-generator. Rebuilding the dictionary
does not change existing stored boards.

hyphen-ca publishes data files rather than an npm package, so the commit in
`SOURCE` acts as the dependency lock. Its `ca.js` matches the v1.5 release.
To update it, change that revision, run `pnpm download-dict`, and check the
syllable tests before deploying.

`pnpm download-dict` rebuilds all dictionaries, including syllable divisions.
Run it after changing the curated vocabulary. Builds and `pnpm ensure-dict`
generate missing files automatically. Apply migration `0010_syllables.sql`
with `pnpm db:migrate` before running this mode.

### Garbuix mini

`/mini` is a short daily crossword, also available in the menu.
Each board has five connected words drawn from the curated Catalan vocabulary in
`src/data/mini-words.ts`. All words have 3–5 letters. Hints reveal one hidden cell
after holding Pista for 600 ms, with no limit, descriptive clues, or leaderboard.

Mini accepts dictionary words of 3–5 letters formed from the day's letters,
including words outside the five-word crossword. Input is capped at five letters,
and submission stays disabled until there are at least three. Extras are saved
locally and synced to accounts, then appear in muted text in the combined list
after completion. The five targets still come from the curated Mini vocabulary.
Existing daily boards receive the extra-word dictionary when loaded.

Mini has a purple theme, separate browser saves and account progress, and its own
history at `/mini/dies-anteriors`, including yesterday's completed board. Guest
progress imports into Mini when signing in. Regular Garbuix results are untouched.
Daily puzzles follow the same Europe/Madrid rollover as the regular game.

Apply the database migrations with `pnpm db:migrate` before running this version.
Migration `0008` adds the `mini_puzzles` and `mini_progress` tables.

### Regular Garbuix

1. Look at the crossword grid (letters are hidden initially)
2. Type a word you think appears in the crossword
3. When you guess correctly, the word reveals on the grid
4. Complete the puzzle by finding all words!

## Setup

### Prerequisites

- Node.js 26.11.x (see `engines.node` in `package.json`)
- pnpm (recommended) or npm

### Installation

```bash
# Install dependencies
pnpm install

# Download the Catalan dictionary (required before first run)
pnpm download-dict

# Start the development server
pnpm dev
```

The app will be available at `http://localhost:3000`

### Sign-in options

Players can sign in with Google or with a six-digit code sent by email. Each
option shows up in the sign-in dialog only once its variables are set, so a
half-configured one never shows a broken button.

| Option | Variables | Setup |
| --- | --- | --- |
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | OAuth client in Google Cloud Console, with `https://<host>/api/auth/callback/google` as a redirect URI for each host. |
| Email code | `RESEND_API_KEY`, `EMAIL_FROM` | Verify `garbuix.app` in Resend (SPF and DKIM records) and create a sending key. `EMAIL_FROM` defaults to `Garbuix <codi@garbuix.app>`. |

Without `RESEND_API_KEY`, development still offers the email option and prints
each code to the server log; production hides it. Codes last 10 minutes.

Accounts link by email: a code sent to the address of an existing Google
account signs in to that account, and the other way round. New accounts made
with a code keep the guest's animal-and-adjective name, and can change it in
Preferències.

### Error tracking

The Sentry SDK sends browser errors, caught router errors, server request errors,
and server function errors to the configured Sentry-compatible service, such as
self-hosted GlitchTip. The client initializes before hydration. `pnpm dev` and
`pnpm start` preload the server SDK, and
`pnpm build` copies its configuration into the Nitro output. Events use the
development or production environment. Both SDKs share `sentry-privacy.ts`, which
removes request data, personal context and attachments.
Reports keep exception messages, error classes and code locations for diagnosis.
Do not include credentials or player data in exception messages. Breadcrumbs,
automatic session reports, logs and metrics are disabled; replay and tracing are
not enabled. This limits diagnostic detail and does not hide the network source IP.

Caught background generation, leaderboard, history, and progress failures are
reported explicitly. Progress retries report the first failure in an outage;
Redis connection errors report once until the connection recovers. React root
errors and recoverable hydration errors are also captured. Exception handled
status is retained for alert rules without retaining mechanism data.

Route bundle failures retry once silently using the reload guard shared with
TanStack Router. They are reported only if the same error reaches the boundary
with that guard already set. Initial failures while offline or with blocked
session storage keep the manual reload button without sending a report.
There are no attempt or recovery-success events, and other application errors
are still reported immediately.

Known Node/srvx incoming-request disconnects are filtered before privacy
scrubbing, using their error messages and transport stack frames. Other aborts,
timeouts, outgoing connection failures, and errors wrapping a disconnect are
still reported.

The scheduled `backfill:puzzles` and `clues:backfill` commands preload the same
server SDK and release as the web app. They report job and cleanup failures and
wait up to five seconds for pending reports before exiting, including errors
caught inside otherwise successful jobs. A job that never starts cannot report
an exception; monitor scheduler availability separately.

The Catalan privacy policy is available from the menu at `/privacitat`.

Set these values in `.env` or the deployment environment:

| Variable | Purpose |
| --- | --- |
| `VITE_SENTRY_DSN` | Browser project DSN, embedded at build time. Also determines the allowed reporting origin in the CSP for static assets and SSR responses. |
| `SENTRY_DSN` | Server and background-job project DSN, read at process startup. |
| `SENTRY_URL` | Source-map API base URL, for example `https://glitchtip.example.com/`. Defaults to `https://sentry.io/` if omitted. |
| `SENTRY_ORG` | Organization slug on that instance, for example `my-org`. |
| `SENTRY_PROJECT` | Project slug on that instance, for example `my-project`. This is not the numeric project ID in the DSN. |
| `SENTRY_AUTH_TOKEN` | API token issued by that instance, used only to upload source maps during builds. Never prefix this with `VITE_`. |

`.env.example` leaves reporting disabled and includes generic examples. Set both
DSN variables to your project DSN to report browser and server errors to the same
project. An empty or absent DSN disables reporting for that runtime. Local
`pnpm dev` loads `.env` before the server SDK starts. Rebuild after changing `VITE_SENTRY_DSN`; changing a running
container's environment cannot change the browser bundle or its CSP.

Source-map uploads are optional. Local builds read the upload settings from
`.env` or exported variables. Supplying a token requires both organization and
project slugs. Without a token, uploads and the plugin's map generation are disabled.
Use a GlitchTip API token when targeting GlitchTip; a Sentry token will not work.
Releases use `garbuix@<version>`, such as `garbuix@a1b2c3d4`, with the current
commit's short SHA as the version. The deployment
script passes it into Docker, and the build records the same release for
source-map uploads, browser errors, server errors, and the about page. Local builds read Git
directly. Builds without Git metadata can set `SENTRY_RELEASE` to the version
without the `garbuix@` prefix; otherwise they use `garbuix@dev`.
The release is saved with the build, so no runtime
release variable is needed.

For direct Docker builds, export the variables above, pass the public settings
as build arguments and the token as a BuildKit secret. Pass `SENTRY_DSN` to the
running container separately:

```bash
docker build --target production \
  --build-arg SENTRY_RELEASE="$(git rev-parse --short=8 HEAD)" \
  --build-arg VITE_SENTRY_DSN --build-arg SENTRY_URL \
  --build-arg SENTRY_ORG --build-arg SENTRY_PROJECT \
  --secret id=SENTRY_AUTH_TOKEN,env=SENTRY_AUTH_TOKEN -t paraules-app:prod .
```

CI builds the production images. Set `VITE_SENTRY_DSN`, `SENTRY_URL`, `SENTRY_ORG`
and `SENTRY_PROJECT` as GitHub Actions repository variables and `SENTRY_AUTH_TOKEN`
as a repository secret. The publish job fails without `VITE_SENTRY_DSN` and warns
when the token is missing. `SENTRY_DSN` stays in the deployment server's `.env`
file, which Compose passes to the app, scheduler and backfill containers.

Manual deployments without published images build on the server instead. Compose
then reads the build settings from the server's `.env` file, passing the browser DSN
and upload settings as build arguments and the token as a BuildKit secret.

The token is only available during the build and is not stored in the image or
added to the running containers' environment. Builds without a token still work,
but skip source-map uploads. The Sentry plugin deletes uploaded maps from the
build output.

Docker does not invalidate its build cache when secret values change. Every CI
build copies a new commit before the upload step, so this only affects server builds.
After adding or rotating the token on the server, rebuild once without cache before deploying:

```bash
SENTRY_RELEASE="$(git rev-parse --short=8 HEAD)" docker compose build --no-cache app-blue pre-generator
sh scripts/deploy-compose.sh
```

Check the build logs for the upload plugin's successful upload message; a cached build does
not rerun the upload.

To verify delivery after a deployment, exercise an error from a real browser
interaction and one from a server request/function. Confirm both events in
the configured GlitchTip project, with the production environment, expected release and original
source locations. Exception messages are preserved, so search for the original
message and use the event ID, time and stack location to identify each report.
Message-only events from `captureMessage` are intentionally dropped.

Configure production alerts for new issues and resolved issues that recur, and
verify the intended recipient actually receives the test notification. Repeating
an unresolved issue does not trigger a new-issue alert. Check GlitchTip's event limits and
inbound filters if reports are missing; a successful build or local test does not
prove ingestion or notification delivery. Browser blockers and network failures
can prevent client delivery. Errors thrown directly in the browser console do
not exercise the normal application capture path.

### Usage statistics

The server counts who starts and who finishes each game's puzzle per day and
sends the events to PostHog. Signed-in players are counted from their progress
syncs. Guests, whose progress stays in the browser, send a small report
(`/api/guest-progress`) when they start or finish; reports made offline wait in
localStorage until the server answers. A guest who signs in keeps their daily
id for the rest of the day, so the progress that moves to the account isn't
counted twice. The browser loads no analytics code.

`src/lib/usage-stats.server.ts` derives each player's id for the day as an HMAC
of the account or guest id under a random key per puzzle date. The key lives
only in Redis and expires after 50 hours, so PostHog can't link ids across days
or back to a player. Events carry the game, the puzzle date and that id, with no
IP address or user agent. Players can object by email, as the privacy policy
says. Statistics need Redis and send nothing outside production, because
worktrees share one `.env`.

The design relies on the AEPD's consent exemption for audience measurement.
`docs/privacy/usage-statistics.md` records the assessment, and the privacy
policy's "Estadístiques d'ús" section describes the same behaviour, so change
them together.

| Variable | Purpose |
| --- | --- |
| `POSTHOG_PROJECT_KEY` | Project key of a PostHog Cloud EU project. Empty sends nothing. |
| `POSTHOG_HOST` | Ingestion host. Defaults to `https://eu.i.posthog.com`. |

## Docker Compose

Copy the example env first:

```bash
cp .env.example .env
```

### Development

This starts Postgres, installs dependencies in the container, runs migrations, and starts the Vite/TanStack Start dev server with your local source mounted into the container.

```bash
docker compose -f compose.yml -f compose.dev.yml up --build
```

The app will be available at `http://localhost:3000` and Postgres at `localhost:5432`.

### Privacy

The browser loads no third-party analytics, session recording or performance
telemetry. Errors go to GlitchTip through `sentry-privacy.ts`, and usage
statistics go from the server to PostHog Cloud EU as described under
[Usage statistics](#usage-statistics). Game progress, account sessions,
leaderboards, and peer clues still use the app server and its database. Google
sign-in and avatars contact Google; emailed sign-in codes are sent through
Resend; optional AI clue generation sends puzzle words to Anthropic. Fonts are
bundled locally.

### Production

Migration `0009` is required for Better Auth 1.7.6. It makes the legacy
`account.issuer` column nullable, preserves its values, and replaces its unique
index with one on `provider_id` and `account_id`. Check for duplicate identities
before deploying:

```sql
SELECT provider_id, account_id, count(*)
FROM account
GROUP BY provider_id, account_id
HAVING count(*) > 1;
```

Resolve any returned rows without merging distinct users. The migration fails
if duplicates remain. Use `sh scripts/deploy-compose.sh` to apply the migration
and start the updated app. See the
[Better Auth upgrade guide](https://better-auth.com/docs/guides/1-7-upgrade-guide#account-identity-keeps-the-provider-key).

On pushes to `main`, CI builds both production images, pushes them to the GitHub
Container Registry tagged with the commit SHA, and deploys them. The server logs in
with the job's short-lived token, pulls the images and tags them with the local names
in `compose.yml`, so it never builds while the app is serving. Without
`DEPLOY_APP_IMAGE` and `DEPLOY_SCHEDULER_IMAGE`, the script builds both images on
the server instead.

The app runs as one of two identical services, `app-blue` and `app-green`. A
Caddy `proxy` service publishes `APP_PORT` and forwards to the color serving the
current release. Either way, the script gets both images first and keeps the
existing PostgreSQL, Redis and proxy containers.

The script applies migrations while the old release still serves, starts the
new release in the idle color and waits for readiness. It copies the outgoing
release's public assets into the proxy volume under `/state/previous`. Caddy
keeps serving that release's hashed JavaScript, CSS and fonts until the next
routine deploy so open tabs can load routes they haven't visited yet.

The script then reloads the proxy to send new requests to the new color and
stops the old color after it finishes its requests. It recreates the scheduler
last. If migration, readiness or the asset copy fails, the old release keeps
serving and the scheduler stays untouched.

The old app and scheduler run on the migrated schema until the switch, so every
migration must work with the release before it. `AGENTS.md` has the rules,
including the two PRs that removing a column takes. The `migrations` CI job
checks each new migration against them with `pnpm db:check-migrations` and
blocks the deploy when one fails. When no release is serving,
such as on a server's first deploy, the proxy holds requests for up to 30
seconds until the new release accepts connections.

The app starts Node directly without repeating migrations or launching pnpm.
The stopped color keeps the previous release's container until the next deploy
replaces it. To see which color serves and how both are doing:

```bash
docker compose exec proxy cat /state/upstream.caddy
docker compose --profile '*' ps -a
```

The proxy passes on the client address and scheme reported by the server's TLS
proxy only when that proxy connects from a private address. Each deploy reloads
`proxy/Caddyfile` without dropping connections. The first deploy with the proxy
removes the old `app` container, which held `APP_PORT`, so that one deploy still
has a gap.

```bash
sh scripts/deploy-compose.sh
```

Routine deployments deliberately defer PostgreSQL and Redis image/configuration
changes. To apply those changes, use the explicit dependency maintenance mode:

```bash
sh scripts/deploy-compose.sh --update-dependencies
```

This gets the application images first, stops both writers, pulls the configured
dependency images, updates PostgreSQL, Redis and the proxy, waits for their
healthchecks, then migrates and starts the application. The app is unavailable
for the duration. Take a database backup before database
upgrades; changing PostgreSQL major versions requires a separate data migration.
If dependency maintenance or migration fails, both writers remain stopped.
Resolve the failure and rerun the maintenance command.

On SIGTERM the app ends open live-update streams (browsers reconnect on their
own), finishes in-flight requests, waits up to about seven seconds for background
work such as AI clue generation and leaderboard updates, closes its database and
Redis connections, flushes error reports and exits. This keeps it inside Docker's
10-second stop timeout; anything still running at the deadline is cut off.

Dependency and application readiness waits each have a 120-second limit. A failed
app readiness check fails the deployment; inspect `docker compose --profile '*' ps -a`
and `docker compose logs app-blue app-green db redis` before retrying. It does not automatically roll
back schema changes or restart unhealthy containers.

`/api/health` remains a cheap liveness check. `/api/ready` returns 200 only when
PostgreSQL answers a query and configured Redis answers a ping, or 503 on failure
or a two-second timeout. Both endpoints support GET and HEAD and disable caching.
The app's Compose healthcheck uses `/api/ready`. Redis is optional when REDIS_URL
is unset; the production Compose configuration sets it by default.

For external uptime monitoring, use `/api/ready` to include dependency failures.
Configure two or three consecutive failures before alerting, or a bounded
maintenance window covering dependency maintenance. Monitor configuration lives
outside this repository. Application Redis failures continue to
be reported to GlitchTip once per outage.

Use this script for production updates. Production containers do not run migrations
on startup. A plain `docker compose up` starts neither app color, and starting
one by name or with `docker run` requires the database to have already been
migrated.

CI serializes production deployments and lets each active deploy finish before
starting the next one. Parallel deploys can race while replacing the same Compose
containers, causing a container-name conflict. When deploying manually, wait for
any CI deployment to finish first.

The pre-generator runs daily at 23:00 Europe/Madrid. On container startup, it
generates tomorrow's puzzle and clues only between 23:00 and midnight Madrid
time; earlier deployments skip generation and wait for the scheduled run.

To pre-generate historical puzzle snapshots:

```bash
docker compose --profile ops run --rm backfill
```

To regenerate AI clues for an existing puzzle using the deployed model, after
deploying the latest scheduler image:

```bash
docker compose run --rm --no-deps pre-generator pnpm clues:backfill --date YYYY-MM-DD --force
```

This replaces each stored clue only after its new generation succeeds. It leaves
the puzzle layout and player progress intact. Without `--force`, existing clues
are preserved. The command prints the model at startup and a
`puzzle_clue_generation_cost` summary with `estimatedCostUsd` and `failedWords`
at completion. Costs use reported token usage at published rates; requests that
fail without returning usage cannot be included. Logs contain slot IDs, not
answers or clue text.

## Available Scripts

- `pnpm run dev` - Start development server on port 3000
- `pnpm run build` - Build for production (automatically downloads dictionary if missing)
- `pnpm run preview` - Preview production build
- `pnpm run download-dict` - Force-refresh and rebuild the Catalan dictionary
- `pnpm run build-definitions` - Re-extract word definitions from the latest Viccionari dump
- `pnpm run db:migrate` - Apply Drizzle migrations
- `pnpm run backfill:puzzles` - Persist daily puzzle snapshots for a date range
- `pnpm run analyze:randomness` - Simulate daily generation and report letter/word repetition over time
- `pnpm run format` - Format code with Biome
- `pnpm run lint` - Lint code with Biome
- `pnpm run check` - Check code quality with Biome
- `pnpm run typecheck` - Check TypeScript types

### Randomness Analysis

Use the analysis script to measure how often letter sets and words repeat across a date range:

```bash
pnpm run analyze:randomness -- --days 90 --top 8
```

Useful flags:

- `--days <n>`: number of days to simulate, ending today by default
- `--from <YYYY-MM-DD>`: start from a specific date instead of ending today
- `--top <n>`: how many repeated letter sets and words to print
- `--monte-carlo-runs <n>`: rerun the crossword builder for the top repeated letter sets to estimate how "sticky" certain words are within the same six letters; use `0` to skip this slower section

## How It Works

### Dictionary Download

The build process automatically:
1. Fetches Softcatalà's compiled dictionary (`resultats/lt/diccionari.txt`: form,
   lemma and FreeLing tag per line) and its corpus frequencies from
   `catalan-dict-tools`, pinned to the commit in `scripts/lib/catalan-lexicon.ts`
2. Keeps headwords, feminine singulars (catalana, noia), and singular personal
   pronouns plus nosaltres and vosaltres. Numbered homographs (pau_1, pau_2)
   merge into one word. Plurals, conjugated verbs, proper nouns, interjections
   and abbreviations are left out
3. Filters puzzle words to nouns, adjectives, verbs and non -ment adverbs
   (headwords and their feminine singulars) of 4-12 letters with corpus
   frequency >= 20 and a definition in `src/data/catalan-definitions.json`
4. Saves the result to `src/data/catalan-words.json` (currently ~18k words)

Guesses are checked against every kept word of 4-12 letters with corpus
frequency >= 1, including determiners, pronouns, prepositions, conjunctions and
-ment adverbs, with or without a definition. A version stamp in
`src/data/catalan-lexicon-version.txt` makes `--if-missing` rebuild lists made
from an older source commit or older rules; bump `POLICY_VERSION` when the rules
change.

### Word Definitions

`src/data/catalan-definitions.json` holds up to four senses per puzzle-eligible
word, extracted from the [Viccionari](https://ca.wiktionary.org/) dump
(CC BY-SA 4.0). The AI clue prompt includes them so the model writes clues from
the real meaning instead of guessing. The extraction:

- Keeps the Catalan section only and tags each sense with its part of speech
- Replaces "femení de X" (`{{forma-f}}`) with X's first definition in the same
  part of speech, so vídua reads "femení de vidu: Persona amb el cònjuge mort"
  instead of losing its main meaning. A page that opens with it but has an
  unlabelled sense of its own (hamburguesa) leads with that sense instead
- Drops senses that only point at another form (`{{ca-forma-conj}}`,
  `{{forma-p}}`, ...) or mark a missing definition (`{{sense accepcions}}`)
- Replaces a sense that only names a synonym with that synonym's first
  definition, or drops it when the synonym has none

The clue prompt asks for the best-known sense rather than the first one, and
for a clue that only fits the feminine when the sense is "femení de".

Words left without any sense never appear in puzzles. The file is committed
because Wikimedia deletes old dumps after a few months. Regenerate it (needs
`bzip2` on the PATH), then rebuild the word lists:

```bash
pnpm run build-definitions
pnpm run download-dict
```

### Crossword Generation

The crossword generator:
- Randomly selects 10-15 valid words
- Starts from a word that uses every letter of the day, placed across or down
- Finds intersections for subsequent words
- Ensures all words cross with at least one other word
- Creates a compact grid layout
- Falls back to simpler layouts if complex generation fails

A new day avoids the letters and words of the puzzles stored for the previous
45 days.

Each day has six letters. The generator and the keypad also handle seven: pass
`letterCount` to `generateDailyCrosswordForSeed`. No day is scheduled to use it;
the only seven-letter puzzle published is 2026-10-12.

### Word Matching

- User input is normalized (accents removed, lowercase)
- Dictionary words are stored with proper spelling
- Matching is accent-insensitive
- Display shows correctly spelled words

### Word Selection Quality

- The dictionary source is a general lexicon instead of a terminology database
- Low-frequency words are filtered out during the build step (currently `frequency >= 20`)
- Words without a Viccionari definition are filtered out, which also drops most
  foreign words from the Softcatalà lists
- Puzzle generation prefers more common words, while keeping some randomness

### Reddit Daily Post

Each day's puzzle gets a text post on
[r/garbuix](https://www.reddit.com/r/garbuix/) titled
`Garbuix #<number> - <d/m/yyyy>`, with an empty body. Numbers count Madrid days
from `FIRST_PUZZLE_DATE_KEY` in `src/lib/puzzle-number.ts` (#1). The post is
pinned and the previous day's post is unpinned.

Reddit closed self-service API keys in November 2025, so the poster is a Devvit
app in `reddit-app/` that runs on Reddit's servers. It posts by the Madrid clock
and makes no requests to garbuix.app. See its README for setup.

## Technologies

- **[TanStack Start](https://tanstack.com/start)** - Full-stack React framework
- **[TanStack Router](https://tanstack.com/router)** - Type-safe routing
- **[React 19](https://react.dev/)** - UI library
- **[Tailwind CSS 4](https://tailwindcss.com/)** - Styling
- **[shadcn/ui](https://ui.shadcn.com/)** - UI components
- **[Lucide React](https://lucide.dev/)** - Icons
- **[Vite](https://vitejs.dev/)** - Build tool
- **[TypeScript](https://www.typescriptlang.org/)** - Type safety

## Development Notes

### Build version

The menu's **Sobre el joc** page shows the same `garbuix@<version>` release used in error reports.
The release is embedded in the app, so an older open tab still shows its own
version. Builds prefix the version from `SENTRY_RELEASE` or Git with `garbuix@`;
without either, they use `garbuix@dev`.

The generated `/version.json` manifest also contains a separate hash of the
service worker and its precached assets. Only changes to those files trigger
the service-worker update prompt; ordinary app releases do not.

### Integration tests

`pnpm test` runs the unit and component suites without service configuration.
To run the full suite, start disposable PostgreSQL and Redis instances and set
both test URLs:

```bash
docker run -d --rm --name garbuix-test-db -e POSTGRES_USER=test -e POSTGRES_PASSWORD=test -e POSTGRES_DB=garbuix_test -p 127.0.0.1:55432:5432 postgres:17-alpine
docker run -d --rm --name garbuix-test-redis -p 127.0.0.1:56379:6379 redis:7-alpine

TEST_DATABASE_URL=postgres://test:test@127.0.0.1:55432/garbuix_test \
TEST_REDIS_URL=redis://127.0.0.1:56379 \
pnpm test

docker stop garbuix-test-db garbuix-test-redis
```

`TEST_DATABASE_URL` enables the persistence and service-backed readiness tests.
The persistence suite applies the repository's migrations to that database and
removes its test records afterward. The readiness test for concurrent probes
requires `TEST_REDIS_URL`. CI supplies both services and runs the full suite.

### Adding New UI Components

Use shadcn CLI to add components:

```bash
pnpm dlx shadcn@latest add [component-name]
```

### Code Style

This project uses `@/` path aliases for imports:
```typescript
import { Button } from "@/components/ui/button"
import { generateCrossword } from "@/lib/crossword-generator"
import allWords from "@/data/catalan-words.json"
```

The `@/` alias maps to the `src/` directory (configured in `tsconfig.json`).

### Dark Mode

The app supports dark mode with automatic system preference detection:

- **System Default**: Follows your OS dark mode setting
- **Manual Toggle**: Click the sun/moon icon in the header to override
- **Persistent**: Your preference is saved to localStorage

The theme is managed by `ThemeProvider` in `src/components/theme-provider.tsx`.

### Customizing Crossword Generation

Edit `src/lib/crossword-generator.ts` to adjust:
- Word length filters (default: 4-12 characters)
- Number of placement attempts (default: 50)
- Grid size constraints
- Intersection requirements

### Updating the Dictionary

The build only downloads the dictionary when the generated lists are missing or
were built from another source commit or rule version. To update Softcatalà's
data, change `SOURCE_COMMIT` in `scripts/lib/catalan-lexicon.ts`, then refresh
the definitions for the new candidates and rebuild the lists:

```bash
pnpm run build-definitions
pnpm run download-dict
```

Commit the regenerated `src/data/catalan-definitions.json`.

## Contributing

Contributions are welcome! Feel free to submit pull requests or open issues.

## Acknowledgments

- **Softcatalà** for maintaining and publishing open Catalan lexical data
- **Viccionari** contributors for the Catalan definitions (CC BY-SA 4.0)
- **TanStack** team for the amazing React tools
- **shadcn** for the beautiful UI components
