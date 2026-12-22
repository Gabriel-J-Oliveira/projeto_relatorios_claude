#!/usr/bin/env bash
set -Eeuo pipefail

if [[ ! -f /etc/rv-v2/rv-v2.env || ! -d /opt/rv-v2/app ]]; then
  echo "Este runner deve executar no host isolado RV-v2." >&2
  exit 2
fi
set -a
source /etc/rv-v2/rv-v2.env
set +a
export DJANGO_SETTINGS_MODULE=rv_v2_local_access
export PYTHONPATH=/etc/rv-v2:/opt/rv-v2/app
cd /opt/rv-v2/app

cleanup() {
  status=$?
  trap - EXIT
  if [[ "$status" -ne 0 ]]; then
    echo "E2E falhou; limpando somente relatórios marcados no banco rv_v2_homol." >&2
  fi
  /opt/rv-v2/venv/bin/python manage.py limpar_relatorios_e2e --confirmar
  exit "$status"
}
trap cleanup EXIT

node analytics_lab/test_integrated_review_browser.cjs
