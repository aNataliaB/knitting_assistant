let wakeLockSentinel = null;
let notifiedReminderIds = new Set();
let timerSeconds = 0;
let timerRunning = false;
let timerTick = null;

async function toggleWakeLock() {
  const btn = document.getElementById("wakeLockBtn");
  if (!("wakeLock" in navigator)) {
    showToast("Twoja przeglądarka nie obsługuje blokady wygaszania ekranu.", "warning");
    return;
  }

  if (wakeLockSentinel) {
    await releaseWakeLock();
    return;
  }

  try {
    wakeLockSentinel = await navigator.wakeLock.request("screen");
    btn.classList.add("active");
    btn.textContent = "☀️ Ekran zablokowany";
    wakeLockSentinel.addEventListener("release", () => {
      wakeLockSentinel = null;
      btn.classList.remove("active");
      btn.textContent = "☀️ Ekran";
    });
  } catch {
    showToast("Nie udało się zablokować wygaszania ekranu.", "error");
  }
}

async function releaseWakeLock() {
  if (wakeLockSentinel) {
    await wakeLockSentinel.release();
    wakeLockSentinel = null;
  }
  const btn = document.getElementById("wakeLockBtn");
  if (btn) {
    btn.classList.remove("active");
    btn.textContent = "☀️ Ekran";
  }
}

function formatDuration(total) {
  const h = Math.floor(total / 3600),
    m = Math.floor((total % 3600) / 60),
    s = total % 60;
  return [h, m, s].map(v => String(v).padStart(2, "0")).join(":");
}

function drawTimer() {
  const el = document.getElementById("knittingTimerDisplay");
  if (el) el.textContent = formatDuration(timerSeconds);
  const project = projects.find(p => p.id === activeProjectId);
  if (project) updateRowProgressUI(project);
}

async function loadTimerState() {
  if (timerTick) {
    clearInterval(timerTick);
    timerTick = null;
  }
  timerRunning = false;
  timerSeconds = 0;
  if (!activeProjectId) {
    drawTimer();
    return;
  }
  try {
    const d = await apiRequest(`/api/timer?project_id=${activeProjectId}`);
    timerSeconds = d.seconds || 0;
    timerRunning = !!d.running;
    drawTimer();
    if (timerRunning) startTimerTicker();
    const status = document.getElementById("timerStatus");
    if (status) status.textContent = timerRunning ? "Stoper działa dla tego projektu." : "Czas zapisuje się osobno dla tego projektu.";
  } catch (e) {
    console.warn(e);
  }
}

function startTimerTicker() {
  if (timerTick) clearInterval(timerTick);
  timerTick = setInterval(() => {
    if (timerRunning) {
      timerSeconds++;
      drawTimer();
    }
  }, 1000);
}

async function startKnittingTimer() {
  if (!activeProjectId) return showToast("Wybierz projekt.", "warning");
  if (timerRunning) return;
  try {
    const d = await apiRequest("/api/timer", { method: "POST", body: JSON.stringify({ action: "start", project_id: activeProjectId }) });
    timerSeconds = d.seconds || timerSeconds;
    timerRunning = true;
    startTimerTicker();
    document.getElementById("timerStatus").textContent = "🧶 Stoper działa dla wybranego projektu.";
  } catch (e) {
    showToast(e.message, "error");
  }
}

async function pauseKnittingTimer() {
  if (!activeProjectId || !timerRunning) return;
  const sessionElapsed = timerSeconds;
  try {
    const d = await apiRequest("/api/timer", {
      method: "POST",
      body: JSON.stringify({ action: "pause", project_id: activeProjectId })
    });
    timerSeconds = d.seconds || 0;
    timerRunning = false;
    drawTimer();
    if (timerTick) {
      clearInterval(timerTick);
      timerTick = null;
    }
    const statusEl = document.getElementById("timerStatus");
    if (statusEl) {
      statusEl.textContent = `Sesja zapisana (${formatDuration(sessionElapsed)}). Możesz dopisać notatkę w dzienniku poniżej.`;
    }
    showToast(`Zapisano sesję dziergania: ${formatDuration(sessionElapsed)}`, "success");
    loadStats();
    loadProjectHistory();
  } catch (e) {
    showToast(e.message, "error");
  }
}

