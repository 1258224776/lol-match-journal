// Package backend implements the account-scoped v2 API for on-demand sync.
package backend

import (
	"context"
	"encoding/json"
	"errors"
	"time"
)

var (
	ErrNotFound     = errors.New("not found")
	ErrConflict     = errors.New("conflict")
	ErrUnauthorized = errors.New("unauthorized")
	ErrExpired      = errors.New("expired or already used")
	ErrInvalid      = errors.New("invalid request")
)

type User struct {
	Nickname           string `json:"nickname"`
	AvatarVersion      string `json:"avatar_version"`
	ID                 string `json:"id"`
	Username           string `json:"username"`
	PasswordHash       string `json:"-"`
	AuthVersion        int64  `json:"-"`
	IsAdmin            bool   `json:"is_admin"`
	MustChangePassword bool   `json:"must_change_password"`
	OnboardingRequired bool   `json:"-"`
	EmailVerified      bool   `json:"email_verified"`
	SetupRequired      bool   `json:"setup_required"`
}
type Identity struct {
	PlatformID string `json:"platform_id"`
	PUUID      string `json:"puuid"`
	GameName   string `json:"game_name,omitempty"`
	TagLine    string `json:"tag_line,omitempty"`
}
type Account struct {
	ID     string `json:"id"`
	UserID string `json:"-"`
	Identity
	BindingMethod string    `json:"binding_method"`
	ConfirmedAt   time.Time `json:"confirmed_at"`
}
type MatchFilter struct {
	ChampionID        int
	UserID, AccountID string
	QueueID           int
	Patch, Cursor     string
	Limit             int
}
type MatchPage struct {
	Items []json.RawMessage `json:"items"`
	Next  string            `json:"next_cursor,omitempty"`
}
type DiffItem struct {
	RawGameID string `json:"raw_game_id"`
	Reason    string `json:"reason"`
}
type IngestResult struct {
	GameID    string `json:"game_id"`
	Added     int    `json:"participants_added"`
	Duplicate bool   `json:"duplicate"`
}

// Store methods enforce account ownership in SQL, including reads and ingest.
type Repository interface {
	CreateUser(context.Context, string, string) (User, error)
	UserByName(context.Context, string) (User, error)
	UserByID(context.Context, string) (User, error)
	ChangePassword(context.Context, string, string, string) error
	ListAccounts(context.Context, string) ([]Account, error)
	FindAccount(context.Context, string, Identity) (Account, error)
	GameAccountBound(context.Context, Identity) (bool, error)
	Account(context.Context, string, string) (Account, error)
	BindAccount(context.Context, string, Identity) (Account, error)
	Diff(context.Context, string, string, int, []string) ([]DiffItem, error)
	Ingest(context.Context, string, string, MatchUpload) (IngestResult, error)
	ListMatches(context.Context, MatchFilter) (MatchPage, error)
	MatchDetail(context.Context, string, string) (json.RawMessage, error)
	Profile(context.Context, MatchFilter) (json.RawMessage, error)
	Patches(context.Context, string, string, int) ([]string, error)
}

type BrowserSession struct {
	UserID      string `json:"user_id"`
	CSRF        string `json:"csrf"`
	AuthVersion int64  `json:"-"`
	Username    string `json:"-"`
}
type SyncJob struct {
	ID                     string    `json:"id"`
	UserID                 string    `json:"-"`
	AuthVersion            int64     `json:"-"`
	ExpectedAccountID      string    `json:"expected_account_id,omitempty"`
	AccountID              string    `json:"account_id,omitempty"`
	QueueID                int       `json:"queue_id"`
	Identity               *Identity `json:"identity,omitempty"`
	ExpectedIdentity       *Identity `json:"expected_identity,omitempty"`
	BindingStatus          string    `json:"binding_status,omitempty"`
	AccountMismatch        bool      `json:"account_mismatch,omitempty"`
	AccountChangeConfirmed bool      `json:"account_change_confirmed,omitempty"`
	State                  string    `json:"state"`
	Version                int       `json:"version"`
	Uploaded               int       `json:"uploaded"`
	Scanned                int       `json:"scanned"`
	Pages                  int       `json:"pages"`
	Skipped                int       `json:"skipped"`
	StopReason             string    `json:"stop_reason,omitempty"`
	Message                string    `json:"message,omitempty"`
	ExpiresAt              time.Time `json:"expires_at"`
}
type Ticket struct {
	SyncID    string `json:"sync_id"`
	Ticket    string `json:"ticket"`
	ExpiresIn int    `json:"expires_in"`
}

// SessionStore must use atomic Redis operations for one-time redemption and CAS.
type SessionStore interface {
	CreateInvite(context.Context) (string, error)
	ConsumeInvite(context.Context, string) error
	NewBrowserSession(context.Context, string, int64) (string, BrowserSession, error)
	BrowserSession(context.Context, string) (BrowserSession, error)
	DeleteBrowserSession(context.Context, string) error
	CreateTicket(context.Context, string, string, int, int64) (Ticket, error)
	ClaimTicket(context.Context, string) (string, SyncJob, error)
	SyncSession(context.Context, string) (SyncJob, error)
	SyncReceipt(context.Context, string) (SyncJob, error)
	Job(context.Context, string, string) (SyncJob, error)
	UpdateJob(context.Context, SyncJob, int) error
	Allow(context.Context, string, int, time.Duration) (bool, error)
}
