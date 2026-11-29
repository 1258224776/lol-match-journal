package updater

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func fixtureRelease(body string) Release {
	sum := sha256.Sum256([]byte(body))
	return Release{Version: "0.10.3", MinimumVersion: "0.10.2", DownloadPath: "/downloads/haidou-setup.exe", SHA256: hex.EncodeToString(sum[:]), Size: int64(len(body))}
}

func stageFile(t *testing.T) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "update.stage")
	if err := os.WriteFile(path, nil, 0600); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestCompareVersionsIsCanonicalAndNumeric(t *testing.T) {
	for _, tc := range []struct {
		a, b string
		want int
	}{
		{"0.10.2", "0.10.2", 0}, {"0.10.9", "0.10.10", -1}, {"1.0.0", "0.999.999", 1},
		{"99999999999999999999999999.0.0", "2.0.0", 1},
	} {
		got, err := CompareVersions(tc.a, tc.b)
		if err != nil || got != tc.want {
			t.Fatalf("compare canonical versions: got=%d err=%v", got, err)
		}
	}
	for _, invalid := range []string{"", "1.2", "v1.2.3", "01.2.3", "1.02.3", "1.2.03", "1.2.3-test", "1.2.3+build", "1.2.3\n", "-1.2.3", strings.Repeat("9", 33) + ".0.0"} {
		if _, err := CompareVersions(invalid, "1.2.3"); err == nil {
			t.Fatal("invalid version accepted")
		}
		if _, err := CompareVersions("1.2.3", invalid); err == nil {
			t.Fatal("invalid comparison target accepted")
		}
	}
}

func TestCheckAcceptsValidNewReleaseAndSkipsCurrentOrNewer(t *testing.T) {
	want := fixtureRelease("installer")
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/downloads/syncer-release.json" || r.Method != "GET" || r.Header.Get("Authorization") != "" || r.Header.Get("Cookie") != "" {
			t.Error("unexpected manifest request")
		}
		_ = json.NewEncoder(w).Encode(want)
	}))
	defer server.Close()
	for _, tc := range []struct {
		current string
		update  bool
	}{{"0.10.2", true}, {"0.10.3", false}, {"0.11.0", false}} {
		got, update, err := check(context.Background(), server.URL, tc.current, server.Client())
		if err != nil || update != tc.update || got != want {
			t.Fatalf("unexpected check result: update=%t err=%v", update, err)
		}
	}
}

func TestCheckRejectsMalformedOrMaliciousManifest(t *testing.T) {
	base := fixtureRelease("installer")
	valid, _ := json.Marshal(base)
	for _, body := range []string{
		`null`, `[]`, `{}`, string(valid) + `{}`, strings.Repeat(" ", 16*1024) + string(valid),
		strings.Replace(string(valid), `"0.10.3"`, `"0.10.3-secret-token"`, 1),
		strings.Replace(string(valid), `"0.10.2"`, `"0.10.4"`, 1),
		strings.Replace(string(valid), `"/downloads/haidou-setup.exe"`, `"https://secret-token.invalid/setup.exe"`, 1),
		strings.Replace(string(valid), `"/downloads/haidou-setup.exe"`, `"/downloads/../secret-token"`, 1),
		strings.Replace(string(valid), `"size":9`, `"size":0`, 1),
		strings.Replace(string(valid), `"size":9`, `"size":33554433`, 1),
		strings.Replace(string(valid), base.SHA256, strings.Repeat("z", 64), 1),
		strings.Replace(string(valid), `{`, `{"raw_error":"secret-token",`, 1),
		strings.Replace(string(valid), `{`, `{"version":"0.10.1",`, 1),
	} {
		t.Run(fmt.Sprint(len(body)), func(t *testing.T) {
			server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { _, _ = w.Write([]byte(body)) }))
			defer server.Close()
			_, update, err := check(context.Background(), server.URL, "0.10.2", server.Client())
			if err == nil || update || strings.Contains(err.Error(), "secret-token") {
				t.Fatal("unsafe manifest accepted or leaked")
			}
		})
	}
}

func TestUpdaterRejectsUntrustedOriginAndRedirects(t *testing.T) {
	for _, site := range []string{"http://example.com", "https://user:secret-token@example.com", "https://example.com?token=secret-token", "https://example.com/#secret-token", "https://example.com/path", "file:///secret-token"} {
		_, ok, err := Check(context.Background(), site, "0.10.2")
		if err == nil || ok || strings.Contains(err.Error(), "secret-token") {
			t.Fatal("unsafe site accepted or leaked")
		}
	}
	var redirected atomic.Int32
	target := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { redirected.Add(1) }))
	defer target.Close()
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, target.URL+"/secret-token", http.StatusFound)
	}))
	defer server.Close()
	if _, _, err := check(context.Background(), server.URL, "0.10.2", server.Client()); err == nil || strings.Contains(err.Error(), "secret-token") {
		t.Fatal("redirect accepted or leaked")
	}
	if err := download(context.Background(), server.URL, fixtureRelease("installer"), stageFile(t), server.Client()); err == nil {
		t.Fatal("download redirect accepted")
	}
	if redirected.Load() != 0 {
		t.Fatal("updater followed redirect")
	}
}

