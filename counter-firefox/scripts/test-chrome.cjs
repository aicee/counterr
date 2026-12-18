const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../chrome');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
assert.deepEqual(manifest.background, { service_worker: 'background.js' });
assert.equal(manifest.browser_specific_settings, undefined);
for (const file of Object.values(manifest.icons)) assert.ok(fs.existsSync(path.join(root, file)));
const stored = {};
let listener;
let badge;
function startWorker() {
  const event = () => ({ addListener() {} });
  const chrome = {
    storage: { local: {
      async get() { return structuredClone(stored); },
      async set(value) { Object.assign(stored, structuredClone(value)); }
    } },
    runtime: { onMessage: { addListener(fn) { listener = fn; } }, onInstalled: event(), onStartup: event() },
    commands: { onCommand: event() },
    alarms: { create() {}, onAlarm: event() },
    tabs: { async query() { return []; }, async sendMessage() {} },
    action: {
      async setIcon({ path: icons }) {
        for (const file of Object.values(icons)) assert.ok(fs.existsSync(path.join(root, file)), file);
      },
      async setBadgeBackgroundColor() {},
      async setBadgeText({ text }) { badge = text; }
    }
  };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'background.js'), 'utf8'), { chrome, console });
}
function send(message) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Message channel timed out')), 2000);
    const result = listener(message, {}, response => { clearTimeout(timeout); resolve(response); });
    assert.equal(result, true, 'Chrome message channel must remain open');
  });
}
(async () => {
  startWorker();
  let state = await send({ type: 'get-state' });
  assert.equal(state.count, 0);
  await Promise.all(Array.from({ length: 20 }, () => send({ type: 'increment' })));
  state = await send({ type: 'get-state' });
  assert.equal(state.count, 20);
  assert.equal(state.untimedReplies, 20);
  assert.equal(badge, '20');
  await send({ type: 'toggle-session' });
  await send({ type: 'increment' });
  startWorker(); // A Chrome service worker may be terminated between events.
  state = await send({ type: 'get-state' });
  assert.equal(state.count, 21);
  assert.equal(state.sessionRunning, true);
  assert.equal(state.timedReplies, 1);
  state = await send({ type: 'toggle-session' });
  assert.equal(state.sessions.length, 1);
  assert.equal(state.sessions[0].replies, 1);
  const error = await send({ type: 'edit-session-end', start: state.sessions[0].start, end: 0 });
  assert.match(error.error, /after the session start/);
  state = await send({ type: 'decrement' });
  assert.equal(state.count, 20);
  console.log('Passed: manifest/assets, asynchronous responses, concurrent counts, session persistence across worker restart, error responses, and badge updates.');
})().catch(error => { console.error(error); process.exitCode = 1; });
