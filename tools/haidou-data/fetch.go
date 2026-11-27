package haidoudata

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"sync"
	"time"
)

const TencentLicense = "Tencent/Riot content; no open redistribution license verified"

type Fetcher struct {
	Timeout      time.Duration
	MaxBytes     int64
	Attempts     int
	RetryDelay   time.Duration
	MinInterval  time.Duration
	AllowedHosts map[string]bool
	AllowHTTP    bool   // For local test servers only; CLI never enables this.
	TestBaseURL  string // Optional local fixture base, never set by CLI.
	mu           sync.Mutex
	next         time.Time
}

func NewFetcher() *Fetcher {
	return &Fetcher{Timeout: 25 * time.Second, MaxBytes: 8 << 20, Attempts: 3, RetryDelay: 500 * time.Millisecond, MinInterval: 200 * time.Millisecond, AllowedHosts: map[string]bool{"game.gtimg.cn": true, "mlol.qt.qq.com": true, "api.github.com": true, "raw.githubusercontent.com": true, "lol.qq.com": true, "apps.game.qq.com": true}}
}
func hash(data []byte) string { v := sha256.Sum256(data); return hex.EncodeToString(v[:]) }
func pause(ctx context.Context, d time.Duration) error {
	if d <= 0 {
		return ctx.Err()
	}
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-t.C:
		return nil
	}
}
func (f *Fetcher) valid(raw string) error {
	u, e := url.Parse(raw)
	if e != nil {
		return e
	}
	if u.User != nil || u.Fragment != "" || !(u.Scheme == "https" || (f.AllowHTTP && u.Scheme == "http")) {
		return errors.New("unsafe URL scheme or credentials")
	}
	if !f.AllowedHosts[u.Host] {
		return fmt.Errorf("upstream host not allowed: %s", u.Host)
	}
	return nil
}
func (f *Fetcher) Get(ctx context.Context, raw string) ([]byte, Source, error) {
	return f.get(ctx, raw, nil)
}

type validators struct {
	ETag     string `json:"etag,omitempty"`
	Modified string `json:"modified,omitempty"`
}

// A nil body without error signals HTTP 304 only when a validator was sent.
func (f *Fetcher) get(ctx context.Context, raw string, v *validators) ([]byte, Source, error) {
	if e := f.valid(raw); e != nil {
		return nil, Source{}, e
	}
	if f.MaxBytes <= 0 || f.Timeout <= 0 || f.Attempts < 1 || f.Attempts > 5 {
		return nil, Source{}, errors.New("invalid fetch bounds")
	}
	client := &http.Client{Timeout: f.Timeout, CheckRedirect: func(r *http.Request, via []*http.Request) error {
		if len(via) > 3 {
			return errors.New("too many redirects")
		}
		return f.valid(r.URL.String())
	}}
	var last error
	for attempt := 0; attempt < f.Attempts; attempt++ {
		f.mu.Lock()
		slot := f.next
		if slot.Before(time.Now()) {
			slot = time.Now()
		}
		f.next = slot.Add(f.MinInterval)
		f.mu.Unlock()
		if e := pause(ctx, time.Until(slot)); e != nil {
			return nil, Source{}, e
		}
		req, e := http.NewRequestWithContext(ctx, http.MethodGet, raw, nil)
		if e != nil {
			return nil, Source{}, e
		}
		req.Header.Set("User-Agent", "haidou-data/1.0 (public-data adapter)")
		req.Header.Set("Accept", "application/json")
		if v != nil {
			if v.ETag != "" {
				req.Header.Set("If-None-Match", v.ETag)
			}
			if v.Modified != "" {
				req.Header.Set("If-Modified-Since", v.Modified)
			}
		}
		if req.URL.Host == "api.github.com" {
			req.Header.Set("Accept", "application/vnd.github.raw+json")
		}
		resp, e := client.Do(req)
		retry := false
		delay := f.RetryDelay * time.Duration(1<<attempt)
		if e != nil {
			last = e
			retry = true
		} else {
			if resp.StatusCode == http.StatusNotModified && v != nil && (v.ETag != "" || v.Modified != "") {
				resp.Body.Close()
				return nil, Source{}, nil
			} else if resp.StatusCode != http.StatusOK {
				last = fmt.Errorf("HTTP %d for %s", resp.StatusCode, raw)
				retry = resp.StatusCode == 429 || resp.StatusCode >= 500
				if seconds, e := strconv.Atoi(resp.Header.Get("Retry-After")); e == nil && seconds > 0 {
					if seconds > 5 {
						seconds = 5
					}
					delay = time.Duration(seconds) * time.Second
				}
				resp.Body.Close()
			} else {
				b, readErr := io.ReadAll(io.LimitReader(resp.Body, f.MaxBytes+1))
				resp.Body.Close()
				if readErr != nil {
					last = readErr
					retry = true
				} else if int64(len(b)) > f.MaxBytes {
					return nil, Source{}, errors.New("upstream response exceeds size limit")
				} else {
					if v != nil {
						*v = validators{ETag: resp.Header.Get("ETag"), Modified: resp.Header.Get("Last-Modified")}
					}
					return b, Source{URL: raw, FetchedAt: time.Now().UTC().Format(time.RFC3339), SHA256: hash(b), License: TencentLicense}, nil
				}
			}
		}
		if !retry || attempt+1 >= f.Attempts {
			break
		}
		if e = pause(ctx, delay); e != nil {
			return nil, Source{}, e
		}
	}
	return nil, Source{}, last
}
