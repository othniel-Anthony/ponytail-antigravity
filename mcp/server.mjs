import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  getActiveSessionPath,
  getConfigPath,
  markPanelPrompted,
  readActiveSession,
  readMode,
  VALID_MODES,
  writeActiveSession,
  writeMode,
} from './config.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_URI = 'ui://ponytail/panel.html';
const PANEL_HTML_PATH = path.join(__dirname, 'panel.html');
const DEFAULT_BAND_DIR = path.join(os.homedir(), '.config', 'ponytail', 'band');
const DEFAULT_BRAIN_DIR = path.join(os.homedir(), '.gemini', 'antigravity', 'brain');
const QUOTA_CACHE_MS = 30_000;
let quotaCache = { at: 0, value: null };

function findAgyPath() {
  const exe = process.platform === 'win32' ? 'agy.exe' : 'agy';
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    const candidate = path.join(dir, exe);
    if (fs.existsSync(candidate)) return candidate;
  }
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    const link = path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', exe);
    if (fs.existsSync(link)) return link;
    const pkgsDir = path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Packages');
    try {
      for (const name of fs.readdirSync(pkgsDir)) {
        if (!name.startsWith('Google.AntigravityCLI')) continue;
        const candidate = path.join(pkgsDir, name, exe);
        if (fs.existsSync(candidate)) return candidate;
      }
    } catch {
      // WinGet packages dir missing or unreadable.
    }
  }
  if (process.platform !== 'win32') {
    const localBin = path.join(os.homedir(), '.local', 'bin', exe);
    if (fs.existsSync(localBin)) return localBin;
  }
  return null;
}

function parseQuotaJson(text) {
  const parsed = JSON.parse(String(text).replace(/^\uFEFF/, ''));
  const groups = Array.isArray(parsed?.command?.data?.groups) ? parsed.command.data.groups : [];
  return {
    groups: groups.map((g) => ({
      name: String(g?.name || ''),
      buckets: (Array.isArray(g?.buckets) ? g.buckets : []).map((b) => ({
        id: String(b?.id || ''),
        name: String(b?.name || ''),
        window: String(b?.window || ''),
        remainingPct: Math.max(0, Math.min(100, Math.round((Number(b?.remaining_fraction) || 0) * 100))),
        resetTime: b?.reset_time ? String(b.reset_time) : null,
      })),
    })),
    updatedAt: new Date().toISOString(),
  };
}

function readQuota(forceRefresh = false) {
  if (!forceRefresh && quotaCache.value && Date.now() - quotaCache.at < QUOTA_CACHE_MS) {
    return quotaCache.value;
  }
  const agyPath = findAgyPath();
  if (!agyPath) {
    return { groups: [], error: 'Install agy CLI to show remaining quota.' };
  }
  try {
    const out = execFileSync(agyPath, ['usage', '--json'], {
      encoding: 'utf8',
      timeout: 8000,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const value = parseQuotaJson(out);
    quotaCache = { at: Date.now(), value };
    return value;
  } catch (err) {
    const detail = String(err?.stderr || err?.message || 'failed').trim().split(/\r?\n/)[0].slice(0, 120);
    return { groups: [], error: `agy usage failed: ${detail}` };
  }
}

// RFC 4180 parser matching ponytail's hooks/band/board.ts
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
      } else {
        field += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((f) => f !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += c;
    }
  }
  row.push(field);
  if (row.some((f) => f !== '')) rows.push(row);
  return rows;
}

function fmtTokens(n) {
  if (n < 1000) return `${Math.round(n)}`;
  if (n < 1e6) return `${(n / 1e3).toFixed(1)}k`;
  return `${(n / 1e6).toFixed(1)}M`;
}

