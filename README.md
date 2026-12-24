# ponytail-antigravity

Companion plugin for [Ponytail](https://github.com/DietrichGebert/ponytail) in **Google Antigravity**.

> **Install Ponytail first:** This repo only includes the Antigravity UI panel, hooks, and the `ponytail-panel` skill — it does **not** include Ponytail's `rules/AGENTS.md` or `/ponytail*` skills. Install [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) first, then add this companion plugin.

Adds a side-pane MCP panel, a companion `ponytail-panel` skill, and lightweight session hooks that work hand-in-hand with upstream Ponytail rules and slash commands — without modifying the upstream plugin.

## What it adds

- **Persistent default mode (`lite` / `full` / `ultra` / `off`):** saves `defaultMode` to `%APPDATA%\ponytail\config.json` (or `$XDG_CONFIG_HOME/ponytail/config.json` / `~/.config/ponytail/config.json`) and injects it on every `SessionStart`. (`PONYTAIL_DEFAULT_MODE` env var overrides the file.)
- **Remaining Antigravity quota:** calls `agy usage --json` (cached 30s; auto-refreshes every minute while the panel is visible, bypassed on **Refresh**) and displays 5-hour and weekly quota bars with reset countdowns for Gemini and Claude/GPT model groups.
- **This conversation usage:** tracks the active chat via `SessionStart` / `PreInvocation` hooks and summarizes turns, model calls, errors, token breakdown (in / cached / out), tool calls, and elapsed time from the local transcript.
- **Claude Code ledger summary (optional):** reads CSV ledgers from `~/.config/ponytail/band/` and opens `board.html` if present.
- **Command buttons:** one-click `/ponytail-review`, `/ponytail-audit`, `/ponytail-debt`, `/ponytail-gain`, and `/ponytail-help` shortcuts when opened in a conversation side pane.

## Requirements

- **Node.js** (runs the MCP server and hooks)
- **Upstream Ponytail plugin** (provides `rules/AGENTS.md` and `/ponytail*` skills)
- **Optional: Antigravity CLI (`agy`)** signed in with a user plan login (for remaining quota bars)
  - Windows: `winget install --id Google.AntigravityCLI -e` (or `irm https://antigravity.google/cli/install.ps1 | iex`)
  - macOS / Linux: `curl -fsSL https://antigravity.google/cli/install.sh | bash`
  - Works out of the box if `agy` is on `PATH`, installed via WinGet (Windows), or in `~/.local/bin/agy` (macOS/Linux). Not supported when authenticated with a raw Gemini API key.

## Install

### Guided setup via skill
If you already have the `ponytail-panel` skill loaded, ask your agent to *"set up ponytail panel and install everything"* — it will check what's missing, ask you to confirm once, install upstream `ponytail`, this plugin, and `agy` CLI, then run the self-test.

### Manual install
1. **Install upstream Ponytail first** from [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) (provides `rules/AGENTS.md` and the `/ponytail*` skills).
2. **Clone this companion plugin** into your Antigravity plugins directory:

- **Windows (PowerShell):**
  ```powershell
  git clone https://github.com/othniel-Anthony/ponytail-antigravity.git "$env:USERPROFILE\.gemini\config\plugins\ponytail-antigravity"
  ```
- **macOS / Linux:**
  ```bash
  git clone https://github.com/othniel-Anthony/ponytail-antigravity.git ~/.gemini/config/plugins/ponytail-antigravity
  ```

Restart Antigravity if the desktop UI cache hasn't picked up the new plugin directory yet.

> **Note:** If you previously added custom `mcp/` or `hooks/` files directly inside your `ponytail` plugin folder, remove those edits to avoid duplicate panels or conflicting `SessionStart` hooks.

## Files

```text
ponytail-antigravity/
├── plugin.json
├── mcp_config.json
├── hooks.json
├── hooks/
│   ├── session-start.mjs
│   └── track-session.mjs
├── mcp/
│   ├── config.mjs
│   ├── server.mjs
│   └── panel.html
└── skills/
    └── ponytail-panel/
        └── SKILL.md
```

## Self-test

```bash
node mcp/server.mjs --self-test
```

## Notes

- `mcp/panel.html` bundles `@modelcontextprotocol/client` (MIT license notice preserved in the file).
- `assets/logo.png` is reused from upstream [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) (MIT).
- `agy usage --json` runs in a subprocess (8s timeout), so refreshing takes a couple seconds.
- Everything stays local — no telemetry, no remote server, no hardcoded credentials or user paths.
