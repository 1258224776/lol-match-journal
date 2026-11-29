package gameclient

import (
	"context"
	"errors"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"time"

	"lol.local/arena/internal/backend"
)

// PageDiagnostic contains only measurements, never identities or source data.
type PageDiagnostic struct {
	PayloadBytes int   `json:"payload_bytes"`
	RemoteMS     int64 `json:"remote_ms"`
	DecodeMS     int64 `json:"decode_ms"`
	TotalMS      int64 `json:"total_ms"`
	HTTPStatus   int   `json:"http_status"`
}

// DiagnosticPage is for an explicitly authorized local page-capacity probe.
// Ordinary Page keeps its existing limit. This method never retries, including
// HTTP 429, and shares the normal request gate, pacing and identity checks.
func (c *Client) DiagnosticPage(ctx context.Context, expected backend.Identity, start, count int) (page Page, report PageDiagnostic, err error) {
	started := time.Now()
	defer func() { report.TotalMS = time.Since(started).Milliseconds() }()
	if err = ctx.Err(); err != nil {
		return
	}
	if start < 0 || start > 1000000 || count < 1 || count > 100 {
		err = errors.New("diagnostic pagination out of bounds")
		return
	}
	if expected.Validate() != nil || !supportedPlatform(expected.PlatformID) {
		err = ErrIdentity
		return
	}
	select {
	case c.pageGate <- struct{}{}:
		defer func() { <-c.pageGate }()
	case <-ctx.Done():
		err = ctx.Err()
		return
	}
	if err = c.loadUserAgent(ctx); err != nil {
		return
	}
	if delay := time.Until(c.nextPageAt); delay > 0 {
		if err = waitContext(ctx, delay); err != nil {
			return
		}
	}
	token, err := c.guard(ctx, expected)
	if err != nil {
		return page, report, err
	}
	query := url.Values{"startIndex": {strconv.Itoa(start)}, "count": {strconv.Itoa(count)}, "tag": {"q_2400"}}
	u := url.URL{Scheme: "https", Host: net.JoinHostPort(sgpHosts[expected.PlatformID], "21019"), Path: "/match-history-query/v1/products/lol/player/" + expected.PUUID + "/SUMMARY", RawQuery: query.Encode()}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return page, report, errors.New("cannot create diagnostic request")
	}
	req.Header.Set("Authorization", "Bearer "+token)
	token = ""
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", c.userAgent)
	c.nextPageAt = time.Now().Add(500 * time.Millisecond)
	remoteStart := time.Now()
	raw, requestErr := readResponse(ctx, c.remote, req, "战绩服务")
	report.RemoteMS = time.Since(remoteStart).Milliseconds()
	report.PayloadBytes = len(raw)
	req.Header.Del("Authorization")
	if requestErr == nil {
		report.HTTPStatus = http.StatusOK
	} else {
		var failure *httpFailure
		if errors.As(requestErr, &failure) {
			report.HTTPStatus = failure.status
		}
	}
	if _, err = c.guard(ctx, expected); err != nil {
		return page, report, err
	}
	if requestErr != nil {
		return page, report, requestErr
	}
	decodeStart := time.Now()
	page, err = DecodePage(raw, expected, 2400)
	report.DecodeMS = time.Since(decodeStart).Milliseconds()
	if ctx.Err() != nil {
		return Page{}, report, ctx.Err()
	}
	return
}
