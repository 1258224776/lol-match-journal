package backend

import (
	"context"
	"crypto/subtle"
	"errors"
	"github.com/jackc/pgx/v5"
	"time"
)

type VerificationRequest struct {
	ID, Purpose, Email, UserID, Hash string
	AuthVersion                      int64
}
type registrationRepository interface {
	RegistrationEnabled(context.Context) (bool, error)
	SetRegistrationEnabled(context.Context, bool) error
	AccountEmail(context.Context, string) (string, error)
	SaveVerification(context.Context, VerificationRequest) error
	CompleteVerification(context.Context, VerificationRequest, string, string) (User, error)
}

func (s *Store) RegistrationEnabled(ctx context.Context) (bool, error) {
	var enabled bool
	err := s.Pool.QueryRow(ctx, `SELECT enabled FROM site_registration WHERE singleton`).Scan(&enabled)
	return enabled, err
}
func (s *Store) SetRegistrationEnabled(ctx context.Context, enabled bool) error {
	_, err := s.Pool.Exec(ctx, `UPDATE site_registration SET enabled=$1,updated_at=now() WHERE singleton`, enabled)
	return err
}
func (s *Store) AccountEmail(ctx context.Context, uid string) (string, error) {
	var email string
	err := s.Pool.QueryRow(ctx, `SELECT email FROM account_emails WHERE user_id=$1`, uid).Scan(&email)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	return email, err
}
func (s *Store) SaveVerification(ctx context.Context, c VerificationRequest) error {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if c.Purpose == "register" {
		var enabled bool
		if err = tx.QueryRow(ctx, `SELECT enabled FROM site_registration WHERE singleton FOR SHARE`).Scan(&enabled); err != nil {
			return err
		}
		if !enabled {
			return ErrUnauthorized
		}
	}
	if c.Purpose == "bind" {
		var v int64
		err = tx.QueryRow(ctx, `SELECT auth_version FROM users WHERE id=$1 FOR UPDATE`, c.UserID).Scan(&v)
		if err != nil {
			return dbError(err)
		}
		if v != c.AuthVersion {
			return ErrExpired
		}
	}
	var occupied bool
	if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM account_emails WHERE email=$1)`, c.Email).Scan(&occupied); err != nil {
		return err
	}
	if occupied {
		return ErrConflict
	}
	if _, err = tx.Exec(ctx, `DELETE FROM verification_requests WHERE id IN (SELECT id FROM verification_requests WHERE expires_at<now() ORDER BY expires_at LIMIT 100)`); err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `INSERT INTO verification_requests(id,purpose,email,user_id,auth_version,code_hash) VALUES($1,$2,$3,NULLIF($4,''),$5,$6) ON CONFLICT(purpose,email) DO UPDATE SET id=excluded.id,user_id=excluded.user_id,auth_version=excluded.auth_version,code_hash=excluded.code_hash,attempts=0,expires_at=now()+interval '10 minutes'`, c.ID, c.Purpose, c.Email, c.UserID, c.AuthVersion, c.Hash)
	if err != nil {
		return dbError(err)
	}
	return tx.Commit(ctx)
}
func (s *Store) CompleteVerification(ctx context.Context, c VerificationRequest, name, hash string) (User, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return User{}, err
	}
	defer tx.Rollback(ctx)
	if c.Purpose == "register" {
		var enabled bool
		if err = tx.QueryRow(ctx, `SELECT enabled FROM site_registration WHERE singleton FOR SHARE`).Scan(&enabled); err != nil {
			return User{}, err
		}
		if !enabled {
			return User{}, ErrUnauthorized
		}
	}
	if c.Purpose == "bind" {
		var v int64
		if err = tx.QueryRow(ctx, `SELECT auth_version FROM users WHERE id=$1 FOR UPDATE`, c.UserID).Scan(&v); err != nil {
			return User{}, dbError(err)
		}
		if v != c.AuthVersion {
			return User{}, ErrExpired
		}
	}
	var actual, uid string
	var version int64
	var attempts int
	var expiry time.Time
	err = tx.QueryRow(ctx, `SELECT code_hash,COALESCE(user_id,''),auth_version,attempts,expires_at FROM verification_requests WHERE id=$1 AND purpose=$2 AND email=$3 FOR UPDATE`, c.ID, c.Purpose, c.Email).Scan(&actual, &uid, &version, &attempts, &expiry)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrExpired
	}
	if err != nil {
		return User{}, err
	}
	if uid != c.UserID || version != c.AuthVersion || attempts >= 5 || !expiry.After(time.Now()) {
		return User{}, ErrExpired
	}
	if subtle.ConstantTimeCompare([]byte(c.Hash), []byte(actual)) != 1 {
		if _, err = tx.Exec(ctx, `UPDATE verification_requests SET attempts=attempts+1 WHERE id=$1`, c.ID); err != nil {
			return User{}, err
		}
		if err = tx.Commit(ctx); err != nil {
			return User{}, err
		}
		return User{}, ErrExpired
	}
	if c.Purpose == "register" {
		uid, err = newID()
		if err != nil {
			return User{}, err
		}
		if !httpUsernamePattern.MatchString(name) || hash == "" {
			return User{}, ErrInvalid
		}
		_, err = tx.Exec(ctx, `INSERT INTO users(id,username,password_hash,must_change_password) VALUES($1,$2,$3,false)`, uid, name, hash)
		if err != nil {
			return User{}, dbError(err)
		}
	}
	_, err = tx.Exec(ctx, `INSERT INTO account_emails(user_id,email) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,verified_at=now()`, uid, c.Email)
	if err != nil {
		return User{}, dbError(err)
	}
	if _, err = tx.Exec(ctx, `DELETE FROM email_challenges WHERE user_id=$1`, uid); err != nil {
		return User{}, err
	}
	if _, err = tx.Exec(ctx, `DELETE FROM verification_requests WHERE id=$1 OR (purpose='bind' AND user_id=$2)`, c.ID, uid); err != nil {
		return User{}, err
	}
	u, err := scanUser(tx.QueryRow(ctx, userSelect+`WHERE u.id=$1`, uid))
	if err != nil {
		return User{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return User{}, err
	}
	s.accel.InvalidateUser(ctx, uid)
	return u, nil
}
