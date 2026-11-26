#!/usr/bin/env python3
"""Verify the infrastructure; run before deploying application traffic."""
import json
import pathlib
import subprocess
import time
import urllib.request

ROOT = pathlib.Path("/opt/lol")
COMPOSE = ["docker", "compose"]
REPORT = {}


def run(args, data=None, check=True, timeout=240):
    p = subprocess.run(args, cwd=ROOT, input=data, stdout=subprocess.PIPE,
                       stderr=subprocess.PIPE, text=True, timeout=timeout)
    if check and p.returncode:
        raise RuntimeError("Command failed: " + repr(args[:5]) + "\n" + p.stderr[-2000:])
    return p


def sql(query, db="lol"):
    return run(COMPOSE + ["exec", "-T", "postgres", "psql", "-U", "postgres",
                          "-d", db, "-v", "ON_ERROR_STOP=1", "-At"], query).stdout.strip()


def app_sql(query):
    return run(COMPOSE + ["exec", "-T", "postgres", "sh", "-ec",
        'export PGPASSWORD="$(cat /run/secrets/postgres_app)"; exec psql -h postgres -U lol_app -d lol -v ON_ERROR_STOP=1 -At'],
        query).stdout.strip()


run(COMPOSE + ["config", "-q"])
assert sql("SELECT count(*) FROM information_schema.tables WHERE table_schema='public';") == "0", "Initial infrastructure test is disabled after business schema deployment"
assert sql("SELECT rolsuper OR rolcreatedb OR rolcreaterole FROM pg_roles WHERE rolname='lol_app';") == "f"
assert app_sql("SELECT current_user;") == "lol_app"
bad_pg = run(COMPOSE + ["exec", "-T", "-e", "PGPASSWORD=wrong-password-for-probe", "postgres",
                        "psql", "-h", "postgres", "-U", "lol_app", "-d", "lol", "-c", "SELECT 1;"], check=False)
assert bad_pg.returncode != 0 and "authentication failed" in bad_pg.stderr
assert sql("SELECT to_regnamespace('infra_verify') IS NULL;") == "t"
app_sql("CREATE SCHEMA infra_verify; CREATE TABLE infra_verify.probe(value text); INSERT INTO infra_verify.probe VALUES ('volume-and-backup-ok');")
REPORT["postgres_authenticated_read_write"] = True
run(COMPOSE + ["up", "-d", "--force-recreate", "--wait", "--wait-timeout", "180"])
assert app_sql("SELECT value FROM infra_verify.probe;") == "volume-and-backup-ok"
REPORT["postgres_survives_container_recreation"] = True
redis_unauth = run(COMPOSE + ["exec", "-T", "redis", "redis-cli", "PING"]).stdout
assert "NOAUTH" in redis_unauth
redis_auth = run(COMPOSE + ["exec", "-T", "redis", "sh", "-ec",
    'export REDISCLI_AUTH="$(cat /run/secrets/redis_password)"; redis-cli SET infra:probe ready EX 30; redis-cli GET infra:probe; redis-cli DEL infra:probe']).stdout
assert "OK" in redis_auth and "ready" in redis_auth
REPORT["redis_authentication_and_read_write"] = True
run(["/opt/lol/ops/backup.sh"])
backup_dir = pathlib.Path("/var/backups/lol/postgres")
probe_dump = max(backup_dir.glob("lol-*.dump"), key=lambda p: p.stat().st_mtime)
restore_name = "lol_restore_verify"
assert sql("SELECT count(*) FROM pg_database WHERE datname='lol_restore_verify';", "postgres") == "0"
sql("CREATE DATABASE lol_restore_verify OWNER lol_app;", "postgres")
with probe_dump.open("rb") as f:
    p = subprocess.run(COMPOSE + ["exec", "-T", "postgres", "pg_restore", "-U", "postgres",
        "-d", restore_name, "--exit-on-error", "--no-owner"], cwd=ROOT, stdin=f,
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=180)
if p.returncode:
    raise RuntimeError(p.stderr.decode()[-2000:])
assert sql("SELECT value FROM infra_verify.probe;", restore_name) == "volume-and-backup-ok"
sql("DROP DATABASE lol_restore_verify;", "postgres")
app_sql("DROP SCHEMA infra_verify CASCADE;")
REPORT["backup_restore_verified"] = True
time.sleep(1)
run(["/opt/lol/ops/backup.sh"])
new_dump = max(backup_dir.glob("lol-*.dump"), key=lambda p: p.stat().st_mtime)
assert new_dump != probe_dump
probe_dump.unlink()
probe_dump.with_name(probe_dump.name + ".sha256").unlink()
with urllib.request.urlopen("http://127.0.0.1/healthz", timeout=10) as response:
    assert response.status == 200 and response.read().strip() == b"ok"
REPORT["http_health"] = True
ids = run(COMPOSE + ["ps", "-q"]).stdout.split()
containers = json.loads(run(["docker", "inspect"] + ids).stdout)
assert len(containers) == 3
REPORT["containers"] = []
for c in containers:
    service = c["Config"]["Labels"]["com.docker.compose.service"]
    assert c["State"]["Health"]["Status"] == "healthy"
    assert not c["State"]["OOMKilled"]
    ports = c["HostConfig"].get("PortBindings") or {}
    if service in ("postgres", "redis"):
        assert not ports
    REPORT["containers"].append({"service": service, "health": c["State"]["Health"]["Status"],
        "memory_limit": c["HostConfig"]["Memory"], "restart": c["HostConfig"]["RestartPolicy"]["Name"],
        "published_ports": ports, "image_id": c["Image"]})
network = json.loads(run(["docker", "network", "inspect", "lol_data"]).stdout)[0]
assert network["Internal"] is True
REPORT["database_network_internal"] = True
REPORT["versions"] = {
    "postgres": sql("SELECT version();", "postgres"),
    "redis": run(COMPOSE + ["exec", "-T", "redis", "redis-server", "--version"]).stdout.strip(),
    "nginx": run(COMPOSE + ["exec", "-T", "nginx", "nginx", "-v"]).stderr.strip()
}
REPORT["stats"] = run(["docker", "stats", "--no-stream", "--format", "{{.Name}} {{.MemUsage}} {{.CPUPerc}}"]).stdout
REPORT["memory"] = run(["free", "-m"]).stdout
REPORT["disk"] = run(["df", "-h", "/"]).stdout
REPORT["backup_file"] = str(new_dump)
REPORT["backup_bytes"] = new_dump.stat().st_size
REPORT["application_tables"] = sql("SELECT count(*) FROM information_schema.tables WHERE table_schema='public';")
REPORT["checked_at_utc"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
path = ROOT / "verification-report.json"
path.write_text(json.dumps(REPORT, indent=2))
path.chmod(0o600)
print(json.dumps(REPORT))
