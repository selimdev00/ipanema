# Ipanema demo releases

## Repository settings

- Protect `main` with reviewed PRs, up-to-date branches and the `verify` check. Require review of workflows, Compose, infrastructure and GitOps files by trusted maintainers. The host consumes the full merged configuration.
- Restrict creation of `v*` tags to release maintainers and prevent updates and deletions. Tag reviewed main commits as `v1.2.3`. Enable Actions and allow the referenced GitHub and Docker actions.
- Create GitHub environments `release` and `promotion`, restricted to `v*` tags with required reviewers. Allow this repository to publish its GHCR package using the job's `GITHUB_TOKEN`.
- Set `GITOPS_PR_TOKEN` only in `promotion`. Use a fine-grained bot token limited to this repository with Contents and Pull requests read/write, without branch protection bypass. This lets the generated PR trigger checks. Keep deployment credentials on the host.

PRs and merge groups run formatting, lint, type checks, unit tests, build, Compose validation and Chromium E2E on an isolated demo stack. A version tag must belong to main history and pass the same suite before the release job builds and pushes a Linux amd64 image. Promotion opens a PR changing only `gitops/image`. Review the source SHA, version and digest before merging. Close superseded proposals to avoid accidental downgrades. If only proposal creation fails, check for an existing PR before rerunning the failed job.

## Pull-based reconciliation

Use a dedicated Linux amd64 demo host with Git, Bash, curl, jq, OpenSSL, flock and recent Docker Compose v2 with `!reset` support. Keep the loopback bindings and demo settings. Reserve the Compose project `ipanema` for this checkout. Use read-only Git access and, for private images, authenticate the deployment account with `docker login ghcr.io` using a token with `read:packages`.

Clone main to `/srv/ipanema` under that account. Run `sh ops/init.sh` once there and preserve the generated private `.env` alongside the persistent volumes. Test with `bash gitops/reconcile.sh --check` to validate configuration offline. Install this entry in the account's crontab with Docker and Git on PATH.

```cron
*/5 * * * * cd /srv/ipanema && flock -n .git/reconcile.lock bash -ec 'git pull --ff-only origin main && bash gitops/reconcile.sh'
```

Keep the checkout clean on main. Collect cron output and alert on failures. On both deploy and rollback, the selected worker image must receive a Redis PONG and authenticate to RabbitMQ before migrations and application startup. The probe retries every two seconds for up to 120 seconds. Failure stops that pass. Each successful pass applies the selected digest to migrations, API, worker and mock, restores declared replica counts and checks the proxy's database-backed health endpoint. Compose waits up to 120 seconds for every worker to report a numeric `ipa_queue_depth` from its RabbitMQ channel. Both the number of running, healthy workers and the number of consumers on `webhook.v1` must match the declared worker replica count. Each API container must pass its local database-backed `/health` check. The API check compares the running count to the declared API replicas and requires nginx to return each container hostname in the `instance` field within 30 requests per replica. Keep this queue exclusive to the deployment. Rollback images must support the same metric and queue. Avoid running an independent replica controller against the same project. A failed pull skips that pass. A failed deployment can leave a partial rollout and is retried on the next pass. The initial `disabled` value leaves any existing stack untouched.

## Rollback

Retain previous GHCR digests. Check schema compatibility and back up data before upgrades. On a branch from current main, restore the previous pin with `git restore --source=<good-commit> -- gitops/image`, commit and merge through a reviewed PR. Include any necessary compatible Compose or infrastructure changes. The next pass converges without rebuilding or deleting volumes. Verify with `docker compose ps` and `curl -fsS http://127.0.0.1:8086/health`. Check worker logs separately. Image rollback does not undo database migrations. Incompatible schema changes require a planned restore or forward fix.
