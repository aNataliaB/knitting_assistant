const DEFAULT_THEME = "wild-rose";
const ALLOWED_THEMES = ["wild-rose", "mint-pistachio", "ocean-blue", "honey-amber"];

let focusModeActive = false;

function applyTheme(themeName) {
  const validTheme = ALLOWED_THEMES.includes(themeName) ? themeName : DEFAULT_THEME;
  document.documentElement.setAttribute("data-theme", validTheme);
  localStorage.setItem("knittingTheme", validTheme);

  document.querySelectorAll(".theme-option").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.themeValue === validTheme);
  });
}

function selectTheme(themeName) {
  applyTheme(themeName);
}

function openTab(tabName, clickedBtn) {
  document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("active"));
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
  document.getElementById("topSettingsBtn").classList.remove("active");

  document.getElementById(tabName).classList.add("active");
  if (clickedBtn) {
    clickedBtn.classList.add("active");
  }
}

function goToCounterTab() {
  const btn = document.querySelector(".tabs .tab-btn[onclick*='counter']");
  openTab("counter", btn);
}

function toggleFocusMode() {
  focusModeActive = !focusModeActive;
  document.body.classList.toggle("focus-mode", focusModeActive);
  const btn = document.getElementById("focusModeBtn");
  if (btn) {
    btn.classList.toggle("active", focusModeActive);
    btn.textContent = focusModeActive ? "🎯 Wyjdź ze skupienia" : "🎯 Tryb skupienia";
  }
}

function openLightbox(src, caption = "") {
  if (!src) return;
  const box = document.getElementById("imageLightbox");
  document.getElementById("lightboxImage").src = src;
  document.getElementById("lightboxCaption").textContent = caption;
  box.style.display = "flex";
}

function closeLightbox(event) {
  if (event && event.target && event.target.id !== "imageLightbox") return;
  document.getElementById("imageLightbox").style.display = "none";
  document.getElementById("lightboxImage").src = "";
}

function showToast(message, type = "info", duration = 3600) {
  const container = document.getElementById("toastContainer");
  if (!container) return;

  const icons = {
    success: "✓",
    error: "!",
    warning: "⚠",
    info: "ℹ"
  };

  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.setAttribute("role", "status");

  const iconEl = document.createElement("span");
  iconEl.className = "toast-icon";
  iconEl.textContent = icons[type] || icons.info;

  const textEl = document.createElement("span");
  textEl.className = "toast-text";
  textEl.textContent = message;

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "toast-close";
  closeBtn.setAttribute("aria-label", "Zamknij powiadomienie");
  closeBtn.textContent = "✕";

  const removeToast = () => {
    if (toast.classList.contains("toast-leave")) return;
    toast.classList.add("toast-leave");
    setTimeout(() => toast.remove(), 220);
  };

  closeBtn.addEventListener("click", removeToast);

  toast.append(iconEl, textEl, closeBtn);
  container.appendChild(toast);

  if (duration > 0) {
    toast.style.setProperty("--toast-duration", `${duration}ms`);
    setTimeout(removeToast, duration);
  }
}

function showConfirm(message, options = {}) {
  const {
    title = "Potwierdź działanie",
    confirmText = "Potwierdź",
    cancelText = "Anuluj",
    danger = false,
    requirePassword = false,
    passwordPlaceholder = "Wpisz swoje hasło"
  } = options;

  return new Promise(resolve => {
    const modal = document.getElementById("confirmModal");
    const titleEl = document.getElementById("confirmTitle");
    const msgEl = document.getElementById("confirmMessage");
    const passInput = document.getElementById("confirmPasswordInput");
    const okBtn = document.getElementById("confirmOkBtn");
    const cancelBtn = document.getElementById("confirmCancelBtn");

    if (!modal || !okBtn || !cancelBtn) {
      resolve(requirePassword ? null : window.confirm(message));
      return;
    }

    titleEl.textContent = title;
    msgEl.textContent = message;
    okBtn.textContent = confirmText;
    cancelBtn.textContent = cancelText;
    okBtn.className = danger ? "btn-danger" : "btn-primary";

    if (passInput) {
      passInput.value = "";
      passInput.placeholder = passwordPlaceholder;
      passInput.style.display = requirePassword ? "block" : "none";
    }

    modal.style.display = "flex";
    if (requirePassword && passInput) {
      setTimeout(() => passInput.focus(), 30);
    }

    const cleanup = result => {
      modal.style.display = "none";
      if (passInput) {
        passInput.value = "";
        passInput.style.display = "none";
      }
      okBtn.removeEventListener("click", onOk);
      cancelBtn.removeEventListener("click", onCancel);
      modal.removeEventListener("click", onBackdrop);
      document.removeEventListener("keydown", onKey);
      resolve(result);
    };

    const onOk = () => {
      if (requirePassword) {
        cleanup(passInput ? passInput.value : "");
      } else {
        cleanup(true);
      }
    };
    const onCancel = () => cleanup(requirePassword ? null : false);
    const onBackdrop = e => {
      if (e.target === modal) cleanup(requirePassword ? null : false);
    };
    const onKey = e => {
      if (e.key === "Escape") {
        cleanup(requirePassword ? null : false);
      } else if (e.key === "Enter" && requirePassword && document.activeElement === passInput) {
        e.preventDefault();
        onOk();
      }
    };

    okBtn.addEventListener("click", onOk);
    cancelBtn.addEventListener("click", onCancel);
    modal.addEventListener("click", onBackdrop);
    document.addEventListener("keydown", onKey);
  });
}

function registerCounterKeyboardShortcuts() {
  document.addEventListener("keydown", event => {
    if (!currentUser || !activeProjectId) return;
    const counterTab = document.getElementById("counter");
    if (!counterTab || !counterTab.classList.contains("active")) return;

    const modalOpen = document.getElementById("confirmModal")?.style.display === "flex";
    const lightboxOpen = document.getElementById("imageLightbox")?.style.display === "flex";
    if (modalOpen || lightboxOpen) return;

    const target = event.target;
    const tag = target?.tagName ? target.tagName.toLowerCase() : "";
    if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
      return;
    }

    if (event.key === "+" || event.key === "=" || event.key === "ArrowUp") {
      event.preventDefault();
      changeRow(1);
    } else if (event.key === "-" || event.key === "ArrowDown") {
      event.preventDefault();
      changeRow(-1);
    } else if (event.key === "z" || event.key === "Z") {
      event.preventDefault();
      undoLastRowStep();
    }
  });
}