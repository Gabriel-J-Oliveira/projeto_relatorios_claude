# Metric and Data Contracts

Use a compact contract for every headline or chart metric. Record only fields that affect interpretation:

| Contract item | Question |
|---|---|
| Population | Which records qualify, and which statuses or exclusions apply? |
| Grain | What does one row or one counted entity represent? |
| Measure | Is it a sum, distinct count, average, rate, balance, or estimate? |
| Denominator | Which entities are included; what happens when the denominator is zero? |
| Unit | Currency, count, distance, duration, percentage, or another unit? |
| Time | Which event date, timezone, interval boundaries, and grouping are used? |
| Missingness | Is an absent value unknown, not applicable, unavailable, or genuinely zero? |
| Comparison | Which reference interval/population is aligned, and how are differences computed? |

## Cross-view consistency

- Derive KPIs, charts, and record details from the same declared population and filter state. Make deliberate exceptions explicit, such as a whole-report value remaining unchanged when a line-item category filter is applied.
- A distinct count must not be reconstructed by summing groups when entities can appear in multiple groups. A mean must retain its denominator; do not average subgroup means without weighting.
- Ensure that drill-down rows reconcile to the displayed aggregation at the stated grain. If sampling, top-N truncation, or pagination prevents full reconciliation, disclose it.
- Align comparison windows by a documented rule. Do not compare unmatched partial and complete periods without labeling the difference.
- Keep currency and precision in exact numeric form through aggregation. Round for display only, and state any estimation or allocation method.
- Define how nulls, missing dates, duplicate identifiers, and late-arriving records are treated before presenting totals or changes.

## Change validation

When a filter, comparison, or grouping changes, verify at least one hand-calculated example across the KPI, chart, and detail records. Include edge cases for no qualifying rows, a valid zero, a zero denominator, missing comparison data, and overlapping groups when applicable.
