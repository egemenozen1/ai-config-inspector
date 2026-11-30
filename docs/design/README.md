# Design notes: "Plan Check"

The report is drawn like an **engineering sheet under review**. An inspector does what a plan checker does: reads the drawings and marks them up with a red pen. That one metaphor drives the whole interface, so the visual language explains the configuration instead of decorating it.

![Overview: the elevation drawing](../screenshots/overview.png)

## Why not a dashboard

The first two iterations (`directions.html`) explored an instrument panel ("Signal"), an editorial dossier and a graph-first topology. Signal shipped, but it still read as a generic dark dashboard: cards, a sidebar and tick strips that could belong to any product. Plan Check keeps what worked (shape-coded severity, basis labels, master–detail findings, the permission tester) and replaces the frame around it.

## The drawing set

Every view is a numbered **sheet** with a title, a sheet number and a scale note. A **title block** at the foot of every sheet records the project, inspection time, scope, current sheet and the read-only guarantee.

| Sheet | Drafting idea | What it shows |
|---|---|---|
| 01 Overview · *Cover sheet* | **Elevation** | Each agent drawn as a building. Above ground is what is loaded into context, with floor height proportional to size (minimum one storey); imports are inset mezzanines, and missing or not-loaded files are hatched or dashed. Below ground is the machinery (settings, permissions, hooks, MCP) that shapes behaviour without costing tokens. The Codex tower is a podium (global and root AGENTS.md) with one column per subdirectory chain, and a dashed **height limit** at `project_doc_max_bytes`; anything above it is hatched red. **Bridges** between the towers are cross-agent findings (Δ1, Δ2…). |
| 02 Findings · *Redline schedule* | Schedule + spec sheet | A schedule of marks grouped by file, and an evidence sheet with numbered sections: Observation, Evidence (the offending line wavy-underlined in red), Next action, Why it matters, Certainty, Related. |
| 03 Instructions · *Load order* | Numbered schedule | Import trees with load-order numbers; Codex byte rulers with the limit marked. |
| 04 Permissions · *Section A–A* | Cross-section | Deny, ask and allow drawn as strata. Testing a tool call drops a probe through the layers to the rule that decides it: first match wins. |
| 05 Config map · *Plan view* | Plan | Files, imports, chains and servers in lettered columns (A–D) with orthogonal leader lines. Selecting a node traces its relationships. |
| 06 Hooks & MCP · *Systems* | Riser diagram + schedule | Hooks hang off the session lifecycle like a riser; MCP servers are a schedule with Claude Code and Codex side by side. |
| 07 Files · *Sheet index* | Index | Every inspected file. |

## Visual language

- **Mark:** a section-cut marker, a circle split by a cutting line with a direction arrow. The inspector cuts through configuration to show what it really does. The upper half is the red pen.
- **Themes:** *Cyanotype* (dark, Prussian-blue drafting film) and *Vellum* (light, warm drafting paper). Both carry a faint drafting grid and paper grain. Contrast is verified by `test/design.test.js` (WCAG 2.2 AA: text ≥ 4.5:1 on every surface, graphics ≥ 3:1).
- **Colour roles:** red is reserved for errors and redlines, amber for warnings, graphite for info. Cyan is the drafting pencil, used for focus, selection and the probe. Every severity also has a shape (◆ error, ▲ warning as a revision delta, ● info).
- **Basis as line types:** *documented* is a heavy continuous line, *file fact* a thin continuous line, *inferred* a dashed line and *heuristic* a dotted line, following the drafting convention that line type carries meaning.
- **Typography:** Archivo (variable width and weight, SIL OFL 1.1, embedded) for everything from expanded display numerals to condensed uppercase labels; the system monospace for paths, rules and evidence.
- **Motion:** the elevation is constructed storey by storey, counts settle, bridges fade in, the permission probe drops and highlighted map edges march. All of it is transform or opacity, and all of it is disabled by `prefers-reduced-motion`.

## Constraints

The report is a single self-contained HTML file. It makes no external requests and runs under a hash-pinned CSP (`font-src data:` is the only addition, for the embedded font). It has no runtime dependencies, renders all configuration text with `textContent`, is fully keyboard operable and stacks into a single column on phones; there the bridges become a list of cross-agent links.
