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
bash "$release/analytics_lab/deploy/activate.sh"
[[ $(systemctl show app_relatorios -p MainPID --value) == "$main_pid" ]]
