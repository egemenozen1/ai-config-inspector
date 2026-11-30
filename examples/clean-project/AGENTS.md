# Project guide

Small Node.js service that exposes a JSON API. See [the architecture notes](docs/architecture.md).

## Conventions
- Use npm for all package scripts.
- Indent with 2 spaces.
- Source lives in `src/`; tests sit next to the code as `*.test.js`.
- Entry point: `src/server.js`.

## Safety
- Never commit secrets; configuration comes from environment variables.
