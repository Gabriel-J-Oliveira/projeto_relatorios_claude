---
name: controlsul-design-system
description: Use when designing, implementing, reviewing, or refining UI/UX for the ControlSul ERP or Analytics Lab, including visual identity, components, layout, typography, accessibility, responsive behavior, or motion. Skip backend-only work with no interface impact.
---

# Controlsul Design System

Create interface changes that feel specific to this product and remain consistent with its approved system. Preserve the user's scope and existing behavior; do not turn a visual request into a backend, data, permission, or deployment change.

## Workflow

1. Identify the target (official ERP or isolated Analytics Lab), audience, requested change, and any explicitly approved visual reference.
2. Inspect the relevant implementation and load only the matching reference below. Treat current tokens and components as the source of truth; treat old screenshots, historical docs, and experiments as non-authoritative unless the request approves them.
3. Reuse the existing component and its interaction/state model. Make the smallest coherent change, keep identity and chart settings independent, and avoid adding a dependency without a concrete need.
4. Check the result against the request before polishing: hierarchy, contrast, content fit, responsive behavior, keyboard/focus, and reduced motion. Favor one purposeful visual emphasis over repeated decorative treatment.
5. Inspect a browser rendering when the change is visual and a local preview is available. Capture representative states at the impact-appropriate scale; fix material regressions, not unrelated details.
6. Run focused functional checks plus `git diff --check`. Broaden validation for shared components or high-impact interactions; do not impose a large test suite on a trivial visual adjustment.
7. Report the target, files, checks/evidence, and any unverified or unapproved design decision. Do not publish unless separately authorized.

## References

- Analytics Lab decisions and canonical token/component locations: [references/analytics-lab.md](references/analytics-lab.md).
- Official ERP interface conventions and implementation locations: [references/erp-interface.md](references/erp-interface.md).
- Critique method, antipatterns, and external inspiration provenance: [references/method-and-inspirations.md](references/method-and-inspirations.md).
