# Motion Profile — ERP Premium Corporate

This profile records observed and approved motion for the official ERP. It is project-local guidance, not a global default for other products. Inspect the current implementation before changing it; the repository source remains authoritative.

## Current ERP implementation

| Interaction | Observed behavior | Source |
|---|---|---|
| Navbar button feedback | 150 ms transition/press response | `static/css/motion.css` (`--rv-motion-fast`) |
| Theme icon change | 150 ms outgoing, up to 200 ms incoming | `static/css/motion.css` |
| Profile/notification menus | 200 ms opacity, scale, and vertical transition | `static/css/motion.css` (`--rv-motion-standard`) |
| Theme change | 850 ms circular View Transition reveal, originating at the existing theme button | `static/css/motion.css`, `static/js/motion.js`; `tests_js/motion_browser.cjs` |
| Reduced motion | Transition durations become 0; theme update remains functional and skips the native reveal | CSS media query and `motion.js` |
| Consecutive theme input | Latest requested theme is retained while the current snapshot settles | `static/js/motion.js` |

The 850 ms theme reveal is specifically approved and must not be shortened as part of generic tuning. Do not infer other product durations from the motion browser-test recording waits; those waits let CSS animations finish and are not duration tokens.

The ERP currently uses CSS and the browser View Transition API for these navbar interactions. Do not introduce GSAP solely because the separate Analytics Lab uses it. The Lab's GSAP/Flip implementation is documented in `docs/analytics-lab/analytics-lab-08.md` and is not the ERP runtime.

## Starting points for future ERP motion

The requested reference values are starting points, not approved universal rules:

| Interaction | Starting point | Current status |
|---|---:|---|
| Microinteractions | 150 ms | Matches current fast token |
| Dropdowns/popovers | 250 ms | Proposal only; existing navbar menus use 200 ms |
| Panel expansion | 400 ms | Proposal only; do not assume an existing global token |
| Navigation transition | 550 ms | Proposal only; preserve any specifically approved transition such as the 850 ms theme reveal |
| Entrance choreography | 700 ms | Proposal only; use only when it improves orientation and does not delay work |

Calibrate to distance, hierarchy, input device, repetition, and perceived latency. Preserve approved component-specific timing unless the user requests a change.

## Future NightOwl direction

“Precision Corporate” is a proposal for future NightOwl work, not an established visual system. Initial reference points from the project brief are 100 ms microinteractions, 180 ms dropdowns/popovers, 250 ms panel expansion, 300 ms navigation, and 350 ms entrance choreography. Confirm NightOwl's own stack, motion profile, accessibility requirements, and existing implementation before applying any value. This task does not modify or presume access to that project.

Keep this profile focused on motion. Colors, typography, and visual identity belong to the relevant project's design-system references.
