"""Add the RV-v2-only compression include to the existing isolated Nginx locations."""

import argparse
import re
from pathlib import Path


INCLUDE = "include /etc/nginx/snippets/rv-v2-gzip.conf;"
LOCATIONS = (
    r"location ~ ^/rv-v2/static/(.+\.mjs)$ {",
    "location /rv-v2/static/ {",
)


def install(config_path, dry_run=False):
    path = Path(config_path)
    source = path.read_text(encoding="utf-8")
    updated = source
    missing = []
    for marker in LOCATIONS:
        matches = list(re.finditer(re.escape(marker), updated))
        if len(matches) != 1:
            raise SystemExit(f"Expected exactly one Nginx location: {marker}")
        start = matches[0].end()
        block_end = updated.find("\n}", start)
        if block_end < 0:
            raise SystemExit(f"Unclosed Nginx location: {marker}")
        block = updated[start:block_end]
        if INCLUDE in block:
            continue
        updated = updated[:start] + f"\n    {INCLUDE}" + updated[start:]
        missing.append(marker)
    if missing and not dry_run:
        path.write_text(updated, encoding="utf-8")
    return missing


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("config", help="Existing /etc/nginx/snippets/rv-v2.conf")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    changed = install(args.config, dry_run=args.dry_run)
    print(f"RV-v2 compression includes {'would be added' if args.dry_run else 'added'}: {len(changed)}")
