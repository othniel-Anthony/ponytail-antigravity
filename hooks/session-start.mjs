import { readMode, writeActiveSession } from '../mcp/config.mjs';

let raw = '';
let done = false;

function finish() {
  if (done) return;
  done = true;
  try {
    const payload = JSON.parse(raw.replace(/^\uFEFF/, ''));
    writeActiveSession(payload);
  } catch {
    // Missing/invalid payload: still inject saved mode.
  }

  const mode = readMode();
  const modeLine =
    mode === 'off'
      ? 'Saved Ponytail mode is off: ignore ponytail rules/AGENTS.md for this conversation unless the user turns ponytail back on.'
      : `Saved Ponytail mode is ${mode}: apply ponytail ${mode} mode for this conversation.`;

  const msg = {
    injectSteps: [
      {
        systemMessage: {
          systemMessage: `${modeLine} At the start of this conversation, call the ponytail-antigravity_panel MCP tool open_panel once with {} so the Ponytail side-pane panel opens. Do not repeat it on later turns unless asked.`,
        },
      },
    ],
  };
  process.stdout.write(JSON.stringify(msg) + '\n');
}

process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  raw += chunk;
});
process.stdin.on('end', finish);
process.stdin.on('error', finish);
setTimeout(finish, 500).unref();
