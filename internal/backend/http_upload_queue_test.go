package backend

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

type heldUploadBody struct {
	entered chan struct{}
	release <-chan struct{}
	once    sync.Once
	reader  *strings.Reader
}

func (b *heldUploadBody) Read(p []byte) (int, error) {
	b.once.Do(func() { b.entered <- struct{}{} })
	<-b.release
	return b.reader.Read(p)
}
func (*heldUploadBody) Close() error { return nil }

func TestUploadConcurrencyBoundBeforeBodyDecode(t *testing.T) {
	h, _, _ := newHTTPFixture()
	entered := make(chan struct{}, 5)
	release := make(chan struct{})
	done := make(chan int, 5)
	var workers sync.WaitGroup
	defer func() { close(release); workers.Wait() }()
	launch := func(ctx context.Context) {
		workers.Add(1)
		go func() {
			defer workers.Done()
			r := httptest.NewRequest("POST", "http://example.test/api/v2/sync/batch", nil).WithContext(ctx)
			r.Header.Set("Authorization", "Bearer sync1")
			r.Header.Set("Content-Type", "application/json")
			r.Body = &heldUploadBody{entered: entered, release: release, reader: strings.NewReader(`{"matches":[]}`)}
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			done <- w.Code
		}()
	}
	for i := 0; i < 4; i++ {
		launch(context.Background())
		select {
		case <-entered:
		case <-time.After(time.Second):
			t.Fatal("active upload not reading")
		}
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	launch(ctx)
	select {
	case <-entered:
		t.Fatal("fifth upload decoded a large body while four uploads were active")
	case <-time.After(40 * time.Millisecond):
	}
	cancel()
	select {
	case code := <-done:
		if code != 408 {
			t.Fatalf("cancelled queued upload returned %d", code)
		}
	case <-time.After(time.Second):
		t.Fatal("cancelled queued upload was retained")
	}
}

var _ io.ReadCloser = (*heldUploadBody)(nil)

type uploadDeadlineRecorder struct {
	*httptest.ResponseRecorder
	read, write time.Time
}

func (w *uploadDeadlineRecorder) SetReadDeadline(at time.Time) error  { w.read = at; return nil }
func (w *uploadDeadlineRecorder) SetWriteDeadline(at time.Time) error { w.write = at; return nil }
func TestUploadGetsBoundedLongerConnectionDeadline(t *testing.T) {
	h, _, _ := newHTTPFixture()
	for _, path := range []string{"/api/v2/sync/batch", "/api/v2/sync/diff"} {
		w := &uploadDeadlineRecorder{ResponseRecorder: httptest.NewRecorder()}
		r := httptest.NewRequest("POST", path, strings.NewReader(`{"matches":[]}`))
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("Authorization", "Bearer sync1")
		h.ServeHTTP(w, r)
		if path == "/api/v2/sync/batch" {
			if time.Until(w.read) < 65*time.Second || time.Until(w.write) < 65*time.Second {
				t.Fatal("queued upload still has short connection deadline")
			}
		} else if !w.read.IsZero() || !w.write.IsZero() {
			t.Fatal("ordinary endpoint inherited upload deadline")
		}
	}
}

func TestUploadQueueRejectsOverCapacityWithoutReadingBody(t *testing.T) {
	h := &httpHandler{uploadSlots: make(chan struct{}, 1), uploadWaiters: make(chan struct{}, 1)}
	h.uploadSlots <- struct{}{}
	h.uploadWaiters <- struct{}{}
	w := httptest.NewRecorder()
	r := httptest.NewRequest("POST", "/api/v2/sync/batch", nil)
	if h.acquireUpload(w, r) || w.Code != http.StatusServiceUnavailable || w.Header().Get("Retry-After") != "2" {
		t.Fatal("saturated upload queue did not return bounded retry")
	}
	<-h.uploadWaiters
	<-h.uploadSlots
	w = httptest.NewRecorder()
	if !h.acquireUpload(w, r) {
		t.Fatal("released capacity was not reusable")
	}
	<-h.uploadSlots
}
