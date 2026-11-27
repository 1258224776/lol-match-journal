package backend

import (
	"strings"
	"testing"
)

func TestPasswordsAreSaltedAndVerified(t *testing.T) {
	password := "correct horse battery staple"
	a, err := HashPassword(password)
	if err != nil {
		t.Fatal(err)
	}
	b, err := HashPassword(password)
	if err != nil {
		t.Fatal(err)
	}
	if a == b || strings.Contains(a, password) {
		t.Fatal("password hashes must be independently salted")
	}
	if !VerifyPassword(a, password) || VerifyPassword(a, "incorrect password") {
		t.Fatal("password verification failed")
	}
}

func TestPasswordInputAndHashParserBounds(t *testing.T) {
	for _, password := range []string{"short", strings.Repeat("a", 129)} {
		if _, err := HashPassword(password); err == nil {
			t.Fatal("accepted invalid password size")
		}
	}
	for _, hash := range []string{"", "pbkdf2-sha256$999999999$abc$def", "pbkdf2-sha256$600000$bad$bad", strings.Repeat("x", 1024), "argon2$600000$bad$bad"} {
		if VerifyPassword(hash, "correct horse battery staple") {
			t.Fatal("accepted invalid hash")
		}
	}
}
