async function apiRequest(url, options = {}) {
  let response;
  try {
    response = await fetch(url, {
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {})
      },
      ...options
    });
  } catch {
    throw new Error("Brak połączenia z lokalnym serwerem. Sprawdź, czy działa okno start.bat.");
  }

  if (response.status === 401 && !url.includes("/change-password") && !url.includes("/account")) {
    currentUser = null;
    projects = [];
    yarns = [];
    activeProjectId = null;
    renderAuthView();
    throw new Error("Sesja wygasła. Zaloguj się ponownie.");
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || "Wystąpił błąd serwera.");
  }
  return data;
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

document.addEventListener("DOMContentLoaded", async () => {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => { });
  }
  const savedTheme = localStorage.getItem("knittingTheme") || DEFAULT_THEME;
  applyTheme(savedTheme);
  updateNotificationButtonUI();
  registerCounterKeyboardShortcuts();
  await checkSession();
});

async function forceAppRefresh() {
  if ("serviceWorker" in navigator) {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map(r => r.unregister()));
  }
  if ("caches" in window) {
    const keys = await caches.keys();
    await Promise.all(keys.map(k => caches.delete(k)));
  }
  window.location.reload();
}