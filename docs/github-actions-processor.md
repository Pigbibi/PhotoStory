# GitHub Actions processor setup

English | [简体中文](github-actions-processor.zh-CN.md)

PhotoStory runs its website on Cloudflare Workers and D1 while executing bounded scan, curation, and publishing steps in GitHub Actions with private SQLite inventory snapshots stored in R2.

## Gateway configuration

Set `PHOTOSTORY_URL` to the Worker origin and store the Worker's `BATCH_TOKEN`
as the Actions secret `PHOTOSTORY_BATCH_TOKEN`. Set the repository or organization
variable `AI_GATEWAY_URL` to the gateway HTTPS origin without the API path.

Register `.github/workflows/processor.yml` with the numeric repository ID,
`workflow_ref`, `refs/heads/main` and the events `schedule` and `workflow_dispatch`.
Allow both scenarios. The shared token action uses GitHub OIDC to export a
short-lived `AI_GATEWAY_TOKEN` for the job.

| Scenario | Stages |
| --- | --- |
| `vision` | Screening, cross-review, strict review and final publication review |
| `quality_text` | Grouping and writing draft captions, translating labels |

Requests use non-streaming chat completions, inline JPEGs and closed JSON
schemas. The processor validates the response locally. It skips a run silently
on `quota_exhausted`. Other gateway errors fail the run. The processor never
retries a gateway request.

## Verify on main

Dispatch **Process PhotoStory** with `inspect_runtime=true` to check job activity
and inventory size. To check the gateway separately, use `gateway_qualification=true`
and select one `qualification_stage` or `all`. This job uses generated inputs and
the production schemas. It has no access to the processor's business secrets.

## Inventory snapshots and scheduling

Before moving an existing VPS processor to GitHub Actions, stop the local timer, let in-flight batches finish, and seed R2 once from the private host using `scripts/cloud_inventory.py seed --directory <state-dir>`.

Enable scheduled runs by setting `PHOTOSTORY_PROCESSOR_ENABLED=true`. GitHub may start them hours late. An external timer can dispatch the workflow with `as_schedule=true`; such a run also obeys this variable, other manual runs do not. Snapshots are stored privately in `MEDIA_BUCKET` up to 24 MiB, reconciled atomically with D1, and pruned after seven days when superseded.

See [AI backend setup](ai-setup.md) and [security design](security-design.md) for deployment checks.
