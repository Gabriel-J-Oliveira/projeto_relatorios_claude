# Analytics Lab Dashboard — Project Profile

This file records project-specific semantics for the experimental Analytics Lab. It is not a reusable business model and must not be applied to the official ERP dashboard without separate authorization and validation.

## Boundary and runtime

- The Lab is an isolated prototype on `feature/analytics-lab-01`, served under `/analytics-lab/` by `analytics-lab-01.service`. It uses a dummy Django database backend and fictional browser-side seed data; it does not import ERP settings, sessions, credentials, models, or real records.
- The seed is defined in `analytics_lab/assets/lab-static/data.mjs`. The current documented dataset contains 18 months (June 2025–November 2026), 1,500 fictional reports, 8,000 expenses, 45 technicians, 100 clients, and four fictional companies.
- ECharts 5.6.0 renders charts. The application code and the `docs/analytics-lab/` decision records are authoritative; do not copy token values or visual identity into this Skill.

## Main code and validation map

| Concern | Location |
|---|---|
| Seed, dimensions, measures, aggregation and comparison helpers | `analytics_lab/assets/lab-static/data.mjs` |
| Dashboard state, global/contextual filters, cross-filtering, KPI and detail flow | `analytics_lab/assets/lab-static/lab.mjs` |
| ECharts families, maps, trends, sparklines and visual mapping | `analytics_lab/assets/lab-static/charts.mjs` |
| Chart-family styles and saved preferences | `analytics_lab/assets/lab-static/chart-styles.mjs`, `chart-studio.mjs` |
| Global identity and visual tokens | `analytics_lab/assets/lab-static/identity.mjs`, `identity.css`, `lab.css` |
| Seed/aggregation and chart style tests | `analytics_lab/test_data.mjs`, `analytics_lab/test_chart_styles.mjs` |
| Spotlight and view-interaction browser tests | `analytics_lab/test_metric_spotlight_browser.cjs`, `analytics_lab/test_connected_tabs_browser.cjs` |
| Isolated Lab runbook and package boundary | `docs/analytics-lab/README.md` |

Run only relevant checks from the README. Browser artifacts use fictional data and remain local; a Lab release must not restart the official ERP service.

## Data semantics that must remain coherent

- One report represents a trip with one or two visits. Expenses refer to visit, trip, and report; a selected category or expense can represent only part of a trip.
- Monetary values aggregate in cents and round only for display. Distinct counts and averages retain their own denominators; they are not additive partitions and are not valid donut/treemap parts.
- Report-period filters use report start date. Comparison windows align equivalent positions and tooltips show the actual reference dates.
- Global filters, chart cross-selections, and saved local preset filters combine by intersection and remain visibly removable. A map selection is staged locally until applied. Top-N record navigation is limited to displayed groups.
- Whole-report value and distance bands remain report-level values even when line-item selections are made. Approved amounts, removed amounts, and pending review have distinct meanings; requested-minus-approved can include undecided amounts.
- No denominator is shown as unavailable, not as zero. A region without records differs from records whose metric is zero.
- Geographic aggregation uses IBGE municipality codes and generalized official meshes. Proportional markers use geometry bounding-box centroids, not actual visit coordinates; do not describe them as precise trip locations.
- Financial comparison deltas reconcile by category to the overall difference using the same selection. Without a comparison period, do not imply estimated deltas.

## Interaction contracts

- KPI body navigates to/highlights its persistent chart; the explicit **Explorar** action opens one Metric Spotlight. Changing filters, comparison, theme, or Chart Studio settings preserves the open metric.
- The Spotlight's record details inherit the active interval and filters. Popup-local search/filter/sort/page state does not change the dashboard.
- Cross-filtering adds or toggles a visible selection; it must not silently alter unrelated populations. A detail route should preserve its source metric and context.
- Chart Studio stores styles independently from the global identity, filters, and data. A preview is not an applied setting; preserve existing individual/family/global scopes and export/import compatibility.
- The five connected tabs retain global filters, cross-filters, Spotlight, and chart settings. ECharts instances must be resized after layout changes. Reduced motion removes movement, not functionality.

## Decision records

Use `docs/analytics-lab/README.md` as the index, then load only the relevant iteration record (for example `visao-geral-02.md`, `chart-studio-03.md`, `analytics-lab-07.md`, `analytics-lab-08.md`, or `analytics-lab-10.md`). Design identity and motion details belong to `controlsul-design-system` and the Lab motion profile, not this dashboard semantics guide.
