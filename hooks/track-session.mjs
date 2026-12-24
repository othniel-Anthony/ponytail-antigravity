import { writeActiveSession } from '../mcp/config.mjs';

let raw = '';
let done = false;

function finish() {
  if (done) return;
  done = true;
  try {
    const payload = JSON.parse(raw.replace(/^\uFEFF/, ''));
    // Only record once per user turn to stay off the tool-call hot path.
    if (payload?.invocationNum === 0) {
      writeActiveSession(payload);
    }
  } catch {
    // Fail open: never block model invocation.
  }
  process.stdout.write('{"injectSteps":[],"terminationBehavior":""}\n');
}

process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  raw += chunk;
});
process.stdin.on('end', finish);
process.stdin.on('error', finish);
setTimeout(finish, 300).unref();
