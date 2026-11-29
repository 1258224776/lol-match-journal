package backend

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestTrustedProxyClientAddress(t *testing.T) {
	for _, tc := range []struct{ name, peer, header, want string }{
		{"trusted", "192.0.2.10:1234", "198.51.100.8", "198.51.100.8"},
		{"untrusted", "203.0.113.7:1234", "198.51.100.8", "203.0.113.7"},
		{"missing", "192.0.2.10:1234", "", "192.0.2.10"},
		{"chain rejected", "192.0.2.10:1234", "198.51.100.8, 203.0.113.7", "192.0.2.10"},
		{"hostname rejected", "192.0.2.10:1234", "example.com", "192.0.2.10"},
		{"port rejected", "192.0.2.10:1234", "198.51.100.8:80", "192.0.2.10"},
		{"mapped peer", "[::ffff:192.0.2.10]:1234", "::ffff:198.51.100.8", "198.51.100.8"},
		{"ipv6", "[2001:db8::1]:1234", "2001:db8:1::7", "2001:db8:1::7"},
		{"zone rejected", "192.0.2.10:1234", "fe80::1%eth0", "192.0.2.10"},
		{"unspecified rejected", "192.0.2.10:1234", "0.0.0.0", "192.0.2.10"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var got string
			h, err := WithTrustedProxyClientIP(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) { got = remoteIP(r) }), "192.0.2.0/24,2001:db8::/64")
			if err != nil {
				t.Fatal(err)
			}
			r := httptest.NewRequest("GET", "/", nil)
			r.RemoteAddr = tc.peer
			if tc.header != "" {
				r.Header.Set("X-Real-IP", tc.header)
			}
			r.Header.Set("X-Forwarded-For", "1.1.1.1")
			r.Header.Set("Forwarded", "for=1.1.1.1")
			h.ServeHTTP(httptest.NewRecorder(), r)
			if got != tc.want {
				t.Fatalf("got %s want %s", got, tc.want)
			}
		})
	}
}
func TestProxyConfigurationFailsClosed(t *testing.T) {
	for _, bad := range []string{"bad", "0.0.0.0/0", "::/0", "::ffff:192.0.2.0/120"} {
		if _, err := WithTrustedProxyClientIP(http.NotFoundHandler(), bad); err == nil {
			t.Fatalf("accepted %q", bad)
		}
	}
	var got string
	h, _ := WithTrustedProxyClientIP(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) { got = remoteIP(r) }), "")
	r := httptest.NewRequest("GET", "/", nil)
	r.RemoteAddr = "192.0.2.10:1234"
	r.Header.Set("X-Real-IP", "198.51.100.8")
	h.ServeHTTP(httptest.NewRecorder(), r)
	if got != "192.0.2.10" {
		t.Fatal("default trusted forwarded header")
	}
}
func TestDuplicateProxyHeaderRejected(t *testing.T) {
	var got string
	h, _ := WithTrustedProxyClientIP(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) { got = remoteIP(r) }), "192.0.2.0/24")
	r := httptest.NewRequest("GET", "/", nil)
	r.RemoteAddr = "192.0.2.10:1234"
	r.Header.Add("X-Real-IP", "198.51.100.8")
	r.Header.Add("X-Real-IP", "203.0.113.9")
	h.ServeHTTP(httptest.NewRecorder(), r)
	if got != "192.0.2.10" {
		t.Fatal("duplicate header trusted")
	}
}
