# Ipanema demo releases

## Repository settings

- Protect `main` with reviewed PRs, up-to-date branches and the `verify` check. Require review of workflows, Compose, infrastructure and GitOps files by trusted maintainers. The host consumes the full merged configuration.
- Restrict creation of `v*` tags to release maintainers and prevent updates and deletions. Tag reviewed main commits as `v1.2.3`. Enable Actions and allow the referenced GitHub and Docker actions.
- Create GitHub environments `release` and `promotion`, restricted to `v*` tags with required reviewers. Allow this repository to publish its GHCR package using the job's `GITHUB_TOKEN`.
- Set `GITOPS_PR_TOKEN` only in `promotion`. Use a fine-grained bot token limited to this repository with Contents and Pull requests read/write, without branch protection bypass. This lets the generated PR trigger checks. Keep deployment credentials on the host.

PRs and merge groups run formatting, lint, types, unit tests, build, ShellCheck and simulated rollouts. CI validates the release configuration with `--check`, then runs the same reconciliation script with `--ci` on an isolated runner using the checkout's local build. The lifecycle, Chromium and tenant suites exercise that stack. To test the shell logic without Docker, run `python3 gitops/test_rollout.py` with Bash, jq and standard Unix utilities installed. The tests replace Docker, curl and sleep with local fixtures.

A version tag must belong to main history and pass the same suite before the release job builds and pushes a Linux amd64 image. Promotion opens a PR changing only `gitops/image`. Review the source SHA, version and digest before merging. Close superseded proposals to avoid accidental downgrades. If only proposal creation fails, check for an existing PR before rerunning the failed job.

## Pull-based reconciliation

Use a dedicated Linux amd64 demo host with Git, Bash, curl, jq, OpenSSL, flock and recent Docker Compose v2 with `!reset` support. Keep the loopback bindings and demo settings. Reserve the Compose project `ipanema` for this checkout. Use read-only Git access and, for private images, authenticate the deployment account with `docker login ghcr.io` using a token with `read:packages`.

Clone main to `/srv/ipanema` under that account. Run `sh ops/init.sh` once there and preserve the generated private `.env` alongside the persistent volumes. Test with `bash gitops/reconcile.sh --check` to validate configuration offline. Install this entry in the account's crontab with Docker and Git on PATH.

```cron
*/5 * * * * cd /srv/ipanema && flock -n .git/reconcile.lock bash -ec 'git pull --ff-only origin main && bash gitops/reconcile.sh'
```

Keep the checkout clean on main. Collect cron output and alert on failures. Keep `webhook.v1` exclusive to this deployment and disable independent replica controllers. The initial `disabled` value leaves any existing stack untouched. A failed pull skips that pass. A failed rollout may leave partial changes and will be retried on the next pass.

### What counts as a successful rollout

1. The merged configuration specifies positive API and worker counts and the selected image for all four application services. The host resolves the image locally or pulls it before changing services.
2. Before migrations, the worker image must receive a Redis PONG and authenticate to RabbitMQ. This probe retries every two seconds for up to 120 seconds.
3. Compose waits up to 120 seconds for startup. Redis must answer PING. The mock CRM must reject an unsigned request with HTTP 401 after querying the database. Each API must return its hostname from its database-backed `/health` endpoint. Each worker must return numeric `ipa_queue_depth` from its RabbitMQ channel.
4. The migration must exit successfully. Migration, mock, API and worker container image IDs must match the selected image. The script compares container counts with the declared replicas, then requires nginx to return each API hostname within 30 requests per replica.
5. Grafana must report a healthy database. Prometheus must scrape the current API and worker addresses. The total consumer count for `webhook.v1` must match the declared workers. This aggregate check assumes one subscription per worker. CI separately exercises webhook delivery.
6. The final container snapshot must match the initial post-start snapshot, including IDs, start times and health states. These checks cover the verification window. Continue monitoring after deployment.

## Rollback

Retain previous GHCR digests. Check compatibility with the current health probes, queue and schema and back up data before upgrades. On a branch from current main, restore the previous pin with `git restore --source=<good-commit> -- gitops/image`, commit and merge through a reviewed PR. Include any necessary compatible Compose or infrastructure changes. The next pass converges without rebuilding or deleting volumes. Verify with `docker compose ps` and `curl -fsS http://127.0.0.1:8086/health`. Check worker logs separately. Image rollback does not undo database migrations. Incompatible schema changes require a planned restore or forward fix.
