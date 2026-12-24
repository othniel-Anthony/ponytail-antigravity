import { buildPanelPrompt, markPanelPrompted, readMode, writeActiveSession } from '../mcp/config.mjs';

let raw = '';
let done = false;

function finish() {
  if (done) return;
  done = true;
  try {
    const payload = JSON.parse(raw.replace(/^\uFEFF/, ''));
    writeActiveSession(payload);
    markPanelPrompted(payload?.conversationId);
  } catch {
    // Missing/invalid payload: still inject saved mode.
  }

  const msg = {
    injectSteps: [
      {
        systemMessage: {
          systemMessage: buildPanelPrompt(readMode()),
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
