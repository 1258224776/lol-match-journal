package backend

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"mime"
	"mime/quotedprintable"
	"net"
	"net/smtp"
	"os"
	"strconv"
	"strings"
	"time"
)

type MailSender interface {
	SendCode(context.Context, string, string, string) error
}
type SMTPConfig struct {
	Host     string `json:"host"`
	Port     int    `json:"port"`
	Username string `json:"username"`
	Password string `json:"password"`
	From     string `json:"from"`
}
type smtpMailer struct {
	config     SMTPConfig
	feedbackTo string
}

// An absent secret disables email features without preventing ordinary login.
func LoadSMTPMailer(path string) (MailSender, error) {
	b, e := os.ReadFile(path)
	if errors.Is(e, os.ErrNotExist) {
		return nil, nil
	}
	if e != nil {
		return nil, fmt.Errorf("cannot read SMTP config")
	}
	var c SMTPConfig
	if json.Unmarshal(b, &c) != nil {
		return nil, fmt.Errorf("invalid SMTP config JSON")
	}
	address, e := normalizeEmail(c.From)
	if e != nil || address != c.From || c.Host == "" || strings.ContainsAny(c.Host, "\r\n /:") || (c.Port != 465 && c.Port != 587) || c.Username == "" || c.Password == "" {
		return nil, fmt.Errorf("invalid SMTP config fields")
	}
	return &smtpMailer{config: c}, nil
}
func (m *smtpMailer) SendCode(ctx context.Context, to, code, purpose string) error {
	if _, e := normalizeEmail(to); e != nil {
		return e
	}
	if len(code) != 6 || strings.Trim(code, "0123456789") != "" {
		return ErrInvalid
	}
	action := "绑定邮箱"
	if purpose == "reset" {
		action = "重置网站密码"
	}
	return m.sendText(ctx, to, "海斗数据 · "+action+"验证码", "你的验证码："+code+"\n\n用于"+action+"，10 分钟内有效，只能使用一次。\n如非本人操作，请忽略此邮件。\n", "")
}
func ConfigureFeedbackMailer(sender MailSender, to string) (FeedbackSender, error) {
	if to == "" {
		return nil, nil
	}
	address, e := normalizeEmail(to)
	if e != nil {
		return nil, e
	}
	m, ok := sender.(*smtpMailer)
	if !ok {
		return nil, fmt.Errorf("feedback requires configured SMTP")
	}
	m.feedbackTo = address
	return m, nil
}
func (m *smtpMailer) FeedbackReady() bool { return m.feedbackTo != "" }
func (m *smtpMailer) SendFeedback(ctx context.Context, f FeedbackReport) error {
	if !m.FeedbackReady() || !identityPattern.MatchString(f.ID) {
		return ErrInvalid
	}
	subject, body := feedbackEmail(f)
	return m.sendText(ctx, m.feedbackTo, subject, body, "<feedback-"+f.ID+"@haidou.local>")
}
func smtpMessage(from, to, subject, body, messageID string) ([]byte, error) {
	if _, e := normalizeEmail(from); e != nil {
		return nil, e
	}
	if _, e := normalizeEmail(to); e != nil {
		return nil, e
	}
	if strings.ContainsAny(subject+messageID, "\r\n") {
		return nil, ErrInvalid
	}
	var b bytes.Buffer
	fmt.Fprintf(&b, "From: %s\r\nTo: %s\r\nSubject: %s\r\nDate: %s\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: quoted-printable\r\n", from, to, mime.QEncoding.Encode("utf-8", subject), time.Now().Format(time.RFC1123Z))
	if messageID != "" {
		fmt.Fprintf(&b, "Message-ID: %s\r\n", messageID)
	}
	b.WriteString("\r\n")
	writer := quotedprintable.NewWriter(&b)
	if _, e := writer.Write([]byte(body)); e != nil {
		return nil, e
	}
	if e := writer.Close(); e != nil {
		return nil, e
	}
	return b.Bytes(), nil
}
func (m *smtpMailer) sendText(ctx context.Context, to, subject, body, messageID string) error {
	c := m.config
	message, e := smtpMessage(c.From, to, subject, body, messageID)
	if e != nil {
		return e
	}
	addr := net.JoinHostPort(c.Host, strconv.Itoa(c.Port))
	tlsConfig := &tls.Config{ServerName: c.Host, MinVersion: tls.VersionTLS12}
	d := net.Dialer{Timeout: 5 * time.Second}
	var conn net.Conn
	if c.Port == 465 {
		conn, e = (&tls.Dialer{NetDialer: &d, Config: tlsConfig}).DialContext(ctx, "tcp", addr)
	} else {
		conn, e = d.DialContext(ctx, "tcp", addr)
	}
	if e != nil {
		return errors.New("mail connection unavailable")
	}
	defer conn.Close()
	deadline := time.Now().Add(8 * time.Second)
	if v, ok := ctx.Deadline(); ok && v.Before(deadline) {
		deadline = v
	}
	conn.SetDeadline(deadline)
	client, e := smtp.NewClient(conn, c.Host)
	if e != nil {
		return errors.New("mail greeting failed")
	}
	defer client.Close()
	if c.Port == 587 {
		if e = client.StartTLS(tlsConfig); e != nil {
			return errors.New("mail TLS failed")
		}
	}
	if e = client.Auth(smtp.PlainAuth("", c.Username, c.Password, c.Host)); e != nil {
		return errors.New("mail authentication failed")
	}
	if e = client.Mail(c.From); e != nil {
		return errors.New("mail sender rejected")
	}
	if e = client.Rcpt(to); e != nil {
		return errors.New("mail recipient rejected")
	}
	w, e := client.Data()
	if e != nil {
		return errors.New("mail message rejected")
	}
	if _, e = w.Write(message); e != nil {
		return errors.New("mail write failed")
	}
	if e = w.Close(); e != nil {
		return errors.New("mail submission failed")
	}
	// DATA acceptance is the handoff. A failed QUIT does not make delivery unconfirmed.
	_ = client.Quit()
	return nil
}
