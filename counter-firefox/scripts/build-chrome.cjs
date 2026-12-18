const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'chrome');
fs.mkdirSync(out, { recursive: true });
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const write = (name, data) => fs.writeFileSync(path.join(out, name), data);
const manifest = JSON.parse(read('manifest.json'));
manifest.background = { service_worker: 'background.js' };
manifest.minimum_chrome_version = '102';
delete manifest.browser_specific_settings;
const icons = Object.fromEntries([16, 32, 48, 128].map(size => [size, `icons/icon-${size}.png`]));
manifest.icons = icons;
manifest.action.default_icon = icons;
write('manifest.json', JSON.stringify(manifest, null, 2) + '\n');
for (const name of ['popup.html', 'popup.css', 'content.css', 'content.js']) write(name, read(name));
let background = read('background.js');
background = background.replace(/(16|32|48|96): sessionRunning \? "icons\/icon-running.svg" : "icons\/icon.svg"/g,
  (_, size) => `${size}: sessionRunning ? "icons/icon-running-${size}.png" : "icons/icon-${size}.png"`);
background = background.replace(
  'api.runtime.onMessage.addListener(message => serialized(() => handleMessage(message)));',
  `// Keep the response channel open while storage operations finish in the service worker.
api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  serialized(() => handleMessage(message)).then(
    sendResponse,
    error => sendResponse({ error: error.message || "The request could not be completed." })
  );
  return true;
});`);
write('background.js', background);
// Chrome callback responses carry errors explicitly; preserve the popup's validation UI.
let popup = read('popup.js').replaceAll('api.runtime.sendMessage(', 'sendMessage(');
popup = popup.replace('let state;', `async function sendMessage(message) {
  const response = await api.runtime.sendMessage(message);
  if (response?.error) throw new Error(response.error);
  return response;
}
let state;`);
write('popup.js', popup);
console.log('Chrome extension built in chrome/');
