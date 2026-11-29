#!/bin/sh
# Installed as a root-owned Certbot deploy hook. Settings are local, not in Git.
set -eu
. /etc/haidou-https.conf
[ "${RENEWED_LINEAGE:-}" = "/etc/letsencrypt/live/$SITE_DOMAIN" ] || exit 0
test -r "$RENEWED_LINEAGE/fullchain.pem"
test -r "$RENEWED_LINEAGE/privkey.pem"
openssl x509 -in "$RENEWED_LINEAGE/fullchain.pem" -checkend 86400 -noout
cert_key=$(openssl x509 -in "$RENEWED_LINEAGE/fullchain.pem" -pubkey -noout | openssl sha256)
private_key=$(openssl pkey -in "$RENEWED_LINEAGE/privkey.pem" -pubout | openssl sha256)
[ "$cert_key" = "$private_key" ]
tls="$APP_ROOT/nginx/tls"
install -d -m 0750 -o root -g 101 "$tls"
had_old=0
if [ -f "$tls/fullchain.pem" ] && [ -f "$tls/privkey.pem" ]; then
    cp -p "$tls/fullchain.pem" "$tls/fullchain.previous"
    cp -p "$tls/privkey.pem" "$tls/privkey.previous"
    had_old=1
fi
install -m 0644 -o root -g 101 "$RENEWED_LINEAGE/fullchain.pem" "$tls/fullchain.next"
install -m 0640 -o root -g 101 "$RENEWED_LINEAGE/privkey.pem" "$tls/privkey.next"
mv -f "$tls/fullchain.next" "$tls/fullchain.pem"
mv -f "$tls/privkey.next" "$tls/privkey.pem"
if docker exec lol-nginx-1 nginx -t && docker exec lol-nginx-1 nginx -s reload; then
    rm -f "$tls/fullchain.previous" "$tls/privkey.previous"
else
    if [ "$had_old" = 1 ]; then
        mv -f "$tls/fullchain.previous" "$tls/fullchain.pem"
        mv -f "$tls/privkey.previous" "$tls/privkey.pem"
    fi
    exit 1
fi
