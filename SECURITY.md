# Security policy

AI Config Inspector handles configuration that can contain credentials, so redaction bugs are treated as security issues.

## Reporting

Please **do not** open a public issue for a vulnerability. Use GitHub's private vulnerability reporting ("Report a vulnerability" on the Security tab) and include:

- the inspector version (`aci --version`),
- a **synthetic** configuration snippet that reproduces the problem (never send real secrets),
- the report format in which the value appeared (terminal, JSON, Markdown, HTML).

## In scope

- A credential or private configuration value appearing in any report output.
- The HTML report making a network request, or executing content taken from the inspected configuration.
- The inspector modifying, executing or uploading anything in the inspected project.
- Path traversal outside the inspected directory without `--include-user`.

## Design guarantees

See "Privacy and safety" in the [README](README.md#privacy-and-safety).
