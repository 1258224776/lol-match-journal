package backend

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

type blockedLoginRepository struct {
	Repository
	entered chan struct{}
	release chan struct{}
}

func TestLoginQueueBoundAndCancellation(t *testing.T) {
	h := &httpHandler{hashSlots: make(chan struct{}, 1), loginWaiters: make(chan struct{}, 1)}
	h.hashSlots <- struct{}{}
	h.loginWaiters <- struct{}{}
	w := httptest.NewRecorder()
	r := httptest.NewRequest("POST", "/api/v2/auth/login", nil)
	if h.acquireLoginHash(w, r) || w.Code != 429 || w.Header().Get("Retry-After") != "1" {
		t.Fatal("full queue must reject promptly with retry advice")
	}
	<-h.loginWaiters
	ctx, cancel := context.WithCancel(r.Context())
	finished := make(chan bool, 1)
	w = httptest.NewRecorder()
	go func() { finished <- h.acquireLoginHash(w, r.WithContext(ctx)) }()
	cancel()
	select {
	case acquired := <-finished:
		if acquired || len(h.loginWaiters) != 0 || len(h.hashSlots) != 1 || w.Code != 408 {
			t.Fatal("cancelled login retained capacity")
		}
	case <-time.After(time.Second):
		t.Fatal("cancelled login remained blocked")
	}
	<-h.hashSlots
	w = httptest.NewRecorder()
	if !h.acquireLoginHash(w, r) || len(h.hashSlots) != 1 || len(h.loginWaiters) != 0 {
		t.Fatal("available verifier not acquired")
	}
}

func (r *blockedLoginRepository) UserByName(ctx context.Context, name string) (User, error) {
	r.entered <- struct{}{}
	select {
	case <-r.release:
		return User{Username: name, PasswordHash: "invalid-test-hash"}, nil
	case <-ctx.Done():
		return User{}, ctx.Err()
	}
}

func TestLoginBurstWaitsForHashSlot(t *testing.T) {
	_, repo, sessions := newHTTPFixture()
	r := &blockedLoginRepository{Repository: repo, entered: make(chan struct{}, 3), release: make(chan struct{})}
	h := NewHandler(r, sessions, strings.Repeat("a", 32), nil, false)
	finished := make(chan int, 3)
	login := func() {
		finished <- httpRequest(h, "POST", "/api/v2/auth/login", `{"username":"player","password":"test-password-123"}`, "", "", "").Code
	}
	go login()
	go login()
	for n := 0; n < 2; n++ {
		select {
		case <-r.entered:
		case <-time.After(time.Second):
			t.Fatal("active logins did not reach verifier")
		}
	}
	go login()
	select {
	case code := <-finished:
		close(r.release)
		t.Fatalf("third login rejected instead of waiting: HTTP %d", code)
	case <-time.After(30 * time.Millisecond):
	}
	close(r.release)
	for n := 0; n < 3; n++ {
		select {
		case code := <-finished:
			if code != http.StatusUnauthorized {
				t.Errorf("expected password verification, got %d", code)
			}
		case <-time.After(time.Second):
			t.Fatal("login queue did not drain")
		}
	}
}
