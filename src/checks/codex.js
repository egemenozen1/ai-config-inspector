// Codex config.toml checks (learn.chatgpt.com/docs/config-file/config-reference).
import path from 'node:path';
import fs from 'node:fs';
import { lineOf } from '../parsers/index.js';
import { closest } from '../util/text.js';
import { isEnvReference, isSensitiveKey, looksLikeSecret } from '../util/redact.js';
import { checkCodexMcp } from './mcp.js';

export const CODEX_KEYS = [
  'allow_login_shell', 'allow_symlinked_codex_home', 'approval_policy', 'approvals_reviewer', 'background_terminal_max_timeout',
  'chatgpt_base_url', 'check_for_update_on_startup', 'cli_auth_credentials_store', 'compact_prompt', 'default_permissions',
  'developer_instructions', 'disable_paste_burst', 'experimental_compact_prompt_file', 'experimental_use_unified_exec_tool',
  'file_opener', 'forced_chatgpt_workspace_id', 'forced_login_method', 'hide_agent_reasoning', 'instructions', 'log_dir',
  'mcp_oauth_callback_port', 'mcp_oauth_callback_url', 'mcp_oauth_credentials_store', 'mcp_optional_startup_grace_ms', 'model',
  'model_auto_compact_token_limit', 'model_auto_compact_token_limit_scope', 'model_catalog_json', 'model_context_window',
  'model_instructions_file', 'model_post_turn_compact_threshold_percent', 'model_provider', 'model_reasoning_effort',
  'model_reasoning_summary', 'model_verbosity', 'openai_base_url', 'oss_provider', 'personality', 'plan_mode_reasoning_effort',
  'project_root_markers', 'review_model', 'sandbox_mode', 'service_tier', 'show_raw_agent_reasoning', 'sqlite_home',
  'suppress_unstable_features_warning', 'thread_unload_delay_secs', 'tool_output_token_limit', 'web_search',
  'project_doc_max_bytes', 'project_doc_fallback_filenames', 'notify', 'profile', 'profiles',
  'experimental_realtime_ws_base_url', 'apps_mcp_product_sku', 'experimental_network',
  // tables
  'agents', 'analytics', 'apps', 'auto_review', 'browser_use', 'computer_use', 'desktop', 'features', 'feedback', 'goals',
  'history', 'hooks', 'marketplaces', 'mcp_servers', 'memories', 'model_providers', 'notice', 'otel', 'permissions', 'plugins',
  'projects', 'sandbox_workspace_write', 'shell_environment_policy', 'skills', 'tool_suggest', 'tools', 'tui', 'windows',
];

const PROJECT_IGNORED = [
  'openai_base_url', 'chatgpt_base_url', 'apps_mcp_product_sku', 'model_provider', 'model_providers', 'notify', 'profile',
  'profiles', 'experimental_realtime_ws_base_url', 'otel',
];

const APPROVAL = ['on-request', 'never'];
const SANDBOX = ['read-only', 'workspace-write', 'danger-full-access'];
const INHERIT = ['all', 'core', 'none'];
const TRUST = ['trusted', 'untrusted'];
const SWW_KEYS = ['exclude_slash_tmp', 'exclude_tmpdir_env_var', 'network_access', 'writable_roots'];

const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

export const DEFAULT_PROJECT_DOC_MAX_BYTES = 32 * 1024;

