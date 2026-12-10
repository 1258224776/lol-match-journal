package backend

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

type FeedbackInput struct {
	Kind      string `json:"kind"`
	RequestID string `json:"request_id"`
	Category  string `json:"category"`
	Title     string `json:"title"`
	Entry     string `json:"entry"`
	Patch     string `json:"patch"`
	Location  string `json:"location"`
	Body      string `json:"body"`
}
type FeedbackReport struct {
	FeedbackInput
	ID           string    `json:"id"`
	Nickname     string    `json:"nickname"`
	Status       string    `json:"status"`
	Notification string    `json:"notification"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
	Attempts     int       `json:"attempts"`
	fingerprint  string
	lease        string
}
type FeedbackPage struct {
	Items    []FeedbackReport `json:"items"`
	Total    int              `json:"total"`
	Page     int              `json:"page"`
	PageSize int              `json:"page_size"`
}

var feedbackRequestRE = regexp.MustCompile(`^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$`)
var feedbackPatchRE = regexp.MustCompile(`^(?:[0-9]{1,3}(?:\.[0-9]{1,3}){0,2}|unknown)?$`)
var feedbackRouteRE = regexp.MustCompile(`^/(?:dashboard|leaderboard|guides|library|skins|rankings|settings|champions|about|feedback)?$`)
var feedbackCategories = map[string]string{"augment": "海克斯", "item": "装备", "champion": "英雄与皮肤", "map": "地图与城邦", "patch": "版本公告", "experience": "界面与使用体验", "feature": "功能建议", "other": "其他"}

func normalizeFeedback(v FeedbackInput) (FeedbackInput, error) {
	if v.Kind == "" {
		v.Kind = "correction"
	}
	if v.Kind != "correction" && v.Kind != "suggestion" {
		return v, ErrInvalid
	}
	if !feedbackRequestRE.MatchString(v.RequestID) || feedbackCategories[v.Category] == "" {
		return v, ErrInvalid
	}
	fields := []struct {
		p         *string
		min, max  int
		multiline bool
	}{{&v.Title, 4, 100, false}, {&v.Entry, 0, 100, false}, {&v.Patch, 0, 24, false}, {&v.Location, 0, 500, false}, {&v.Body, 10, 4000, true}}
	for _, f := range fields {
		*f.p = strings.TrimSpace(*f.p)
		if !utf8.ValidString(*f.p) || utf8.RuneCountInString(*f.p) < f.min || utf8.RuneCountInString(*f.p) > f.max {
			return v, ErrInvalid
		}
		for _, r := range *f.p {
			if unicode.Is(unicode.Cf, r) || (unicode.IsControl(r) && !(f.multiline && (r == '\n' || r == '\r' || r == '\t'))) {
				return v, ErrInvalid
			}
		}
	}
	if !feedbackPatchRE.MatchString(v.Patch) {
		return v, ErrInvalid
	}
	if v.Location != "" {
		if !strings.HasPrefix(v.Location, "#/") {
			return v, ErrInvalid
		}
		u, e := url.Parse(strings.TrimPrefix(v.Location, "#"))
		if e != nil || !feedbackRouteRE.MatchString(u.Path) || u.Fragment != "" {
			return v, ErrInvalid
		}
		q, e := url.ParseQuery(u.RawQuery)
		if e != nil {
			return v, ErrInvalid
		}
		for k, values := range q {
			if k != "tab" && k != "patch" && k != "item" && k != "augment" && k != "champion" {
				return v, ErrInvalid
			}
			for _, s := range values {
				if len(s) > 80 || strings.ContainsAny(s, "\r\n") {
					return v, ErrInvalid
				}
			}
		}
	}
	return v, nil
}

const feedbackColumns = `f.id,f.request_id,f.kind,f.category,f.title,f.entry_name,f.patch,f.location,f.body,f.status,f.notification,f.created_at,f.updated_at,f.attempts,COALESCE(NULLIF(u.nickname,''),'玩家·'||right(u.id,4)),f.fingerprint,f.lease`

func scanFeedback(row interface{ Scan(...any) error }) (FeedbackReport, error) {
	var f FeedbackReport
	e := row.Scan(&f.ID, &f.RequestID, &f.Kind, &f.Category, &f.Title, &f.Entry, &f.Patch, &f.Location, &f.Body, &f.Status, &f.Notification, &f.CreatedAt, &f.UpdatedAt, &f.Attempts, &f.Nickname, &f.fingerprint, &f.lease)
	return f, dbError(e)
}
func (s *Store) CreateFeedback(ctx context.Context, user string, input FeedbackInput) (FeedbackReport, error) {
	v, e := normalizeFeedback(input)
	if e != nil {
		return FeedbackReport{}, e
	}
	id, e := newID()
	if e != nil {
		return FeedbackReport{}, e
	}
	raw, _ := json.Marshal(v)
	fingerprint := digest(string(raw))
	_, e = s.Pool.Exec(ctx, `INSERT INTO content_reports(id,user_id,request_id,fingerprint,kind,category,title,entry_name,patch,location,body) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT(user_id,request_id) DO NOTHING`, id, user, v.RequestID, fingerprint, v.Kind, v.Category, v.Title, v.Entry, v.Patch, v.Location, v.Body)
	if e != nil {
		return FeedbackReport{}, e
	}
	f, e := scanFeedback(s.Pool.QueryRow(ctx, `SELECT `+feedbackColumns+` FROM content_reports f JOIN users u ON u.id=f.user_id WHERE f.user_id=$1 AND f.request_id=$2`, user, v.RequestID))
	if e == nil && f.fingerprint != fingerprint {
		return FeedbackReport{}, ErrConflict
	}
	if e == nil {
		s.wakeFeedback()
	}
	return f, e
}
func (s *Store) ListFeedback(ctx context.Context, user, status string, page int, admin bool) (FeedbackPage, error) {
	out := FeedbackPage{Items: []FeedbackReport{}, Page: page, PageSize: 20}
	if page < 1 || page > 10000 || (status != "all" && status != "open" && status != "resolved") {
		return out, ErrInvalid
	}
	where := ` WHERE ($1::boolean OR f.user_id=$2) AND ($3='all' OR f.status=$3)`
	if e := s.Pool.QueryRow(ctx, `SELECT count(*) FROM content_reports f`+where, admin, user, status).Scan(&out.Total); e != nil {
		return out, e
	}
	rows, e := s.Pool.Query(ctx, `SELECT `+feedbackColumns+` FROM content_reports f JOIN users u ON u.id=f.user_id`+where+` ORDER BY f.created_at DESC,f.id LIMIT 20 OFFSET $4`, admin, user, status, (page-1)*20)
	if e != nil {
		return out, e
	}
	defer rows.Close()
	for rows.Next() {
		f, e := scanFeedback(rows)
		if e != nil {
			return out, e
		}
		out.Items = append(out.Items, f)
	}
	return out, rows.Err()
}
func (s *Store) UpdateFeedback(ctx context.Context, id, action string) error {
	query := ""
	switch action {
	case "resolve":
		query = `UPDATE content_reports SET status='resolved',updated_at=now() WHERE id=$1`
	case "reopen":
		query = `UPDATE content_reports SET status='open',updated_at=now() WHERE id=$1`
	case "retry":
		query = `UPDATE content_reports SET notification='pending',attempts=0,lease='',next_attempt_at=now(),updated_at=now() WHERE id=$1 AND notification='failed'`
	default:
		return ErrInvalid
	}
	r, e := s.Pool.Exec(ctx, query, id)
	if e != nil {
		return e
	}
	if r.RowsAffected() != 1 {
		return ErrConflict
	}
	if action == "retry" {
		s.wakeFeedback()
	}
	return nil
}
func (s *Store) ClaimFeedback(ctx context.Context) (FeedbackReport, error) {
	lease, e := newID()
	if e != nil {
		return FeedbackReport{}, e
	}
	if _, e = s.Pool.Exec(ctx, `UPDATE content_reports SET notification='failed',lease='' WHERE notification='sending' AND next_attempt_at<=now() AND attempts>=6`); e != nil {
		return FeedbackReport{}, e
	}
	return scanFeedback(s.Pool.QueryRow(ctx, `WITH selected AS (SELECT id FROM content_reports WHERE notification IN ('pending','sending') AND attempts<6 AND next_attempt_at<=now() ORDER BY next_attempt_at,id FOR UPDATE SKIP LOCKED LIMIT 1), claimed AS (UPDATE content_reports f SET notification='sending',lease=$1,attempts=attempts+1,next_attempt_at=now()+interval '90 seconds' FROM selected s WHERE f.id=s.id RETURNING f.*) SELECT `+feedbackColumns+` FROM claimed f JOIN users u ON u.id=f.user_id`, lease))
}
func (s *Store) FinishFeedback(ctx context.Context, f FeedbackReport, sent bool) error {
	next := "pending"
	if sent {
		next = "sent"
	} else if f.Attempts >= 6 {
		next = "failed"
	}
	delay := time.Minute * time.Duration(1<<min(f.Attempts, 8))
	r, e := s.Pool.Exec(ctx, `UPDATE content_reports SET notification=$3,lease='',notified_at=CASE WHEN $3='sent' THEN now() ELSE notified_at END,next_attempt_at=now()+$4*interval '1 second',updated_at=now() WHERE id=$1 AND lease=$2 AND notification='sending'`, f.ID, f.lease, next, int(delay.Seconds()))
	if e != nil {
		return e
	}
	if r.RowsAffected() != 1 {
		return ErrConflict
	}
	return nil
}

type FeedbackSender interface {
	SendFeedback(context.Context, FeedbackReport) error
	FeedbackReady() bool
}
type feedbackQueue interface {
	ClaimFeedback(context.Context) (FeedbackReport, error)
	FinishFeedback(context.Context, FeedbackReport, bool) error
}

func deliverFeedback(ctx context.Context, q feedbackQueue, m FeedbackSender) error {
	f, e := q.ClaimFeedback(ctx)
	if e != nil {
		return e
	}
	send, stop := context.WithTimeout(ctx, 12*time.Second)
	e = m.SendFeedback(send, f)
	stop()
	finish, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	return q.FinishFeedback(finish, f, e == nil)
}
func (s *Store) wakeFeedback() {
	if s.feedbackWake != nil {
		select {
		case s.feedbackWake <- struct{}{}:
		default:
		}
	}
}
func (s *Store) RunFeedbackWorker(ctx context.Context, m FeedbackSender) {
	if m == nil || !m.FeedbackReady() {
		return
	}
	if s.feedbackWake == nil {
		s.feedbackWake = make(chan struct{}, 1)
	}
	timer := time.NewTimer(time.Second)
	defer timer.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-s.feedbackWake:
			if !timer.Stop() {
				select {
				case <-timer.C:
				default:
				}
			}
			timer.Reset(50 * time.Millisecond)
		case <-timer.C:
			delay := time.Second
			e := deliverFeedback(ctx, s, m)
			if errors.Is(e, ErrNotFound) {
				delay = 5 * time.Minute
			} else if e != nil {
				delay = time.Minute
			}
			timer.Reset(delay)
		}
	}
}
func feedbackEmail(f FeedbackReport) (string, string) {
	label := "资料纠错"
	if f.Kind == "suggestion" {
		label = "优化建议"
	}
	subject := "海斗数据 · " + label + " #" + f.ID
	body := fmt.Sprintf("收到一条网站反馈。\n\n编号：%s\n提交者：%s\n类别：%s\n标题：%s\n条目：%s\n版本：%s\n页面：%s\n\n详细说明：\n%s\n\n登录海斗数据 → 站长后台 → 反馈与建议，查看并标记处理。\n", f.ID, f.Nickname, feedbackCategories[f.Category], f.Title, f.Entry, f.Patch, f.Location, f.Body)
	return subject, body
}
