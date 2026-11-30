<<<<<<< HEAD
let currentUser = null;
let authMode = "login";

async function checkSession() {
  try {
    const res = await fetch("/api/auth/me", { credentials: "same-origin" });
    const data = await res.json();
    currentUser = data.user || null;
  } catch {
    currentUser = null;
  }

  if (currentUser) {
    await showAuthenticatedApp();
  } else {
    renderAuthView();
  }
}

function switchAuthMode(mode) {
  authMode = mode;
  document.getElementById("tabLogin").classList.toggle("active", mode === "login");
  document.getElementById("tabRegister").classList.toggle("active", mode === "register");
  document.getElementById("authConfirmWrap").style.display = mode === "register" ? "block" : "none";
  document.getElementById("authPasswordConfirm").required = mode === "register";
  document.getElementById("authPassword").autocomplete = mode === "login" ? "current-password" : "new-password";
  document.getElementById("authSubmitBtn").textContent = mode === "login" ? "Zaloguj się" : "Utwórz konto";
  hideAuthError();
}

function showAuthError(message) {
  const el = document.getElementById("authError");
  el.textContent = message;
  el.style.display = "block";
}

function hideAuthError() {
  const el = document.getElementById("authError");
  el.textContent = "";
  el.style.display = "none";
}

function renderAuthView() {
  document.getElementById("authSection").style.display = "block";
  document.getElementById("appSection").style.display = "none";
  document.getElementById("userGreeting").style.display = "none";
  document.getElementById("topSettingsBtn").style.display = "none";
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  hideAuthError();

  const username = document.getElementById("authUsername").value.trim();
  const password = document.getElementById("authPassword").value;
  const confirm = document.getElementById("authPasswordConfirm").value;

  if (authMode === "register" && password !== confirm) {
    showAuthError("Hasła nie są identyczne.");
    return;
  }

  const endpoint = authMode === "login" ? "/api/auth/login" : "/api/auth/register";

  try {
    const data = await apiRequest(endpoint, {
      method: "POST",
      body: JSON.stringify({ username, password })
    });
    currentUser = data.user;
    document.getElementById("authForm").reset();
    await showAuthenticatedApp();
  } catch (err) {
    showAuthError(err.message);
  }
}

async function logout() {
  if (!(await showConfirm("Czy na pewno chcesz się wylogować?", { title: "Wylogowanie", confirmText: "Wyloguj" }))) {
    return;
  }
  clearTimeout(notesSaveTimeout);
  clearTimeout(shapingSaveTimeout);
  clearTimeout(historyBatchTimeout);
  await releaseWakeLock();
  await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
  currentUser = null;
  projects = [];
  yarns = [];
  activeProjectId = null;

  const firstTabBtn = document.querySelector(".tabs .tab-btn");
  if (firstTabBtn) {
    openTab("counter", firstTabBtn);
  }
  renderAuthView();
}

async function handleChangePassword(event) {
  event.preventDefault();
  const currentPassword = document.getElementById("oldPasswordInput").value;
  const newPassword = document.getElementById("newPasswordInput").value;
  const confirmPassword = document.getElementById("confirmNewPasswordInput").value;

  if (newPassword !== confirmPassword) {
    showToast("Nowe hasła nie są identyczne.", "warning");
    return;
  }

  try {
    await apiRequest("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword })
    });
    document.getElementById("oldPasswordInput").value = "";
    document.getElementById("newPasswordInput").value = "";
    document.getElementById("confirmNewPasswordInput").value = "";
    showToast("Hasło zostało pomyślnie zmienione.", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function handleDeleteAccount() {
  const password = await showConfirm(
    "Tej operacji nie można cofnąć. Wpisz swoje hasło, aby trwale usunąć konto, projekty, włóczki i historię.",
    {
      title: "Trwałe usunięcie konta",
      confirmText: "Usuń konto",
      danger: true,
      requirePassword: true,
      passwordPlaceholder: "Podaj obecne hasło"
    }
  );
  if (password === null) return;
  if (!password.trim()) {
    showToast("Podaj hasło, aby potwierdzić usunięcie konta.", "warning");
    return;
  }

  try {
    await apiRequest("/api/auth/account", {
      method: "DELETE",
      body: JSON.stringify({ password })
    });
    currentUser = null;
    projects = [];
    yarns = [];
    activeProjectId = null;
    renderAuthView();
    showToast("Konto zostało usunięte.", "info");
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function showAuthenticatedApp() {
  document.getElementById("authSection").style.display = "none";
  document.getElementById("appSection").style.display = "block";
  document.getElementById("userGreeting").style.display = "inline-flex";
  document.getElementById("topSettingsBtn").style.display = "inline-flex";
  document.getElementById("headerUsername").textContent = currentUser.username;
  document.getElementById("settingsUsername").textContent = currentUser.username;

  const firstTabBtn = document.querySelector(".tabs .tab-btn");
  if (firstTabBtn) {
    openTab("counter", firstTabBtn);
  }

  await loadYarnsFromServer();
  await loadProjectsFromServer();
  await Promise.all([loadStats(), loadReminders()]);
}
=======

>>>>>>> a31382a8f278d1c4d40e6945c03d32c516360e42
