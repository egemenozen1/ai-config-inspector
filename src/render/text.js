// Terminal renderer.

const codes = { reset: 0, bold: 1, dim: 2, red: 31, yellow: 33, blue: 34, magenta: 35, cyan: 36, gray: 90, green: 32 };

export function renderText(report, { color = false, verbose = false } = {}) {
  const c = (name, s) => (color ? `\x1b[${codes[name]}m${s}\x1b[0m` : s);
  const sev = { error: c('red', '✖ error  '), warning: c('yellow', '▲ warning'), info: c('blue', '● info   ') };
  const out = [];
  const s = report.summary;
  out.push(c('bold', `AI Config Inspector ${report.tool.version}`) + c('gray', `  ·  ${report.project.name}`));
  const agents = [];
  if (report.agents.claude.detected) agents.push(`Claude Code ≈${report.agents.claude.tokens.toLocaleString('en-US')} tok/session`);
  if (report.agents.codex.detected) agents.push(`Codex ≈${report.agents.codex.tokens.toLocaleString('en-US')} tok/session`);
  out.push(c('gray', `${s.files} config files · ${agents.join(' · ') || 'no agent configuration found'}`));
  out.push('');

  if (!report.findings.length) {
    out.push(c('green', '✔ No findings.'));
  }
  let lastFile;
  for (const f of report.findings) {
    if (f.file !== lastFile) {
      out.push(c('bold', f.file || '(project)'));
      lastFile = f.file;
    }
    const loc = f.line ? c('gray', `:${f.line}`.padEnd(5)) : '     ';
    const conf = f.confidence === 'verified' ? c('cyan', 'verified ') : c('magenta', 'heuristic');
    out.push(`  ${loc} ${sev[f.severity]} ${conf}  ${f.message} ${c('gray', `[${f.ruleId}]`)}`);
    if (f.suggestion) out.push(`  ${' '.repeat(5)} ${c('green', '→')} ${f.suggestion.split('\n').join('\n         ')}`);
    if (verbose && f.evidence.length) {
      for (const l of f.evidence) out.push(c(l.hl ? 'reset' : 'gray', `        ${String(l.n).padStart(4)} │ ${l.text}`));
    }
  }
  out.push('');
  const parts = [
    c(s.errors ? 'red' : 'gray', `${s.errors} error${s.errors === 1 ? '' : 's'}`),
    c(s.warnings ? 'yellow' : 'gray', `${s.warnings} warning${s.warnings === 1 ? '' : 's'}`),
    c('gray', `${s.infos} info`),
  ];
  out.push(`${parts.join(', ')}  ${c('gray', `(${s.verified} verified, ${s.heuristic} heuristic)`)}`);
  return out.join('\n') + '\n';
}
