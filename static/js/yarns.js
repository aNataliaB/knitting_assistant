const YARN_STATUS_LABELS = {
  in_stash: "W zapasie",
  in_use: "W robótce",
  used_up: "Zużyta"
};

let yarns = [];
let pendingYarnPhotoData = "";
let editingYarnId = null;

function compressImageToDataUrl(file, maxSize = 640, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        if (width > maxSize || height > maxSize) {
          if (width > height) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          } else {
            width = Math.round((width * maxSize) / height);
            height = maxSize;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function handleYarnPhotoChange(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;

  try {
    pendingYarnPhotoData = await compressImageToDataUrl(file);
    document.getElementById("yarnPhotoPreview").src = pendingYarnPhotoData;
    document.getElementById("yarnPhotoPreviewWrap").style.display = "flex";
  } catch {
    showToast("Nie udało się przetworzyć wybranego zdjęcia.", "error");
    clearYarnPhoto();
  }
}

function clearYarnPhoto() {
  pendingYarnPhotoData = "";
  const input = document.getElementById("yarnPhotoInput");
  if (input) input.value = "";
  document.getElementById("yarnPhotoPreview").src = "";
  document.getElementById("yarnPhotoPreviewWrap").style.display = "none";
}

async function loadYarnsFromServer() {
  const data = await apiRequest("/api/yarns");
  yarns = data.yarns || [];
  populateProjectYarnSelect();
  renderYarnList();
  const activeProj = projects.find(p => p.id === activeProjectId);
  if (activeProj) updateCounterYarnAlert(activeProj);
}

function editYarn(yarnId) {
  const yarn = yarns.find(y => y.id === yarnId);
  if (!yarn) return;
  editingYarnId = yarn.id;
  document.getElementById("yarnName").value = yarn.name || "";
  document.getElementById("yarnColorLot").value = yarn.color_lot || "";
  document.getElementById("yarnWeightG").value = yarn.weight_g ?? 50;
  document.getElementById("yarnLengthM").value = yarn.length_m ?? 105;
  document.getElementById("yarnSkeins").value = yarn.skeins ?? 1;
  document.getElementById("yarnStatus").value = yarn.status || "in_stash";
  document.getElementById("yarnBrand").value = yarn.brand || "";
  document.getElementById("yarnFiber").value = yarn.fiber || "";
  document.getElementById("yarnNeedleSize").value = yarn.needle_size || "";
  document.getElementById("yarnCare").value = yarn.care || "";
  document.getElementById("yarnPrice").value = yarn.purchase_price || "";
  document.getElementById("yarnLocation").value = yarn.stash_location || "";
  document.getElementById("yarnNotes").value = yarn.notes || "";

  pendingYarnPhotoData = yarn.photo_data || "";
  if (pendingYarnPhotoData) {
    document.getElementById("yarnPhotoPreview").src = pendingYarnPhotoData;
    document.getElementById("yarnPhotoPreviewWrap").style.display = "flex";
  } else {
    clearYarnPhoto();
  }

  document.getElementById("yarnFormHeading").textContent = `Edytujesz włóczkę: ${yarn.name}`;
  document.getElementById("yarnSubmitBtn").textContent = "Zapisz zmiany";
  document.getElementById("cancelYarnEditBtn").hidden = false;
  document.getElementById("yarnFormCard").open = true;
  document.getElementById("yarnFormCard").scrollIntoView({ behavior: "smooth" });
}

function resetYarnForm() {
  editingYarnId = null;
  document.getElementById("yarnName").value = "";
  document.getElementById("yarnColorLot").value = "";
  document.getElementById("yarnWeightG").value = 50;
  document.getElementById("yarnLengthM").value = 105;
  document.getElementById("yarnSkeins").value = 1;
  document.getElementById("yarnStatus").value = "in_stash";
  ["yarnNotes", "yarnBrand", "yarnFiber", "yarnNeedleSize", "yarnCare", "yarnPrice", "yarnLocation"].forEach(
    id => (document.getElementById(id).value = "")
  );
  clearYarnPhoto();
  document.getElementById("yarnFormHeading").textContent = "Dodaj Włóczkę do Zapasów (Stash)";
  document.getElementById("yarnSubmitBtn").textContent = "Zapisz włóczkę";
  document.getElementById("cancelYarnEditBtn").hidden = true;
}

async function saveYarnForm() {
  const name = document.getElementById("yarnName").value.trim();
  if (!name) {
    showToast("Podaj nazwę włóczki!", "warning");
    return;
  }

  const payload = {
    name,
    color_lot: document.getElementById("yarnColorLot").value.trim(),
    weight_g: parseInt(document.getElementById("yarnWeightG").value, 10) || 0,
    length_m: parseInt(document.getElementById("yarnLengthM").value, 10) || 0,
    skeins: parseFloat(document.getElementById("yarnSkeins").value) || 0,
    status: document.getElementById("yarnStatus").value,
    notes: document.getElementById("yarnNotes").value.trim(),
    photo_data: pendingYarnPhotoData,
    brand: document.getElementById("yarnBrand").value.trim(),
    fiber: document.getElementById("yarnFiber").value.trim(),
    needle_size: document.getElementById("yarnNeedleSize").value.trim(),
    care: document.getElementById("yarnCare").value.trim(),
    purchase_price: parseFloat(document.getElementById("yarnPrice").value) || 0,
    stash_location: document.getElementById("yarnLocation").value.trim()
  };

  try {
    const wasEditing = Boolean(editingYarnId);
    if (editingYarnId) {
      const data = await apiRequest(`/api/yarns/${editingYarnId}`, {
        method: "PATCH",
        body: JSON.stringify(payload)
      });
      const idx = yarns.findIndex(y => y.id === editingYarnId);
      if (idx !== -1) yarns[idx] = data.yarn;
    } else {
      const data = await apiRequest("/api/yarns", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      yarns.unshift(data.yarn);
    }
    resetYarnForm();
    populateProjectYarnSelect();
    renderYarnList();
    showToast(wasEditing ? "Zaktualizowano włóczkę." : "Dodano włóczkę do zapasów.", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function changeYarnSkeins(yarnId, delta) {
  const yarn = yarns.find(y => y.id === yarnId);
  if (!yarn) return;
  const nextSkeins = Math.max(0, Math.round((yarn.skeins + delta) * 10) / 10);

  try {
    const data = await apiRequest(`/api/yarns/${yarnId}`, {
      method: "PATCH",
      body: JSON.stringify({ skeins: nextSkeins })
    });
    const idx = yarns.findIndex(y => y.id === yarnId);
    if (idx !== -1) yarns[idx] = data.yarn;
    populateProjectYarnSelect();
    renderYarnList();
    const activeProj = projects.find(p => p.id === activeProjectId);
    if (activeProj) updateCounterYarnAlert(activeProj);
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function consumeOneYarnSkein(yarnId) {
  const yarn = yarns.find(y => y.id === yarnId);
  if (!yarn) return;
  const current = Number(yarn.skeins) || 0;
  if (current <= 0) {
    showToast("Ta włóczka ma już 0 motków.", "info");
    return;
  }

  const nextSkeins = Math.max(0, Math.round((current - 1) * 10) / 10);
  const nextStatus = nextSkeins === 0 ? "used_up" : yarn.status;

  try {
    const data = await apiRequest(`/api/yarns/${yarnId}`, {
      method: "PATCH",
      body: JSON.stringify({ skeins: nextSkeins, status: nextStatus })
    });
    const idx = yarns.findIndex(y => y.id === yarnId);
    if (idx !== -1) yarns[idx] = data.yarn;
    populateProjectYarnSelect();
    renderYarnList();
    const activeProj = projects.find(p => p.id === activeProjectId);
    if (activeProj) updateCounterYarnAlert(activeProj);
    showToast(
      nextSkeins === 0
        ? `Zużyto ostatni motek „${yarn.name}” (oznaczono jako zużytą).`
        : `Odjęto 1 motek „${yarn.name}” (pozostało: ${nextSkeins}).`,
      "success"
    );
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function stashYarnLeftover(yarnId) {
  const yarn = yarns.find(y => y.id === yarnId);
  if (!yarn) return;

  const current = Number(yarn.skeins) || 0;
  const leftoverVal = current > 1 ? Math.round((current - 0.5) * 10) / 10 : 0.5;
  const stamp = new Date().toLocaleDateString("pl-PL");
  const leftoverTag = `Resztka odłożona (${stamp})`;
  const nextNotes = yarn.notes
    ? (yarn.notes.includes("Resztka odłożona") ? yarn.notes : `${yarn.notes} · ${leftoverTag}`)
    : leftoverTag;

  try {
    const data = await apiRequest(`/api/yarns/${yarnId}`, {
      method: "PATCH",
      body: JSON.stringify({
        skeins: leftoverVal,
        status: "in_stash",
        notes: nextNotes
      })
    });
    const idx = yarns.findIndex(y => y.id === yarnId);
    if (idx !== -1) yarns[idx] = data.yarn;
    populateProjectYarnSelect();
    renderYarnList();
    const activeProj = projects.find(p => p.id === activeProjectId);
    if (activeProj) updateCounterYarnAlert(activeProj);
    showToast(`Odłożono resztkę „${yarn.name}” (${leftoverVal} mot.) do zapasów.`, "success");
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function deleteYarn(yarnId) {
  const yarn = yarns.find(y => y.id === yarnId);
  const confirmed = await showConfirm(
    `Usunąć włóczkę${yarn ? ` „${yarn.name}”` : ""} z zapasów?`,
    { title: "Usuwanie włóczki", confirmText: "Usuń", danger: true }
  );
  if (!confirmed) return;

  try {
    await apiRequest(`/api/yarns/${yarnId}`, { method: "DELETE" });
    yarns = yarns.filter(y => y.id !== yarnId);
    if (editingYarnId === yarnId) resetYarnForm();
    populateProjectYarnSelect();
    renderYarnList();
    showToast("Włóczka została usunięta z zapasów.", "info");
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function changeYarnStatus(yarnId, status) {
  try {
    const d = await apiRequest(`/api/yarns/${yarnId}`, { method: "PATCH", body: JSON.stringify({ status }) });
    const i = yarns.findIndex(y => y.id === yarnId);
    if (i >= 0) yarns[i] = d.yarn;
    renderYarnList();
  } catch (e) {
    showToast(e.message, "error");
  }
}

function renderYarnList() {
  const list = document.getElementById("yarnList");
  const summaryEl = document.getElementById("stashSummary");
  list.innerHTML = "";

  const totalSkeins = yarns.reduce((sum, y) => sum + (Number(y.skeins) || 0), 0);
  const totalMeters = yarns.reduce((sum, y) => sum + (Number(y.skeins) || 0) * (Number(y.length_m) || 0), 0);
  summaryEl.textContent = `${totalSkeins} motków · ${Math.round(totalMeters)} m`;

  if (yarns.length === 0) {
    list.innerHTML = '<li style="color: var(--text-muted);">Brak zapisanych włóczek. Dodaj pierwszy motek powyżej!</li>';
    return;
  }
  const query = (document.getElementById("yarnSearch")?.value || "").toLowerCase().trim();
  const minMeters = parseFloat(document.getElementById("yarnMinMetersFilter")?.value) || 0;

  const visibleYarns = yarns.filter(y => {
    const availableMeters = (Number(y.skeins) || 0) * (Number(y.length_m) || 0);
    const matchesText = [y.name, y.color_lot, y.brand, y.fiber, y.stash_location].join(" ").toLowerCase().includes(query);
    return matchesText && availableMeters >= minMeters;
  });

  if (!visibleYarns.length) {
    list.innerHTML = "<li>Brak włóczek spełniających podane kryteria.</li>";
    return;
  }

  visibleYarns.forEach(yarn => {
    const li = document.createElement("li");
    li.className = "yarn-item";

    const availableMeters = Math.round((Number(yarn.skeins) || 0) * (Number(yarn.length_m) || 0));
    const statusText = YARN_STATUS_LABELS[yarn.status] || "W zapasie";
    const metaParts = [
      yarn.color_lot ? `Kolor/partia: ${yarn.color_lot}` : null,
      yarn.brand ? `Marka: ${yarn.brand}` : null,
      yarn.fiber ? `Skład: ${yarn.fiber}` : null,
      yarn.needle_size ? `Druty: ${yarn.needle_size}` : null,
      yarn.stash_location ? `Miejsce: ${yarn.stash_location}` : null,
      yarn.care ? `Pielęgnacja: ${yarn.care}` : null,
      Number(yarn.purchase_price) > 0 ? `Cena: ${Number(yarn.purchase_price).toFixed(2)} zł` : null,
      `${yarn.weight_g} g / ${yarn.length_m} m (łącznie ~${availableMeters} m)`,
      `Status: ${statusText}`
    ].filter(Boolean);

    const hasValidPhoto = yarn.photo_data && yarn.photo_data.startsWith("data:image/");

    li.innerHTML = `
      <div class="yarn-item-top">
        <div class="yarn-item-main">
          ${hasValidPhoto ? `<img class="yarn-thumb" src="${yarn.photo_data}" alt="${escapeHtml(yarn.name)}" title="Kliknij, aby powiększyć">` : ""}
          <div>
            <strong>${escapeHtml(yarn.name)}</strong>
            <div class="yarn-meta">${escapeHtml(metaParts.join(" · "))}</div>
            ${yarn.notes ? `<div class="yarn-meta">${escapeHtml(yarn.notes)}</div>` : ""}
          </div>
        </div>
        <div class="project-header-actions">
          <button type="button" class="btn-small" title="Edytuj włóczkę" onclick="editYarn(${yarn.id})">✏️</button>
          <button type="button" class="btn-danger" title="Usuń włóczkę" onclick="deleteYarn(${yarn.id})">🗑️</button>
        </div>
      </div>
      <div class="yarn-controls">
        <label class="yarn-status-control">Status: <select class="form-select" onchange="changeYarnStatus(${yarn.id}, this.value)"><option value="in_stash" ${yarn.status === "in_stash" ? "selected" : ""}>W zapasie</option><option value="in_use" ${yarn.status === "in_use" ? "selected" : ""}>W robótce</option><option value="used_up" ${yarn.status === "used_up" ? "selected" : ""}>Zużyta</option></select></label>
        <span>Motki w zapasie: <strong>${yarn.skeins}</strong></span>
        <div>
          <button type="button" class="btn-small" onclick="changeYarnSkeins(${yarn.id}, -0.5)">-0.5</button>
          <button type="button" class="btn-small" onclick="changeYarnSkeins(${yarn.id}, 0.5)">+0.5</button>
          <button type="button" class="btn-small" onclick="changeYarnSkeins(${yarn.id}, 1)">+1</button>
        </div>
      </div>
      <div class="yarn-quick-actions">
        <button type="button" class="btn-small" onclick="consumeOneYarnSkein(${yarn.id})">🧶 Zużyłem cały motek (−1)</button>
        <button type="button" class="btn-small" onclick="stashYarnLeftover(${yarn.id})">📦 Odłóż resztę do zapasu</button>
      </div>
    `;

    if (hasValidPhoto) {
      const thumb = li.querySelector(".yarn-thumb");
      if (thumb) {
        thumb.onclick = () => openLightbox(yarn.photo_data, `${yarn.name}${yarn.color_lot ? ` (${yarn.color_lot})` : ""}`);
      }
    }

    list.appendChild(li);
  });
}