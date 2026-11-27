package winapp

import (
	"strings"
	"testing"
)

func TestParseLCUArgs(t *testing.T) {
	a, err := parseLCUArgs([]string{`C:\Riot Games\LeagueClientUx.exe`, "--app-port=54321", "--remoting-auth-token=secret_123-ABC", "--riotclient-auth-token=wrong"})
	if err != nil || a.Port != 54321 || a.Password != "secret_123-ABC" {
		t.Fatal("did not select LCU credentials")
	}
	for _, args := range [][]string{
		{"--app-port=0", "--remoting-auth-token=secret"},
		{"--app-port=65536", "--remoting-auth-token=secret"},
		{"--app-port=443", "--app-port=444", "--remoting-auth-token=secret"},
		{"--app-port=443", "--remoting-auth-token=secret", "--remoting-auth-token=other"},
		{"--app-port=443", "--remoting-auth-token="},
		{"--riotclient-app-port=443", "--riotclient-auth-token=secret"},
		{"--app-port=443", "--remoting-auth-token=secret\n"},
	} {
		_, err := parseLCUArgs(args)
		if err == nil {
			t.Fatal("accepted invalid credentials")
		}
		if strings.Contains(err.Error(), "secret") {
			t.Fatal("error contains credential")
		}
	}
}

func TestRegistrationCommand(t *testing.T) {
	got, err := registrationCommand(`C:\Users\Alice Smith\AppData\Local\HextechData\haidou-sync.exe`)
	if err != nil || got != `"C:\Users\Alice Smith\AppData\Local\HextechData\haidou-sync.exe" --uri "%1"` {
		t.Fatalf("incorrect registration command: %q", got)
	}
	for _, path := range []string{`relative.exe`, `\\server\app.exe`, `C:\app".exe`, "C:\\app\n.exe", `C:\app.exe --bad`, `C:\a\..\app.exe`} {
		if _, err := registrationCommand(path); err == nil {
			t.Fatalf("accepted invalid executable path %q", path)
		}
	}
}

func TestHelperArguments(t *testing.T) {
	pipe := `\\.\pipe\haidou-sync-123-` + strings.Repeat("a", 48)
	pid, pids, err := parseHelperArgs([]string{"--credential-helper", pipe, "17,23"})
	if err != nil || pid != 123 || len(pids) != 2 || pids[1] != 23 {
		t.Fatal("valid helper request rejected")
	}
	for _, args := range [][]string{
		{"--credential-helper", `\\remote\pipe\bad`, "17"},
		{"--credential-helper", pipe, "0"},
		{"--credential-helper", pipe, "17,17"},
		{"--credential-helper", pipe, "-17"},
		{"--credential-helper", pipe, "17", "extra"},
	} {
		if _, _, err := parseHelperArgs(args); err == nil {
			t.Fatal("accepted unsafe helper request")
		}
	}
}

func TestLockfileValidation(t *testing.T) {
	a, err := parseLockfile("LeagueClient:123:54321:secret:https\n")
	if err != nil || a.Port != 54321 {
		t.Fatal("valid lockfile rejected")
	}
	for _, value := range []string{"", "LeagueClient:123:54321:secret:http", "LeagueClient:0:54321:secret:https", "Other:123:54321:secret:https", "LeagueClient:123:54321:sec ret:https"} {
		if _, err := parseLockfile(value); err == nil {
			t.Fatal("accepted invalid lockfile")
		}
	}
}

func TestBrowserURLPolicy(t *testing.T) {
	for _, address := range []string{"https://hextech.example/", "http://127.0.0.1:18080", "http://127.0.0.1:18080/"} {
		if !allowedBrowserURL(address) {
			t.Fatalf("rejected allowed website: %s", address)
		}
	}
	for _, address := range []string{"http://127.0.0.1:18080/?ticket=secret", "http://127.0.0.1:18080/?", "http://127.0.0.1:18080/#secret", "http://127.0.0.1:18080/api", "http://user@127.0.0.1:18080/", "http://localhost:18080/", "http://127.0.0.1:18081/", "http://example.com/", "https://user@example.com/", "file:///C:/app.exe", "https://example.com/\n"} {
		if allowedBrowserURL(address) {
			t.Fatal("accepted an unsafe browser destination")
		}
	}
}
