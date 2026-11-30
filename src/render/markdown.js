// Markdown export (sanitized: built from the already-redacted report model).

const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

export function renderMarkdown(report) {
  const s = report.summary;
  const L = [];
  L.push(`# AI Config Inspector report — ${report.project.name}`);
  L.push('');
  L.push(`Generated ${report.generatedAt} by ai-config-inspector ${report.tool.version}. Values that may be private are redacted.`);
  L.push('');
  L.push('| Errors | Warnings | Info | Verified | Heuristic | Files |');
  L.push('|---:|---:|---:|---:|---:|---:|');
  L.push(`| ${s.errors} | ${s.warnings} | ${s.infos} | ${s.verified} | ${s.heuristic} | ${s.files} |`);
  L.push('');
  const a = report.agents;
  L.push('## Agents');
  L.push('');
  if (a.claude.detected) L.push(`- **Claude Code** — ≈${a.claude.tokens.toLocaleString('en-US')} tokens of instructions loaded at session start (${a.claude.files.join(', ') || 'none'}).`);
  if (a.codex.detected) L.push(`- **Codex** — ≈${a.codex.tokens.toLocaleString('en-US')} tokens; AGENTS chain ${(a.codex.bytes / 1024).toFixed(1)} of ${(a.codex.maxBytes / 1024).toFixed(0)} KiB (${a.codex.files.join(', ') || 'none'}).`);
  if (!a.claude.detected && !a.codex.detected) L.push('- No Claude Code or Codex configuration found.');
  L.push('');
  L.push('## Findings');
  L.push('');
  if (!report.findings.length) L.push('No findings.');
  for (const f of report.findings) {
    L.push(`### ${f.severity.toUpperCase()} · ${f.title}`);
    L.push('');
    L.push(`- **Location:** \`${f.file || 'project'}${f.line ? `:${f.line}` : ''}\``);
    L.push(`- **Rule:** \`${f.ruleId}\` (${f.basis || f.confidence}, ${report.categories[f.category] || f.category})`);
    L.push(`- **Finding:** ${f.message}`);
    if (f.suggestion) L.push(`- **Suggestion:** ${f.suggestion.replace(/\n/g, ' ')}`);
    L.push(`- **Why it matters:** ${f.why}`);
    if (f.docs) L.push(`- **Docs:** ${f.docs}`);
    if (f.evidence.length) {
      L.push('');
      L.push('```text');
      for (const l of f.evidence) L.push(`${l.hl ? '>' : ' '} ${String(l.n).padStart(4)} | ${l.text}`);
      L.push('```');
    }
    L.push('');
  }
  if (report.permissions.length) {
    L.push('## Permission rules');
    L.push('');
    L.push('| List | Rule | Status | Source |');
    L.push('|---|---|---|---|');
    for (const p of report.permissions) L.push(`| ${p.list} | \`${esc(p.rule)}\` | ${p.status}${p.notes.length ? ` — ${esc(p.notes.join('; '))}` : ''} | ${esc(p.source)}:${p.line ?? ''} |`);
    L.push('');
  }
  if (report.mcp.length) {
    L.push('## MCP servers');
    L.push('');
    L.push('| Agent | Name | Transport | Target | Env vars | Source |');
    L.push('|---|---|---|---|---|---|');
    for (const m of report.mcp) L.push(`| ${m.agent} | ${esc(m.name)} | ${esc(m.transport)} | \`${esc(m.target)}\` | ${esc([...(m.envVars || []), ...(m.envKeys || [])].join(', '))} | ${esc(m.source)} |`);
    L.push('');
  }
  if (report.hooks.length) {
    L.push('## Hooks');
    L.push('');
    L.push('| Event | Matcher | Type | Action | Source |');
    L.push('|---|---|---|---|---|');
    for (const h of report.hooks) L.push(`| ${esc(h.event)} | ${esc(h.matcher) || '*'} | ${esc(h.type)} | \`${esc(h.action)}\` | ${esc(h.source)}:${h.line ?? ''} |`);
    L.push('');
  }
  return L.join('\n') + '\n';
}
