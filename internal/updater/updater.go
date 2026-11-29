// Package updater retrieves a bounded update from the configured website.
// It does not replace or execute the installed application.
package updater

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
	"time"
)

const manifestPath = "/downloads/syncer-release.json"
const downloadPath = "/downloads/haidou-setup.exe"
const maxManifestBytes = 16 * 1024
const maxDownloadBytes = 32 * 1024 * 1024

var (
	ErrVersion     = errors.New("同步器版本格式无效")
	ErrSite        = errors.New("同步器更新网站配置无效")
	ErrRelease     = errors.New("同步器更新清单无效")
	ErrNetwork     = errors.New("无法读取同步器更新，请稍后重试")
	ErrDestination = errors.New("同步器更新暂存文件不可用")
	ErrIntegrity   = errors.New("同步器更新文件校验未通过")
)

// Release contains metadata only. DownloadPath is always the fixed same-origin
// installer route, never a manifest-controlled URL.
type Release struct {
	Version        string `json:"version"`
	MinimumVersion string `json:"minimum_version"`
	DownloadPath   string `json:"download_path"`
	SHA256         string `json:"sha256"`
	Size           int64  `json:"size"`
}

var versionPattern = regexp.MustCompile(`^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$`)

// CompareVersions compares canonical release versions without integer overflow.
func CompareVersions(a, b string) (int, error) {
	if len(a) > 32 || len(b) > 32 || !versionPattern.MatchString(a) || !versionPattern.MatchString(b) {
		return 0, ErrVersion
	}
	x, y := strings.Split(a, "."), strings.Split(b, ".")
	for i := range x {
		if len(x[i]) < len(y[i]) {
			return -1, nil
		}
		if len(x[i]) > len(y[i]) {
			return 1, nil
		}
		if c := strings.Compare(x[i], y[i]); c != 0 {
			return c, nil
		}
	}
	return 0, nil
}

func (r Release) validate() error {
	order, err := CompareVersions(r.Version, r.MinimumVersion)
	if err != nil || order < 0 || r.DownloadPath != downloadPath || len(r.SHA256) != 64 || r.Size < 1 || r.Size > maxDownloadBytes {
		return ErrRelease
	}
	if _, err := hex.DecodeString(r.SHA256); err != nil {
		return ErrRelease
	}
	return nil
}

func origin(site string) (string, error) {
	u, err := url.Parse(site)
	if err != nil || u.Host == "" || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.ForceQuery || strings.Contains(site, "#") || u.Opaque != "" || u.RawPath != "" || (u.Path != "" && u.Path != "/") {
		return "", ErrSite
	}
	local := u.Scheme == "http" && (u.Host == "127.0.0.1:18080" || u.Host == "localhost:18080")
	if u.Scheme != "https" && !local {
		return "", ErrSite
	}
	return strings.TrimSuffix(u.String(), "/"), nil
}

func newClient() *http.Client {
	return &http.Client{Transport: &http.Transport{
		Proxy: nil, DisableCompression: true,
		DialContext:         (&net.Dialer{Timeout: 5 * time.Second}).DialContext,
		TLSHandshakeTimeout: 5 * time.Second, ResponseHeaderTimeout: 5 * time.Second,
		IdleConnTimeout: 15 * time.Second, MaxIdleConns: 2,
	}}
}

func request(ctx context.Context, client *http.Client, address string, timeout time.Duration) (*http.Response, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
	if err != nil {
		return nil, ErrSite
	}
	req.Header.Set("Accept-Encoding", "identity")
	copy := *client
	copy.Timeout = timeout
	copy.Jar = nil
	copy.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	response, err := copy.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		return nil, ErrNetwork
	}
	if response.StatusCode != http.StatusOK || (response.Header.Get("Content-Encoding") != "" && response.Header.Get("Content-Encoding") != "identity") {
		response.Body.Close()
		return nil, ErrNetwork
	}
	return response, nil
}

// Check reports whether a strictly newer release is available. A newer local
// installation is never downgraded. The caller supplies its compiled-in site.
func Check(ctx context.Context, site, current string) (Release, bool, error) {
	client := newClient()
	defer client.CloseIdleConnections()
	return check(ctx, site, current, client)
}

