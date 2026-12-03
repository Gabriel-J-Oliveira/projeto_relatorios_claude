#!/bin/bash
set -euo pipefail
umask 077

stage=${1:?provide private upload directory}
release=/opt/analytics-lab-01
service=analytics-lab-01.service
unit=/etc/systemd/system/$service
snippet=/etc/nginx/snippets/analytics-lab-01.conf
passwords=/etc/nginx/analytics-lab-01.htpasswd
site=$(readlink -f /etc/nginx/sites-enabled/app_relatorios)
backup=/etc/nginx/sites-available/app_relatorios.before-analytics-lab-01
[[ $(id -u) == 0 && -d "$stage" && "$site" == /etc/nginx/sites-available/* ]]
for item in "$release" "$unit" "$snippet" "$passwords" "$backup"; do
    [[ ! -e "$item" ]] || { echo "Already exists: $item" >&2; exit 1; }
done
[[ -z $(ss -ltnH 'sport = :18081') ]]
nginx -t
main_pid=$(systemctl show app_relatorios -p MainPID --value)
[[ "$main_pid" != 0 ]]
curl -ksSf --max-time 10 -o /dev/null https://relatorios.control.local/login/

install -d -m 0755 "$release"
tar --no-same-owner --no-same-permissions -xf "$stage/lab.tar.gz" -C "$release"
chmod -R a+rX "$release"/analytics_lab
install -m 0644 "$stage/REVISION" "$release/REVISION"
python3 -m venv "$release/venv"
"$release/venv/bin/pip" --disable-pip-version-check install -q -r "$release/analytics_lab/requirements.txt"
chmod -R a+rX "$release/venv"
(cd "$release" && PYTHONDONTWRITEBYTECODE=1 venv/bin/python -m django check --settings=analytics_lab.settings)

install -m 0644 "$release/analytics_lab/deploy/$service" "$unit"
install -m 0640 -o root -g www-data "$stage/htpasswd" "$passwords"
install -m 0644 "$release/analytics_lab/deploy/analytics-lab-01.nginx" "$snippet"
install -m 0600 "$site" "$backup"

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
[[ $(curl -ksS --max-time 10 -o /dev/null -w '%{http_code}' https://relatorios.control.local/analytics-lab/) == 401 ]]
[[ $(curl -ksS --max-time 10 -o /dev/null -w '%{http_code}' https://relatorios.control.local/analytics-lab/lab-static/data.mjs) == 401 ]]
curl -ksSf --max-time 10 -o /dev/null https://relatorios.control.local/login/
[[ $(systemctl show app_relatorios -p MainPID --value) == "$main_pid" ]]
trap - ERR
systemctl is-active "$service" app_relatorios nginx
ss -ltnH 'sport = :18081'
