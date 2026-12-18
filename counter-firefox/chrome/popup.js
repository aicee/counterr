const api = globalThis.browser ?? globalThis.chrome;
async function sendMessage(message) {
  const response = await api.runtime.sendMessage(message);
  if (response?.error) throw new Error(response.error);
  return response;
}
let state;
let ticker;
let renderedAt = Date.now();

const $ = selector => document.querySelector(selector);
const formatTime = timestamp => new Intl.DateTimeFormat([], {
  month: "short", day: "numeric", hour: "2-digit", minute: "2-digit"
}).format(new Date(timestamp));
const formatLocalDateTime = timestamp => {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day} ${hour}:${minute}`;
};
const formatLocalDateTimeInput = timestamp => formatLocalDateTime(timestamp).replace(" ", "T");
const formatDuration = milliseconds => {
  const minutes = Math.floor(milliseconds / 60000);
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
};

function render(next) {
  state = next;
  renderedAt = Date.now();
  $("#workday-label").textContent = `UTC workday · ${next.date}`;
  $("#count").textContent = next.count;
  $("#milestone").textContent = next.count >= 150 ? "🎉 $50 reached" : next.count >= 130 ? "✓ $20 reached" : "";
  $("#session-toggle").textContent = next.sessionRunning ? "Stop Work" : "Start Work";
  $("#hours").value = String(next.settings.workdayHours);
  $("#widget-visible").checked = next.settings.widgetVisible;

  const sessions = $("#sessions");
  const sessionRows = next.sessions.map(item =>
    `<div class="list-row session-row"><span>${formatTime(item.start)}–${formatTime(item.end)}</span><strong>${item.replies} replies</strong><button class="edit-session" data-start="${item.start}" data-end="${item.end}" title="Edit session end time" aria-label="Edit session end time">✎</button><button class="delete-session" data-start="${item.start}" title="Remove this session" aria-label="Remove session">×</button></div>`
  );
  if (next.untimedReplies > 0) {
    sessionRows.push(`<div class="list-row session-row untimed-row"><span>Untimed replies</span><strong>${next.untimedReplies} replies</strong></div>`);
  }
  sessions.innerHTML = sessionRows.length
    ? sessionRows.join("")
    : `<div class="empty">No timed or untimed replies yet.</div>`;

  const history = $("#history");
  history.innerHTML = next.history.map(item =>
    `<div class="list-row"><span>${item.date}</span><strong>${item.count} replies</strong></div>`
  ).join("");
  updateLiveStats();
}

function updateLiveStats() {
  if (!state) return;
  let workedMs = state.workedMs;
  if (state.sessionRunning) workedMs += Date.now() - renderedAt;
  $("#timer").textContent = `${formatDuration(workedMs)} worked`;
  const rate = workedMs > 0 ? state.timedReplies / (workedMs / 3600000) : 0;
  $("#rate").textContent = state.sessionRunning ? `${rate.toFixed(1)} replies/hr` : "Timer stopped";
  const pace = $("#pace");
  pace.hidden = !state.sessionRunning;
  if (state.sessionRunning) {
    const expected = Math.min(150, Math.round(150 * workedMs / (state.settings.workdayHours * 3600000)));
    const difference = state.count - expected;
    pace.textContent = `Current: ${state.count} · Expected by now: ${expected} · ${difference >= 0 ? `Ahead: ${difference}` : `Behind: ${Math.abs(difference)}`}`;
  }
}

async function refresh() { render(await sendMessage({ type: "get-state" })); }
$("#session-toggle").addEventListener("click", async () => render(await sendMessage({ type: "toggle-session" })));
$("#hours").addEventListener("change", async event => render(await sendMessage({ type: "set-setting", key: "workdayHours", value: Number(event.target.value) })));
$("#widget-visible").addEventListener("change", async event => render(await sendMessage({ type: "set-setting", key: "widgetVisible", value: event.target.checked })));
$("#sessions").addEventListener("click", async event => {
  const editButton = event.target.closest(".edit-session");
  if (editButton) {
    const editor = $("#session-editor");
    editor.dataset.start = editButton.dataset.start;
    $("#session-end").value = formatLocalDateTimeInput(Number(editButton.dataset.end));
    $("#session-editor-error").hidden = true;
    editor.showModal();
    return;
  }
  const button = event.target.closest(".delete-session");
  if (!button) return;
  if (confirm("Remove this work session? Your reply count will not change.")) {
    render(await sendMessage({ type: "remove-session", start: Number(button.dataset.start) }));
  }
});
$("#cancel-session-edit").addEventListener("click", () => $("#session-editor").close());
$("#session-editor-form").addEventListener("submit", async event => {
  event.preventDefault();
  const editor = $("#session-editor");
  const error = $("#session-editor-error");
  const end = new Date($("#session-end").value).getTime();
  try {
    render(await sendMessage({ type: "edit-session-end", start: Number(editor.dataset.start), end }));
    editor.close();
  } catch (reason) {
    error.textContent = reason.message || "That session time could not be updated.";
    error.hidden = false;
  }
});
$("#reset").addEventListener("click", async () => {
  if (confirm("Reset today’s reply count to zero? This cannot be undone.")) render(await sendMessage({ type: "reset-today" }));
});
$("#export").addEventListener("click", () => {
  const rows = [["utc_workday", "daily_reply_count", "entry_type", "session_start_local", "session_end_local", "replies"]];
  for (const day of state.history) {
    if (!day.sessions.length && !day.untimedReplies) rows.push([day.date, day.count, "daily_total", "", "", ""]);
    for (const session of day.sessions) {
      rows.push([day.date, day.count, "timed_session", formatLocalDateTime(session.start), formatLocalDateTime(session.end), session.replies]);
    }
    if (day.untimedReplies > 0) rows.push([day.date, day.count, "untimed", "", "", day.untimedReplies]);
  }
  const csv = rows.map(row => row.join(",")).join("\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  link.download = `pocket-replies-${state.date}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

refresh();
ticker = setInterval(async () => {
  if (state?.sessionRunning) await refresh();
  else updateLiveStats();
}, 1000);
window.addEventListener("unload", () => clearInterval(ticker));
