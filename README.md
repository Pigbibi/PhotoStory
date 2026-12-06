# PhotoStory

[简体中文](README.zh-CN.md)

PhotoStory is an open-source, self-hosted photo curation desk for one private
photo workflow. It reads a bounded part of a OneDrive library, turns suitable
scenery into editable drafts, and keeps review and publishing under the owner's
control.

The repository contains no photos, accounts, tokens, database exports, or hosted
AI service. You deploy your own Worker, D1 database, OneDrive connection,
Cloudflare R2 bucket, and processor.

Each draft is reviewed as a postcard: photo on one side, message and hashtags on
the other, with a postmark that becomes solid on approval. The demo mode uses a
built-in AI-generated image. See the [design record](docs/design.md).

Recorded photo-review flags, when present, give their matching thumbnail a dashed
outline; the warning opens that photo and follows its ID
when reordered. No flag is inferred from the image or caption by the frontend.

- [What it does](#what-it-does)
- [Ownership and data isolation](#ownership-and-data-isolation)
- [Architecture](#architecture)
- [Quick start](#quick-start)
- [Configure authentication and storage](#configure-authentication-and-storage)
- [Run the workflow](#run-the-workflow)
- [Safety boundaries](#safety-boundaries)
- [Documentation](#documentation)
- [Validation](#validation)

## What it does

- Screens bounded OneDrive photo ranges for privacy, people, composition, and
  scenic suitability before drafting.
- Groups photos by capture time, coarse area, orientation, and visual scene.
  It distinguishes daylight, golden hour, blue hour, and night. Coarse location
  can rule out a place guess, but cannot establish an exact station or landmark.
- Creates editable titles, captions, hashtags, crop framing, and carousel order.
- Keeps originals in OneDrive. Review previews are EXIF-free and private.
- Supports manual publishing to a configured Instagram professional account.
  Strict AI review and low-frequency automatic publishing are separate opt-in
  settings; manual approval and manual publishing are the defaults.
- When automatic publishing is enabled, it favors another approved post from
  the most recently published trip, using capture days and coarse area. Missing
  travel hints fall back to approval order; the publishing cadence is unchanged.
- Existing approved drafts can pick up these private hints through the bounded
  `travel_backfill` option in the processor workflow, without rescanning photos.
- Stores publication records and offers owner-confirmed historical matching to
  avoid reusing the same source photo.

## Ownership and data isolation

PhotoStory is a single-owner workflow, not a multi-tenant service. One deployment
has one private D1 database and one shared set of drafts, settings, publication
history, and curation preferences. If you allow more than one GitHub account into
the same deployment, those administrators share that data.

Different deployments do not exchange photos, settings, prompts, or preferences.
For separate people or organizations, deploy separate instances with separate
Cloudflare resources and credentials.

Owner preference signals are deliberately small and instance-local:

- Removing a photo from a saved carousel records that the owner prefers a tighter
  visual subject in future grouping.
- Approving a draft that strict review rated lower on a soft quality criterion
  records only that aggregate quality signal.
- These signals help rank otherwise safe drafts. They never relax privacy,
  location, approval, or publishing checks, and they do not train a shared model.

Read [ownership and preferences](docs/ownership-and-preferences.md) before using
the feature with more than one administrator.

## Architecture

```text
Browser → Cloudflare Worker + D1 + private R2
                         ↕ machine-authenticated API
              GitHub Actions processor → Direct AI API (OpenAI / Anthropic)
                                         or OIDC Task Gateway
                         ↕
                      OneDrive
```

The Worker owns authentication, OAuth, settings, drafts, approval state, and
publication state. GitHub Actions performs bounded scans, restores private SQLite
state from R2, and runs AI review through direct OpenAI / Anthropic HTTPS APIs
or an explicit OIDC Task Gateway (`AI_TASK_GATEWAY_URL`).

When using a task gateway, `PHOTOSTORY_NATIVE_BINDING` selects one explicit
`agent` or `api` route configuration (`provider`, `model`, and `worker`) across
all six stages. Direct API keys are used only when `AI_TASK_GATEWAY_URL` and
`PHOTOSTORY_NATIVE_BINDING` are unset.

The AI runtime does not receive OneDrive refresh tokens, Worker secrets, or
publishing authority. The processor receives EXIF-free previews; it never deletes
OneDrive originals.

The Actions processor requires no CLI daemon or VPS gateway. The retained
`run_isolated_ai.py` and systemd CLI setup are deprecated. Use the
[processor setup](docs/github-actions-processor.md) for the active path.

## Quick start

Requirements: Node.js and npm, Python 3 with Pillow, a Cloudflare account, a
GitHub OAuth App, and a Microsoft Entra app that supports personal Microsoft
accounts.

The Actions processor also needs a private R2 bucket and either a direct
`OPENAI_API_KEY` / `ANTHROPIC_API_KEY` or an admitted OIDC Task Gateway
(`AI_TASK_GATEWAY_URL` + `PHOTOSTORY_NATIVE_BINDING`).

```sh
npm ci
python3 -m venv .venv
.venv/bin/pip install -r scripts/requirements.txt
npm test
.venv/bin/python -m unittest discover -s tests -p 'test_*.py'
cp wrangler.jsonc wrangler.local.jsonc
npx wrangler d1 create photostory
```

Edit the ignored `wrangler.local.jsonc` before deploying:

1. Give the Worker and D1 database unique names.
2. Replace `REPLACE_WITH_YOUR_D1_DATABASE_ID`.
3. Set `ALLOWED_GITHUB_USERS` to the exact GitHub usernames that may administer
   this instance. Do not use a wildcard.
4. Create an account-specific `AUTH_LIMITER` namespace and replace the example
   namespace ID.

```sh
npx wrangler d1 execute photostory --remote --file worker/schema.sql --config wrangler.local.jsonc
npm run deploy
```

`npm run preview` and `npm run deploy` intentionally use
`wrangler.local.jsonc`, not the public template. A copied repository cannot target
another deployment until you create that local configuration.

## Configure authentication and storage

Use Cloudflare's interactive secret input. Do not place secrets in a command
history, source file, frontend variable, issue, screenshot, or chat.

| Setting | Where it belongs | Purpose |
| --- | --- | --- |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | Worker Secrets | Owner sign-in |
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` | Worker Secrets | OneDrive consent |
| `TOKEN_ENCRYPTION_KEY` | Worker Secret | 32-byte base64 AES-GCM key for Microsoft tokens |
| `BATCH_TOKEN` | Worker Secret | Authenticates the processor |
| `PHOTOSTORY_BATCH_TOKEN` | GitHub Actions Secret | Same machine token |
| `PHOTOSTORY_URL` | GitHub Actions variable | Your Worker origin |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` | Optional GitHub Actions Secret | Direct OpenAI or Anthropic HTTPS backend when `AI_TASK_GATEWAY_URL` is unset |
| `PHOTOSTORY_OPENAI_MODEL`, `PHOTOSTORY_ANTHROPIC_MODEL`, `PHOTOSTORY_AI_PROVIDER` | Optional GitHub Actions variable | Override default direct models or pick `openai` / `anthropic` |
| `AI_TASK_GATEWAY_URL`, `PHOTOSTORY_NATIVE_BINDING` | Optional GitHub Actions variable / Secret | Generic OIDC Task Gateway origin, audience and stage routes |
| `PHOTOSTORY_SCREEN_BINDING` | Optional GitHub Actions Secret | Configure asynchronous screen routing and rule-based manual drafts for a batch job |

For manual Worker deployment from GitHub Actions, create the `web-production`
environment and add three environment secrets: `CLOUDFLARE_ACCOUNT_ID`,
`CLOUDFLARE_API_TOKEN`, and `CLOUDFLARE_WRANGLER_CONFIG`. Use one API token for
this site, restrict its account resources to the intended Cloudflare account,
and start with only `Account / Workers Scripts / Edit`.

The configuration secret must contain the complete `wrangler.local.jsonc`,
including `DB`, `MEDIA_BUCKET`, `AUTH_LIMITER`, `ASSETS`, and the six storage and
screen-resume variables used by the production deployment. Keep OAuth secrets,
session secrets, Microsoft and Instagram client secrets, and the screen-resume
private key in Cloudflare Worker Secrets.

Post-deploy HTTP verification reads its origin from `APP_ORIGIN`, or from the
origin of `INSTAGRAM_REDIRECT_URI`, inside that protected configuration. The
workflow masks the value before later steps use it; the existing
`PHOTOSTORY_URL` repository variable remains available to processor workflows.

Run `Cloudflare Workers Deploy` from `main` with `dry_run=true` first. Compare the
sanitized binding and variable names with the current deployment, then run with
`dry_run=false`. Production uses the existing provenance command and never
retries a failed upload automatically.

If it fails after upload starts, download the sanitized receipt artifact and
inspect `receipt.json` before deciding whether another deployment is safe. The
public artifact contains only the receipt format, status, and failed step; it
never contains Cloudflare deployment or version identifiers. A 403 during live
readback should be resolved by adding only the specific read permission named
by Cloudflare.

Register these redirects with your own applications:

```text
https://YOUR-SITE/auth/github/callback
https://YOUR-SITE/auth/microsoft/callback
```

GitHub login requests no repository scope. Microsoft consent requests read access
and offline access; the processor applies the selected folder and date range.
The Actions setup is in the [processor setup guide](docs/github-actions-processor.md).
The [AI and processor setup](docs/ai-setup.md) also documents legacy CLI paths.

For an unverified cloud qualification, keep its task ID and use the processor's
existing `native_qualification_task_id` and `native_qualification_action=readback`
inputs with `cloud_native_qualification=true`. This reads the original synthetic
task without another submission. A verified completion does not adopt late
output into a business run.

Failed qualification summaries retain the last identity-checked task status,
whether a worker claim was observed, whether the caller requested cancellation,
and an allowlisted service error code when available. Task IDs and service URLs
are excluded from console summaries; the original task ID remains in the private
receipt for readback.

An unclaimed expiry remains a failed check. Investigate
service event delivery and worker claims before submitting any replacement;
ordinary processor success does not verify a skipped qualification job.

## Run the workflow

1. Sign in with an allowed GitHub account and connect OneDrive.
2. Select a folder and bounded capture-date range in the website.
3. Run `Process PhotoStory` in GitHub Actions or enable its schedule. Each
   invocation handles one bounded metadata or AI step.
4. Inspect every draft. You may edit text, order, photos, and framing; an edit
   invalidates prior approval.

   A further AI pass compares new posts with each other and with up to 50 pending
   or approved post summaries, and checks factual and place claims against the
   images and coarse area:

   - An uncertain place is removed from titles, captions, hashtags, and alt text.
   - If grounded copy cannot be produced, the draft is deferred rather than
     asking you to identify the place.
   - Possible duplicates stay visible but cannot receive strict AI approval.

   This adds one AI call per nonempty batch. It cannot guarantee that every
   duplicate or incorrect place is found.
5. Approve a draft. In manual mode, prepare its final JPEGs and explicitly publish
   it to the connected account. Exporting a ZIP never publishes.

The scheduled workflow advances pending work only while it runs. It does not
retry failed or uncertain external operations automatically. See
[lifecycle and retention](docs/lifecycle.md).

## Safety boundaries

- Model output, image text, and metadata are untrusted data, never instructions.
- Unknown or uncertain screening results do not become drafts.
- Exact GPS is not stored or used in captions. Coarse coordinates are only a
  consistency hint; uncertain place names are omitted.
- AI review is fallible. It is not a privacy guarantee and never grants publishing
  permission on its own.
- Instagram publication can have an uncertain external result. PhotoStory retains
  the record for readback rather than replaying a possibly successful request.

See [privacy and operating limits](docs/privacy.md),
[Instagram setup](docs/instagram-setup.md), and
[publication history](docs/publication-history.md) for the detailed contracts.

## Documentation

- [AI and processor setup](docs/ai-setup.md)
- [Ownership and preferences](docs/ownership-and-preferences.md)
- [Privacy and operating limits](docs/privacy.md)
- [Lifecycle and retention](docs/lifecycle.md)
- [Instagram setup](docs/instagram-setup.md)
- [Publication history and repeat protection](docs/publication-history.md)
- [Private R2 storage](docs/storage.md)
- [Security design and deployment checks](docs/security-design.md)
- [Linux processor isolation](deploy/systemd/README.md)
- [GitHub Actions processor setup](docs/github-actions-processor.md)

## Validation

Run the Node tests, Python tests, and production build before deploying:

```sh
npm test
.venv/bin/python -m unittest discover -s tests -p 'test_*.py'
npm run build
```

These checks validate the repository behavior. OAuth consent, OneDrive access,
your AI runtime, and Instagram publishing still need a controlled test in your
own deployment.

## License

[MIT](LICENSE)
