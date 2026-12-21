# AGENTS.md - luna tools

This directory holds code-callable tools that are baked into the `luna-open-terminal`
image and exposed to the agent as CLI commands. The agent runs them through Open Terminal's
shell/code execution tools, so scripts can call a tool, parse its output locally, and print
only the relevant result back to the model context.

See the repository-root `AGENTS.md` first; this file adds conventions for tools under
`luna/tools/`. `smart-browser/` is the reference implementation.

## Tool naming and location

- Use kebab-case for the tool directory and the global command name:
  `luna/tools/<tool-name>/` -> `/usr/local/bin/<tool-name>`.
- Keep all tool source, tests, and tool-specific metadata inside its directory. Do not put
  tool code in `luna/static/` or beside the Open Terminal Dockerfile.
- Tools are installed read-only into `/opt/<tool-name>/` in the Open Terminal image; the
  global launcher runs `node /opt/<tool-name>/<tool-name>.mjs "$@"`.

## Runtime and structure

Use Node.js ESM on the Node 22 runtime already present in the Open Terminal image.

- `package.json`: `"type": "module"`, `"bin"` pointing at the entrypoint, `"engines": {"node": ">=22"}`,
  and `"scripts": {"test": "node --test"}`.
- Prefer **zero third-party dependencies**. Use Node built-ins (`fetch`, `node:fs/promises`,
  `node:http`, `node:test`, etc.). Add a dependency only when a built-in cannot reasonably do
  the job, pin it in `package.json`/lockfile, and document why in the tool README/docs.
- Required reference layout:
  ```
  luna/tools/<tool-name>/
    package.json
    <tool-name>.mjs          # executable entrypoint; calls src/cli.mjs
    src/
      tools.mjs              # TOOLS definitions + getTool: single source of truth
      cli.mjs                # argument parsing, output, exit codes
      skill.mjs              # generateSkill() + formatToolHelp() from TOOLS
      config.mjs             # env-file/config loading when the tool needs settings
      <functions>.mjs        # tool implementations and human/raw formatters
    test/<tool-name>.test.mjs
  ```
- Keep tool metadata (`name`, `description`, `inputSchema`) in one `TOOLS` array. Generate
  `tools --json`, `help`, and the skill from that array; do not duplicate definitions or
  maintain a hand-written parallel schema.

## Required CLI contract

Every tool must implement these forms and exit semantics:

```text
<tool-name> tools --json
<tool-name> tools --skill [path]
<tool-name> help <function-name>
<tool-name> call <function-name> '<json-args>'
<tool-name> call <function-name> '<json-args>' --raw
```

- `tools --json` prints `{"tools": [...]}` to stdout, with MCP-style tool objects:
  `{"name": "...", "description": "...", "inputSchema": {...}}`. This must work without
  configuration or network access.
- `tools --skill` prints a complete `SKILL.md` Markdown document to stdout.
- `tools --skill <path>` writes the same `SKILL.md` to `<path>` (creating parent directories),
  and prints a short confirmation with the resolved path to stdout.
- `help <function-name>` prints the function name, description, and pretty-printed JSON
  Schema for that one tool. Unknown names fail with a useful error listing available tools.
- `call <function-name> '<json-args>'` parses `<json-args>` as a JSON object, validates it,
  and prints the human/agent-readable result to stdout.
- `call <function-name> '<json-args>' --raw` prints the raw JSON payload returned by the
  underlying call to stdout. Output must be parseable with `JSON.parse` and must not contain
  log lines, banners, or diagnostics.
- Exit codes: `0` success, `1` tool/runtime error, `2` usage error. Diagnostics/errors go to
  stderr; normal results only go to stdout.
- Validate arguments against `inputSchema` (required fields, allowed properties, URL/scheme
  rules, etc.) and return a clear error instead of sending bad requests.
- Never print secrets, authorization headers, or config-file contents. Error messages may
  include non-sensitive status/body details, but must not echo credentials.

## Agent-facing descriptions and skills

Tool descriptions and generated skills are the **interface** the model sees. Keep them
focused on capability and usage:

