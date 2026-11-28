package backend

import (
	"context"
	"encoding/json"
	"io"
	"mime/quotedprintable"
	"net/mail"
	"strings"
	"testing"
)

func feedbackInput() FeedbackInput {
	return FeedbackInput{RequestID: "11111111-2222-4333-8444-555555555555", Category: "augment", Title: "强化描述数值不一致", Entry: "测试强化", Patch: "26.23", Location: "#/guides?tab=catalog", Body: "图鉴显示的数值与当前游戏客户端不同，请核查这个版本。"}
}

func TestFeedbackMailEncodingAndHeaders(t *testing.T) {
	body := "中文反馈\n第二行内容。"
	raw, e := smtpMessage("sender@example.com", "owner@example.com", "海斗数据 · 优化建议", body, "<fixture@haidou.local>")
	if e != nil {
		t.Fatal(e)
	}
	message, e := mail.ReadMessage(strings.NewReader(string(raw)))
	if e != nil {
		t.Fatal(e)
	}
	decoded, e := io.ReadAll(quotedprintable.NewReader(message.Body))
	if e != nil || strings.ReplaceAll(string(decoded), "\r\n", "\n") != body {
		t.Fatal("body changed", e)
	}
	for _, tc := range []struct{ subject, id string }{{"标题\r\nBcc: evil@example.com", ""}, {"标题", "<id>\r\nBcc: evil@example.com"}} {
		if _, e = smtpMessage("sender@example.com", "owner@example.com", tc.subject, body, tc.id); e == nil {
			t.Fatal("header injection")
		}
	}
}
func TestFeedbackValidation(t *testing.T) {
	v := feedbackInput()
	v.Kind = "suggestion"
	if _, e := normalizeFeedback(v); e != nil {
		t.Fatal(e)
	}
	if subject, _ := feedbackEmail(FeedbackReport{ID: "example", FeedbackInput: v}); !strings.Contains(subject, "优化建议") {
		t.Fatal("suggestion subject", subject)
	}
	for _, field := range []string{"category", "title", "body", "location", "request", "patch"} {
		bad := v
		switch field {
		case "category":
			bad.Category = "email"
		case "title":
			bad.Title = "x"
		case "body":
			bad.Body = strings.Repeat("字", 4001)
		case "location":
			bad.Location = "https://attacker.example/?token=private"
		case "request":
			bad.RequestID = "bad"
		case "patch":
			bad.Patch = "26.23\nBcc: x"
		}
		if _, e := normalizeFeedback(bad); e == nil {
			t.Fatal("accepted", field)
		}
	}
	v.Location = "#/guides?ticket=secret"
	if _, e := normalizeFeedback(v); e == nil {
		t.Fatal("sensitive query accepted")
	}
	subject, body := feedbackEmail(FeedbackReport{ID: "abcd", Nickname: "玩家", FeedbackInput: feedbackInput()})
	if strings.ContainsAny(subject, "\r\n") || !strings.Contains(body, "强化描述数值不一致") || strings.Contains(body, "11111111-") {
		t.Fatal("message content")
	}
	if _, e := ConfigureFeedbackMailer(&fixtureMailer{}, "invalid"); e == nil {
		t.Fatal("invalid recipient")
	}
}

type feedbackFixture struct {
	*httpRepo
	rows  []FeedbackReport
	owner string
	admin bool
}

func (r *feedbackFixture) CreateFeedback(_ context.Context, user string, v FeedbackInput) (FeedbackReport, error) {
	r.owner = user
	f := FeedbackReport{ID: "abc", FeedbackInput: v, Status: "open", Notification: "pending"}
	r.rows = append(r.rows, f)
	return f, nil
}
func (r *feedbackFixture) ListFeedback(_ context.Context, user, status string, page int, admin bool) (FeedbackPage, error) {
	r.owner = user
	r.admin = admin
	return FeedbackPage{Items: r.rows, Page: page, PageSize: 20, Total: len(r.rows)}, nil
}
func (r *feedbackFixture) UpdateFeedback(_ context.Context, id, action string) error { return nil }
func TestFeedbackHTTPBoundaries(t *testing.T) {
	_, base, sessions := newHTTPFixture()
	r := &feedbackFixture{httpRepo: base}
	h := NewHandler(r, sessions, strings.Repeat("a", 32), nil, false)
	b, _ := json.Marshal(feedbackInput())
	path := "/api/v2/feedback"
	for _, tc := range []struct {
		cookie, csrf string
		status       int
	}{{"", "", 401}, {"browser1", "", 403}, {"browser1", "csrf1", 201}} {
		w := httpRequest(h, "POST", path, string(b), tc.cookie, "", tc.csrf)
		if w.Code != tc.status {
			t.Fatal(w.Code, w.Body.String())
		}
	}
	if r.owner != "u1" || len(r.rows) != 1 {
		t.Fatal("wrong owner")
	}
	if w := httpRequest(h, "POST", path, strings.TrimSuffix(string(b), "}")+`,"to":"evil@example.com"}`, "browser1", "", "csrf1"); w.Code != 400 {
		t.Fatal("recipient injection", w.Code)
	}
	if w := httpRequest(h, "GET", "/api/v2/admin/feedback", "", "browser1", "", ""); w.Code != 403 {
		t.Fatal(w.Code)
	}
	u := base.users["player"]
	u.IsAdmin = true
	base.users["player"] = u
	if w := httpRequest(h, "GET", "/api/v2/admin/feedback?status=open", "", "browser1", "", ""); w.Code != 200 || !r.admin {
		t.Fatal(w.Code)
	}
	if w := httpRequest(h, "POST", "/api/v2/admin/feedback/abc", `{"action":"resolve"}`, "browser2", "", "csrf2"); w.Code != 403 {
		t.Fatal(w.Code)
	}
	if w := httpRequest(h, "POST", "/api/v2/admin/feedback/abc", `{"action":"resolve"}`, "browser1", "", "csrf1"); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	if w := httpRequest(h, "GET", path, "", "browser2", "", ""); w.Code != 200 || r.admin || r.owner != "u2" {
		t.Fatal("private list")
	}
}
