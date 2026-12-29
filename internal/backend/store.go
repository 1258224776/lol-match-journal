package backend

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"errors"
	"fmt"
	"regexp"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	legacy "lol.local/arena/internal/store"
)

//go:embed migrations/*.sql
var migrations embed.FS

type Store struct {
	Pool         *pgxpool.Pool
	rankCache    *rankingCache
	accel        *RedisAccel
	feedbackWake chan struct{}
}

func (s *Store) SetRedisAccel(a *RedisAccel) {
	s.accel = a
	if s.rankCache != nil {
		s.rankCache.accel = a
	}
}

var _ Repository = (*Store)(nil)

func (s *Store) Migrate(ctx context.Context) error {
	if err := (&legacy.Store{Pool: s.Pool}).Migrate(ctx); err != nil {
		return err
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	// Building an index on retained history can exceed the normal API query
	// deadline. This bound exists only inside this migration transaction; pooled
	// request connections recover their original timeout on commit or rollback.
	if _, err = tx.Exec(ctx, "SET LOCAL statement_timeout='5min'; SET LOCAL lock_timeout='5s'"); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(782346129)"); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, `CREATE TABLE IF NOT EXISTS backend_migrations(version text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())`); err != nil {
		return err
	}
	entries, err := migrations.ReadDir("migrations")
	if err != nil {
		return err
	}
	for _, entry := range entries {
		body, e := migrations.ReadFile("migrations/" + entry.Name())
		if e != nil {
			return e
		}
		hash := sha256.Sum256(body)
		checksum := hex.EncodeToString(hash[:])
		var recorded string
		e = tx.QueryRow(ctx, "SELECT checksum FROM backend_migrations WHERE version=$1", entry.Name()).Scan(&recorded)
		if e == nil {
			if recorded != checksum {
				return fmt.Errorf("migration checksum mismatch: %s", entry.Name())
			}
			continue
		}
		if !errors.Is(e, pgx.ErrNoRows) {
			return e
		}
		if _, e = tx.Exec(ctx, string(body)); e != nil {
			return fmt.Errorf("migration %s: %w", entry.Name(), e)
		}
		if _, e = tx.Exec(ctx, "INSERT INTO backend_migrations(version,checksum) VALUES($1,$2)", entry.Name(), checksum); e != nil {
			return e
		}
	}
	var activeCompact bool
	if err = tx.QueryRow(ctx, `SELECT relkind='v' FROM pg_class WHERE oid='public.match_participants'::regclass`).Scan(&activeCompact); err != nil {
		return err
	}
	if activeCompact != compactStorage {
		return errors.New("database and compact storage mode disagree")
	}
	return tx.Commit(ctx)
}
func dbError(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" {
		return ErrConflict
	}
	return err
}
func newID() (string, error) {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		return "", err
	}
	return hex.EncodeToString(b[:]), nil
}

var usernamePattern = regexp.MustCompile(`^[a-zA-Z0-9_][a-zA-Z0-9_.-]{2,31}$`)

func (s *Store) CreateUser(ctx context.Context, name, hash string) (User, error) {
	name = strings.TrimSpace(name)
	if !usernamePattern.MatchString(name) || hash == "" || len(hash) > 1024 {
		return User{}, ErrInvalid
	}
	id, err := newID()
	if err != nil {
		return User{}, err
	}
	_, err = s.Pool.Exec(ctx, "INSERT INTO users(id,username,password_hash) VALUES($1,$2,$3)", id, name, hash)
	if err != nil {
		return User{}, dbError(err)
	}
	return s.UserByID(ctx, id)
}
func (s *Store) UserByName(ctx context.Context, name string) (User, error) {
	return scanUser(s.Pool.QueryRow(ctx, userSelect+`WHERE lower(u.username)=$1`, strings.ToLower(strings.TrimSpace(name))))
}
func (s *Store) UserByID(ctx context.Context, id string) (User, error) {
	return scanUser(s.Pool.QueryRow(ctx, userSelect+`WHERE u.id=$1`, id))
}