- State what the tool does, its parameters, what it returns, and when to prefer/use it.
- Mention applicable capabilities such as JavaScript rendering/SPA support and explicitly
  name the standard approaches it replaces (for example `requests`, `urllib`, `curl`) when
  relevant.
- Do **not** mention backing services, vendor names, internal endpoints, implementation
  details, config-file paths, or credentials in tool/skill descriptions. Those belong in the
  tool README/implementation.
- Skill frontmatter follows Open WebUI / Agent Skills rules: `name` is lowercase hyphenated
  (max 64 chars), `description` is a clear summary ending in a period (max 1024 chars) that
  does not repeat the skill name. Include practical commands, a code example using `--raw`
  for local parsing/filtering, and rules about not printing full pages or credentials.

## Configuration and secrets

- Runtime secrets/configuration come from a per-tool env file under
  `/etc/<tool-name>/<tool-name>.env`, written at container start by
  `luna/open-terminal-entrypoint.sh` from variables passed through `luna/docker-compose.yml`.
  Do not copy `luna/.env` into the container or add `env_file: .env` to `open-terminal`.
- Compose passes only the exact variables the tool needs from `luna/.env` using
  `${VAR}` interpolation. Do not duplicate secret values in Dockerfiles, source, `.env.default`,
  or committed files.
- Do not bake secrets into image layers. The tool code may include write/read logic for the
  env file; the runtime entrypoint materializes the file from container env at startup.
- Tool loaders should parse the env file, fall back to non-empty process environment values
  (useful for tests/local runs), validate required values, and support an override path
  variable such as `<TOOL_NAME>_ENV_FILE` for tests.
- Multi-user Open Terminal commands do not inherit arbitrary container environment variables
  (sudo resets them), which is why the CLI reads the env file itself. The env file is readable
  by container users; document that trust boundary in `luna/README.md` Security when adding a
  secret-bearing tool.

## Skills in Open Terminal

Open Terminal discovers skills from `~/.agents/skills/<skill-name>/SKILL.md` and, when a
workspace folder is active, from workspace `.agents/skills`, `.cptr/skills`, `.claude/skills`,
and `.codex/skills`. It does **not** scan a global `/agents/skills` directory.

At image build time, generate each tool's skill from the tool itself (for example
`<tool-name> tools --skill > .../SKILL.md`) and install it into:

- `/etc/skel/.agents/skills/<skill-name>/SKILL.md` for newly provisioned multi-user accounts
- `/home/user/.agents/skills/<skill-name>/SKILL.md` for the single-user/default home

Existing per-user homes in the `open-terminal-data` volume are not updated by image rebuilds; See `luna/README.md` for the
exact `docker exec` copy command and manual OpenWebUI skill configuration steps.

## Testing

- Every tool needs a `test/<tool-name>.test.mjs` (or equivalent) runnable with `node --test`
  from the tool directory.
- Test all CLI modes, argument validation, env-file loading and process-env override, request
  shape/authentication against a local mock HTTP server, HTTP error handling, and `--raw`
  parseability. Do not call external networks or use real credentials in tests.
- Validate skill generation (stdout and explicit path) and assert that agent-facing
  descriptions stay free of implementation/underlying-service details.
- Run the focused tool tests before handoff. Do not run Docker commands in this workspace
  (the repository is code-only; see root `AGENTS.md`); note `docker compose config` /
  deployment verification as host-side checks.

## Adding or changing a tool

1. Create/update `luna/tools/<tool-name>/` following the layout and CLI contract above.
2. Add or update tests and run `node --test` in the tool directory.
3. Wire the tool into `luna/Dockerfile.open-terminal`: copy source to `/opt/<tool-name>/`,
   install the `/usr/local/bin/<tool-name>` launcher, and bake the generated skill into the
   `/etc/skel` and `/home/user` skill directories.
4. If the tool needs runtime configuration, update `luna/open-terminal-entrypoint.sh` to
   write `/etc/<tool-name>/<tool-name>.env` and pass only the required variables in
   `luna/docker-compose.yml` (interpolated from `.env`).
5. Document the tool commands, skill/import path, any new env vars (also in `.env.default`
   with a minimal hint), and security implications in `luna/README.md`.
6. Keep changes scoped; do not commit unless explicitly asked. Stage only task-owned files.