func TestDownloadVerifiesLengthAndDigestBeforeKeepingStage(t *testing.T) {
	for _, tc := range []struct {
		name, body string
		size       int64
		hash       string
		success    bool
	}{
		{"valid", "installer", 9, "", true}, {"truncated", "inst", 9, "", false},
		{"oversized", "installerEXTRA", 9, "", false}, {"digest", "installer", 9, strings.Repeat("0", 64), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path != "/downloads/haidou-setup.exe" || r.Header.Get("Authorization") != "" || r.Header.Get("Cookie") != "" {
					t.Error("unexpected installer request")
				}
				_, _ = w.Write([]byte(tc.body))
			}))
			defer server.Close()
			release := fixtureRelease("installer")
			release.Size = tc.size
			if tc.hash != "" {
				release.SHA256 = tc.hash
			}
			stage := stageFile(t)
			err := download(context.Background(), server.URL, release, stage, server.Client())
			if (err == nil) != tc.success {
				t.Fatal("wrong download outcome", err)
			}
			data, readErr := os.ReadFile(stage)
			if readErr != nil {
				t.Fatal(readErr)
			}
			if tc.success && string(data) != "installer" || !tc.success && len(data) != 0 {
				t.Fatal("unverified bytes kept in stage")
			}
		})
	}
}

func TestDownloadDoesNotTouchUnownedOrNonemptyDestination(t *testing.T) {
	var calls atomic.Int32
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { calls.Add(1); _, _ = w.Write([]byte("installer")) }))
	defer server.Close()
	dir := t.TempDir()
	existing := filepath.Join(dir, "existing.exe")
	if err := os.WriteFile(existing, []byte("original"), 0600); err != nil {
		t.Fatal(err)
	}
	missing := filepath.Join(dir, "missing.exe")
	for _, path := range []string{existing, missing, dir} {
		if err := download(context.Background(), server.URL, fixtureRelease("installer"), path, server.Client()); err == nil {
			t.Fatal("unsafe destination accepted")
		}
	}
	link := filepath.Join(dir, "symlink.exe")
	if err := os.Symlink(existing, link); err == nil {
		if err := download(context.Background(), server.URL, fixtureRelease("installer"), link, server.Client()); err == nil {
			t.Fatal("symlink accepted")
		}
	}
	data, err := os.ReadFile(existing)
	if err != nil || string(data) != "original" {
		t.Fatal("existing executable changed")
	}
	if _, err := os.Lstat(missing); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("missing destination was created")
	}
	if calls.Load() != 0 {
		t.Fatal("unsafe destination caused network traffic")
	}
}

func TestUpdaterPreservesCancellationAndCleansPartialStage(t *testing.T) {
	started := make(chan struct{})
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte("inst"))
		w.(http.Flusher).Flush()
		close(started)
		<-r.Context().Done()
	}))
	defer server.Close()
	ctx, cancel := context.WithCancel(context.Background())
	stage := stageFile(t)
	done := make(chan error, 1)
	go func() { done <- download(ctx, server.URL, fixtureRelease("installer"), stage, server.Client()) }()
	select {
	case <-started:
	case <-time.After(time.Second):
		t.Fatal("download did not start")
	}
	cancel()
	if err := <-done; !errors.Is(err, context.Canceled) {
		t.Fatal("cancellation lost", err)
	}
	data, err := os.ReadFile(stage)
	if err != nil || len(data) != 0 {
		t.Fatal("cancelled download left partial stage")
	}
	if _, _, err := check(ctx, server.URL, "0.10.2", server.Client()); !errors.Is(err, context.Canceled) {
		t.Fatal("check cancellation lost", err)
	}
}

func TestDownloadRejectsHardLinkedEmptyStage(t *testing.T) {
	dir := t.TempDir()
	original := filepath.Join(dir, "other-empty-file")
	stage := filepath.Join(dir, "update.stage")
	if err := os.WriteFile(original, nil, 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Link(original, stage); err != nil {
		t.Skip("hard links unavailable")
	}
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { _, _ = w.Write([]byte("installer")) }))
	defer server.Close()
	if err := download(context.Background(), server.URL, fixtureRelease("installer"), stage, server.Client()); err == nil {
		t.Fatal("hard-linked stage changed another path")
	}
	data, err := os.ReadFile(original)
	if err != nil || len(data) != 0 {
		t.Fatal("other file changed through hard link")
	}
}

func TestDownloadRejectsInvalidReleaseBeforeOpeningStage(t *testing.T) {
	var calls atomic.Int32
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { calls.Add(1) }))
	defer server.Close()
	stage := stageFile(t)
	for _, mutate := range []func(*Release){
		func(r *Release) { r.DownloadPath = "https://secret-token.invalid/setup.exe" },
		func(r *Release) { r.Version = "0.10.3-secret-token" },
		func(r *Release) { r.MinimumVersion = "0.11.0" },
		func(r *Release) { r.Size = maxDownloadBytes + 1 },
		func(r *Release) { r.SHA256 = strings.Repeat("x", 64) },
	} {
		release := fixtureRelease("installer")
		mutate(&release)
		if err := download(context.Background(), server.URL, release, stage, server.Client()); err == nil || strings.Contains(err.Error(), "secret-token") {
			t.Fatal("invalid release accepted or leaked")
		}
	}
	if calls.Load() != 0 {
		t.Fatal("invalid release triggered network request")
	}
}

func TestUpdaterTransportUsesBoundedTimeoutsAndBypassesProxy(t *testing.T) {
	client := newClient()
	defer client.CloseIdleConnections()
	transport, ok := client.Transport.(*http.Transport)
	if !ok || transport.Proxy != nil || !transport.DisableCompression || transport.TLSHandshakeTimeout > 5*time.Second || transport.ResponseHeaderTimeout > 5*time.Second {
		t.Fatal("unsafe updater transport configuration")
	}
}