function fmtDuration(minutes) {
  const m = Math.round(minutes);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

function findLatestTranscript(brainDir) {
  if (!brainDir || !fs.existsSync(brainDir)) return null;
  let bestPath = null;
  let bestMtime = -1;
  let entries;
  try {
    entries = fs.readdirSync(brainDir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const candidate = path.join(brainDir, ent.name, '.system_generated', 'logs', 'transcript.jsonl');
    try {
      const st = fs.statSync(candidate);
      if (st.mtimeMs > bestMtime) {
        bestMtime = st.mtimeMs;
        bestPath = candidate;
      }
    } catch {
      // No transcript in this conversation folder.
    }
  }
  return bestPath;
}

function readCurrentSession(
  activeSessionPath = getActiveSessionPath(),
  brainDir = DEFAULT_BRAIN_DIR,
) {
  const active = readActiveSession(activeSessionPath);
  const transcriptPath =
    active?.transcriptPath && fs.existsSync(active.transcriptPath)
      ? active.transcriptPath
      : findLatestTranscript(brainDir);

  if (!transcriptPath) {
    return null;
  }

  let raw;
  try {
    raw = fs.readFileSync(transcriptPath, 'utf8').replace(/^\uFEFF/, '');
  } catch {
    return null;
  }

  const lines = raw.split(/\r?\n/);
  let turns = 0;
  let modelCalls = 0;
  let errors = 0;
  let inputTokens = 0;
  let cacheReadTokens = 0;
  let outputTokens = 0;
  let toolCalls = 0;
  const toolCounts = new Map();
  let model = active?.modelName || '';
  let firstTs = Infinity;
  let lastTs = -Infinity;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let obj;
    try {
      obj = JSON.parse(trimmed);
    } catch {
      continue;
    }
    if (obj.created_at) {
      const ms = Date.parse(obj.created_at);
      if (!Number.isNaN(ms)) {
        if (ms < firstTs) firstTs = ms;
        if (ms > lastTs) lastTs = ms;
      }
    }
    if (obj.type === 'USER_INPUT') turns++;
    else if (obj.type === 'ERROR_MESSAGE') errors++;
    else if (obj.type === 'PLANNER_RESPONSE') {
      modelCalls++;
      inputTokens += Number(obj.input_tokens) || 0;
      cacheReadTokens += Number(obj.cache_read_tokens) || 0;
      outputTokens += Number(obj.output_tokens) || 0;
      if (obj.model) model = String(obj.model);
      if (Array.isArray(obj.tool_calls)) {
        for (const tc of obj.tool_calls) {
          toolCalls++;
          const name = String(tc?.name || 'unknown');
          toolCounts.set(name, (toolCounts.get(name) || 0) + 1);
        }
      }
    }
  }

  const topTools = [...toolCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => ({ name, count }));

  const inferredId = path.basename(path.dirname(path.dirname(path.dirname(transcriptPath))));
  const elapsedMinutes =
    Number.isFinite(firstTs) && Number.isFinite(lastTs) && lastTs >= firstTs
      ? (lastTs - firstTs) / 60000
      : 0;

  return {
    conversationId: active?.conversationId || inferredId,
    shortId: (active?.conversationId || inferredId).slice(0, 8),
    model,
    turns,
    modelCalls,
    errors,
    inputTokens,
    cacheReadTokens,
    outputTokens,
    totalTokens: inputTokens + cacheReadTokens + outputTokens,
    toolCalls,
    topTools,
    elapsedMinutes,
  };
}

function readBoardData(
  bandDir = DEFAULT_BAND_DIR,
  configPath = getConfigPath(),
  brainDir = DEFAULT_BRAIN_DIR,
  quota = null,
) {
  const boardHtmlPath = path.join(bandDir, 'board.html');
  const boardHtmlUri = fs.existsSync(boardHtmlPath) ? pathToFileURL(boardHtmlPath).href : null;
  const current = readCurrentSession(getActiveSessionPath(configPath), brainDir);
  const base = {
    version: '1.0.0',
    mode: readMode(configPath),
    configPath,
    bandDir,
    boardHtmlUri,
    current,
    quota,
    sessionCount: 0,
    totalCost: 0,
    totalTokens: 0,
    totalMinutes: 0,
    avgReuse: null,
    testsPassed: 0,
    testsFailed: 0,
    recent: [],
  };

  if (!fs.existsSync(bandDir)) return base;

  let files;
  try {
    files = fs.readdirSync(bandDir).filter((f) => f.toLowerCase().endsWith('.csv'));
  } catch (err) {
    return { ...base, error: `Could not read ledger directory: ${err.message}` };
  }

  const byKey = new Map();
  let keylessIdx = 0;

  for (const file of files) {
    let raw;
    try {
      raw = fs.readFileSync(path.join(bandDir, file), 'utf8').replace(/^\uFEFF/, '');
    } catch {
      continue;
    }
    const [head, ...rows] = parseCsv(raw);
    if (!head || !head.includes('key')) continue;
    const idx = new Map(head.map((h, i) => [h.trim(), i]));
    const at = (r, col) => (idx.has(col) ? (r[idx.get(col)] ?? '') : '');
    const num = (r, col) => Number(at(r, col)) || 0;

    for (const r of rows) {
      const key = at(r, 'key').trim() || `${file}#${keylessIdx++}`;
      const project = at(r, 'project');
      const reuseStr = at(r, 'reuse_pct').trim();
      byKey.set(key, {
        started: at(r, 'started'),
        project,
        projectName: project ? path.basename(project) : path.basename(file, '.csv'),
        name: at(r, 'name'),
        cost: num(r, 'cost_usd'),
        turns: num(r, 'turns'),
        agentMinutes: num(r, 'agent_minutes'),
        tokens: num(r, 'tokens_total'),
        reuse: reuseStr === '' ? null : num(r, 'reuse_pct'),
        tests: at(r, 'tests'),
        level: at(r, 'level'),
      });
    }
  }

  const all = [...byKey.values()].sort((a, b) => b.started.localeCompare(a.started));
  let totalCost = 0;
  let totalTokens = 0;
  let totalMinutes = 0;
  let reuseSum = 0;
  let reuseCount = 0;
  let testsPassed = 0;
  let testsFailed = 0;

  for (const s of all) {
    totalCost += s.cost;
    totalTokens += s.tokens;
    totalMinutes += s.agentMinutes;
    if (s.reuse !== null) {
      reuseSum += s.reuse;
      reuseCount++;
    }
    const t = s.tests.toLowerCase();
    if (t.includes('pass') || t === 'ok') testsPassed++;
    else if (t.includes('fail') || t.includes('err')) testsFailed++;
  }

  return {
    ...base,
    sessionCount: all.length,
    totalCost,
    totalTokens,
    totalMinutes,
    avgReuse: reuseCount > 0 ? Math.round(reuseSum / reuseCount) : null,
    testsPassed,
    testsFailed,
    recent: all.slice(0, 12),
  };
}

function formatSummary(data) {
  const g0 = data.quota?.groups?.[0];
  const q5 = g0?.buckets?.find((b) => b.window === '5h');
  const qw = g0?.buckets?.find((b) => b.window === 'weekly');
  const quotaNote = q5 && qw ? `, Gemini ${q5.remainingPct}% 5h / ${qw.remainingPct}% wk` : '';
  if (data.current) {
    const c = data.current;
    const parts = [
      `${c.turns} turns`,
      `${fmtTokens(c.totalTokens)} tokens`,
      `${c.toolCalls} tool calls`,
      fmtDuration(c.elapsedMinutes),
    ];
    if (c.model) parts.push(c.model);
    return `Ponytail panel opened (${parts.join(', ')}${quotaNote}).`;
  }
  if (data.error) return `Ponytail board error: ${data.error}`;
  if (data.sessionCount === 0) {
    return 'Ponytail panel opened. No conversation transcript found yet.';
  }
  const reuse = data.avgReuse !== null ? `, avg reuse ${data.avgReuse}%` : '';
  return `Ponytail panel opened (${data.sessionCount} Claude Code sessions, $${data.totalCost.toFixed(2)}, ${fmtTokens(data.totalTokens)} tokens, ${fmtDuration(data.totalMinutes)}${reuse}).`;
}

const TOOLS = [
  {
    name: 'open_panel',
    title: 'Ponytail',
    description: 'Open the Ponytail side-pane panel with mode/command buttons and the local Claude Code ledger summary.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    _meta: {
      ui: { resourceUri: APP_URI },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: 'Ponytail' },
          { type: 'global', title: 'Ponytail' },
        ],
      },
    },
  },
  {
    name: 'get_board',
    title: 'Refresh Ponytail board',
    description: 'Read local Ponytail CSV ledgers from ~/.config/ponytail/band/.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    _meta: {
      ui: { visibility: ['app'] },
    },
  },
  {
    name: 'set_mode',
    title: 'Set Ponytail default mode',
    description: 'Persist Ponytail mode (lite, full, ultra, off) to Ponytail config.json.',
    inputSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: VALID_MODES },
      },
      required: ['mode'],
      additionalProperties: false,
    },
    _meta: {
      ui: { visibility: ['app'] },
    },
  },
];

