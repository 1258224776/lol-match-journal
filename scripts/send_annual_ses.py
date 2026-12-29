#!/usr/bin/env python3
"""Zero-dependency Tencent Cloud SES (API 3.0) rate-limited mailer with resume log.

Usage:
  1) Send a single test email first:
     TENCENTCLOUD_SECRET_ID=... TENCENTCLOUD_SECRET_KEY=... \
       python3 send_annual_ses.py \
       --region ap-guangzhou \
       --from-addr "海斗数据 <notice@mail.haidoudata.top>" \
       --subject "【海斗数据】说好的最后一把呢？你的 2026 海克斯大乱斗年度总结已生成" \
       --template-id 123456 \
       --test you@qq.com

  2) Dry-run a recipient list:
     python3 send_annual_ses.py --recipients emails.txt --template-id 123456 --dry-run

  3) Send batch with resume protection & rate limit (default 2 emails/sec):
     TENCENTCLOUD_SECRET_ID=... TENCENTCLOUD_SECRET_KEY=... \
       python3 send_annual_ses.py \
       --region ap-guangzhou \
       --from-addr "海斗数据 <notice@mail.haidoudata.top>" \
       --subject "【海斗数据】说好的最后一把呢？你的 2026 海克斯大乱斗年度总结已生成" \
       --template-id 123456 \
       --recipients emails.txt \
       --state sent_annual_2026.jsonl \
       --rate 2.0
"""

import argparse
import datetime
import hashlib
import hmac
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path


SERVICE = "ses"
HOST = "ses.tencentcloudapi.com"
ENDPOINT = f"https://{HOST}/"
ACTION = "SendEmail"
VERSION = "2020-10-02"


def _sign(key: bytes, msg: str) -> bytes:
    return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()


