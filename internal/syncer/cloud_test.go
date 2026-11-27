package syncer

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestDiffRequiresExplicitArray(t *testing.T) {
	for _, body := range []string{`{}`, `null`, `{"missing":null}`, `{"missing":[]}`} {
		t.Run(body, func(t *testing.T) {
			s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, body) }))
			defer s.Close()
			c := &Cloud{base: s.URL, client: s.Client()}
			_, err := c.Diff(context.Background(), []string{"1"})
			if (err == nil) != (body == `{"missing":[]}`) {
				t.Fatal("wrong diff validation", err)
			}
		})
	}
}
func TestCompleteRecoversLostAcknowledgement(t *testing.T) {
	calls := 0
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/v2/sync/complete" {
			calls++
			w.WriteHeader(502)
			return
		}
		fmt.Fprint(w, `{"state":"completed","stop_reason":"empty_page"}`)
	}))
	defer s.Close()
	c := &Cloud{base: s.URL, client: s.Client()}
	if err := c.Complete(context.Background(), "empty_page"); err != nil {
		t.Fatal(err)
	}
	if calls != 1 {
		t.Fatal("unexpected completion writes", calls)
	}
}
