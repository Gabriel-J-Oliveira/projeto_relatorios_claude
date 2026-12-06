# Visual Analytics

## Match representation to question

- Use aligned bars for category comparison, lines for ordered time, distributions for spread, and scatterplots for relationships. Use a part-to-whole chart only when the categories are few and the whole is meaningful.
- Do not choose a map just because records have geography. Use it when location is part of the question, disclose geographic level and aggregation, and provide a non-map route to the same information.
- Avoid visual encodings that imply precision or ordering the data does not support. Label units and axes, keep comparison scales consistent, and make chart selection explainable.
- Distinguish additive quantities from distinct counts, rates, and averages. Do not stack or sum measures that do not form meaningful parts of a whole.

## KPI hierarchy

- Lead with a small number of measures tied to user decisions. Supporting figures should explain the headline, not compete with it.
- A comparison delta needs a named baseline, aligned interval, sign convention, unit, and treatment of a zero or missing baseline.
- Use a sparkline only when its time series is interpretable and shares the KPI's population and date window. A decorative line with no legible temporal meaning adds noise.
- Keep contextual qualifiers close to the number: period, status scope, currency, denominator, and whether it is requested, approved, estimated, or final.

## Filtering and cross-filtering

- Separate global scope from a local exploration scope. State whether multiple filters intersect, union, or replace one another.
- Show active selections as readable, removable controls. Provide a reliable reset and preserve the user's context when moving between a chart, detail view, and return path.
- Make chart interactions discoverable and reversible. Selection should not silently change the data population of unrelated views.
- A detail table or drill-down should inherit the source selection and disclose inherited and newly added filters.
- If a geographic map has a staged selection, distinguish the previewed region from an applied dashboard filter.

## Drill-down and maps

- Use a progressive path such as overview → comparison or segment → records. Preserve the selected metric, interval, dimension, and filters at each step.
- Explain what a click will do. For top-N views, disclose that records are restricted to the displayed groups when that is the behavior.
- Bind geographic values to stable codes and a documented boundary level. Disclose aggregation and avoid presenting centroids, generalized boundaries, or approximate locations as exact observations.
- Keep "no records", observed zero, suppressed, and unavailable values distinct. Include a table, list, or text summary for users who cannot interpret the map.

## States and accessibility

- Distinguish initial loading, refresh, no data in scope, valid zero, partial data, and failure. Explain the cause when known and provide a recovery action where possible.
- Avoid layout jumps when charts load or update; retain a useful frame and announce status changes without repeatedly reading the whole dashboard.
- Do not encode status or category by color alone. Pair color with labels, symbols, line styles, or direct values where useful.
- Support keyboard access to filters, legends, and selection controls; ensure focus is visible and chart information has an accessible text/table alternative.
- Verify contrast and readable labels at the actual rendered size. Tooltips supplement, rather than exclusively contain, essential information.
