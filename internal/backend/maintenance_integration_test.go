package backend

import (
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestMigrationTimeoutDoesNotLeakToRequestConnection(t *testing.T) {
	s, ctx := passwordIntegrationStore(t)
	cfg := s.Pool.Config()
	cfg.MaxConns = 1
	cfg.ConnConfig.RuntimeParams["statement_timeout"] = "10000"
	cfg.ConnConfig.RuntimeParams["lock_timeout"] = "1000"
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	if err = (&Store{Pool: pool}).Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	var statement, lock string
	if err = pool.QueryRow(ctx, "SELECT current_setting('statement_timeout'),current_setting('lock_timeout')").Scan(&statement, &lock); err != nil {
		t.Fatal(err)
	}
	if statement != "10s" || lock != "1s" {
		t.Fatalf("migration left request connection limits changed: statement=%s lock=%s", statement, lock)
	}
}

func TestParticipantMaintenanceMigration(t *testing.T) {
	s, ctx := passwordIntegrationStore(t)
	var options string
	if err := s.Pool.QueryRow(ctx, `SELECT array_to_string(reloptions,',') FROM pg_class WHERE oid='match_participants'::regclass`).Scan(&options); err != nil {
		t.Fatal(err)
	}
	for _, option := range []string{"autovacuum_vacuum_threshold=1000", "autovacuum_vacuum_scale_factor=0.01", "autovacuum_vacuum_insert_threshold=1000", "autovacuum_vacuum_insert_scale_factor=0.01", "autovacuum_analyze_threshold=500", "autovacuum_analyze_scale_factor=0.02"} {
		if !strings.Contains(options, option) {
			t.Fatalf("missing maintenance setting %s", option)
		}
	}
}
