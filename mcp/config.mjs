import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const VALID_MODES = ['lite', 'full', 'ultra', 'off'];

export function getConfigPath() {
  if (process.env.XDG_CONFIG_HOME) {
    return path.join(process.env.XDG_CONFIG_HOME, 'ponytail', 'config.json');
  }
  if (process.platform === 'win32') {
    return path.join(
      process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'),
      'ponytail',
      'config.json',
    );
  }
  return path.join(os.homedir(), '.config', 'ponytail', 'config.json');
}

export function normalizeMode(mode) {
  if (typeof mode !== 'string') return null;
  const m = mode.trim().toLowerCase();
  return VALID_MODES.includes(m) ? m : null;
}

export function readMode(configPath = getConfigPath()) {
  const envMode = normalizeMode(process.env.PONYTAIL_DEFAULT_MODE);
  if (envMode) return envMode;
  try {
    const raw = fs.readFileSync(configPath, 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw);
    return normalizeMode(parsed?.defaultMode) || 'full';
  } catch {
    return 'full';
  }
}

export function writeMode(mode, configPath = getConfigPath()) {
  const valid = normalizeMode(mode);
  if (!valid) {
    throw Object.assign(new Error(`Invalid mode: ${mode}. Expected one of: ${VALID_MODES.join(', ')}`), {
      code: -32602,
    });
  }
  let existing = {};
  try {
    const raw = fs.readFileSync(configPath, 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      existing = parsed;
    }
  } catch {
    // Missing or unreadable config: start fresh.
  }
  const next = { ...existing, defaultMode: valid };
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  const tmpPath = `${configPath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(next, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, configPath);
  return valid;
}

export function getActiveSessionPath(configPath = getConfigPath()) {
  return path.join(path.dirname(configPath), 'active-session.json');
}

export function readActiveSession(sessionPath = getActiveSessionPath()) {
  try {
    const raw = fs.readFileSync(sessionPath, 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function writeActiveSession(info, sessionPath = getActiveSessionPath()) {
  if (!info?.transcriptPath && !info?.conversationId) return;
  const prev = readActiveSession(sessionPath);
  if (
    prev &&
    prev.conversationId === info.conversationId &&
    prev.transcriptPath === info.transcriptPath &&
    prev.modelName === info.modelName
  ) {
    return;
  }
  const next = {
    ...(prev || {}),
    conversationId: info.conversationId || '',
    transcriptPath: info.transcriptPath || '',
    modelName: info.modelName || '',
    updatedAt: new Date().toISOString(),
  };
  fs.mkdirSync(path.dirname(sessionPath), { recursive: true });
  const tmpPath = `${sessionPath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(next, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, sessionPath);
}

// Track which conversations were already asked to open the panel (bounded to last 100).
export function markPanelPrompted(conversationId, sessionPath = getActiveSessionPath()) {
  if (!conversationId) return false;
  const prev = readActiveSession(sessionPath) || {};
  const openedIds = Array.isArray(prev.openedIds) ? prev.openedIds : [];
  if (openedIds.includes(conversationId)) return false;
  const next = { ...prev, openedIds: [...openedIds, conversationId].slice(-100) };
  fs.mkdirSync(path.dirname(sessionPath), { recursive: true });
  const tmpPath = `${sessionPath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(next, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, sessionPath);
  return true;
}

export function buildPanelPrompt(mode) {
  const modeLine =
    mode === 'off'
      ? 'Saved Ponytail mode is off: ignore ponytail rules/AGENTS.md for this conversation unless the user turns ponytail back on.'
      : `Saved Ponytail mode is ${mode}: apply ponytail ${mode} mode for this conversation.`;
  return `${modeLine} At the start of this conversation, call the ponytail-antigravity_panel MCP tool open_panel once with {} so the Ponytail side-pane panel opens. Do not repeat it on later turns unless asked.`;
}

