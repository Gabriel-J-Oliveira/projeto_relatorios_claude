---
name: analytics-dashboard
description: "Use when designing, building, or reviewing interactive analytical dashboards, KPI systems, charts, filters, cross-filtering, maps, or drill-down flows. Skip visual identity-only work and backend-only changes."
---

# Analytics Dashboard

Help users move from a trustworthy summary to the records and context that explain it. Establish the audience, analytical question, grain, measures, dimensions, and comparison basis before choosing visual forms.

## Workflow

1. Identify the questions users need to answer and the records that should substantiate each answer.
2. Define metric semantics: population, grain, unit, denominator, time basis, status inclusion, and missing/zero behavior.
3. Choose a compact hierarchy: headline measures first, then trends or composition, then contextual breakdowns and record-level exploration.
4. Design filters and interactions with explicit scope and combination behavior. Keep selections visible, reversible, and consistent across linked views.
5. Preserve the path from overview through selection and breakdown to the underlying records. Reconcile detail results to the same dataset and filters as their source metric.
6. Specify meaningful loading, empty, zero, error, and partial-data states; do not make unavailable information look like zero.
7. Validate representative ranges, comparisons, selections, responsive sizes, keyboard use, and accessible non-color cues in proportion to risk.

## References

- Read [visual analytics](references/visual-analytics.md) when selecting charts, filters, maps, or drill-down behavior.
- Read [metric and data contracts](references/metric-data-contracts.md) when a dashboard combines metrics, comparisons, aggregations, or record-level detail.
- Read [research and provenance](references/research-and-provenance.md) for evaluated public references and licensing notes.
- In a project with local dashboard guidance, read only the relevant project profile. For this ERP repository, see [`docs/ai/analytics-lab-dashboard.md`](../../../docs/ai/analytics-lab-dashboard.md); it describes a fictional-data prototype and is not a general rule.

Use the target project's existing design system and motion profile when relevant; this Skill does not set visual identity, animation language, library, or product-specific business rules.
