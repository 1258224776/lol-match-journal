package backend

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"net/netip"
	"strings"
)

type clientIPKey struct{}

// WithTrustedProxyClientIP accepts a single X-Real-IP only from configured peers.
// The edge proxy must overwrite it. Forwarded/X-Forwarded-For are never trusted.
func WithTrustedProxyClientIP(next http.Handler, cidrs string) (http.Handler, error) {
	var trusted []netip.Prefix
	for _, value := range strings.Split(cidrs, ",") {
		value = strings.TrimSpace(value)
		if value == "" {
			continue
		}
		prefix, err := netip.ParsePrefix(value)
		if err != nil || prefix.Bits() == 0 || prefix.Addr().Is4In6() {
			return nil, fmt.Errorf("TRUSTED_PROXY_CIDRS must contain explicit IPv4 or IPv6 proxy networks")
		}
		trusted = append(trusted, prefix.Masked())
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host, _, err := net.SplitHostPort(r.RemoteAddr)
		if err != nil {
			host = r.RemoteAddr
		}
		peer, err := netip.ParseAddr(host)
		if err == nil && peer.Zone() == "" {
			peer = peer.Unmap()
			address := peer.String()
			for _, prefix := range trusted {
				if !prefix.Contains(peer) {
					continue
				}
				values := r.Header.Values("X-Real-IP")
				if len(values) == 1 {
					forwarded, parseErr := netip.ParseAddr(values[0])
					if parseErr == nil && forwarded.Zone() == "" && !forwarded.IsUnspecified() && !forwarded.IsMulticast() {
						address = forwarded.Unmap().String()
					}
				}
				break
			}
			r = r.WithContext(context.WithValue(r.Context(), clientIPKey{}, address))
		}
		next.ServeHTTP(w, r)
	}), nil
}
