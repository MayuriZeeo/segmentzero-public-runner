# Public render runner

This repository is intentionally public only to use the standard larger
GitHub-hosted runner class (4 vCPU / 16 GB). It contains **only** the workflow
and generic render/merge scripts. The source project, engine, assets, fonts,
and audio remain in the private repository
`MayuriZeeo/segmentzero-render` and are checked out only during a run.

## Required secret

Create a **fine-grained personal access token**:

1. GitHub → Settings → Developer settings → Personal access tokens →
   Fine-grained tokens → Generate new token.
2. Resource owner: `MayuriZeeo`.
3. Repository access: **Only select repositories** →
   `MayuriZeeo/segmentzero-render`.
4. Repository permissions: **Contents: Read-only**. Leave every other
   permission at no access.
5. Set the shortest practical expiration date.
6. In this public runner repository, open Settings → Secrets and variables →
   Actions → New repository secret.
7. Name it exactly `PRIVATE_REPO_TOKEN` and paste the token there.

Never commit the token, put it in workflow inputs, or print it in a step.
The workflow passes it only to `actions/checkout` for the private repository
and sets `persist-credentials: false` on every checkout.

## Run

Actions → `render-private-project-30-shard` → Run workflow.

Start with the defaults (`total_frames=180`, `fps=30`, `scale=0.5`) as a test.
For the full example, use `total_frames=1374` and the desired scale.
The matrix creates 30 shards; on GitHub Free, only 20 jobs may run at once and
the rest queue. Each shard uploads its frames for 1 day. The merge job creates
`render-final.mp4` and keeps that artifact for 3 days.

## Security notes

- Keep this repository limited to trusted collaborators. Anyone who can change
  the workflow could attempt to misuse repository secrets in a future run.
- The workflow is `workflow_dispatch` only; it does not run for pull requests.
- Source files are not committed here, but workflow logs and uploaded frame /
  final-video artifacts on a public repository may be publicly downloadable
  while retained. Retention is therefore kept short.
- Rotate or revoke `PRIVATE_REPO_TOKEN` immediately if access is no longer
  needed or if the workflow is changed by an untrusted account.
