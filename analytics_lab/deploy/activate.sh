#!/bin/bash
set -euo pipefail

host=relatorios.control.local
site=$(readlink -f /etc/nginx/sites-enabled/app_relatorios)
backup=/etc/nginx/sites-available/app_relatorios.before-analytics-lab-01
service=analytics-lab-01.service
[[ $(id -u) == 0 && "$site" == /etc/nginx/sites-available/* ]]
cmp -s "$backup" "$site" || { echo "Nginx site changed since backup" >&2; exit 1; }
nginx -t
main_pid=$(systemctl show app_relatorios -p MainPID --value)
[[ "$main_pid" != 0 ]]

rollback() {
    cat "$backup" > "$site"
    if nginx -t; then systemctl reload nginx; fi
    systemctl disable --now "$service" || true
}
trap rollback ERR
systemctl daemon-reload
systemctl enable --now "$service"
curl -fsS --retry 5 --retry-connrefused --max-time 8 -o /dev/null http://127.0.0.1:18081/analytics-lab/
python3 - "$site" <<'PY'
from pathlib import Path
import sys

site = Path(sys.argv[1])
text = site.read_text()
anchor = "    location / {\n        proxy_pass http://127.0.0.1:8000;\n"
assert text.count(anchor) == 1 and "analytics-lab-01.conf" not in text
site.write_text(text.replace(anchor, "    include /etc/nginx/snippets/analytics-lab-01.conf;\n\n" + anchor))
PY
nginx -t
systemctl reload nginx

http() {
    curl -ksS --resolve "$host:443:127.0.0.1" --max-time 8 -o /dev/null -w '%{http_code}' "https://$host$1"
}
for attempt in {1..12}; do
    status=$(http /analytics-lab/)
    [[ "$status" != 404 ]] && break
    sleep 1
done
echo "Lab without credentials: HTTP $status"
[[ "$status" == 401 ]]
status=$(http /analytics-lab/lab-static/data.mjs)
echo "Lab asset without credentials: HTTP $status"
[[ "$status" == 401 ]]
[[ $(http /login/) == 200 ]]
[[ $(systemctl show app_relatorios -p MainPID --value) == "$main_pid" ]]
trap - ERR
systemctl is-active "$service" app_relatorios nginx
ss -ltnH 'sport = :18081'
