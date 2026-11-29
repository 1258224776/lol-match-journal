package backend

import (
	"context"
	"errors"
	"strings"
	"testing"
)

func TestSessionRejectsUntrustedReleaseMetadataBeforePersistence(t *testing.T) {
	for _, tc := range []struct{ client, required, state, message string }{
		{"secret-token", "0.10.3", "started", ""},
		{"0.10.3", "secret-token", "started", ""},
		{"0.10.3", "", "started", ""},
		{"", "0.10.3", "started", ""},
		{"", "0.10.3", "failed", "invalid_data"},
		{"00.10.3", "0.10.3", "started", ""},
		{"0.10.3-test", "0.10.3", "started", ""},
	} {
		job := SyncJob{ID: strings.Repeat("j", 43), UserID: "user", State: tc.state, Message: tc.message, ClientVersion: tc.client, RequiredVersion: tc.required}
		if err := (&redisSessions{}).UpdateJob(context.Background(), job, 1); !errors.Is(err, ErrInvalid) {
			t.Fatal("untrusted release metadata reached Redis", err)
		}
	}
}

func TestRedisSyncClaimReleaseMetadataIsImmutable(t *testing.T) {
	s, _, ctx := integrationSessions(t)
	ticket, err := s.CreateTicket(ctx, "version-user", "", 2400, 1)
	if err != nil {
		t.Fatal(err)
	}
	token, job, err := s.ClaimTicket(ctx, ticket.Ticket)
	if err != nil {
		t.Fatal(err)
	}
	job.ClientVersion, job.RequiredVersion = MinimumSyncerVersion, MinimumSyncerVersion
	if err := s.UpdateJob(ctx, job, job.Version); err != nil {
		t.Fatal("initial release handshake failed", err)
	}
	job, err = s.SyncSession(ctx, token)
	if err != nil || job.ClientVersion != MinimumSyncerVersion || job.RequiredVersion != MinimumSyncerVersion || job.State != "started" {
		t.Fatal("release handshake was not persisted", err)
	}
	if err := s.UpdateJob(ctx, job, job.Version); !errors.Is(err, ErrInvalid) {
		t.Fatal("second started-to-started handshake allowed", err)
	}
	for _, change := range []func(*SyncJob){
		func(j *SyncJob) { j.ClientVersion = "99.0.0" },
		func(j *SyncJob) { j.RequiredVersion = "0.0.1" },
		func(j *SyncJob) { j.ClientVersion, j.RequiredVersion = "", "" },
	} {
		changed := job
		changed.State, changed.Message = "failed", "syncer_update_required"
		change(&changed)
		if err := s.UpdateJob(ctx, changed, job.Version); !errors.Is(err, ErrInvalid) {
			t.Fatal("claimed release metadata was mutable", err)
		}
	}
	job.State, job.Message = "failed", "syncer_update_required"
	if err := s.UpdateJob(ctx, job, job.Version); err != nil {
		t.Fatal("supported client could not request update stop", err)
	}
	if _, err := s.SyncSession(ctx, token); !errors.Is(err, ErrExpired) {
		t.Fatal("failed release gate left active sync bearer", err)
	}
	receipt, err := s.SyncReceipt(ctx, token)
	if err != nil || receipt.State != "failed" || receipt.ClientVersion != MinimumSyncerVersion || receipt.RequiredVersion != MinimumSyncerVersion {
		t.Fatal("terminal release receipt was unavailable", err)
	}
	if _, _, err := s.ClaimTicket(ctx, ticket.Ticket); !errors.Is(err, ErrExpired) {
		t.Fatal("release handshake made launch ticket reusable", err)
	}
}

func TestRedisUnversionedClientCanOnlyPersistUpgradeFailure(t *testing.T) {
	s, _, ctx := integrationSessions(t)
	ticket, err := s.CreateTicket(ctx, "legacy-version-user", "", 2400, 1)
	if err != nil {
		t.Fatal(err)
	}
	token, job, err := s.ClaimTicket(ctx, ticket.Ticket)
	if err != nil {
		t.Fatal(err)
	}
	job.RequiredVersion = MinimumSyncerVersion
	job.State, job.Message = "failed", "syncer_update_required"
	job.FailureDetail = &SyncFailureDetail{Stage: "claim_ticket"}
	if err := s.UpdateJob(ctx, job, job.Version); err != nil {
		t.Fatal("legacy release rejection failed", err)
	}
	if _, err := s.SyncSession(ctx, token); !errors.Is(err, ErrExpired) {
		t.Fatal("legacy release retained active sync access", err)
	}
	receipt, err := s.Job(ctx, job.UserID, job.ID)
	if err != nil || receipt.Message != "syncer_update_required" || receipt.ClientVersion != "" || receipt.RequiredVersion != MinimumSyncerVersion {
		t.Fatal("legacy release receipt was not safe and observable", err)
	}
}
