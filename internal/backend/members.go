package backend

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"image/png"
	"strings"
	"unicode"
	"unicode/utf8"
)

const MaxAvatarBytes = 128 * 1024

func normalizeNickname(value string) (string, error) {
	// Reject controls before trimming so pasted line breaks cannot disappear silently.
	for _, r := range value {
		if unicode.IsControl(r) || unicode.Is(unicode.Cf, r) {
			return "", fmt.Errorf("%w: nickname contains control characters", ErrInvalid)
		}
	}
	value = strings.TrimSpace(value)
	if !utf8.ValidString(value) || utf8.RuneCountInString(value) < 2 || utf8.RuneCountInString(value) > 24 {
		return "", fmt.Errorf("%w: nickname must contain 2..24 characters", ErrInvalid)
	}
	return value, nil
}
func normalizeAvatar(raw []byte) ([]byte, error) {
	if len(raw) == 0 || len(raw) > MaxAvatarBytes {
		return nil, fmt.Errorf("%w: avatar must be a PNG up to 128 KiB", ErrInvalid)
	}
	cfg, e := png.DecodeConfig(bytes.NewReader(raw))
	if e != nil || cfg.Width < 16 || cfg.Height < 16 || cfg.Width > 256 || cfg.Height > 256 || cfg.Width != cfg.Height {
		return nil, fmt.Errorf("%w: avatar must be a square PNG of 16..256 pixels", ErrInvalid)
	}
	img, e := png.Decode(bytes.NewReader(raw))
	if e != nil {
		return nil, fmt.Errorf("%w: invalid PNG", ErrInvalid)
	}
	var out bytes.Buffer
	if e = png.Encode(&out, img); e != nil {
		return nil, e
	}
	if out.Len() > MaxAvatarBytes {
		return nil, fmt.Errorf("%w: encoded avatar exceeds 128 KiB", ErrInvalid)
	}
	return out.Bytes(), nil
}

func (s *Store) UpdateMember(ctx context.Context, id, nickname string, avatar *[]byte) (User, error) {
	name, e := normalizeNickname(nickname)
	if e != nil {
		return User{}, e
	}
	var raw []byte
	version := ""
	if avatar != nil && len(*avatar) > 0 {
		raw, e = normalizeAvatar(*avatar)
		if e != nil {
			return User{}, e
		}
		sum := sha256.Sum256(raw)
		version = hex.EncodeToString(sum[:])
	}
	result, e := s.Pool.Exec(ctx, `UPDATE users SET nickname=$2,avatar_png=CASE WHEN $3 THEN $4::bytea ELSE avatar_png END,avatar_version=CASE WHEN $3 THEN $5 ELSE avatar_version END WHERE id=$1`, id, name, avatar != nil, raw, version)
	if e != nil {
		return User{}, e
	}
	if result.RowsAffected() != 1 {
		return User{}, ErrNotFound
	}
	s.accel.InvalidateUser(ctx, id)
	return s.UserByID(ctx, id)
}
func (s *Store) MemberAvatar(ctx context.Context, id string) ([]byte, error) {
	var raw []byte
	e := s.Pool.QueryRow(ctx, `SELECT avatar_png FROM users WHERE id=$1 AND avatar_png IS NOT NULL`, id).Scan(&raw)
	return raw, dbError(e)
}
func (s *Store) RevokeMemberSessions(ctx context.Context, id string, version int64) error {
	result, e := s.Pool.Exec(ctx, `UPDATE users SET auth_version=auth_version+1 WHERE id=$1 AND auth_version=$2`, id, version)
	if e != nil {
		return e
	}
	if result.RowsAffected() != 1 {
		return ErrConflict
	}
	s.accel.InvalidateUser(ctx, id)
	return nil
}
