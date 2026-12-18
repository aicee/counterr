const api = globalThis.browser ?? globalThis.chrome;
const HISTORY_DAYS = 90;
const DEFAULT_SETTINGS = {
  workdayHours: 8,
  widgetVisible: true,
  widgetMinimized: false,
  widgetPosition: null,
  recoveredSeptember10: false
};

function localTimestamp(year, month, day, hour, minute) {
  return new Date(year, month - 1, day, hour, minute).getTime();
}

function recoverSeptember10(state) {
  if (state.settings.recoveredSeptember10) return false;
  if (!state.days["2026-09-10"]) {
    state.days["2026-09-10"] = {
      count: 152,
      sessions: [
        { start: localTimestamp(2026, 9, 10, 9, 0), end: localTimestamp(2026, 9, 10, 11, 0), replies: 25 },
        { start: localTimestamp(2026, 9, 10, 14, 0), end: localTimestamp(2026, 9, 10, 16, 0), replies: 28 },
        { start: localTimestamp(2026, 9, 10, 17, 45), end: localTimestamp(2026, 9, 10, 18, 45), replies: 12 },
        { start: localTimestamp(2026, 9, 10, 20, 15), end: localTimestamp(2026, 9, 10, 22, 45), replies: 38 },
        { start: localTimestamp(2026, 9, 11, 0, 0), end: localTimestamp(2026, 9, 11, 0, 41), replies: 9 },
        { start: localTimestamp(2026, 9, 11, 6, 0), end: localTimestamp(2026, 9, 11, 8, 0), replies: 40 }
      ]
    };
  }
  state.settings.recoveredSeptember10 = true;
  return true;
}

let operationQueue = Promise.resolve();

function workdayDateKey(date = new Date()) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function freshDay() {
  return { count: 0, sessions: [], untimedReplies: 0 };
}

function normalizeState(raw = {}) {
  return {
    days: raw.days && typeof raw.days === "object" ? raw.days : {},
    currentSession: raw.currentSession || null,
    settings: { ...DEFAULT_SETTINGS, ...(raw.settings || {}) }
  };
}

function utcMidnightAtStart(date) {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function pruneDays(days) {
  const keys = Object.keys(days).sort().reverse();
  for (const key of keys.slice(HISTORY_DAYS)) delete days[key];
}

async function loadState(now = new Date()) {
  const stored = await api.storage.local.get(["days", "currentSession", "settings"]);
  const state = normalizeState(stored);
  const today = workdayDateKey(now);
  let changed = false;

  if (!state.days[today]) {
    state.days[today] = freshDay();
    changed = true;
  }

  if (recoverSeptember10(state)) changed = true;

  if (state.currentSession && state.currentSession.date !== today) {
    const oldDate = state.currentSession.date;
    if (!state.days[oldDate]) state.days[oldDate] = freshDay();
    const end = utcMidnightAtStart(now);
    state.days[oldDate].sessions.push({
      start: state.currentSession.start,
      end,
      replies: Math.max(0, state.days[oldDate].count - state.currentSession.startCount)
    });
    state.currentSession = {
      date: today,
      start: end,
      startCount: state.days[today].count
    };
    changed = true;
  }

  for (const [date, day] of Object.entries(state.days)) {
    if (!Number.isFinite(day.untimedReplies)) {
      const completedReplies = day.sessions.reduce((sum, session) => sum + Math.max(0, session.replies), 0);
      const runningReplies = state.currentSession?.date === date
        ? Math.max(0, day.count - state.currentSession.startCount)
        : 0;
      day.untimedReplies = Math.max(0, day.count - completedReplies - runningReplies);
      changed = true;
    }
  }

  pruneDays(state.days);
  if (changed) await saveState(state);
  return state;
}

async function saveState(state) {
  await api.storage.local.set({
    days: state.days,
    currentSession: state.currentSession,
    settings: state.settings
  });
}

function publicState(state, now = new Date()) {
  const today = workdayDateKey(now);
  const day = state.days[today] || freshDay();
  const completedMs = day.sessions.reduce((sum, session) => sum + Math.max(0, session.end - session.start), 0);
  const runningMs = state.currentSession ? Math.max(0, now.getTime() - state.currentSession.start) : 0;
  const completedReplies = day.sessions.reduce((sum, session) => sum + Math.max(0, session.replies), 0);
  const runningReplies = state.currentSession ? Math.max(0, day.count - state.currentSession.startCount) : 0;
  return {
    date: today,
    count: day.count,
    sessions: day.sessions,
    untimedReplies: day.untimedReplies || 0,
    timedReplies: completedReplies + runningReplies,
    workedMs: completedMs + runningMs,
    sessionRunning: Boolean(state.currentSession),
    sessionStart: state.currentSession?.start || null,
    settings: state.settings,
    history: Object.entries(state.days)
      .filter(([date]) => date <= today)
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([date, value]) => ({
        date,
        count: value.count,
        sessions: value.sessions,
        untimedReplies: value.untimedReplies || 0
      }))
  };
}