// ChangePassword commits the new hash and revokes every previous authentication
// snapshot in the same database update. A concurrent password change cannot win
// with a hash that was verified before the first change committed.
func (s *Store) ChangePassword(ctx context.Context, id, expectedHash, newHash string) error {
	if id == "" || expectedHash == "" || newHash == "" || len(expectedHash) > 1024 || len(newHash) > 1024 || expectedHash == newHash {
		return ErrInvalid
	}
	result, err := s.Pool.Exec(ctx, "UPDATE users SET password_hash=$3,auth_version=auth_version+1,must_change_password=false WHERE id=$1 AND password_hash=$2", id, expectedHash, newHash)
	if err != nil {
		return dbError(err)
	}
	if result.RowsAffected() != 1 {
		return ErrConflict
	}
	s.accel.InvalidateUser(ctx, id)
	return nil
}

const accountColumns = "id,user_id,platform_id,puuid,game_name,tag_line,binding_method,confirmed_at"

func scanAccount(row pgx.Row) (Account, error) {
	var a Account
	err := row.Scan(&a.ID, &a.UserID, &a.PlatformID, &a.PUUID, &a.GameName, &a.TagLine, &a.BindingMethod, &a.ConfirmedAt)
	return a, dbError(err)
}
func (s *Store) Account(ctx context.Context, user, id string) (Account, error) {
	load := func(ctx context.Context, u, a string) (Account, error) {
		return scanAccount(s.Pool.QueryRow(ctx, "SELECT "+accountColumns+" FROM user_game_accounts WHERE user_id=$1 AND id=$2", u, a))
	}
	if s.accel != nil {
		return s.accel.GetAccount(ctx, user, id, load)
	}
	return load(ctx, user, id)
}
func (s *Store) FindAccount(ctx context.Context, user string, i Identity) (Account, error) {
	return scanAccount(s.Pool.QueryRow(ctx, "SELECT "+accountColumns+" FROM user_game_accounts WHERE user_id=$1 AND platform_id=$2 AND puuid=$3", user, i.PlatformID, i.PUUID))
}

// GameAccountBound reports occupancy without revealing another website user's identity.
func (s *Store) GameAccountBound(ctx context.Context, i Identity) (bool, error) {
	var bound bool
	err := s.Pool.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM user_game_accounts WHERE platform_id=$1 AND puuid=$2)", i.PlatformID, i.PUUID).Scan(&bound)
	return bound, err
}
func (s *Store) ListAccounts(ctx context.Context, user string) ([]Account, error) {
	result := []Account{}
	rows, err := s.Pool.Query(ctx, "SELECT "+accountColumns+" FROM user_game_accounts WHERE user_id=$1 ORDER BY confirmed_at,id", user)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		a, e := scanAccount(rows)
		if e != nil {
			return nil, e
		}
		result = append(result, a)
	}
	return result, rows.Err()
}
func (s *Store) BindAccount(ctx context.Context, user string, i Identity) (Account, error) {
	if !platformPattern.MatchString(i.PlatformID) || !identityPattern.MatchString(i.PUUID) || len(i.GameName) > 128 || len(i.TagLine) > 64 {
		return Account{}, ErrInvalid
	}
	id, err := newID()
	if err != nil {
		return Account{}, err
	}
	// Updating labels is allowed only for the existing owner. A conflicting owner
	// produces no RETURNING row, with no change to either owner's binding.
	row := s.Pool.QueryRow(ctx, `INSERT INTO user_game_accounts(id,user_id,platform_id,puuid,game_name,tag_line) VALUES($1,$2,$3,$4,$5,$6)
 ON CONFLICT(platform_id,puuid) DO UPDATE SET game_name=EXCLUDED.game_name,tag_line=EXCLUDED.tag_line
 WHERE user_game_accounts.user_id=EXCLUDED.user_id RETURNING `+accountColumns, id, user, i.PlatformID, i.PUUID, i.GameName, i.TagLine)
	a, err := scanAccount(row)
	if errors.Is(err, ErrNotFound) {
		return Account{}, ErrConflict
	}
	if err == nil {
		s.accel.InvalidateAccount(ctx, user, a.ID)
		_ = s.refreshRollupsForAccount(ctx, a.PlatformID, a.PUUID)
	}
	return a, err
}
