package backend

import (
	"errors"
	"strings"
	"testing"
)

func TestRegistrationStoreIntegration(t *testing.T) {
	s, ctx := passwordIntegrationStore(t)
	if err := s.SetRegistrationEnabled(ctx, true); err != nil {
		t.Fatal(err)
	}
	id, _ := newID()
	c := VerificationRequest{ID: id, Purpose: "register", Email: "new_" + id + "@example.com", Hash: strings.Repeat("a", 64)}
	if err := s.SaveVerification(ctx, c); err != nil {
		t.Fatal(err)
	}
	wrong := c
	wrong.Hash = strings.Repeat("b", 64)
	for i := 0; i < 5; i++ {
		if _, err := s.CompleteVerification(ctx, wrong, "reg_"+id[:12], "hash"); !errors.Is(err, ErrExpired) {
			t.Fatalf("wrong code: %v", err)
		}
	}
	if _, err := s.CompleteVerification(ctx, c, "reg_"+id[:12], "hash"); !errors.Is(err, ErrExpired) {
		t.Fatal("guess limit")
	}
	c.ID, _ = newID()
	if err := s.SaveVerification(ctx, c); err != nil {
		t.Fatal(err)
	}
	s.Pool.Exec(ctx, `UPDATE verification_requests SET expires_at=now()-interval '1 second' WHERE id=$1`, c.ID)
	if _, err := s.CompleteVerification(ctx, c, "reg_"+id[:12], "hash"); !errors.Is(err, ErrExpired) {
		t.Fatal("expired code")
	}
	c.ID, _ = newID()
	if err := s.SaveVerification(ctx, c); err != nil {
		t.Fatal(err)
	}
	if err := s.SetRegistrationEnabled(ctx, false); err != nil {
		t.Fatal(err)
	}
	if _, err := s.CompleteVerification(ctx, c, "reg_"+id[:12], "hash"); !errors.Is(err, ErrUnauthorized) {
		t.Fatal("switch did not block completion")
	}
	s.SetRegistrationEnabled(ctx, true)
	u, err := s.CompleteVerification(ctx, c, "reg_"+id[:12], "hash")
	if err != nil {
		t.Fatal(err)
	}
	if !u.EmailVerified || u.SetupRequired || u.MustChangePassword {
		t.Fatal("registration flags")
	}
	if _, err = s.CompleteVerification(ctx, c, "reg_"+id[:12], "hash"); !errors.Is(err, ErrExpired) {
		t.Fatal("replay")
	}
	c.ID, _ = newID()
	if err = s.SaveVerification(ctx, c); !errors.Is(err, ErrConflict) {
		t.Fatal("duplicate email")
	}
	other, err := s.CreateUser(ctx, "old_"+id[:12], "hash")
	if err != nil {
		t.Fatal(err)
	}
	if other.SetupRequired {
		t.Fatal("old users forced to bind")
	}
	bind := VerificationRequest{ID: c.ID, Purpose: "bind", Email: "bind_" + id + "@example.com", UserID: u.ID, AuthVersion: u.AuthVersion, Hash: c.Hash}
	if err = s.SaveVerification(ctx, bind); err != nil {
		t.Fatal(err)
	}
	impostor := bind
	impostor.UserID = other.ID
	impostor.AuthVersion = other.AuthVersion
	if _, err = s.CompleteVerification(ctx, impostor, "", ""); !errors.Is(err, ErrExpired) {
		t.Fatal("cross account challenge")
	}
	s.Pool.Exec(ctx, `INSERT INTO email_challenges(id,user_id,purpose,email,code_hash,auth_version) VALUES($1,$2,'reset',$3,$4,$5)`, id, u.ID, c.Email, c.Hash, u.AuthVersion)
	if _, err = s.CompleteVerification(ctx, bind, "", ""); err != nil {
		t.Fatal(err)
	}
	email, err := s.AccountEmail(ctx, u.ID)
	if err != nil || email != bind.Email {
		t.Fatal("rebind failed")
	}
	var remaining int
	s.Pool.QueryRow(ctx, `SELECT count(*) FROM email_challenges WHERE user_id=$1`, u.ID).Scan(&remaining)
	if remaining != 0 {
		t.Fatal("old recovery challenges retained")
	}
	bind.ID, _ = newID()
	bind.Email = "stale_" + id + "@example.com"
	if err = s.SaveVerification(ctx, bind); err != nil {
		t.Fatal(err)
	}
	s.Pool.Exec(ctx, `UPDATE users SET auth_version=auth_version+1 WHERE id=$1`, u.ID)
	if _, err = s.CompleteVerification(ctx, bind, "", ""); !errors.Is(err, ErrExpired) {
		t.Fatal("stale version")
	}
}