async function updateBadge(count, sessionRunning = false) {
  await api.action.setIcon({
    path: {
      16: sessionRunning ? "icons/icon-running-16.png" : "icons/icon-16.png",
      32: sessionRunning ? "icons/icon-running-32.png" : "icons/icon-32.png",
      48: sessionRunning ? "icons/icon-running-48.png" : "icons/icon-48.png",
      96: sessionRunning ? "icons/icon-running-96.png" : "icons/icon-96.png"
    }
  });
  await api.action.setBadgeBackgroundColor({ color: count >= 150 ? "#1b8f55" : count >= 130 ? "#c47a00" : "#52799f" });
  await api.action.setBadgeText({ text: String(count) });
}

async function notifyTabs(message) {
  const tabs = await api.tabs.query({});
  await Promise.allSettled(tabs.filter(tab => tab.id).map(tab => api.tabs.sendMessage(tab.id, message)));
}

function serialized(task) {
  operationQueue = operationQueue.then(task, task);
  return operationQueue;
}

async function mutateCount(delta, source = "unknown") {
  const state = await loadState();
  const today = workdayDateKey();
  const before = state.days[today].count;
  state.days[today].count = Math.max(0, before + delta);
  const count = state.days[today].count;
  if (!state.currentSession) {
    state.days[today].untimedReplies = Math.max(
      0,
      state.days[today].untimedReplies + (count - before)
    );
  }
  await saveState(state);
  await updateBadge(count, Boolean(state.currentSession));
  const milestone = delta > 0 && before < 150 && count >= 150 ? 150
    : delta > 0 && before < 130 && count >= 130 ? 130 : null;
  const snapshot = publicState(state);
  await notifyTabs({ type: "state-updated", state: snapshot, milestone, source });
  return { ...snapshot, milestone };
}

async function handleMessage(message) {
  const now = new Date();
  const state = await loadState(now);
  const today = workdayDateKey(now);

  if (message.type === "get-state") {
    await updateBadge(state.days[today].count, Boolean(state.currentSession));
    return publicState(state, now);
  }
  if (message.type === "increment") return mutateCount(1, message.source);
  if (message.type === "decrement") return mutateCount(-1, message.source);

  if (message.type === "toggle-session") {
    if (state.currentSession) {
      state.days[today].sessions.push({
        start: state.currentSession.start,
        end: now.getTime(),
        replies: Math.max(0, state.days[today].count - state.currentSession.startCount)
      });
      state.currentSession = null;
    } else {
      state.currentSession = { date: today, start: now.getTime(), startCount: state.days[today].count };
    }
  } else if (message.type === "reset-today") {
    state.days[today].count = 0;
    state.days[today].untimedReplies = 0;
    if (state.currentSession) state.currentSession = { date: today, start: now.getTime(), startCount: 0 };
  } else if (message.type === "remove-session") {
    const removed = state.days[today].sessions.find(session => session.start === message.start);
    state.days[today].sessions = state.days[today].sessions.filter(session => session.start !== message.start);
    if (removed) state.days[today].untimedReplies += Math.max(0, removed.replies);
  } else if (message.type === "edit-session-end") {
    const session = state.days[today].sessions.find(item => item.start === message.start);
    if (!session) throw new Error("This session could not be found.");
    if (!Number.isFinite(message.end) || message.end < session.start) {
      throw new Error("The end time must be after the session start time.");
    }
    session.end = message.end;
  } else if (message.type === "set-setting") {
    if (["workdayHours", "widgetVisible", "widgetMinimized", "widgetPosition"].includes(message.key)) {
      state.settings[message.key] = message.value;
    }
  } else {
    throw new Error(`Unknown message type: ${message.type}`);
  }

  await saveState(state);
  const snapshot = publicState(state, now);
  await updateBadge(snapshot.count, snapshot.sessionRunning);
  await notifyTabs({ type: "state-updated", state: snapshot, source: "settings" });
  return snapshot;
}

// Keep the response channel open while storage operations finish in the service worker.
api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  serialized(() => handleMessage(message)).then(
    sendResponse,
    error => sendResponse({ error: error.message || "The request could not be completed." })
  );
  return true;
});
api.commands.onCommand.addListener(command => {
  if (command === "increment-reply") serialized(() => mutateCount(1, "shortcut"));
});
api.runtime.onInstalled.addListener(() => {
  api.alarms.create("daily-rollover", { periodInMinutes: 1 });
  serialized(async () => {
    const state = await loadState();
    const snapshot = publicState(state);
    await updateBadge(snapshot.count, snapshot.sessionRunning);
  });
});
api.runtime.onStartup.addListener(() => {
  api.alarms.create("daily-rollover", { periodInMinutes: 1 });
  serialized(async () => {
    const state = await loadState();
    const snapshot = publicState(state);
    await updateBadge(snapshot.count, snapshot.sessionRunning);
  });
});
api.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === "daily-rollover") serialized(async () => {
    const state = await loadState();
    const snapshot = publicState(state);
    await updateBadge(snapshot.count, snapshot.sessionRunning);
    await notifyTabs({ type: "state-updated", state: snapshot, source: "rollover" });
  });
});

serialized(async () => {
  const state = await loadState();
  const snapshot = publicState(state);
  await updateBadge(snapshot.count, snapshot.sessionRunning);
});