async function resetKnittingTimer() {
  if (!activeProjectId) return;
  const ok = await showConfirm("Czy na pewno wyzerować czas stopera dla tego projektu?", {
    title: "Zerowanie czasu",
    confirmText: "Wyzeruj",
    danger: true
  });
  if (!ok) return;
  if (timerRunning) await pauseKnittingTimer();
  try {
    const d = await apiRequest("/api/timer", { method: "POST", body: JSON.stringify({ action: "reset", project_id: activeProjectId }) });
    timerSeconds = d.seconds || 0;
    drawTimer();
    showToast("Czas stopera został wyzerowany.", "info");
  } catch (e) {
    showToast(e.message, "error");
  }
}

async function loadStats() {
  const summary = document.getElementById("statsSummary");
  if (!summary) return;
  try {
    const d = await apiRequest("/api/stats");
    const p = d.projects || {},
      y = d.stash || {};
    const hours = Math.floor((d.seconds || 0) / 3600);
    summary.innerHTML = "";
    [
      ["Projekty", p.total || 0],
      ["Ukończone", p.completed || 0],
      ["Przerobione rzędy", p.rows || 0],
      ["Motki w zapasie", Number(y.skeins || 0).toFixed(1)],
      ["Metry włóczki", Math.round(y.meters || 0)],
      ["Czas dziergania", `${hours} h`]
    ].forEach(([label, value]) => {
      const box = document.createElement("div");
      box.className = "stat-tile";
      const strong = document.createElement("strong");
      strong.textContent = value;
      const small = document.createElement("span");
      small.textContent = label;
      box.append(strong, small);
      summary.appendChild(box);
    });
    const chart = document.getElementById("monthlyStats");
    chart.innerHTML = "";
    const max = Math.max(1, ...(d.monthly || []).map(x => x.seconds || 0));
    (d.monthly || []).forEach(item => {
      const row = document.createElement("div");
      row.className = "bar-row";
      const label = document.createElement("span");
      label.textContent = item.month;
      const track = document.createElement("div");
      track.className = "bar-track";
      const bar = document.createElement("div");
      bar.className = "bar-fill";
      bar.style.width = `${Math.max(2, (100 * item.seconds) / max)}%`;
      track.appendChild(bar);
      const val = document.createElement("small");
      val.textContent = `${(item.seconds / 3600).toFixed(1)} h`;
      row.append(label, track, val);
      chart.appendChild(row);
    });
    if (!d.monthly?.length) chart.textContent = "Zapisane sesje pojawią się tutaj po użyciu stopera.";
  } catch (e) {
    summary.textContent = e.message;
  }
}

function updateNotificationButtonUI() {
  const btn = document.getElementById("notifPermBtn");
  if (!btn) return;
  if (!("Notification" in window)) {
    btn.style.display = "none";
    return;
  }
  if (Notification.permission === "granted") {
    btn.classList.add("active");
    btn.textContent = "🔔 Powiadomienia włączone";
  } else if (Notification.permission === "denied") {
    btn.textContent = "🔕 Zablokowane w przeglądarce";
  } else {
    btn.textContent = "🔔 Włącz powiadomienia";
  }
}

async function requestNotificationPermission() {
  if (!("Notification" in window)) {
    showToast("Twoja przeglądarka nie obsługuje powiadomień.", "warning");
    return;
  }
  const result = await Notification.requestPermission();
  updateNotificationButtonUI();
  if (result === "granted") {
    new Notification("🧶 Asystent Dziergania", {
      body: "Powiadomienia o terminach z kalendarza zostały włączone!"
    });
  }
}

function checkDueRemindersForNotification(reminders) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const now = Date.now();
  reminders.forEach(r => {
    if (r.is_done || notifiedReminderIds.has(r.id)) return;
    const dueTime = new Date(r.due_at).getTime();
    if (!isNaN(dueTime) && dueTime <= now + 15 * 60 * 1000) {
      notifiedReminderIds.add(r.id);
      new Notification("🗓️ Przypomnienie dziewiarskie", {
        body: `${r.title} (${new Date(r.due_at).toLocaleString("pl-PL")})`
      });
    }
  });
}

