package syncer

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"lol.local/arena/internal/backend"
)

const resumeVersion = 2 // Full post-game details require rechecking the old middle range.

// Checkpoint contains only game-ID anchors and offsets. It never contains a
// player name, PUUID, credential, raw match, or server bearer token.
type Checkpoint struct {
	Version       int    `json:"version"`
	Scope         string `json:"scope"`
	HeadID        string `json:"head_id"`
	NextOffset    int    `json:"next_offset"`
	AnchorID      string `json:"anchor_id"`
	AnchorOffset  int    `json:"anchor_offset"`
	AnchorCount   int    `json:"anchor_count"`
	AnchorHash    string `json:"anchor_hash"`
	Complete      bool   `json:"complete"`
	LastDeepCheck int64  `json:"last_deep_check,omitempty"`
}

type ResumeStore struct{ path, scope string }

// NewResumeStore isolates checkpoints by website, website account binding,
// platform, player, queue and adapter version. The directory must be a private
// per-user local directory such as LocalAppData/HextechData/checkpoints.
func NewResumeStore(directory, site, accountID string, identity backend.Identity, queue int) (*ResumeStore, error) {
	u, err := url.Parse(site)
	if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") || u.User != nil || u.RawQuery != "" || u.Fragment != "" || (u.Path != "" && u.Path != "/") || accountID == "" || len(accountID) > 128 || identity.Validate() != nil || !backend.SupportedQueue(queue) || !filepath.IsAbs(directory) {
		return nil, errors.New("invalid checkpoint scope")
	}
	key, _ := json.Marshal([]any{resumeVersion, strings.TrimRight(site, "/"), accountID, identity.PlatformID, identity.PUUID, queue})
	digest := sha256.Sum256(key)
	scope := hex.EncodeToString(digest[:])
	return &ResumeStore{path: filepath.Join(directory, scope+".json"), scope: scope}, nil
}

// Load treats missing, outdated and corrupt checkpoints as an ordinary full
// scan. A checkpoint is an optimization, never evidence that source data exists.
func (s *ResumeStore) Load() (*Checkpoint, error) {
	var f *os.File
	var err error
	for attempt := 0; attempt < 3; attempt++ {
		f, err = os.Open(s.path)
		if err == nil || errors.Is(err, os.ErrNotExist) {
			break
		}
		time.Sleep(time.Duration(20<<attempt) * time.Millisecond)
	}
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, errors.New("cannot read history checkpoint")
	}
	defer f.Close()
	b, err := io.ReadAll(io.LimitReader(f, 4097))
	if err != nil {
		return nil, errors.New("cannot read history checkpoint")
	}
	var cp Checkpoint
	if len(b) > 4096 || json.Unmarshal(b, &cp) != nil || cp.Scope != s.scope || !validCheckpoint(cp) {
		return nil, nil
	}
	return &cp, nil
}

func (s *ResumeStore) Save(cp Checkpoint) error {
	cp.Version, cp.Scope = resumeVersion, s.scope
	if !validCheckpoint(cp) {
		return errors.New("invalid history checkpoint")
	}
	if os.MkdirAll(filepath.Dir(s.path), 0700) != nil {
		return errors.New("cannot create history checkpoint directory")
	}
	b, err := json.Marshal(cp)
	if err != nil {
		return errors.New("cannot encode history checkpoint")
	}
	f, err := os.CreateTemp(filepath.Dir(s.path), ".checkpoint-*")
	if err != nil {
		return errors.New("cannot write history checkpoint")
	}
	tmp := f.Name()
	defer os.Remove(tmp)
	_, writeErr := f.Write(b)
	syncErr := f.Sync()
	closeErr := f.Close()
	if writeErr != nil || syncErr != nil || closeErr != nil {
		return errors.New("cannot save history checkpoint")
	}
	// Antivirus scanners on Windows may transiently hold a share lock on the
	// freshly closed temp file or target checkpoint. Bounded backoff prevents
	// aborting a long sync over a brief AV scan window.
	var renameErr error
	for attempt := 0; attempt < 6; attempt++ {
		renameErr = os.Rename(tmp, s.path)
		if renameErr == nil {
			return nil
		}
		time.Sleep(time.Duration(25<<attempt) * time.Millisecond)
	}
	return errors.New("cannot replace history checkpoint")
}

func validCheckpoint(cp Checkpoint) bool {
	_, hashErr := hex.DecodeString(cp.AnchorHash)
	return cp.Version == resumeVersion && len(cp.Scope) == 64 && backend.ValidRawGameID(cp.HeadID) && backend.ValidRawGameID(cp.AnchorID) && cp.AnchorOffset >= 0 && cp.AnchorCount >= 1 && cp.AnchorCount <= 200 && cp.NextOffset == cp.AnchorOffset+cp.AnchorCount && cp.NextOffset <= 1_000_000_000 && len(cp.AnchorHash) == 64 && hashErr == nil
}

func anchorHash(games []backend.MatchUpload) string {
	var ids []string
	for _, game := range games {
		ids = append(ids, game.RawGameID)
	}
	digest := sha256.Sum256([]byte(strings.Join(ids, ",")))
	return hex.EncodeToString(digest[:])
}

func pageCheckpoint(head string, offset, count int, games []backend.MatchUpload) *Checkpoint {
	// RawCount can include gameId=0 placeholders omitted by the adapter. Without
	// their exact positions the head's drift cannot be proven, so do not anchor
	// such a page. A later page with explicit IDs can safely advance the checkpoint.
	if head == "" || count == 0 || len(games) != count {
		return nil
	}
	return &Checkpoint{Version: resumeVersion, HeadID: head, NextOffset: offset + count, AnchorID: games[0].RawGameID, AnchorOffset: offset, AnchorCount: count, AnchorHash: anchorHash(games)}
}
