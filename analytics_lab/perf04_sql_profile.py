"""Read-only, low-cardinality SQL timing probe for the RV-v2 dashboard adapter."""

import json
import os
import re
import time
from collections import Counter

import django

django.setup()

from django.contrib.auth import get_user_model
from django.db import connection
from django.test.utils import CaptureQueriesContext

from analytics_lab.dashboard_rows import dashboard_rows


user_name = os.environ.get("RV_V2_PROFILE_USER", "gabriel.postgres")
user = get_user_model().objects.get(username=user_name)
samples = int(os.environ.get("RV_V2_PROFILE_SAMPLES", "5"))
results = []
table_counts = Counter()
table_pattern = re.compile(r"\b(?:FROM|JOIN)\s+[\"`]?([\w.]+)", re.IGNORECASE)

for detail in ("operational", "financial"):
    for index in range(samples):
        started = time.perf_counter()
        with CaptureQueriesContext(connection) as captured:
            rows = list(dashboard_rows(user, financial=detail == "financial"))
        wall_ms = (time.perf_counter() - started) * 1000
        durations = [float(query.get("time") or 0) * 1000 for query in captured.captured_queries]
        for query in captured.captured_queries:
            match = table_pattern.search(query["sql"])
            if match:
                table_counts[(detail, match.group(1))] += 1
        results.append({
            "detail": detail,
            "sample": index + 1,
            "rows": len(rows),
            "wallMs": round(wall_ms, 1),
            "sqlCount": len(captured),
            "sqlCumulativeMs": round(sum(durations), 1),
            "sqlMaxMs": round(max(durations, default=0), 1),
        })

print(json.dumps({
    "samples": results,
    "queryTables": [
        {"detail": detail, "table": table, "count": count}
        for (detail, table), count in table_counts.most_common(20)
    ],
}, separators=(",", ":")))
