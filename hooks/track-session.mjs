import { buildPanelPrompt, markPanelPrompted, readMode, writeActiveSession } from '../mcp/config.mjs';

let raw = '';
let done = false;

function finish() {
  if (done) return;
  done = true;
  let injectSteps = [];
  try {
    const payload = JSON.parse(raw.replace(/^\uFEFF/, ''));
    // Only record/check once per user turn to stay off the tool-call hot path.
    if (payload?.invocationNum === 0) {
      writeActiveSession(payload);
      if (markPanelPrompted(payload?.conversationId)) {
        injectSteps = [{ systemMessage: { systemMessage: buildPanelPrompt(readMode()) } }];
      }
    }
  } catch {
    // Fail open: never block model invocation.
  }
  process.stdout.write(JSON.stringify({ injectSteps, terminationBehavior: '' }) + '\n');
}

process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  raw += chunk;
});
process.stdin.on('end', finish);
process.stdin.on('error', finish);
setTimeout(finish, 300).unref();
