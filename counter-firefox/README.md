# Pocket Reply Counter

A Manifest V3 extension with Firefox and Chrome builds for manually counting replies. All state is stored locally with the WebExtensions storage API. It performs no network requests and never reads webpage content.

## Install in Chrome

1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode** (top-right).
3. Click **Load unpacked** and select the `chrome` folder in this project.
4. Pin **Pocket Reply Counter** from Chrome's Extensions menu.
5. Open or refresh a normal webpage to show the floating counter.

You can also extract `pocket-reply-counter-chrome.zip` and load its `chrome` folder. Keep the loaded folder in place. After updating the files, click **Reload** on the extension card and refresh your webpages.

Chrome's internal pages and the Chrome Web Store do not allow the floating widget. Use the toolbar popup on those pages. Customize the shortcut at `chrome://extensions/shortcuts`.

Chrome stores its data separately from Firefox; existing Firefox history is not automatically transferred. The Chrome build retains the existing source's one-time recovered September 10 entry.

### Chrome build and checks

The `chrome` folder is ready to load and includes PNG icons. After changing the shared source, rebuild with `node scripts/build-chrome.cjs`. If you change the SVG artwork, regenerate the matching PNG icons in `chrome/icons` as well.

Run `node scripts/test-chrome.cjs` to check messaging, counting, worker restart persistence, session tracking, validation errors, and icon paths using a simulated Chrome API. These checks do not replace testing in the browser.

The build follows Chrome's [service worker manifest format](https://developer.chrome.com/docs/extensions/reference/manifest), [icon requirements](https://developer.chrome.com/docs/extensions/develop/ui/configure-icons), and [asynchronous messaging guidance](https://developer.chrome.com/docs/extensions/develop/concepts/messaging).

## Install temporarily in Firefox

1. Open Firefox and go to `about:debugging`.
2. Select **This Firefox**.
3. Click **Load Temporary Add-on…**.
4. Choose this folder's `manifest.json`.
5. Open or refresh a normal webpage. The counter appears in the bottom-right corner.

Temporary add-ons remain installed until Firefox restarts. For continued local use, reload it from the same page after restarting Firefox, or package/sign the extension through Mozilla Add-ons.

## Test checklist

- Click **+1** and **−1**, then refresh the page and confirm the count remains. Daily workdays roll over at 00:00 UTC; session times display in the computer's local timezone.
- Count with the timer stopped and confirm the popup lists those replies as **Untimed replies**. They count toward the daily goal but not replies/hour.
- Click **Undo** in the temporary confirmation after an increment.
- Drag, minimize, and hide the widget. Use the toolbar popup to show it again.
- Open the popup, start and stop a work session, and confirm the completed session appears.
- Change the workday target and check the live pace while the timer is running.
- Confirm the toolbar badge matches today's total.
- Click **Export CSV** and inspect the downloaded history.
- Test the shortcut with **Option+Shift+R** on macOS or **Alt+Shift+R** elsewhere.

Customize the shortcut at `about:addons` → gear icon → **Manage Extension Shortcuts**.
