package backend

import (
	"context"
	"crypto/subtle"
	"errors"
	"net/mail"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type emailRepository interface {
	AccountEmail(context.Context, string) (string, error)
	RecoveryUser(context.Context, string, string) (User, error)
	SaveEmailChallenge(context.Context, EmailChallenge) error
	ConsumeEmailChallenge(context.Context, string, string, string, string, string) error
}
type EmailChallenge struct {
	ID, UserID, Purpose, Email, Hash string
	AuthVersion                      int64
}

func normalizeEmail(value string) (string, error) {
	value = strings.ToLower(strings.TrimSpace(value))
	if len(value) > 254 || strings.ContainsAny(value, "\r\n") {
		return "", ErrInvalid
	}
	for _, c := range value {
		if c > 127 {
			return "", ErrInvalid
		}
	}
	a, e := mail.ParseAddress(value)
	if e != nil || a.Address != value || a.Name != "" || !strings.Contains(strings.SplitN(value, "@", 2)[1], ".") {
		return "", ErrInvalid
	}
	return value, nil
}
func (s *Store) AccountEmail(ctx context.Context, id string) (string, error) {
	var email string
	e := s.Pool.QueryRow(ctx, `SELECT email FROM account_emails WHERE user_id=$1`, id).Scan(&email)
	if errors.Is(e, pgx.ErrNoRows) {
		return "", nil
	}
	return email, e
}
func (s *Store) RecoveryUser(ctx context.Context, name, email string) (User, error) {
	var u User
	e := s.Pool.QueryRow(ctx, `SELECT u.id,u.username,u.auth_version FROM users u JOIN account_emails e ON e.user_id=u.id WHERE lower(u.username)=$1 AND e.email=$2`, strings.ToLower(strings.TrimSpace(name)), email).Scan(&u.ID, &u.Username, &u.AuthVersion)
	return u, dbError(e)
}
func (s *Store) SaveEmailChallenge(ctx context.Context, c EmailChallenge) error {
	if c.ID == "" || len(c.Hash) != 64 || (c.Purpose != "bind" && c.Purpose != "reset") {
		return ErrInvalid
	}
	tx, e := s.Pool.Begin(ctx)
	if e != nil {
		return e
	}
	defer tx.Rollback(ctx)
	var version int64
	if e = tx.QueryRow(ctx, `SELECT auth_version FROM users WHERE id=$1 FOR UPDATE`, c.UserID).Scan(&version); e != nil {
		return dbError(e)
	}
	if version != c.AuthVersion {
		return ErrExpired
	}
	if c.Purpose == "reset" {
		var email string
		if e = tx.QueryRow(ctx, `SELECT email FROM account_emails WHERE user_id=$1`, c.UserID).Scan(&email); e != nil {
			return dbError(e)
		}
		if email != c.Email {
			return ErrExpired
		}
	}
	_, e = tx.Exec(ctx, `INSERT INTO email_challenges(id,user_id,purpose,email,code_hash,auth_version) VALUES($1,$2,$3,$4,$5,$6)
 ON CONFLICT(user_id,purpose) DO UPDATE SET id=excluded.id,email=excluded.email,code_hash=excluded.code_hash,auth_version=excluded.auth_version,attempts=0,expires_at=now()+interval '10 minutes'`, c.ID, c.UserID, c.Purpose, c.Email, c.Hash, c.AuthVersion)
	if e != nil {
		return dbError(e)
	}
	return tx.Commit(ctx)
}

// Lock the user before the challenge, matching normal password changes and issuance.
// Incorrect guesses commit their counter; five guesses exhaust the challenge.
func (s *Store) ConsumeEmailChallenge(ctx context.Context, id, purpose, identity, hash, newHash string) error {
	if (purpose != "bind" && purpose != "reset") || len(hash) != 64 || (purpose == "reset" && (newHash == "" || len(newHash) > 1024)) {
		return ErrInvalid
	}
	tx, e := s.Pool.Begin(ctx)
	if e != nil {
		return e
	}
	defer tx.Rollback(ctx)
	var uid string
	var version int64
	field := "id"
	if purpose == "reset" {
		field = "lower(username)"
		identity = strings.ToLower(strings.TrimSpace(identity))
	}
	e = tx.QueryRow(ctx, `SELECT id,auth_version FROM users WHERE `+field+`=$1 FOR UPDATE`, identity).Scan(&uid, &version)
	if errors.Is(e, pgx.ErrNoRows) {
		return ErrExpired
	}
	if e != nil {
		return e
	}
	var email, stored string
	var snapshot int64
	var attempts int
	var expiry time.Time
	e = tx.QueryRow(ctx, `SELECT email,code_hash,auth_version,attempts,expires_at FROM email_challenges WHERE id=$1 AND user_id=$2 AND purpose=$3 FOR UPDATE`, id, uid, purpose).Scan(&email, &stored, &snapshot, &attempts, &expiry)
	if errors.Is(e, pgx.ErrNoRows) {
		return ErrExpired
	}
	if e != nil {
		return e
	}
	if snapshot != version || attempts >= 5 || !expiry.After(time.Now()) {
		return ErrExpired
	}
	if subtle.ConstantTimeCompare([]byte(hash), []byte(stored)) != 1 {
		if _, e = tx.Exec(ctx, `UPDATE email_challenges SET attempts=attempts+1 WHERE id=$1`, id); e != nil {
			return e
		}
		if e = tx.Commit(ctx); e != nil {
			return e
		}
		return ErrExpired
	}
	if purpose == "bind" {
		_, e = tx.Exec(ctx, `INSERT INTO account_emails(user_id,email) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,verified_at=now()`, uid, email)
	} else {
		var current string
		if e = tx.QueryRow(ctx, `SELECT email FROM account_emails WHERE user_id=$1`, uid).Scan(&current); e != nil {
			return dbError(e)
		}
		if current != email {
			return ErrExpired
		}
		_, e = tx.Exec(ctx, `UPDATE users SET password_hash=$2,auth_version=auth_version+1,must_change_password=false WHERE id=$1`, uid, newHash)
	}
	if e != nil {
		return dbError(e)
	}
	// Changing the bound address also revokes recovery codes sent to the old address.
	if _, e = tx.Exec(ctx, `DELETE FROM email_challenges WHERE user_id=$1`, uid); e != nil {
		return e
	}
	return tx.Commit(ctx)
}
