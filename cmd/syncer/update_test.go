package main

import (
	"context"
	"errors"
	"net/http"
	"testing"

	"lol.local/arena/internal/backend"
	"lol.local/arena/internal/syncer"
	"lol.local/arena/internal/updater"
)

type updateCloud struct {
	claims, fails int
	err           error
	code, version string
}

func (c *updateCloud) ClaimVersion(_ context.Context, ticket, version string) (backend.SyncJob, error) {
	c.claims++
	c.version = version
	if ticket != "one-time-ticket" {
		panic("unexpected ticket")
	}
	return backend.SyncJob{ID: "job"}, c.err
}
func (c *updateCloud) Fail(_ context.Context, code string) error {
	c.fails++
	c.code = code
	return nil
}

func TestUpdateBeforeGameRead(t *testing.T) {
	for _, tc := range []struct {
		name                                                   string
		available, decline, downloadFail, beginFail, checkFail bool
		claimErr                                               error
		handled                                                bool
		downloads, begins, discards, fails                     int
	}{
		{name: "current", handled: false},
		{name: "optional check offline still uses server gate", checkFail: true, handled: false},
		{name: "expired ticket cannot install", available: true, claimErr: &syncer.APIError{Status: http.StatusGone}},
		{name: "upgrade rejected before token", available: true, claimErr: &syncer.APIError{Status: http.StatusUpgradeRequired}, handled: true, downloads: 1, begins: 1},
		{name: "compatible old version ends job before install", available: true, handled: true, downloads: 1, begins: 1, fails: 1},
		{name: "declined keeps installed version", available: true, decline: true, handled: true, fails: 1},
		{name: "corrupt download cannot launch", available: true, downloadFail: true, handled: true, downloads: 1, discards: 1, fails: 1},
		{name: "handoff failure removes only stage", available: true, beginFail: true, handled: true, downloads: 1, begins: 1, discards: 1, fails: 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			cloud := &updateCloud{err: tc.claimErr}
			downloads, begins, discards := 0, 0, 0
			flow := updateFlow{
				check: func(context.Context, string, string) (updater.Release, bool, error) {
					var e error
					if tc.checkFail {
						e = errors.New("offline")
					}
					return updater.Release{Version: "0.10.4", SHA256: "verified-digest"}, tc.available, e
				},
				confirm: func(string, string) bool {
					if cloud.claims != 1 {
						t.Fatal("must claim once before prompting")
					}
					return !tc.decline
				},
				stage: func() (string, error) { return "owned-stage", nil },
				download: func(_ context.Context, _ string, _ updater.Release, p string) error {
					downloads++
					if p != "owned-stage" {
						t.Fatal("wrong stage")
					}
					if tc.downloadFail {
						return errors.New("corrupt")
					}
					return nil
				},
				begin: func(p, h, site string) error {
					begins++
					if p != "owned-stage" || h != "verified-digest" || site != siteURL {
						t.Fatal("wrong handoff")
					}
					if tc.beginFail {
						return errors.New("handoff")
					}
					return nil
				},
				discard: func(p string) error {
					discards++
					if p != "owned-stage" {
						t.Fatal("wrong cleanup")
					}
					return nil
				},
				message: func(string, string) {},
			}
			_, handled, err := prepareSync(context.Background(), "one-time-ticket", cloud, flow)
			if handled != tc.handled || downloads != tc.downloads || begins != tc.begins || discards != tc.discards || cloud.fails != tc.fails || cloud.claims != 1 || cloud.version != version {
				t.Fatalf("handled=%v downloads=%d begins=%d discards=%d cloud=%+v err=%v", handled, downloads, begins, discards, cloud, err)
			}
			if tc.fails > 0 && cloud.code != "syncer_update_required" {
				t.Fatal("browser must get update receipt")
			}
			wantErr := tc.downloadFail || tc.beginFail || (tc.claimErr != nil && !handled)
			if (err != nil) != wantErr {
				t.Fatalf("unexpected error: %v", err)
			}
		})
	}
}
