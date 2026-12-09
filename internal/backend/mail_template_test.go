package backend

import (
	"bytes"
	"io"
	"mime"
	"mime/multipart"
	"net/mail"
	"os"
	"strings"
	"testing"
)

func TestCodeMailMultipart(t *testing.T) {
	raw, err := codeMailMessage("sender@example.com", "to@example.com", "123456", "注册海斗数据账号")
	if err != nil {
		t.Fatal(err)
	}
	m, err := mail.ReadMessage(bytes.NewReader(raw))
	if err != nil {
		t.Fatal(err)
	}
	kind, param, err := mime.ParseMediaType(m.Header.Get("Content-Type"))
	if err != nil || kind != "multipart/alternative" {
		t.Fatal("multipart missing")
	}
	reader := multipart.NewReader(m.Body, param["boundary"])
	for _, kind := range []string{"text/plain", "text/html"} {
		p, err := reader.NextPart()
		if err != nil {
			t.Fatal(err)
		}
		data, _ := io.ReadAll(p)
		if !strings.HasPrefix(p.Header.Get("Content-Type"), kind) || !bytes.Contains(data, []byte("123456")) || !bytes.Contains(data, []byte("10 分钟")) {
			t.Fatal("missing readable code or expiry")
		}
		if kind == "text/html" && bytes.Contains(data, []byte("<script")) {
			t.Fatal("active email content")
		}
		if kind == "text/html" && os.Getenv("MAIL_PREVIEW_PATH") != "" { if err:=os.WriteFile(os.Getenv("MAIL_PREVIEW_PATH"),data,0644);err!=nil{t.Fatal(err)} }
	}
	if _, err = reader.NextPart(); err != io.EOF {
		t.Fatal("unexpected part")
	}
	if _, err = codeMailMessage("sender@example.com", "to@example.com", "<bad>", "注册"); err == nil {
		t.Fatal("invalid code accepted")
	}
}
