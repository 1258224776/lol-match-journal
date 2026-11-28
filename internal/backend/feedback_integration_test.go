package backend

import (
	"context"
	"errors"
	"strings"
	"testing"
)

type feedbackTestSender struct {
	fail  bool
	calls int
}

func (m *feedbackTestSender) FeedbackReady() bool { return true }
func (m *feedbackTestSender) SendFeedback(context.Context, FeedbackReport) error {
	m.calls++
	if m.fail {
		return errors.New("SMTP unavailable")
	}
	return nil
}
func TestFeedbackDatabaseDeliveryAndPrivacy(t *testing.T) {
	s, ctx := passwordIntegrationStore(t)
	a := passwordIntegrationUser(t, s, "a")
	b := passwordIntegrationUser(t, s, "b")
	// This isolated test owns only its own reports; all previous queued fixtures are removed by test cleanup.
	input := feedbackInput()
	f, e := s.CreateFeedback(ctx, a.ID, input)
	if e != nil {
		t.Fatal(e)
	}
	t.Cleanup(func() {
		_, _ = s.Pool.Exec(context.Background(), `DELETE FROM content_reports WHERE user_id IN ($1,$2)`, a.ID, b.ID)
	})
	again, e := s.CreateFeedback(ctx, a.ID, input)
	if e != nil || again.ID != f.ID {
		t.Fatal("duplicate", e)
	}
	input.Title = "同一个请求号变更了标题"
	if _, e = s.CreateFeedback(ctx, a.ID, input); !errors.Is(e, ErrConflict) {
		t.Fatal("changed retry", e)
	}
	p, e := s.ListFeedback(ctx, b.ID, "all", 1, false)
	if e != nil || p.Total != 0 {
		t.Fatal("other user access", e)
	}
	p, e = s.ListFeedback(ctx, a.ID, "all", 1, false)
	if e != nil || p.Total != 1 || p.Items[0].ID != f.ID {
		t.Fatal(p, e)
	}
	first, e := s.ClaimFeedback(ctx)
	if e != nil || first.ID != f.ID {
		t.Fatal(e)
	}
	if _, e = s.ClaimFeedback(ctx); !errors.Is(e, ErrNotFound) {
		t.Fatal("lease duplicate", e)
	}
	if e = s.FinishFeedback(ctx, first, false); e != nil {
		t.Fatal(e)
	}
	if _, e = s.ClaimFeedback(ctx); !errors.Is(e, ErrNotFound) {
		t.Fatal("backoff missing")
	}
	_, e = s.Pool.Exec(ctx, `UPDATE content_reports SET next_attempt_at=now()-interval '1 second' WHERE id=$1`, f.ID)
	if e != nil {
		t.Fatal(e)
	}
	second, e := s.ClaimFeedback(ctx)
	if e != nil || second.Attempts != 2 {
		t.Fatal(second, e)
	}
	if e = s.FinishFeedback(ctx, first, true); !errors.Is(e, ErrConflict) {
		t.Fatal("stale lease", e)
	}
	if e = s.FinishFeedback(ctx, second, true); e != nil {
		t.Fatal(e)
	}
	if e = s.UpdateFeedback(ctx, f.ID, "retry"); !errors.Is(e, ErrConflict) {
		t.Fatal("sent duplicated", e)
	}
	if e = s.UpdateFeedback(ctx, f.ID, "resolve"); e != nil {
		t.Fatal(e)
	}
	p, e = s.ListFeedback(ctx, b.ID, "resolved", 1, true)
	if e != nil || p.Total != 1 || p.Items[0].Notification != "sent" {
		t.Fatal(p, e)
	}
	if e = s.UpdateFeedback(ctx, f.ID, "reopen"); e != nil {
		t.Fatal(e)
	}
	_, e = s.Pool.Exec(ctx, `UPDATE content_reports SET notification='pending',attempts=5,next_attempt_at=now() WHERE id=$1`, f.ID)
	if e != nil {
		t.Fatal(e)
	}
	sender := &feedbackTestSender{fail: true}
	if e = deliverFeedback(ctx, s, sender); e != nil {
		t.Fatal(e)
	}
	p, _ = s.ListFeedback(ctx, a.ID, "all", 1, false)
	if p.Items[0].Notification != "failed" {
		t.Fatal("retry ceiling")
	}
	if e = s.UpdateFeedback(ctx, f.ID, "retry"); e != nil {
		t.Fatal(e)
	}
	sender.fail = false
	if e = deliverFeedback(ctx, s, sender); e != nil {
		t.Fatal(e)
	}
	p, _ = s.ListFeedback(ctx, a.ID, "all", 1, false)
	if p.Items[0].Notification != "sent" || sender.calls != 2 {
		t.Fatal("worker send")
	}
	raw, e := smtpMessage("sender@example.com", "owner@example.com", "资料纠错", "中文说明\n第二行", "<fixture@haidou.local>")
	if e != nil || !strings.Contains(string(raw), "quoted-printable") {
		t.Fatal("encoding", e)
	}
	if _, e = smtpMessage("sender@example.com", "owner@example.com", "标题\r\nBcc: evil@example.com", "内容", ""); e == nil {
		t.Fatal("header injection")
	}
}
