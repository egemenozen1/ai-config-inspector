# Design notes

![Three explored directions](directions.png)

Three directions were mocked with the same synthetic data (`directions.html`):

| Direction | Strength | Weakness |
|---|---|---|
| **A · Signal** (instrument panel) | Dense, calm and scannable for daily use; it reads as a precise instrument | Needs strong typography to avoid looking generic |
| **B · Dossier** (editorial / Swiss) | Memorable, prints and shares well | Feels like a static document; weak for interaction-heavy views |
| **C · Topology** (graph-first) | Strongest first impression; shows relationships | Poor for scanning many findings; costs accessibility and GPU |

**Chosen: A · Signal**, with two borrowings: B's editorial headline scale for the verdict, and C's graph as a dedicated, accessible **configuration map** view (HTML nodes over an SVG edge layer) rather than the main layout.

## Identity

- **Mark:** a viewfinder with four corner brackets around a signal dot, meaning "inspect".
- **Palette:** olive graphite as the base (60%), raised olive surfaces (30%) and a lime signal accent (10%), used for the primary action, focus and verified marks. Severity colours (red/amber/blue) are kept separate from the accent, and every severity also has a shape (◆ error, ▲ warning, ● info), so meaning never relies on colour alone.
- **Basis labels:** each finding states whether it comes from a documented rule, a file fact, effective behaviour inferred from documented semantics, or a heuristic. Heuristic marks are drawn dashed.
- **Typography:** system UI fonts only (offline, CSP-safe), with tight display tracking, tabular numerals and monospace for paths, rules and evidence.
- **Motion:** short transform/opacity transitions (bars grow, counts settle, views cross-fade) with no autoplaying loops. Everything respects `prefers-reduced-motion`.
- **Signature visualization:** the *signal strip*, one row per category with one tick per finding, coloured and shaped by severity. You can read it at a glance, and clicking a row filters the findings.

## Constraints

Single self-contained HTML file with no external requests, a hash-pinned CSP and no dependencies. It meets WCAG 2.2 AA contrast targets and is fully keyboard operable.
