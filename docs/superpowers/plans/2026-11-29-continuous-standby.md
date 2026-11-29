# Continuous Standby Implementation Plan

> **For agentic workers:** Execute sequentially using executing-plans and verification-before-completion. This is coupled infrastructure work; do not delegate shared host mutations.

**Goal:** Keep Aliyun as an asynchronous PostgreSQL standby and verified file/backup mirror of Tencent.
**Architecture:** One writable primary, restricted SSH forwarding, independent standby PG volume, immutable checked runtime snapshots, manual failover.
**Tech Stack:** PostgreSQL 17, Docker Compose, OpenSSH, rsync, Python 3, systemd.

## 1. Baseline and secrets
- [x] Inspect both hosts; confirm PostgreSQL 17.12 and available resources.
- [x] Save protected primary configuration/backup and preserve old Aliyun volume.
- [x] Generate standby SSH key on Aliyun; publish only its public key.
- [x] Create Tencent restricted sender/forwarding account; install verified host key on standby.

## 2. Continuous database copy
Files: deploy/standby/compose.yaml, deploy/standby/standby.conf, deploy/standby/haidou-replication-tunnel.service.
- [x] Add primary loopback 127.0.0.1:15432 proxy and limit retained replication WAL to 1GB.
- [x] Create replication role and physical slot without printing passwords.
- [x] Start SSH tunnel and pg_basebackup into a new standby volume; validate manifest with pg_verifybackup.
- [x] Start read-only standby on localhost 15433. Verify primary streaming/async status.

## 3. Runtime and backup copy
Files: deploy/standby/publish.py, pull.py, status.py and systemd units.
- [x] Publish versioned runtime snapshots containing exact images, configuration and assets; credentials remain protected.
- [x] Pull through read-only restricted rsync, verify hashes before switching current snapshot, retain prior snapshot.
- [x] Mirror source daily backup archives and verify checksum.
- [x] Enable timers and save sync status; record failure without overwriting last good data.

## 4. Failure and data verification
- [x] Insert/check/delete isolated sentinel; verify recovery rejects writes.
- [x] Stop tunnel, verify primary write succeeds, restart and confirm catch-up.
- [x] Compare current business table counts and check file checksums.
- [x] Check no database public ports, all relevant units enabled and original Aliyun application disabled.
- [x] Write runbook, verification results, and commit/push only nonsecret configuration.
