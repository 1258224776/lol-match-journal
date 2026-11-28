# Tencent Singapore Migration Implementation Plan

> **For agentic workers:** Execute this tightly coupled infrastructure migration sequentially using verification-before-completion. Source data and credentials must stay private.

**Goal:** Migrate the existing Haidou deployment, accounts, game bindings, history and catalogs from Aliyun Shanghai to Tencent Singapore without losing user data.

**Architecture:** Preserve the deployed application version and PostgreSQL 17 data via a checked logical backup. Transfer runtime assets and secrets through authenticated encrypted channels. Keep the source recoverable, bring up and verify the destination before switching the local access endpoint. Domain and public HTTPS are separate from this host migration and must not be guessed.

**Tech Stack:** Ubuntu 24.04, Docker Compose, Go, PostgreSQL 17, Redis 7, Nginx, OpenSSH.

## 1. Inventory and access
- [x] Identify source instance i-uf6h5jnbgmpsdek6f384 in cn-shanghai.
- [x] Identify destination lhins-p14y03d7 in ap-singapore, 2 CPU / 4 GB / 60 GB, Ubuntu 24.04.
- [x] Establish authenticated destination command access and verify host identity.
- [x] Record source container images, service units, disk size, schema and per-table counts without exporting credentials to tool output.

## 2. Prepare the destination
- [x] Install Docker Engine and Compose, set timezone and bounded logs, configure swap if absent.
- [x] Install only required runtime files and service users; retain database internal networking.
- [x] Transfer application images and immutable assets over verified SSH with SHA-256 verification.

## 3. Database and settings
- [x] Take an initial PostgreSQL logical backup, validate its archive list and record SHA-256. Runtime archive also passed gzip validation; a final backup will follow write quiescence before cutover.
- [x] Transfer the database backup and protected deployment settings without printing their contents.
- [x] Initialize a destination database with the source roles/secrets and restore into a new volume.
- [x] Compare all public table counts and deterministic data fingerprints, including users, bindings, matches, inventories and feedback.

## 4. Verify and switch
- [x] Verify container health, authentication requirements, catalog assets, database isolation and backup restore.
- [x] Quiesce source writes and jobs for a final consistent transfer if needed; preserve source data.
- [x] Switch the local test tunnel to the verified destination; retain rollback instructions and the source backup.
- [x] Confirm UI and sync origin behavior at the existing localhost endpoint, which avoids changing the installed syncer before public HTTPS is ready.
- [x] Enable destination backup/catalog timers after validation; avoid two simultaneous background workers against separate copies.
- [x] Record completed migration, checksums, validation and any remaining public-access prerequisite.
