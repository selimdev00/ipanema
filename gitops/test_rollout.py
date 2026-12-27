"""Run the actual GitOps entry point with a private PATH and no service access."""

import json
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parent
PIN = "ghcr.io/example/ipanema:v1.0.0@sha256:" + "a" * 64
APP = ["api", "worker", "mock", "migrate"]


def fixtures(base, case):
    image = (
        "ghcr.io/example/ipanema:v0.0.0@sha256:" + "0" * 64
        if case in ["check", "bad-config"]
        else PIN
    )
    if case == "ci":
        image = "ipanema-local"
    services = {name: {"image": image} for name in APP}
    services["api"]["deploy"] = {"replicas": 2}
    services["worker"]["deploy"] = {"replicas": 3 if case == "scale" else 2}
    if case == "bad-config":
        services["worker"]["image"] = "latest"
    (base / "config").write_text(json.dumps({"services": services}))
    rows, targets = [], []
    for name in APP + [
        "cache",
        "broker",
        "db",
        "pool",
        "proxy",
        "prometheus",
        "grafana",
    ]:
        for index in range(services.get(name, {}).get("deploy", {}).get("replicas", 1)):
            if index and case == "missing-" + name:
                continue
            host = name + str(index)
            ip = "10.0.0." + str(len(rows) + 2)
            if name in ["api", "worker"]:
                targets.append({"labels": {"instance": ip + ":3000"}, "health": "up"})
            rows.append(
                {
                    "Id": host,
                    "Image": "old" if case == "stale-" + host else "selected",
                    "Config": {
                        "Hostname": host,
                        "Labels": {"com.docker.compose.service": name},
                    },
                    "NetworkSettings": {"Networks": {"default": {"IPAddress": ip}}},
                    "State": {
                        "Status": "exited" if name == "migrate" else "running",
                        "StartedAt": "initial",
                        "Health": {
                            "Status": "unhealthy"
                            if case == "bad-" + host
                            else "healthy"
                        },
                        "ExitCode": int(name == "migrate" and case == "migration"),
                    },
                }
            )
    if case == "scrape":
        targets[-1]["health"] = "down"
    (base / "targets").write_text(
        json.dumps({"status": "success", "data": {"activeTargets": targets}})
    )
    (base / "snapshot").write_text(json.dumps(rows))
    rows[0]["State"]["StartedAt"] = "restarted"
    (base / "restart").write_text(json.dumps(rows))


# No real executable for Docker, curl or sleep is reachable inside this PATH.
STUB = r"""#!/bin/bash
echo "$0 $*" >>calls
case "$*" in
  *" config --format json") cat config ;;
  "image inspect "*) echo selected ;;
  *" up "*) [[ $CASE != up-failed ]] ;;
  *" run "*) [[ $CASE != preflight ]] ;;
  *" ps --all -q "*) echo containers ;;
  "inspect containers")
    if [[ $CASE == restart && -e inspected ]]; then cat restart; else cat snapshot; fi
    echo 1 >inspected ;;
  *8086/health)
    if [[ $CASE == one-upstream || ! -e first ]]; then
      echo '{"instance":"api0"}'
      echo 1 >first
    else echo '{"instance":"api1"}'; fi ;;
  *3086/api/health) [[ $CASE != grafana ]] && echo '{"database":"ok"}' ;;
  *9086/api/v1/targets) cat targets ;;
  *" list_queues name consumers")
    case $CASE in
      missing-worker|consumer) echo 'webhook.v1 1' ;;
      scale) echo 'webhook.v1 3' ;;
      *) echo 'webhook.v1 2' ;;
    esac ;;
  1|2) exit 0 ;;
  *) echo "Unexpected command: $*" >&2; exit 99 ;;
esac
"""


def check(case):
    with tempfile.TemporaryDirectory() as tmp:
        base = Path(tmp)
        for command in ["bash", "dirname", "cat", "jq", "awk", "xargs"]:
            (base / command).symlink_to(shutil.which(command))
        for command in ["docker", "curl", "sleep"]:
            path = base / command
            path.write_text(STUB)
            path.chmod(0o700)
        shutil.copytree(ROOT, base / "gitops")
        pin = {"invalid": "latest", "disabled": "disabled", "check": "disabled"}.get(
            case, PIN
        )
        (base / "gitops/image").write_text(pin)
        fixtures(base, case)
        args = ["bash", "gitops/reconcile.sh"]
        if case in ["check", "bad-config"]:
            args.append("--check")
        if case in ["ci", "ci-denied"]:
            args.append("--ci")
        if case == "typo":
            args.append("--chek")
        env = {
            "PATH": tmp,
            "CASE": case,
            "GITHUB_ACTIONS": "true" if case == "ci" else "false",
        }
        proc = subprocess.run(
            args, cwd=base, env=env, capture_output=True, text=True, timeout=20
        )
        calls = (base / "calls").read_text() if (base / "calls").exists() else ""
        success = case in ["ci", "ok", "scale", "disabled", "check"]
        if (proc.returncode == 0) != success or "Unexpected command" in proc.stderr:
            raise AssertionError((case, proc.returncode, proc.stderr, calls))
        if (
            case in ["check", "bad-config", "disabled", "invalid", "ci-denied", "typo"]
            and " up " in calls
        ):
            raise AssertionError("Validation changed the stack")
        if case == "preflight" and "--remove-orphans" in calls:
            raise AssertionError("Started application after failed preflight")


if __name__ == "__main__":
    cases = [
        "ci",
        "ci-denied",
        "typo",
        "ok",
        "scale",
        "disabled",
        "check",
        "invalid",
        "bad-config",
        "preflight",
        "up-failed",
        "missing-api",
        "missing-worker",
        "bad-worker1",
        "bad-api1",
        "bad-mock0",
        "bad-cache0",
        "migration",
        "stale-migrate0",
        "stale-api1",
        "stale-worker0",
        "one-upstream",
        "consumer",
        "scrape",
        "grafana",
        "restart",
    ]
    for scenario in cases:
        check(scenario)
    print(f"{len(cases)} rollout scenarios passed")
