package syncer

import (
	"strings"
	"testing"
)

func TestProtocolDoesNotAcceptAddressesCommandsOrExtraArguments(t *testing.T) {
	ticket := strings.Repeat("a", 43)
	if got, e := ParseURI("haidou://sync?ticket=" + ticket); e != nil || got != ticket {
		t.Fatal(got, e)
	}
	// Windows ShellExecute and browsers canonicalize an empty authority path.
	if got, e := ParseURI("haidou://sync/?ticket=" + ticket); e != nil || got != ticket {
		t.Fatal("Windows canonical URI rejected", e)
	}
	for _, u := range []string{"https://sync?ticket=" + ticket, "haidou://user@sync?ticket=" + ticket, "haidou://sync/path?ticket=" + ticket, "haidou://sync?ticket=" + ticket + "&server=https://evil.test", "haidou://sync?ticket=" + ticket + "&ticket=" + ticket, "haidou://sync?ticket=" + ticket + "#x", "haidou://sync?ticket=abc", "haidou://sync?ticket=" + ticket + "%22%20--server"} {
		if _, e := ParseURI(u); e == nil {
			t.Fatal("accepted malformed protocol", u)
		}
	}
}
func TestServerURLRequiresHTTPSOrExactLocalTestAddress(t *testing.T) {
	for _, s := range []string{"http://101.133.130.1", "https://user:pass@site.test", "https://site.test/path", "http://127.0.0.2:18080", "http://localhost.evil.test:18080", "https://site.test?redirect=x"} {
		if _, e := NewCloud(s); e == nil {
			t.Fatal("accepted unsafe base", s)
		}
	}
	for _, s := range []string{"http://127.0.0.1:18080", "https://haidou.example.test"} {
		if _, e := NewCloud(s); e != nil {
			t.Fatal(e)
		}
	}
}
