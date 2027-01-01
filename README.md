<p align="center">
  <img src="assets/logo.png" width="140" alt="Ponytail Panel for Google Antigravity — quota tracker, token usage monitor, and persistent mode switcher">
</p>

# Ponytail Panel for Google Antigravity (`ponytail-antigravity`)

**Side-pane UI plugin and MCP App for [Google Antigravity](https://antigravity.google) & [Ponytail](https://github.com/DietrichGebert/ponytail): check remaining Antigravity quota (`agy usage`), track live conversation token usage, and persist your default Ponytail mode across chats.**

<p>
  <a href="https://github.com/othniel-Anthony/ponytail-antigravity/releases"><img src="https://img.shields.io/github/v/release/othniel-Anthony/ponytail-antigravity?style=flat-square&label=release" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-111111?style=flat-square" alt="MIT License"></a>
  <a href="https://othniel-anthony.github.io/ponytail-antigravity/"><img src="https://img.shields.io/badge/docs-GitHub%20Pages-0969da?style=flat-square" alt="Documentation"></a>
</p>

> **Install Ponytail first:** This repository provides the Google Antigravity side-pane UI panel, session hooks, and the `ponytail-panel` skill — it does **not** replace upstream Ponytail's `rules/AGENTS.md` or `/ponytail*` skills. Install [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) first, then add this companion plugin.

Adds a side-pane MCP panel, a companion `ponytail-panel` skill, and lightweight `SessionStart` / `PreInvocation` hooks that work hand-in-hand with upstream Ponytail rules and slash commands — without modifying the upstream plugin.

## Key Features

- **Remaining Google Antigravity quota bars:** runs `agy usage --json` (cached 30s; auto-refreshes every minute while visible, bypassed on **Refresh**) to show 5-hour and weekly remaining quota percentages and reset countdowns for Gemini and Claude/GPT model groups.
- **Persistent default Ponytail mode (`lite` / `full` / `ultra` / `off`):** saves `defaultMode` to `%APPDATA%\ponytail\config.json` (or `$XDG_CONFIG_HOME/ponytail/config.json` / `~/.config/ponytail/config.json`) and injects it automatically on every `SessionStart`. (`PONYTAIL_DEFAULT_MODE` overrides the file.)
- **Live conversation token & tool stats:** tracks the active Antigravity chat and summarizes turns, model calls, errors, token breakdown (input / cached / output), tool calls, and elapsed time from the local transcript.
- **One-click `/ponytail` slash command shortcuts:** run `/ponytail-review`, `/ponytail-audit`, `/ponytail-debt`, `/ponytail-gain`, and `/ponytail-help` directly from the side pane.
- **Claude Code ledger summary (optional):** reads CSV ledgers from `~/.config/ponytail/band/` and opens `board.html` if present.

## Requirements

- **Node.js** (runs the local MCP server and hooks)
- **Upstream Ponytail plugin** ([DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) — provides `rules/AGENTS.md` and `/ponytail*` skills)
- **Optional: Google Antigravity CLI (`agy`)** signed in with a user plan login (for remaining quota bars)
  - Windows: `winget install --id Google.AntigravityCLI -e` (or `irm https://antigravity.google/cli/install.ps1 | iex`)
  - macOS / Linux: `curl -fsSL https://antigravity.google/cli/install.sh | bash`
  - Works out of the box if `agy` is on `PATH`, installed via WinGet (Windows), or in `~/.local/bin/agy` (macOS/Linux). Not supported when authenticated with a raw Gemini API key.

## Install in Google Antigravity

### Option 1: One-prompt agent install
Paste into Google Antigravity:
> `Install https://github.com/DietrichGebert/ponytail and https://github.com/othniel-Anthony/ponytail-antigravity as global Antigravity plugins`

Or, if you already have `ponytail-panel` loaded, ask: *"set up ponytail panel and install everything"*.

### Option 2: Manual clone
1. **Install upstream Ponytail first** from [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail).
2. **Clone `ponytail-antigravity`** into your Antigravity global `plugins` directory:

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

## FAQ

### How do I check my remaining quota inside Google Antigravity?
Install the Antigravity CLI (`agy`), sign in once with your Google plan account, and open the Ponytail side-pane panel (`open_panel`). The panel polls `agy usage --json` locally and displays 5-hour and weekly quota bars with reset timers.

### How do I persist Ponytail mode across new Antigravity conversations?
Typing `/ponytail <mode>` in chat only applies to the active conversation. Clicking **`lite`**, **`full`**, **`ultra`**, or **`off`** in the Ponytail Panel writes `defaultMode` to Ponytail's `config.json`, which the `SessionStart` hook injects automatically into every new chat.

## Files

```text
ponytail-antigravity/
├── plugin.json
├── mcp_config.json
├── hooks.json
├── LICENSE
├── assets/
│   └── logo.png
├── docs/
│   ├── index.html
│   ├── robots.txt
│   └── sitemap.xml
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

## Notes & Privacy

- `mcp/panel.html` bundles `@modelcontextprotocol/client` (MIT license notice preserved in the file).
- `assets/logo.png` is reused from upstream [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) (MIT).
- `agy usage --json` runs in a local subprocess (8s timeout), so manual refreshes take 1–2 seconds.
- **100% local:** no telemetry, no remote server, no hardcoded credentials or user paths.

## License

[MIT](LICENSE)
