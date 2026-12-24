---
name: ponytail-panel
description: Companion skill and guided installer for the Ponytail Panel Antigravity plugin. Use when the user asks to install/set up Ponytail and its panel, open the Ponytail side-pane panel, check current Antigravity session usage (turns, tokens, tool calls, elapsed time), check remaining Antigravity account quota via agy CLI, or persist their default Ponytail mode across conversations. Works alongside the upstream ponytail plugin.
---

# Ponytail Panel

Companion interface for [Ponytail](https://github.com/DietrichGebert/ponytail) in Google Antigravity.

## Full Setup (Install Everything)

When the user asks to install/set up Ponytail Panel (or reports missing `ponytail`, panel, or `agy` quota):

1. **Check what is already present** (do not overwrite existing installs):
   - `node --version` (Node.js is required for the MCP server and hooks; if missing, ask the user to install Node.js LTS first)
   - `git --version`
   - Upstream plugin: `~/.gemini/config/plugins/ponytail` (`%USERPROFILE%\.gemini\config\plugins\ponytail` on Windows)
   - This plugin: `~/.gemini/config/plugins/ponytail-antigravity`
   - `agy` CLI: `agy` on `PATH` (or WinGet `Links`/`Packages` on Windows, `~/.local/bin/agy` on macOS/Linux)
2. **Confirm once with the user**, listing only the missing items you are about to install. Do not run remote installer scripts (`irm | iex`, `curl | bash`) or clone repos without approval.
3. **Install missing pieces:**
   - **Upstream Ponytail** (provides `rules/AGENTS.md` and `/ponytail*` skills):
     ```bash
     git clone https://github.com/DietrichGebert/ponytail.git ~/.gemini/config/plugins/ponytail
     ```
     On Windows PowerShell:
     ```powershell
     git clone https://github.com/DietrichGebert/ponytail.git "$env:USERPROFILE\.gemini\config\plugins\ponytail"
     ```
   - **This companion plugin** (if only this `SKILL.md` was loaded standalone):
     ```bash
     git clone https://github.com/othniel-Anthony/ponytail-antigravity.git ~/.gemini/config/plugins/ponytail-antigravity
     ```
     On Windows PowerShell:
     ```powershell
     git clone https://github.com/othniel-Anthony/ponytail-antigravity.git "$env:USERPROFILE\.gemini\config\plugins\ponytail-antigravity"
     ```
   - **Antigravity CLI (`agy`)** (optional, required for remaining quota bars):
     - Windows (prefer WinGet):
       ```powershell
       winget install --id Google.AntigravityCLI -e --accept-source-agreements --accept-package-agreements
       ```
       Fallback if `winget` is unavailable:
       ```powershell
       irm https://antigravity.google/cli/install.ps1 | iex
       ```
     - macOS / Linux:
       ```bash
       curl -fsSL https://antigravity.google/cli/install.sh | bash
       ```
       If `agy` is not on `PATH`, add `export PATH="$HOME/.local/bin:$PATH"` to the shell profile (the MCP server also checks `~/.local/bin/agy` directly).
4. **Avoid duplicate panels:** If `~/.gemini/config/plugins/ponytail` already contains custom `mcp/` or `hooks/` files from an earlier inline patch, warn the user before removing or modifying them.
5. **Verify:**
   - Run `node ~/.gemini/config/plugins/ponytail-antigravity/mcp/server.mjs --self-test` (use `$env:USERPROFILE\.gemini\config\plugins\ponytail-antigravity\mcp\server.mjs` on Windows).
   - Run `agy usage --json` if `agy` is installed. If it reports not signed in, ask the user to run `agy` once in a terminal to complete Google OAuth (never ask for tokens). Note: `agy usage --json` requires a plan login, not a raw Gemini API key.
   - Tell the user to restart Antigravity if the desktop UI cache hasn't picked up the newly cloned plugin directories yet.

## Tools (MCP server: `panel`)

- `open_panel` — Opens the side-pane UI with mode/command buttons, remaining quota, current conversation stats, and optional Claude Code ledger totals.
- `get_board` — Refreshes session stats, forces a fresh `agy usage --json` quota fetch (bypasses the 30s cache), and reads local CSV ledgers in `~/.config/ponytail/band/`.
- `set_mode` — Persists `defaultMode` (`lite`, `full`, `ultra`, or `off`) to Ponytail's `config.json` so `SessionStart` applies it to every new conversation.

## Default Mode Resolution

1. `PONYTAIL_DEFAULT_MODE` environment variable
2. `%APPDATA%\ponytail\config.json` (Windows) or `$XDG_CONFIG_HOME/ponytail/config.json` / `~/.config/ponytail/config.json`
3. Fallback: `full`

Typing `/ponytail <mode>` in chat only changes the current conversation; use the panel's mode buttons or `set_mode` to persist it.

## Usage & Quota Sources

- **Remaining quota:** `agy usage --json` (requires Antigravity CLI signed in with a plan login, not a raw Gemini API key).
- **This conversation:** tracked in `active-session.json` by `hooks/session-start.mjs` and `hooks/track-session.mjs`, reading the conversation's `transcript_full.jsonl` (or latest `transcript.jsonl` under `~/.gemini/antigravity/brain`).
- **Total breakdown / Recent sessions:** reads Claude Code CSV ledgers from `~/.config/ponytail/band/`.