function handleRequest(
  req,
  bandDir = DEFAULT_BAND_DIR,
  configPath = getConfigPath(),
  brainDir = DEFAULT_BRAIN_DIR,
  quotaOverride,
) {
  const { method, params } = req;

  if (method === 'initialize') {
    return {
      protocolVersion: params?.protocolVersion || '2024-11-05',
      capabilities: {
        tools: {},
        resources: {},
      },
      serverInfo: {
        name: 'ponytail-antigravity-panel',
        version: '1.0.0',
      },
    };
  }

  if (method === 'ping') {
    return {};
  }

  if (method === 'resources/list') {
    return {
      resources: [
        {
          uri: APP_URI,
          name: 'Ponytail panel',
          description: 'Ponytail mode/command buttons and Claude Code board summary.',
          mimeType: 'text/html;profile=mcp-app',
          _meta: { ui: { prefersBorder: false } },
        },
      ],
    };
  }

  if (method === 'resources/read') {
    if (params?.uri !== APP_URI) {
      throw Object.assign(new Error(`Unknown resource URI: ${params?.uri}`), { code: -32002 });
    }
    const html = fs.readFileSync(PANEL_HTML_PATH, 'utf8');
    return {
      contents: [
        {
          uri: APP_URI,
          mimeType: 'text/html;profile=mcp-app',
          text: html,
          _meta: { ui: { prefersBorder: false } },
        },
      ],
    };
  }

  if (method === 'tools/list') {
    return { tools: TOOLS };
  }

  if (method === 'tools/call') {
    const toolName = params?.name;
    if (toolName === 'set_mode') {
      const saved = writeMode(params?.arguments?.mode, configPath);
      const quota = quotaOverride !== undefined ? quotaOverride : readQuota(false);
      const data = readBoardData(bandDir, configPath, brainDir, quota);
      return {
        content: [{ type: 'text', text: `Saved Ponytail mode: ${saved}` }],
        structuredContent: data,
      };
    }
    if (toolName !== 'open_panel' && toolName !== 'get_board') {
      throw Object.assign(new Error(`Unknown tool: ${toolName}`), { code: -32601 });
    }
    const quota = quotaOverride !== undefined ? quotaOverride : readQuota(toolName === 'get_board');
    const data = readBoardData(bandDir, configPath, brainDir, quota);
    return {
      content: [{ type: 'text', text: formatSummary(data) }],
      structuredContent: data,
    };
  }

  throw Object.assign(new Error(`Method not found: ${method}`), { code: -32601 });
}

