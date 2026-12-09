package backend

import "testing"

func TestAdminTemporaryPasswordRequiresResetState(t *testing.T) {
	const temporary = "67890"
	hash, err := hashPassword(temporary)
	if err != nil {
		t.Fatal(err)
	}
	u := User{Username: "owner", PasswordHash: hash, IsAdmin: true, MustChangePassword: true}
	if !verifyUserPassword(u, temporary) || verifyUserPassword(u, "wrong") {
		t.Fatal("temporary hash verification")
	}
	u.MustChangePassword = false
	if verifyUserPassword(u, temporary) {
		t.Fatal("short password accepted after setup")
	}
	u.MustChangePassword = true
	u.IsAdmin = false
	if verifyUserPassword(u, temporary) {
		t.Fatal("ordinary account bypassed username initial password rule")
	}
}

func TestAdminDatabaseSetupDoesNotRequireEmail(t *testing.T) {
	s, ctx := passwordIntegrationStore(t)
	u := passwordIntegrationUser(t, s, "admin-before-hash")
	_, err := s.Pool.Exec(ctx, `UPDATE users SET is_admin=true,must_change_password=true,onboarding_required=true WHERE id=$1`, u.ID)
	if err != nil {
		t.Fatal(err)
	}
	u, err = s.UserByID(ctx, u.ID)
	if err != nil || !u.SetupRequired || !u.MustChangePassword || u.EmailVerified {
		t.Fatal("admin must still change password")
	}
	if err = s.ChangePassword(ctx, u.ID, u.PasswordHash, "admin-after-hash"); err != nil {
		t.Fatal(err)
	}
	u, err = s.UserByID(ctx, u.ID)
	if err != nil || u.SetupRequired || u.MustChangePassword || u.EmailVerified || !u.IsAdmin {
		t.Fatal("admin incorrectly requires email")
	}
	_, err = s.Pool.Exec(ctx, `UPDATE users SET is_admin=false WHERE id=$1`, u.ID)
	if err != nil {
		t.Fatal(err)
	}
	u, err = s.UserByID(ctx, u.ID)
	if err != nil || u.SetupRequired || u.EmailVerified {
		t.Fatal("ordinary account with a legacy onboarding flag should be ready")
	}
	page, err := s.ManagedUsers(ctx, u.Username, 1)
	if err != nil || len(page.Items) != 1 || page.Items[0].SetupRequired {
		t.Fatal("admin list marks an existing member as pending", err)
	}
}
