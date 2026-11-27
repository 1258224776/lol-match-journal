package capture

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"testing"
)

func TestGetQueryPreservesPaginationAndCredentials(t *testing.T) {
	s := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, password, ok := r.BasicAuth()
		if !ok || user != "riot" || password != "private" || r.URL.Path != "/history" || r.URL.Query().Get("begIndex") != "20" || r.URL.Query().Get("endIndex") != "39" {
			t.Error("request did not preserve path, query, or authentication")
		}
		w.Write([]byte(`{"accessToken":"private","gameId":9007199254740993}`))
	}))
	defer s.Close()
	u, _ := url.Parse(s.URL)
	port, _ := strconv.Atoi(u.Port())
	b, err := GetQuery(context.Background(), Client(), port, "/history", url.Values{"begIndex": {"20"}, "endIndex": {"39"}}, "private")
	if err != nil || string(b) != `{"accessToken":"[REDACTED]","gameId":9007199254740993}` {
		t.Fatalf("unexpected sanitized response: %s, %v", b, err)
	}
}

func TestGameIDNoPrecisionLoss(t *testing.T) {
	id, e := GameID([]byte(`{"gameData":{"gameId":9007199254740993}}`))
	if e != nil || id != "9007199254740993" {
		t.Fatal(id, e)
	}
}
func TestLockfileValidation(t *testing.T) {
	for _, v := range []string{"bad", "LeagueClient:1:0:secret:https", "LeagueClient:1:2999:secret:http"} {
		if _, e := ParseLockfile(v); e == nil {
			t.Fatal("accepted invalid lockfile")
		}
	}
	a, e := ParseLockfile("LeagueClient:123:54321:secret:https")
	if e != nil || a.Port != 54321 || a.Password != "secret" {
		t.Fatal("valid lockfile rejected")
	}
}
func TestRedaction(t *testing.T) {
	b, e := Sanitize([]byte(`{"accessToken":"SECRET","nested":{"encryptionKey":"PRIVATE","gameId":9007199254740993}}`))
	if e != nil {
		t.Fatal(e)
	}
	var d map[string]json.RawMessage
	json.Unmarshal(b, &d)
	if string(d["accessToken"]) != `"[REDACTED]"` {
		t.Fatal(string(b))
	}
	if id, e := GameID([]byte(`{"gameData":{"gameId":0}}`)); e == nil || id != "" {
		t.Fatal("invalid game id")
	}
}