def call_ses_send_email(
    secret_id: str,
    secret_key: str,
    region: str,
    from_addr: str,
    to_addr: str,
    subject: str,
    template_id: int,
    template_data: dict,
    trigger_type: int = 1,
    timeout: int = 15,
) -> dict:
    payload_obj = {
        "FromEmailAddress": from_addr,
        "Destination": [to_addr],
        "Subject": subject,
        "Template": {
            "TemplateID": template_id,
            "TemplateData": json.dumps(template_data, ensure_ascii=False, separators=(",", ":")),
        },
        "TriggerType": trigger_type,
    }
    payload = json.dumps(payload_obj, ensure_ascii=False, separators=(",", ":"))
    timestamp = int(time.time())
    date = datetime.datetime.fromtimestamp(timestamp, tz=datetime.timezone.utc).strftime("%Y-%m-%d")

    canonical_headers = f"content-type:application/json; charset=utf-8\nhost:{HOST}\nx-tc-action:{ACTION.lower()}\n"
    signed_headers = "content-type;host;x-tc-action"
    hashed_payload = hashlib.sha256(payload.encode("utf-8")).hexdigest()
    canonical_request = f"POST\n/\n\n{canonical_headers}\n{signed_headers}\n{hashed_payload}"

    credential_scope = f"{date}/{SERVICE}/tc3_request"
    string_to_sign = (
        f"TC3-HMAC-SHA256\n{timestamp}\n{credential_scope}\n"
        f"{hashlib.sha256(canonical_request.encode('utf-8')).hexdigest()}"
    )
    secret_date = _sign(("TC3" + secret_key).encode("utf-8"), date)
    secret_service = _sign(secret_date, SERVICE)
    secret_signing = _sign(secret_service, "tc3_request")
    signature = hmac.new(secret_signing, string_to_sign.encode("utf-8"), hashlib.sha256).hexdigest()

    authorization = (
        f"TC3-HMAC-SHA256 Credential={secret_id}/{credential_scope}, "
        f"SignedHeaders={signed_headers}, Signature={signature}"
    )

    headers = {
        "Authorization": authorization,
        "Content-Type": "application/json; charset=utf-8",
        "Host": HOST,
        "X-TC-Action": ACTION,
        "X-TC-Timestamp": str(timestamp),
        "X-TC-Version": VERSION,
        "X-TC-Region": region,
    }

    req = urllib.request.Request(ENDPOINT, data=payload.encode("utf-8"), headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace")
        return {"Response": {"Error": {"Code": f"HTTP_{e.code}", "Message": body}}}


def load_sent_set(state_path: Path) -> set[str]:
    done = set()
    if not state_path.is_file():
        return done
    for line in state_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            rec = json.loads(line)
            if rec.get("status") == "ok" and rec.get("email"):
                done.add(rec["email"].lower())
        except json.JSONDecodeError:
            continue
    return done


def load_recipients(path: Path) -> list[str]:
    seen = set()
    out = []
    for raw in path.read_text(encoding="utf-8").splitlines():
        addr = raw.strip()
        if not addr or addr.startswith("#") or "@" not in addr:
            continue
        key = addr.lower()
        if key not in seen:
            seen.add(key)
            out.append(addr)
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description="Tencent Cloud SES API 3.0 rate-limited sender")
    ap.add_argument("--region", default="ap-guangzhou", help="SES region: ap-guangzhou or ap-hongkong")
    ap.add_argument("--from-addr", default="海斗数据 <notice@mail.haidoudata.top>", help="Approved SES sender address")
    ap.add_argument(
        "--subject",
        default="【海斗数据】说好的最后一把呢？你的 2026 海克斯大乱斗年度总结已生成",
        help="Email subject",
    )
    ap.add_argument("--template-id", type=int, required=True, help="Approved Tencent Cloud SES TemplateID")
    ap.add_argument("--template-data", default="{}", help="JSON object of template variables")
    ap.add_argument("--trigger-type", type=int, default=1, choices=[0, 1], help="0=bulk/marketing, 1=trigger/notice")
    ap.add_argument("--test", help="Send a single test email to this address and exit")
    ap.add_argument("--recipients", help="Path to recipient file (1 email per line)")
    ap.add_argument("--state", default="sent_annual_2026.jsonl", help="Resume log file path")
    ap.add_argument("--rate", type=float, default=2.0, help="Max emails per second (default 2.0)")
    ap.add_argument("--limit", type=int, default=0, help="Optional max emails to send in this run (0=all)")
    ap.add_argument("--dry-run", action="store_true", help="Print plan without sending any email")
    args = ap.parse_args()

    tpl_data = json.loads(args.template_data)
    if args.test:
        targets = [args.test.strip()]
    elif args.recipients:
        targets = load_recipients(Path(args.recipients))
    else:
        print("Error: specify either --test EMAIL or --recipients FILE", file=sys.stderr)
        return 2

    state_path = Path(args.state)
    already_sent = set() if args.test else load_sent_set(state_path)
    pending = [e for e in targets if e.lower() not in already_sent]
    if args.limit > 0:
        pending = pending[: args.limit]

    print(f"Total targets: {len(targets)} | Already sent: {len(already_sent)} | Pending this run: {len(pending)}")
    if args.dry_run:
        for e in pending[:10]:
            print("  [DRY-RUN]", e)
        if len(pending) > 10:
            print(f"  ... and {len(pending) - 10} more")
        return 0

    secret_id = os.environ.get("TENCENTCLOUD_SECRET_ID", "").strip()
    secret_key = os.environ.get("TENCENTCLOUD_SECRET_KEY", "").strip()
    if not secret_id or not secret_key:
        print("Error: set TENCENTCLOUD_SECRET_ID and TENCENTCLOUD_SECRET_KEY env vars", file=sys.stderr)
        return 2

    interval = 1.0 / max(0.1, args.rate)
    ok_count = 0
    err_count = 0

    with state_path.open("a", encoding="utf-8") as logf:
        for idx, addr in enumerate(pending, 1):
            t0 = time.monotonic()
            res = call_ses_send_email(
                secret_id=secret_id,
                secret_key=secret_key,
                region=args.region,
                from_addr=args.from_addr,
                to_addr=addr,
                subject=args.subject,
                template_id=args.template_id,
                template_data=tpl_data,
                trigger_type=args.trigger_type,
            )
            body = res.get("Response", {})
            err = body.get("Error")
            rec = {
                "ts": datetime.datetime.now().isoformat(timespec="seconds"),
                "email": addr,
                "status": "err" if err else "ok",
                "message_id": body.get("MessageId", ""),
                "request_id": body.get("RequestId", ""),
                "error": err,
            }
            if not args.test:
                logf.write(json.dumps(rec, ensure_ascii=False) + "\n")
                logf.flush()
            if err:
                err_count += 1
                print(f"[{idx}/{len(pending)}] ERR  {addr} -> {err.get('Code')}: {err.get('Message')}")
            else:
                ok_count += 1
                print(f"[{idx}/{len(pending)}] OK   {addr} -> MessageId={rec['message_id']}")
            if idx < len(pending):
                sleep_s = interval - (time.monotonic() - t0)
                if sleep_s > 0:
                    time.sleep(sleep_s)

    print(f"Finished: ok={ok_count}, err={err_count}")
    return 0 if err_count == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
