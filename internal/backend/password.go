package backend

import (
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"strings"
	"unicode/utf8"
)

const passwordIterations = 600000
const maxPasswordBytes = 128
const newPasswordLengthError = "new password must be at least 6 characters and at most 128 bytes"

func validNewPassword(password string) bool {
	return len(password) <= maxPasswordBytes && utf8.RuneCountInString(password) >= 6
}

func HashPassword(password string) (string, error) {
	if !validNewPassword(password) {
		return "", ErrInvalid
	}
	return hashPassword(password)
}

// Provisioning also hashes short-lived initial credentials through this function.
func hashPassword(password string) (string, error) {
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	key, err := pbkdf2.Key(sha256.New, password, salt, passwordIterations, 32)
	if err != nil {
		return "", err
	}
	return "pbkdf2-sha256$600000$" + base64.RawStdEncoding.EncodeToString(salt) + "$" + base64.RawStdEncoding.EncodeToString(key), nil
}

func VerifyPassword(hash, password string) bool {
	// The previous policy counted bytes, so existing multibyte passwords can
	// contain fewer than six characters while still meeting its 12-byte minimum.
	if len(password) < 12 && !validNewPassword(password) {
		return false
	}
	return verifyPassword(hash, password)
}
func verifyUserPassword(user User, password string) bool {
	if user.MustChangePassword && (user.IsAdmin || password == user.Username) {
		return verifyPassword(user.PasswordHash, password)
	}
	return VerifyPassword(user.PasswordHash, password)
}
func verifyPassword(hash, password string) bool {
	if len(password) < 3 || len(password) > maxPasswordBytes || len(hash) > 160 {
		return false
	}
	fields := strings.Split(hash, "$")
	if len(fields) != 4 || fields[0] != "pbkdf2-sha256" || fields[1] != "600000" {
		return false
	}
	salt, err := base64.RawStdEncoding.DecodeString(fields[2])
	if err != nil || len(salt) != 16 {
		return false
	}
	expected, err := base64.RawStdEncoding.DecodeString(fields[3])
	if err != nil || len(expected) != 32 {
		return false
	}
	actual, err := pbkdf2.Key(sha256.New, password, salt, passwordIterations, 32)
	return err == nil && subtle.ConstantTimeCompare(actual, expected) == 1
}