func check(ctx context.Context, site, current string, client *http.Client) (Release, bool, error) {
	base, err := origin(site)
	if err != nil {
		return Release{}, false, err
	}
	if _, err = CompareVersions(current, current); err != nil {
		return Release{}, false, err
	}
	response, err := request(ctx, client, base+manifestPath, 5*time.Second)
	if err != nil {
		return Release{}, false, err
	}
	defer response.Body.Close()
	if response.ContentLength > maxManifestBytes {
		return Release{}, false, ErrRelease
	}
	raw, err := io.ReadAll(io.LimitReader(response.Body, maxManifestBytes+1))
	if err != nil {
		if ctx.Err() != nil {
			return Release{}, false, ctx.Err()
		}
		return Release{}, false, ErrNetwork
	}
	if len(raw) > maxManifestBytes {
		return Release{}, false, ErrRelease
	}
	release, err := decodeRelease(raw)
	if err != nil {
		return Release{}, false, err
	}
	order, _ := CompareVersions(release.Version, current)
	return release, order > 0, nil
}

func decodeRelease(raw []byte) (Release, error) {
	decoder := json.NewDecoder(bytes.NewReader(raw))
	start, err := decoder.Token()
	if err != nil || start != json.Delim('{') {
		return Release{}, ErrRelease
	}
	var release Release
	seen := map[string]bool{}
	for decoder.More() {
		token, err := decoder.Token()
		key, ok := token.(string)
		if err != nil || !ok || seen[key] {
			return Release{}, ErrRelease
		}
		seen[key] = true
		var target any
		switch key {
		case "version":
			target = &release.Version
		case "minimum_version":
			target = &release.MinimumVersion
		case "download_path":
			target = &release.DownloadPath
		case "sha256":
			target = &release.SHA256
		case "size":
			target = &release.Size
		default:
			return Release{}, ErrRelease
		}
		if decoder.Decode(target) != nil {
			return Release{}, ErrRelease
		}
	}
	end, err := decoder.Token()
	if err != nil || end != json.Delim('}') || decoder.Decode(new(any)) != io.EOF || len(seen) != 5 || release.validate() != nil {
		return Release{}, ErrRelease
	}
	return release, nil
}

// Download writes only a caller-created empty regular stage. It verifies length
// and SHA-256 before success; on failure it truncates that verified open handle.
// It never creates, removes or replaces any path, including the installed exe.
func Download(ctx context.Context, site string, release Release, destination string) error {
	client := newClient()
	defer client.CloseIdleConnections()
	return download(ctx, site, release, destination, client)
}

func openStage(destination string) (*os.File, error) {
	before, err := os.Lstat(destination)
	if err != nil || !before.Mode().IsRegular() || before.Size() != 0 {
		return nil, ErrDestination
	}
	file, err := os.OpenFile(destination, os.O_WRONLY, 0)
	if err != nil {
		return nil, ErrDestination
	}
	after, statErr := file.Stat()
	current, pathErr := os.Lstat(destination)
	if statErr != nil || pathErr != nil || !after.Mode().IsRegular() || after.Size() != 0 || !current.Mode().IsRegular() || !os.SameFile(before, after) || !os.SameFile(current, after) || !singleLink(file) {
		file.Close()
		return nil, ErrDestination
	}
	return file, nil
}

func download(ctx context.Context, site string, release Release, destination string, client *http.Client) (result error) {
	base, err := origin(site)
	if err != nil {
		return err
	}
	if err = release.validate(); err != nil {
		return err
	}
	if err = ctx.Err(); err != nil {
		return err
	}
	file, err := openStage(destination)
	if err != nil {
		return err
	}
	defer func() {
		if result != nil {
			_ = file.Truncate(0)
		}
		if closeErr := file.Close(); closeErr != nil && result == nil {
			result = ErrDestination
		}
	}()
	response, err := request(ctx, client, base+downloadPath, 90*time.Second)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.ContentLength >= 0 && response.ContentLength != release.Size {
		return ErrIntegrity
	}
	hash := sha256.New()
	n, err := io.Copy(io.MultiWriter(file, hash), io.LimitReader(response.Body, release.Size+1))
	if ctx.Err() != nil {
		return ctx.Err()
	}
	if err != nil {
		return ErrNetwork
	}
	if n != release.Size || !strings.EqualFold(hex.EncodeToString(hash.Sum(nil)), release.SHA256) {
		return ErrIntegrity
	}
	if file.Sync() != nil {
		return ErrDestination
	}
	return nil
}
