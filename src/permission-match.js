// Permission decision simulator for Claude Code rules.
// Shared verbatim between Node (tests) and the HTML report (inlined; `export`
// keywords are stripped), so it must stay dependency-free and self-contained.
//
// It approximates the documented semantics (code.claude.com/docs/en/permissions):
//   • rules are evaluated deny → ask → allow; the first match wins
//   • Bash: `*` matches any text; a trailing " *" or ":*" also matches the bare command;
//     compound commands (&&, ||, ;, |, &, newlines) are allowed only if every part is allowed
//   • Read/Edit path patterns are gitignore-style; a Read deny also blocks Edit and Write
//   • WebFetch(domain:x) matches the host; "*.x" matches subdomains only
//   • mcp__server / mcp__server__* match every tool of that server
// It is an explanation aid, not a security guarantee.

export function permParse(raw) {
  const s = String(raw || '').trim();
  const open = s.indexOf('(');
  if (open === -1) return /^[A-Za-z0-9_*]+$/.test(s) ? { tool: s, spec: null } : { error: true };
  if (!s.endsWith(')')) return { error: true };
  return { tool: s.slice(0, open).trim(), spec: s.slice(open + 1, -1) };
}

function permEsc(s) {
  return s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
}

export function permBashMatches(spec, command) {
  if (spec === null || spec === '*') return true;
  let p = spec;
  let tail = false;
  if (p.endsWith(':*')) (p = p.slice(0, -2)), (tail = true);
  else if (p.endsWith(' *')) (p = p.slice(0, -2)), (tail = true);
  const re = new RegExp('^' + p.split('*').map(permEsc).join('.*') + (tail ? '(?: .*)?' : '') + '$', 's');
  return re.test(command.trim());
}

function permGlob(pattern) {
  let g = pattern.replace(/^\.\//, '');
  if (g.startsWith('//')) g = g.slice(1);
  else if (g.startsWith('/')) g = g.slice(1);
  const anywhere = !g.includes('/');
  let re = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*' && g[i + 1] === '*') {
      re += g[i + 2] === '/' ? '(?:.*/)?' : '.*';
      i += g[i + 2] === '/' ? 2 : 1;
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += permEsc(c);
  }
  return new RegExp('^' + (anywhere ? '(?:.*/)?' : '') + re + '(?:/.*)?$');
}

export function permPathMatches(spec, filePath) {
  if (spec === null || spec === '*' || spec === '**') return true;
  const p = String(filePath).replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/(?!\/)/, '');
  return permGlob(spec).test(p);
}

function permDomainMatches(spec, target) {
  if (spec === null) return true;
  const m = spec.match(/^domain:(.+)$/);
  if (!m) return spec === target;
  let host = String(target);
  try {
    host = new URL(/^[a-z]+:\/\//i.test(host) ? host : `https://${host}`).hostname;
  } catch {
    /* keep raw */
  }
  host = host.toLowerCase();
  const d = m[1].toLowerCase();
  if (d === '*') return true;
  if (d.startsWith('*.')) return host.endsWith(d.slice(1)) && host !== d.slice(2);
  return host === d;
}

function permMcpMatches(ruleTool, inputTool) {
  if (ruleTool === 'mcp__*') return inputTool.startsWith('mcp__');
  const base = ruleTool.replace(/__\*$/, '');
  if (base.split('__').length === 2) return inputTool === base || inputTool.startsWith(base + '__');
  return ruleTool === inputTool;
}

export function permSplitCompound(command) {
  return command
    .split(/\s*(?:&&|\|\||\|&|[;|&\n])\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Does a single rule match a single (non-compound) call? */
export function permRuleMatches(rule, call) {
  if (!rule || rule.error) return false;
  if (rule.tool.startsWith('mcp__')) return rule.spec === null && permMcpMatches(rule.tool, call.tool);
  const pathTools = ['Read', 'Edit', 'Write', 'NotebookEdit'];
  let sameTool = rule.tool === call.tool;
  // Edit rules govern Write; Read deny rules also block Edit and Write (documented).
  if (!sameTool && rule.tool === 'Edit' && call.tool === 'Write') sameTool = true;
  if (!sameTool && rule.list === 'deny' && rule.tool === 'Read' && (call.tool === 'Edit' || call.tool === 'Write')) sameTool = true;
  if (!sameTool) return false;
  if (rule.tool === 'Bash' || rule.tool === 'PowerShell') return permBashMatches(rule.spec, call.arg || '');
  if (pathTools.includes(rule.tool)) return permPathMatches(rule.spec, call.arg || '');
  if (rule.tool === 'WebFetch') return permDomainMatches(rule.spec, call.arg || '');
  if (rule.spec === null) return true;
  return rule.spec === call.arg || (rule.spec.includes('*') && new RegExp('^' + rule.spec.split('*').map(permEsc).join('.*') + '$').test(call.arg || ''));
}

/**
 * @param {{rule:string,list:'deny'|'ask'|'allow',source:string,line?:number,status?:string}[]} rows
 * @param {string} input e.g. "Bash(git push origin main)", "Read(./.env)", "mcp__github__create_issue"
 */
export function permDecide(rows, input) {
  const call = permParse(input);
  if (call.error || !call.tool) return { decision: 'invalid', match: null, notes: ['Write a tool call such as Bash(npm test) or Read(./.env).'] };
  call.arg = call.spec;
  const usable = rows
    .filter((r) => r.status !== 'invalid' && r.status !== 'ineffective')
    .map((r) => ({ ...r, ...permParse(r.rule), list: r.list }))
    .filter((r) => !r.error);
  const notes = [];
  const isShell = call.tool === 'Bash' || call.tool === 'PowerShell';
  const parts = isShell && call.arg ? permSplitCompound(call.arg) : [call.arg];
  if (isShell && parts.length > 1) notes.push(`Compound command: evaluated as ${parts.length} separate commands.`);
  for (const list of ['deny', 'ask']) {
    for (const part of parts) {
      const hit = usable.find((r) => r.list === list && permRuleMatches(r, { tool: call.tool, arg: part }));
      if (hit) return { decision: list, match: hit, part: parts.length > 1 ? part : null, notes };
    }
  }
  const allowHits = parts.map((part) => usable.find((r) => r.list === 'allow' && permRuleMatches(r, { tool: call.tool, arg: part })));
  if (allowHits.every(Boolean)) return { decision: 'allow', match: allowHits[0], notes };
  if (allowHits.some(Boolean)) notes.push('Only some parts match an allow rule, so the whole command is not pre-approved.');
  notes.push('No rule decides this call: Claude Code falls back to the permission mode (usually it asks).');
  return { decision: 'prompt', match: null, notes };
}
