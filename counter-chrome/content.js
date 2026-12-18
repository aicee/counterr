(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  const host = document.createElement("div");
  host.id = "pocket-reply-counter-host";
  const shadow = host.attachShadow({ mode: "closed" });
  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = api.runtime.getURL("content.css");
  shadow.appendChild(stylesheet);
  const shell = document.createElement("div");
  shell.innerHTML = `
    <section class="prc-widget" aria-label="Pocket Reply Counter">
      <header class="prc-header">
        <button class="prc-drag" title="Drag counter" aria-label="Drag counter">⠿</button>
        <span class="prc-title" aria-hidden="true"></span>
        <strong class="prc-header-count">0</strong>
        <button class="prc-minimize" title="Minimize" aria-label="Minimize">−</button>
        <button class="prc-hide" title="Hide" aria-label="Hide">×</button>
      </header>
      <div class="prc-full">
        <div class="prc-total"><strong>0</strong><span> / 150</span></div>
        <div class="prc-progress" role="progressbar" aria-valuemin="0" aria-valuemax="150"><i></i></div>
        <div class="prc-actions">
          <button class="prc-minus" aria-label="Subtract one reply">−1</button>
          <button class="prc-plus" aria-label="Add one reply">+1</button>
        </div>
        <div class="prc-targets"></div>
        <button class="prc-undo" hidden>+1 → 1 · Undo</button>
      </div>
      <div class="prc-compact">
        <strong>0 / 150</strong>
        <button aria-label="Add one reply">+</button>
      </div>
      <div class="prc-confetti" aria-hidden="true"></div>
    </section>`;
  shadow.appendChild(shell);
  document.documentElement.appendChild(host);

  const $ = selector => shadow.querySelector(selector);
  const widget = $(".prc-widget");
  let state;
  let undoTimer;

  function constrainPosition(position) {
    if (!position) return null;
    return {
      left: Math.max(8, Math.min(position.left, window.innerWidth - widget.offsetWidth - 8)),
      top: Math.max(8, Math.min(position.top, window.innerHeight - widget.offsetHeight - 8))
    };
  }

  function applyPosition(position) {
    const safe = constrainPosition(position);
    if (!safe) {
      widget.style.left = "auto";
      widget.style.top = "auto";
      widget.style.right = "18px";
      widget.style.bottom = "18px";
      return;
    }
    widget.style.left = `${safe.left}px`;
    widget.style.top = `${safe.top}px`;
    widget.style.right = "auto";
    widget.style.bottom = "auto";
  }

  function render(next) {
    state = next;
    const count = next.count;
    host.style.display = next.settings.widgetVisible ? "block" : "none";
    widget.classList.toggle("is-minimized", next.settings.widgetMinimized);
    $(".prc-header-count").textContent = count;
    $(".prc-total strong").textContent = count;
    $(".prc-compact strong").textContent = `${count} / 150`;
    const progress = $(".prc-progress");
    progress.setAttribute("aria-valuenow", count);
    progress.querySelector("i").style.width = `${Math.min(100, count / 150 * 100)}%`;
    const targets = $(".prc-targets");
    if (count >= 150) targets.innerHTML = `<b class="reached">🎉 $50 reached</b>`;
    else if (count >= 130) targets.innerHTML = `<b class="reached">✓ $20 reached</b><span>${150 - count} → $50</span>`;
    else targets.innerHTML = `<span>${130 - count} → $20</span><span>${150 - count} → $50</span>`;
    applyPosition(next.settings.widgetPosition);
  }

  function celebrate(milestone) {
    const confetti = $(".prc-confetti");
    confetti.textContent = milestone === 150 ? "🎉 ✦ 🎉" : "✦ ✓ ✦";
    widget.classList.remove("celebrate");
    void widget.offsetWidth;
    widget.classList.add("celebrate");
    setTimeout(() => widget.classList.remove("celebrate"), 1200);
  }

  function showIncrementFeedback() {
    widget.classList.remove("increment-feedback");
    void widget.offsetWidth;
    widget.classList.add("increment-feedback");
    setTimeout(() => widget.classList.remove("increment-feedback"), 780);
  }

  async function changeCount(type) {
    const before = state?.count ?? 0;
    if (type === "increment") showIncrementFeedback();
    const next = await api.runtime.sendMessage({ type, source: "widget" });
    render(next);
    if (type === "increment") {
      const undo = $(".prc-undo");
      undo.textContent = `+1 → ${next.count} · Undo`;
      undo.hidden = false;
      clearTimeout(undoTimer);
      undoTimer = setTimeout(() => { undo.hidden = true; }, 2600);
    }
    if (next.milestone && next.count > before) celebrate(next.milestone);
  }

  $(".prc-plus").addEventListener("click", () => changeCount("increment"));
  $(".prc-compact button").addEventListener("click", () => changeCount("increment"));
  $(".prc-minus").addEventListener("click", () => changeCount("decrement"));
  $(".prc-undo").addEventListener("click", () => {
    $(".prc-undo").hidden = true;
    changeCount("decrement");
  });
  $(".prc-minimize").addEventListener("click", () => api.runtime.sendMessage({
    type: "set-setting", key: "widgetMinimized", value: !state.settings.widgetMinimized
  }));
  $(".prc-hide").addEventListener("click", () => api.runtime.sendMessage({
    type: "set-setting", key: "widgetVisible", value: false
  }));

  $(".prc-drag").addEventListener("pointerdown", event => {
    event.preventDefault();
    const rect = widget.getBoundingClientRect();
    const offsetX = event.clientX - rect.left;
    const offsetY = event.clientY - rect.top;
    widget.setPointerCapture(event.pointerId);
    const move = moveEvent => applyPosition({ left: moveEvent.clientX - offsetX, top: moveEvent.clientY - offsetY });
    const up = upEvent => {
      widget.releasePointerCapture(upEvent.pointerId);
      widget.removeEventListener("pointermove", move);
      widget.removeEventListener("pointerup", up);
      const finalRect = widget.getBoundingClientRect();
      api.runtime.sendMessage({ type: "set-setting", key: "widgetPosition", value: { left: finalRect.left, top: finalRect.top } });
    };
    widget.addEventListener("pointermove", move);
    widget.addEventListener("pointerup", up);
  });

  window.addEventListener("resize", () => state && applyPosition(state.settings.widgetPosition));
  api.runtime.onMessage.addListener(message => {
    if (message.type === "state-updated") {
      const previous = state?.count ?? message.state.count;
      render(message.state);
      if (message.source === "shortcut" && message.state.count > previous) showIncrementFeedback();
      if (message.milestone && message.state.count > previous) celebrate(message.milestone);
    }
  });
  api.runtime.sendMessage({ type: "get-state" }).then(render).catch(() => host.remove());
})();
