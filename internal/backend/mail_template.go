package backend

import (
	"bytes"
	"context"
	"fmt"
	"html"
	"mime"
	"mime/multipart"
	"mime/quotedprintable"
	"net/textproto"
	"time"
)

func codeMailContent(code, action string) (string, string) {
	plain := "您好：\n\n您正在" + action + "，请在海斗数据页面输入以下验证码：\n\n" + code + "\n\n验证码 10 分钟内有效，仅可使用一次。请勿向他人提供此验证码。\n如非您本人发起，请忽略此邮件，账号不会因此发生变更。\n\n海斗数据 HEXTECH DATA\nhttps://haidoudata.top\n本邮件由系统自动发送，请勿直接回复。\n"
	markup := `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:24px 12px;background:#f2f2ec;color:#171717;font-family:Arial,'Microsoft YaHei',sans-serif"><div style="display:none;max-height:0;overflow:hidden">海斗数据邮箱验证，请在 10 分钟内完成操作。</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center"><table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background:#fff;border:2px solid #111"><tr><td style="padding:26px 30px;background:#111;border-bottom:6px solid #ccff00"><span style="font-size:24px;font-weight:bold;color:#fff">海斗数据</span><br><span style="font-size:11px;letter-spacing:3px;color:#ccff00">HEXTECH DATA</span></td></tr><tr><td style="padding:30px"><h1 style="font-size:23px;line-height:1.4;margin:0 0 22px">` + html.EscapeString(action) + `</h1><p style="font-size:15px;line-height:1.8;margin:0 0 20px">您好：<br>请在海斗数据页面输入以下验证码，完成本次操作。</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:22px 12px;background:#f5ffd5;border:2px solid #111"><span style="font-size:11px;letter-spacing:2px;color:#555">邮箱验证码</span><br><strong style="display:inline-block;margin-top:10px;font-family:Consolas,monospace;font-size:36px;letter-spacing:8px;color:#111">` + html.EscapeString(code) + `</strong></td></tr></table><p style="font-size:14px;line-height:1.8;margin:18px 0 0">有效期 <strong>10 分钟</strong>，仅可使用一次。<br>请勿向他人提供此验证码。</p><p style="font-size:13px;line-height:1.8;color:#666;margin:22px 0 0;padding-top:20px;border-top:1px solid #ddd">如非您本人发起，请忽略此邮件，账号不会因此发生变更。</p></td></tr><tr><td style="padding:18px 30px;background:#f5f5f1;border-top:1px solid #ddd;font-size:12px;line-height:1.8;color:#666"><a href="https://haidoudata.top" style="color:#111;font-weight:bold;text-decoration:none">海斗数据 · haidoudata.top</a><br>本邮件由系统自动发送，请勿直接回复。</td></tr></table></td></tr></table></body></html>`
	return plain, markup
}
func codeMailMessage(from, to, code, action string) ([]byte, error) {
	if _, err := normalizeEmail(from); err != nil {
		return nil, err
	}
	if _, err := normalizeEmail(to); err != nil {
		return nil, err
	}
	if !emailCodeRE.MatchString(code) {
		return nil, ErrInvalid
	}
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	plain, markup := codeMailContent(code, action)
	for _, part := range []struct{ kind, value string }{{"text/plain", plain}, {"text/html", markup}} {
		header := textproto.MIMEHeader{}
		header.Set("Content-Type", part.kind+"; charset=UTF-8")
		header.Set("Content-Transfer-Encoding", "quoted-printable")
		out, err := writer.CreatePart(header)
		if err != nil {
			return nil, err
		}
		enc := quotedprintable.NewWriter(out)
		if _, err = enc.Write([]byte(part.value)); err != nil {
			return nil, err
		}
		if err = enc.Close(); err != nil {
			return nil, err
		}
	}
	if err := writer.Close(); err != nil {
		return nil, err
	}
	id, err := newID()
	if err != nil {
		return nil, err
	}
	var result bytes.Buffer
	fmt.Fprintf(&result, "From: %s <%s>\r\nTo: %s\r\nSubject: %s\r\nDate: %s\r\nMessage-ID: <%s@haidoudata.top>\r\nMIME-Version: 1.0\r\nContent-Type: multipart/alternative; boundary=%q\r\n\r\n", mime.QEncoding.Encode("utf-8", "海斗数据"), from, to, mime.QEncoding.Encode("utf-8", "【海斗数据】"+action+"验证码"), time.Now().Format(time.RFC1123Z), id, writer.Boundary())
	result.Write(body.Bytes())
	return result.Bytes(), nil
}
func (m *smtpMailer) sendCode(ctx context.Context, to, code, action string) error {
	message, err := codeMailMessage(m.config.From, to, code, action)
	if err != nil {
		return err
	}
	return m.sendMessage(ctx, to, message)
}
