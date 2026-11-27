package capture

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
)

type Auth struct {
	Port     int
	Password string
}

func ParseLockfile(s string) (Auth, error) {
	p := strings.Split(strings.TrimSpace(s), ":")
	if len(p) != 5 || p[4] != "https" || p[3] == "" {
		return Auth{}, errors.New("invalid LCU lockfile")
	}
	port, e := strconv.Atoi(p[2])
	if e != nil || port < 1 || port > 65535 {
		return Auth{}, errors.New("invalid LCU port")
	}
	return Auth{port, p[3]}, nil
}

var digits = regexp.MustCompile(`^[1-9][0-9]{0,23}$`)

func ValidID(s string) bool { return digits.MatchString(s) }
func GameID(b []byte) (string, error) {
	var s struct {
		Data struct {
			ID json.RawMessage `json:"gameId"`
		} `json:"gameData"`
	}
	if e := json.Unmarshal(b, &s); e != nil {
		return "", e
	}
	v := strings.Trim(string(s.Data.ID), `"`)
	if !ValidID(v) {
		return "", errors.New("no active gameId in session")
	}
	return v, nil
}
func Sanitize(b []byte) ([]byte, error) {
	var v any
	dec := json.NewDecoder(bytes.NewReader(b))
	dec.UseNumber()
	if e := dec.Decode(&v); e != nil {
		return nil, e
	}
	redact(v)
	return json.Marshal(v)
}
func redact(v any) {
	switch x := v.(type) {
	case map[string]any:
		for k, value := range x {
			lower := strings.ToLower(k)
			if strings.Contains(lower, "token") || strings.Contains(lower, "password") || strings.Contains(lower, "secret") || strings.Contains(lower, "authorization") || strings.Contains(lower, "encryptionkey") {
				x[k] = "[REDACTED]"
			} else {
				redact(value)
			}
		}
	case []any:
		for _, v := range x {
			redact(v)
		}
	}
}
func Client() *http.Client {
	// Riot serves a local self-signed certificate. The transport never connects
	// outside loopback and never follows redirects or uses environment proxies.
	transport := &http.Transport{TLSClientConfig: &tls.Config{InsecureSkipVerify: true}, DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
		host, _, e := net.SplitHostPort(addr)
		if e != nil || host != "127.0.0.1" {
			return nil, errors.New("collector only permits loopback")
		}
		return (&net.Dialer{Timeout: 3 * time.Second}).DialContext(ctx, network, addr)
	}}
	return &http.Client{Transport: transport, Timeout: 5 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return errors.New("redirect rejected") }}
}
func Get(ctx context.Context, client *http.Client, port int, path, password string) ([]byte, error) {
	return GetQuery(ctx, client, port, path, nil, password)
}

func GetQuery(ctx context.Context, client *http.Client, port int, path string, query url.Values, password string) ([]byte, error) {
	u := url.URL{Scheme: "https", Host: net.JoinHostPort("127.0.0.1", strconv.Itoa(port)), Path: path, RawQuery: query.Encode()}
	r, e := http.NewRequestWithContext(ctx, "GET", u.String(), nil)
	if e != nil {
		return nil, e
	}
	if password != "" {
		r.SetBasicAuth("riot", password)
	}
	response, e := client.Do(r)
	if e != nil {
		return nil, e
	}
	defer response.Body.Close()
	if response.StatusCode != 200 {
		return nil, fmt.Errorf("local API returned HTTP %d", response.StatusCode)
	}
	b, e := io.ReadAll(io.LimitReader(response.Body, 8*1024*1024+1))
	if e != nil {
		return nil, e
	}
	if len(b) > 8*1024*1024 {
		return nil, errors.New("sample exceeds 8 MiB")
	}
	return Sanitize(b)
}
