package capture

import (
	"encoding/json"
	"testing"
)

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