if (process.argv.includes('--self-test')) {
  const rows = parseCsv('key,name\n"a,1","hello ""world"""\r\nb,plain\n');
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[1], ['a,1', 'hello "world"']);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ponytail-test-'));
  try {
    const empty = readBoardData(path.join(tmp, 'missing'));
    assert.equal(empty.sessionCount, 0);
    assert.equal(empty.boardHtmlUri, null);

    fs.writeFileSync(
      path.join(tmp, 'proj.csv'),
      'key,started,project,name,cost_usd,turns,agent_minutes,tokens_total,reuse_pct,tests,level\n' +
        'k1,2026-12-20 10:00,C:\\work\\alpha,"Fix, edge case",1.25,4,3.5,12000,70,passed,full\n' +
        'k1,2026-12-20 10:05,C:\\work\\alpha,"Fix, edge case",1.50,5,4.0,15000,75,passed,full\n' +
        'k2,2026-12-21 11:00,C:\\work\\beta,Audit api,0.50,2,1.5,5000,,failed,ultra\n',
      'utf8',
    );
    fs.writeFileSync(path.join(tmp, 'board.html'), '<h1>ok</h1>', 'utf8');

    const board = readBoardData(tmp);
    assert.equal(board.sessionCount, 2);
    assert.equal(board.totalCost, 2.0);
    assert.equal(board.totalTokens, 20000);
    assert.equal(board.avgReuse, 75);
    assert.equal(board.testsPassed, 1);
    assert.equal(board.testsFailed, 1);
    assert.equal(board.recent[0].projectName, 'beta');
    assert.ok(board.boardHtmlUri?.startsWith('file:///'));

    const cfgPath = path.join(tmp, 'config.json');
    fs.writeFileSync(cfgPath, JSON.stringify({ keepMe: true }), 'utf8');
    const prevEnv = process.env.PONYTAIL_DEFAULT_MODE;
    delete process.env.PONYTAIL_DEFAULT_MODE;
    try {
      assert.equal(readMode(cfgPath), 'full');
      writeMode('ultra', cfgPath);
      assert.equal(readMode(cfgPath), 'ultra');
      assert.equal(JSON.parse(fs.readFileSync(cfgPath, 'utf8')).keepMe, true);
      assert.throws(() => writeMode('bogus', cfgPath));

      const setRes = handleRequest(
        { method: 'tools/call', params: { name: 'set_mode', arguments: { mode: 'lite' } } },
        tmp,
        cfgPath,
        undefined,
        null,
      );
      assert.equal(setRes.structuredContent.mode, 'lite');
      assert.equal(readMode(cfgPath), 'lite');

      const sessPath = path.join(tmp, 'active-session.json');
      assert.equal(markPanelPrompted('conv-1', sessPath), true);
      assert.equal(markPanelPrompted('conv-1', sessPath), false);
      writeActiveSession({ conversationId: 'conv-2', transcriptPath: 't.jsonl', modelName: 'm' }, sessPath);
      assert.equal(markPanelPrompted('conv-1', sessPath), false);
      assert.equal(markPanelPrompted('conv-2', sessPath), true);
    } finally {
      if (prevEnv !== undefined) process.env.PONYTAIL_DEFAULT_MODE = prevEnv;
    }

    const brainDir = path.join(tmp, 'brain');
    const logDir = path.join(brainDir, 'abcd1234-test', '.system_generated', 'logs');
    fs.mkdirSync(logDir, { recursive: true });
    fs.writeFileSync(
      path.join(logDir, 'transcript.jsonl'),
      [
        JSON.stringify({ type: 'USER_INPUT', created_at: '2026-12-24T10:00:00Z' }),
        JSON.stringify({
          type: 'PLANNER_RESPONSE',
          created_at: '2026-12-24T10:01:00Z',
          model: 'gemini-helium-high',
          input_tokens: 1000,
          cache_read_tokens: 5000,
          output_tokens: 200,
          tool_calls: [{ name: 'read_file' }, { name: 'edit_file' }],
        }),
        JSON.stringify({ type: 'ERROR_MESSAGE', created_at: '2026-12-24T10:02:00Z' }),
        JSON.stringify({ type: 'USER_INPUT', created_at: '2026-12-24T10:05:00Z' }),
      ].join('\n'),
      'utf8',
    );
    const cur = readCurrentSession(path.join(tmp, 'no-active.json'), brainDir);
    assert.equal(cur.turns, 2);
    assert.equal(cur.modelCalls, 1);
    assert.equal(cur.errors, 1);
    assert.equal(cur.totalTokens, 6200);
    assert.equal(cur.toolCalls, 2);
    assert.equal(cur.elapsedMinutes, 5);
    assert.equal(cur.shortId, 'abcd1234');

    const sampleQuota = parseQuotaJson(
      JSON.stringify({
        command: {
          data: {
            groups: [
              {
                name: 'Gemini Models',
                buckets: [
                  { id: 'gemini-5h', window: '5h', remaining_fraction: 0.909, reset_time: '2026-12-24T20:00:20Z' },
                  { id: 'gemini-weekly', window: 'weekly', remaining_fraction: 0.967, reset_time: '2026-12-31T15:00:20Z' },
                ],
              },
            ],
          },
        },
      }),
    );
    assert.equal(sampleQuota.groups[0].buckets[0].remainingPct, 91);
    assert.equal(sampleQuota.groups[0].buckets[1].remainingPct, 97);

    const init = handleRequest({ method: 'initialize', params: { protocolVersion: '2024-11-05' } }, tmp, cfgPath, brainDir, sampleQuota);
    assert.equal(init.serverInfo.name, 'ponytail-antigravity-panel');
    const tools = handleRequest({ method: 'tools/list' }, tmp, cfgPath, brainDir, sampleQuota);
    assert.equal(tools.tools.length, 3);
    const call = handleRequest({ method: 'tools/call', params: { name: 'open_panel', arguments: {} } }, tmp, cfgPath, brainDir, sampleQuota);
    assert.equal(call.structuredContent.sessionCount, 2);
    assert.equal(call.structuredContent.current.turns, 2);
    assert.equal(call.structuredContent.quota.groups[0].buckets[0].remainingPct, 91);
    assert.ok(call.content[0].text.includes('Gemini 91% 5h / 97% wk'));
    const resList = handleRequest({ method: 'resources/list' }, tmp, cfgPath, brainDir);
    assert.equal(resList.resources[0].mimeType, 'text/html;profile=mcp-app');
    if (fs.existsSync(PANEL_HTML_PATH)) {
      const resRead = handleRequest({ method: 'resources/read', params: { uri: APP_URI } }, tmp);
      assert.ok(resRead.contents[0].text.includes('<!doctype html>'));
    }
    console.log('self-test passed');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  process.exit(0);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let msg;
  try {
    msg = JSON.parse(trimmed);
  } catch {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n');
    return;
  }
  // Notifications carry no id and expect no reply.
  if (msg.id === undefined || msg.id === null) return;
  try {
    const result = handleRequest(msg);
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }) + '\n');
  } catch (err) {
    process.stdout.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: msg.id,
        error: { code: typeof err?.code === 'number' ? err.code : -32603, message: err?.message || 'Internal error' },
      }) + '\n',
    );
  }
});
