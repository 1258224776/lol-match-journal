#!/usr/bin/env python3
"""Fingerprint a quiescent PostgreSQL database without printing row contents.

Run from /opt/lol. Optional database argument is useful for restore verification.
Only table names, row counts, sequence state and SHA-256 digests reach stdout.
"""
import hashlib
import json
import re
import subprocess
import sys

database = sys.argv[1] if len(sys.argv) == 2 else "lol"
if len(sys.argv) > 2 or not re.fullmatch(r"lol(?:_verify_[a-z0-9_]+)?", database):
    raise SystemExit("Expected lol or an isolated lol_verify_* database")
command = ["docker", "compose", "exec", "-T", "postgres", "psql", "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", database]


def query(sql):
    result = subprocess.run(command + ["-c", sql], stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
    if result.returncode:
        raise SystemExit("Database fingerprint query failed; no row contents were emitted")
    return result.stdout.decode("utf-8").strip()


names = query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename COLLATE \"C\"").splitlines()
tables = {}
for name in names:
    quoted = '"' + name.replace('"', '""') + '"'
    sql = 'SET timezone=\'UTC\'; COPY (SELECT row_to_json(t)::text AS value FROM public.' + quoted + ' AS t ORDER BY row_to_json(t)::text COLLATE "C") TO STDOUT'
    digest = hashlib.sha256()
    rows = 0
    process = subprocess.Popen(command + ["-c", sql], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    for line in process.stdout:
        digest.update(line)
        rows += 1
    if process.wait():
        raise SystemExit("Database fingerprint failed for " + name)
    tables[name] = {"rows": rows, "sha256": digest.hexdigest()}
sequences = query("SELECT coalesce(json_agg(s ORDER BY sequencename), '[]'::json) FROM (SELECT sequencename, start_value, min_value, max_value, increment_by, cycle, cache_size, last_value FROM pg_sequences WHERE schemaname='public') s")
print(json.dumps({"tables": tables, "sequences": json.loads(sequences)}, sort_keys=True))