export function checkCodexConfig(ctx, file) {
  const v = file.parsed?.value;
  if (typeOf(v) !== 'object') return null;
  const ln = (p) => lineOf(file.parsed, p);
  const isProject = file.scope === 'project';

  for (const key of Object.keys(v)) {
    if (CODEX_KEYS.includes(key)) {
      if (isProject && PROJECT_IGNORED.includes(key))
        ctx.add('codex-project-ignored-key', { file, line: ln([key]), message: `"${key}" is ignored in a project-scoped .codex/config.toml.`, suggestion: 'Move it to ~/.codex/config.toml.' });
      continue;
    }
    const near = closest(key, CODEX_KEYS, 2);
    ctx.add(near ? 'codex-key-typo' : 'codex-unknown-key', { file, line: ln([key]), message: near ? `"${key}" is not a known key. Did you mean "${near}"?` : `"${key}" is not a key this inspector recognizes.`, suggestion: near ? `Rename "${key}" to "${near}".` : undefined });
  }

  // approval_policy
  const ap = v.approval_policy;
  if (ap !== undefined) {
    if (typeof ap === 'string') {
      if (ap === 'on-failure') ctx.add('codex-deprecated-value', { file, line: ln(['approval_policy']), message: 'approval_policy "on-failure" is deprecated.', suggestion: 'Use "on-request".' });
      else if (ap === 'untrusted') ctx.add('codex-unlisted-value', { file, line: ln(['approval_policy']), message: 'approval_policy "untrusted" is not listed in the current reference.', suggestion: 'Check it against your Codex version; current values are "on-request", "never" or a granular table.' });
      else if (!APPROVAL.includes(ap)) {
        const near = closest(ap, [...APPROVAL, 'on-failure'], 3);
        ctx.add('codex-invalid-enum', { file, line: ln(['approval_policy']), message: `approval_policy "${ap}" is not a valid value${near ? `. Did you mean "${near}"?` : '.'}`, suggestion: 'Use "on-request", "never", or { granular = { ... } }.' });
      }
    } else if (typeOf(ap) !== 'object') ctx.add('codex-type-mismatch', { file, line: ln(['approval_policy']), message: `approval_policy must be a string or table, found ${typeOf(ap)}.` });
  }

  // sandbox_mode
  const sm = v.sandbox_mode;
  if (sm !== undefined) {
    if (typeof sm !== 'string') ctx.add('codex-type-mismatch', { file, line: ln(['sandbox_mode']), message: `sandbox_mode must be a string, found ${typeOf(sm)}.` });
    else if (!SANDBOX.includes(sm)) {
      const near = closest(sm, SANDBOX, 4);
      ctx.add('codex-invalid-enum', { file, line: ln(['sandbox_mode']), message: `sandbox_mode "${sm}" is not valid${near ? `. Did you mean "${near}"?` : '.'}`, suggestion: `Use one of: ${SANDBOX.join(', ')}.` });
    } else if (sm === 'danger-full-access') {
      ctx.add('codex-full-access', {
        file, line: ln(['sandbox_mode']),
        message: ap === 'never' ? 'Commands run without a sandbox and without approval prompts (approval_policy = "never").' : 'Commands run without filesystem or network sandboxing.',
        suggestion: 'Prefer "workspace-write" and grant extra writable_roots or network_access only where needed.',
      });
    }
  }
  if (v.default_permissions !== undefined && (v.sandbox_mode !== undefined || v.sandbox_workspace_write !== undefined))
    ctx.add('codex-mode-conflict', { file, line: ln(['default_permissions']), message: 'default_permissions is combined with sandbox_mode or [sandbox_workspace_write].', suggestion: 'Use one permission mechanism.' });

  // [sandbox_workspace_write]
  const sww = v.sandbox_workspace_write;
  if (sww !== undefined) {
    if (typeOf(sww) !== 'object') ctx.add('codex-type-mismatch', { file, line: ln(['sandbox_workspace_write']), message: 'sandbox_workspace_write must be a table.' });
    else {
      for (const k of Object.keys(sww)) {
        if (SWW_KEYS.includes(k)) continue;
        const near = closest(k, SWW_KEYS, 2);
        ctx.add(near ? 'codex-key-typo' : 'codex-unknown-key', { file, line: ln(['sandbox_workspace_write', k]), message: near ? `"${k}" is not a known key. Did you mean "${near}"?` : `"${k}" is not a recognized [sandbox_workspace_write] key.` });
      }
      for (const k of ['exclude_slash_tmp', 'exclude_tmpdir_env_var', 'network_access'])
        if (sww[k] !== undefined && typeof sww[k] !== 'boolean') ctx.add('codex-type-mismatch', { file, line: ln(['sandbox_workspace_write', k]), message: `${k} must be a boolean, found ${typeOf(sww[k])}.` });
      if (sww.writable_roots !== undefined) {
        if (!Array.isArray(sww.writable_roots)) ctx.add('codex-type-mismatch', { file, line: ln(['sandbox_workspace_write', 'writable_roots']), message: 'writable_roots must be an array of paths.' });
        else
          sww.writable_roots.forEach((r, i) => {
            if (typeof r !== 'string' || r.includes('$')) return;
            const abs = r.startsWith('~') ? path.join(ctx.homeDir || '', r.slice(1)) : path.resolve(ctx.root, r);
            let ok = false;
            try {
              ok = fs.statSync(abs).isDirectory();
            } catch {
              ok = false;
            }
            if (!ok) ctx.add('codex-missing-path', { file, line: ln(['sandbox_workspace_write', 'writable_roots', i]), message: `writable_roots entry "${r}" does not exist.` });
          });
      }
    }
  }

  // shell_environment_policy
  const sep = v.shell_environment_policy;
  if (typeOf(sep) === 'object') {
    if (sep.inherit !== undefined && !INHERIT.includes(sep.inherit))
      ctx.add('codex-invalid-enum', { file, line: ln(['shell_environment_policy', 'inherit']), message: `shell_environment_policy.inherit "${sep.inherit}" is not valid.`, suggestion: `Use one of: ${INHERIT.join(', ')}.` });
    if (typeOf(sep.set) === 'object')
      for (const [k, val] of Object.entries(sep.set))
        if (typeof val === 'string' && !isEnvReference(val) && (looksLikeSecret(val) || (isSensitiveKey(k) && val.length >= 8)))
          ctx.add('settings-inline-secret', { file, line: ln(['shell_environment_policy', 'set', k]), message: `shell_environment_policy.set.${k} holds a credential-like value in plain text.`, suggestion: 'Inherit it from your environment instead of setting it in config.' });
  }

  // projects trust levels
  if (typeOf(v.projects) === 'object')
    for (const [p, t] of Object.entries(v.projects))
      if (typeOf(t) === 'object' && t.trust_level !== undefined && !TRUST.includes(t.trust_level))
        ctx.add('codex-invalid-enum', { file, line: ln(['projects', p, 'trust_level']), message: `trust_level "${t.trust_level}" is not valid.`, suggestion: 'Use "trusted" or "untrusted".' });

  // simple scalar types
  const scalar = { model: 'string', model_reasoning_effort: 'string', project_doc_max_bytes: 'number', model_context_window: 'number', hide_agent_reasoning: 'boolean', show_raw_agent_reasoning: 'boolean' };
  for (const [k, t] of Object.entries(scalar))
    if (v[k] !== undefined && typeof v[k] !== t) ctx.add('codex-type-mismatch', { file, line: ln([k]), message: `${k} must be a ${t}, found ${typeOf(v[k])}.`, suggestion: t === 'string' ? `Quote the value: ${k} = "${String(v[k])}".` : undefined });
  if (typeof v.project_doc_max_bytes === 'number' && (!Number.isInteger(v.project_doc_max_bytes) || v.project_doc_max_bytes <= 0))
    ctx.add('codex-type-mismatch', { file, line: ln(['project_doc_max_bytes']), message: 'project_doc_max_bytes must be a positive integer.' });
  if (v.project_doc_fallback_filenames !== undefined && !(Array.isArray(v.project_doc_fallback_filenames) && v.project_doc_fallback_filenames.every((x) => typeof x === 'string')))
    ctx.add('codex-type-mismatch', { file, line: ln(['project_doc_fallback_filenames']), message: 'project_doc_fallback_filenames must be an array of strings.' });
  if (v.notify !== undefined && !(Array.isArray(v.notify) && v.notify.every((x) => typeof x === 'string')))
    ctx.add('codex-type-mismatch', { file, line: ln(['notify']), message: 'notify must be an array of strings (program and arguments).' });

  const mcpRows = checkCodexMcp(ctx, file, v.mcp_servers);
  return { config: v, mcpRows };
}

/** Sanitized summary of the key Codex settings for the overview. */
export function codexSummary(file, v) {
  if (!v) return null;
  const pick = (x) => (typeof x === 'string' || typeof x === 'number' || typeof x === 'boolean' ? x : x === undefined ? null : typeOf(x));
  return {
    source: file.rel,
    model: pick(v.model),
    approval_policy: typeOf(v.approval_policy) === 'object' ? 'granular' : pick(v.approval_policy),
    sandbox_mode: pick(v.sandbox_mode),
    network_access: typeOf(v.sandbox_workspace_write) === 'object' ? pick(v.sandbox_workspace_write.network_access) : null,
    writable_roots: typeOf(v.sandbox_workspace_write) === 'object' && Array.isArray(v.sandbox_workspace_write.writable_roots) ? v.sandbox_workspace_write.writable_roots.length : 0,
    project_doc_max_bytes: pick(v.project_doc_max_bytes),
    mcp_servers: typeOf(v.mcp_servers) === 'object' ? Object.keys(v.mcp_servers).length : 0,
    profiles: typeOf(v.profiles) === 'object' ? Object.keys(v.profiles) : [],
  };
}