async function loadReminders() {
  const list = document.getElementById("reminderList");
  if (!list) return;
  try {
    const d = await apiRequest("/api/reminders");
    checkDueRemindersForNotification(d.reminders || []);
    list.innerHTML = "";
    const select = document.getElementById("reminderProject");
    if (select) {
      const current = select.value;
      select.innerHTML = '<option value="">Bez przypisanego projektu</option>';
      projects.forEach(p => {
        const o = document.createElement("option");
        o.value = p.id;
        o.textContent = p.name;
        select.appendChild(o);
      });
      select.value = current;
    }
    if (!d.reminders.length) {
      list.innerHTML = "<li>Nie masz jeszcze przypomnień.</li>";
      return;
    }
    d.reminders.forEach(r => {
      const li = document.createElement("li");
      li.className = "reminder-item";
      const text = document.createElement("span");
      text.textContent = `${r.is_done ? "✓ " : ""}${r.title} — ${new Date(r.due_at).toLocaleString("pl-PL")}${r.notes ? " · " + r.notes : ""}`;
      if (r.is_done) text.classList.add("is-done");
      const done = document.createElement("button");
      done.className = "btn-small";
      done.textContent = r.is_done ? "Cofnij" : "Zrobione";
      done.onclick = async () => {
        await apiRequest(`/api/reminders/${r.id}`, { method: "PATCH", body: JSON.stringify({ is_done: !r.is_done }) });
        loadReminders();
      };
      const del = document.createElement("button");
      del.className = "btn-danger";
      del.textContent = "Usuń";
      del.onclick = async () => {
        const confirmed = await showConfirm(`Usunąć przypomnienie „${r.title}”?`, {
          title: "Usuwanie przypomnienia",
          confirmText: "Usuń",
          danger: true
        });
        if (confirmed) {
          await apiRequest(`/api/reminders/${r.id}`, { method: "DELETE" });
          loadReminders();
          showToast("Przypomnienie usunięte.", "info");
        }
      };
      li.append(text, done, del);
      list.appendChild(li);
    });
  } catch (e) {
    console.warn(e);
  }
}

async function addReminder() {
  const title = document.getElementById("reminderTitle").value.trim(),
    due = document.getElementById("reminderDue").value,
    project = document.getElementById("reminderProject").value,
    notes = document.getElementById("reminderNotes").value.trim();
  if (!title || !due) return showToast("Podaj tytuł i termin.", "warning");
  try {
    await apiRequest("/api/reminders", {
      method: "POST",
      body: JSON.stringify({ title, due_at: new Date(due).toISOString(), project_id: project ? Number(project) : null, notes })
    });
    document.getElementById("reminderTitle").value = "";
    document.getElementById("reminderDue").value = "";
    document.getElementById("reminderNotes").value = "";
    await loadReminders();
    showToast("Dodano przypomnienie.", "success");
  } catch (e) {
    showToast(e.message, "error");
  }
}

async function downloadBackup() {
  try {
    const includePhotos = document.getElementById("backupIncludePhotos")?.checked ? "1" : "0";
    const d = await apiRequest(`/api/backup?include_photos=${includePhotos}`);
    const blob = new Blob([JSON.stringify(d, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `asystent-dziergania-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Pobrano kopię zapasową JSON.", "success");
  } catch (e) {
    showToast(e.message, "error");
  }
}

async function importBackup(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const backup = JSON.parse(await file.text());
    const confirmed = await showConfirm(
      "Zaimportować dane z kopii zapasowej? Zostaną dodane do obecnego konta, bez usuwania istniejących rekordów.",
      { title: "Import kopii zapasowej", confirmText: "Importuj" }
    );
    if (!confirmed) return;
    const result = await apiRequest("/api/backup/import", { method: "POST", body: JSON.stringify(backup) });
    showToast(`Import zakończony. Projekty: ${result.imported_projects}, włóczki: ${result.imported_yarns}.`, "success");
    await loadYarnsFromServer();
    await Promise.all([loadProjectsFromServer(), loadReminders(), loadStats()]);
  } catch (e) {
    showToast(e.message || "Nie udało się odczytać kopii.", "error");
  } finally {
    event.target.value = "";
  }
}

async function downloadPdfReport() {
  try {
    const res = await fetch("/api/export.pdf", { credentials: "same-origin" });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || "Nie udało się wygenerować raportu PDF.");
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `raport-dziergania-${new Date().toISOString().slice(0, 10)}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Raport PDF został pobrany.", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
}