const PROJECT_STATUS_LABELS = {
  in_progress: "W trakcie",
  paused: "Odłożony",
  completed: "Ukończony"
};

let projects = [];
let activeProjectId = null;
let notesSaveTimeout = null;
let shapingSaveTimeout = null;
let historyBatchTimeout = null;
let historyBatchStartRows = null;
let lastRowUndoSnapshot = null;
let editingProjectId = null;
let pendingProjectPhotoData = "";

function populateProjectYarnSelect() {
  const select = document.getElementById("projectYarnSelect");
  if (!select) return;
  const current = select.value;
  select.innerHTML = '<option value="">— Wpisz ręcznie poniżej —</option>';
  yarns.forEach(y => {
    const opt = document.createElement("option");
    opt.value = y.id;
    opt.textContent = `${y.name}${y.color_lot ? ` (${y.color_lot})` : ""} — ${y.skeins} mot.`;
    select.appendChild(opt);
  });
  select.value = current;
  checkProjectYarnAvailability();
}

function checkProjectYarnAvailability() {
  const warningEl = document.getElementById("projectYarnStockWarning");
  if (!warningEl) return;

  const yarnId = Number(document.getElementById("projectYarnSelect")?.value || 0);
  const needed = parseFloat(document.getElementById("projectYarnSkeinsUsed")?.value) || 0;
  if (!yarnId) {
    warningEl.style.display = "none";
    return;
  }

  const yarn = yarns.find(y => y.id === yarnId);
  if (!yarn) {
    warningEl.style.display = "none";
    return;
  }

  const available = Number(yarn.skeins) || 0;
  if (available <= 0) {
    warningEl.textContent = `⚠️ Włóczka „${yarn.name}” ma 0 motków w zapasie!`;
    warningEl.classList.add("alert-warning-yarn");
    warningEl.style.display = "block";
  } else if (needed > available) {
    const missing = Math.round((needed - available) * 10) / 10;
    warningEl.textContent = `⚠️ Brakuje ${missing} mot. włóczki „${yarn.name}” (w zapasie: ${available} mot., potrzeba: ${needed} mot.).`;
    warningEl.classList.add("alert-warning-yarn");
    warningEl.style.display = "block";
  } else if (needed > 0) {
    warningEl.textContent = `✅ Wystarczający zapas „${yarn.name}”: masz ${available} mot. (planowane zużycie: ${needed} mot.).`;
    warningEl.classList.remove("alert-warning-yarn");
    warningEl.style.display = "block";
  } else {
    warningEl.style.display = "none";
  }
}

function onProjectYarnSelect() {
  const yarnId = Number(document.getElementById("projectYarnSelect").value);
  checkProjectYarnAvailability();
  if (!yarnId) return;
  const yarn = yarns.find(y => y.id === yarnId);
  if (!yarn) return;
  const detailsInput = document.getElementById("projectYarnDetails");
  if (!detailsInput.value.trim()) {
    detailsInput.value = [yarn.name, yarn.brand, yarn.color_lot, yarn.fiber].filter(Boolean).join(" · ");
  }
}

function updateCounterYarnAlert(project) {
  const alertEl = document.getElementById("counterYarnAlert");
  if (!alertEl) return;

  if (!project || !project.yarn_id) {
    alertEl.style.display = "none";
    return;
  }

  const yarn = yarns.find(y => y.id === project.yarn_id);
  if (!yarn) {
    alertEl.style.display = "none";
    return;
  }

  const available = Number(yarn.skeins) || 0;
  const planned = Number(project.yarn_skeins_used) || 0;

  if (available <= 0) {
    alertEl.textContent = `⚠️ Uwaga: przypisana włóczka „${yarn.name}” została wyczerpana (0 motków w zapasach).`;
    alertEl.classList.add("alert-warning-yarn");
    alertEl.style.display = "block";
  } else if (planned > 0 && available < planned) {
    const missing = Math.round((planned - available) * 10) / 10;
    alertEl.textContent = `⚠️ Brakująca włóczka: w zapasie jest ${available} mot. „${yarn.name}”, a projekt zakłada ${planned} mot. (brakuje ${missing} mot.).`;
    alertEl.classList.add("alert-warning-yarn");
    alertEl.style.display = "block";
  } else {
    alertEl.style.display = "none";
  }
}

async function loadProjectsFromServer() {
  const data = await apiRequest("/api/projects");
  projects = data.projects || [];

  if (projects.length > 0) {
    const stillExists = projects.some(p => p.id === activeProjectId);
    activeProjectId = stillExists ? activeProjectId : projects[0].id;
  } else {
    activeProjectId = null;
  }

  renderProjectList();
  renderActiveProject();
  if (activeProjectId) {
    await Promise.all([loadProjectHistory(), loadProjectChecklist(), loadSubcounters(), loadTimerState()]);
  }
}

async function saveProjectForm(event) {
  event.preventDefault();
  const get = id => document.getElementById(id)?.value?.trim() || "";
  const file = document.getElementById("projectPhoto")?.files?.[0];
  if (file) {
    try {
      pendingProjectPhotoData = await compressImageToDataUrl(file, 960, 0.8);
    } catch {
      return showToast("Nie udało się przetworzyć zdjęcia projektu.", "warning");
    }
  }

  const yarnIdVal = Number(document.getElementById("projectYarnSelect")?.value || 0) || null;
  const skeinsUsedVal = parseFloat(document.getElementById("projectYarnSkeinsUsed")?.value) || 0;
  const targetRowsVal = parseInt(document.getElementById("projectTargetRows")?.value, 10) || 0;
  const deductFromStash = Boolean(document.getElementById("projectDeductYarn")?.checked);

  const payload = {
    name: get("projectName"),
    category: get("projectCategory"),
    tools: get("needleSize"),
    difficulty: get("projectDifficulty"),
    start_date: get("projectStartDate"),
    target_date: get("projectTargetDate"),
    status: get("projectStatusInput"),
    size_label: get("projectSize"),
    target_rows: targetRowsVal,
    source_url: get("projectSourceUrl"),
    yarn_id: yarnIdVal,
    yarn_skeins_used: skeinsUsedVal,
    deduct_from_stash: deductFromStash,
    yarn_details: get("projectYarnDetails"),
    gauge: get("projectGauge"),
    dimensions: get("projectDimensions"),
    notes: get("projectFormNotes"),
    shaping_rule: get("shapingRuleInput"),
    photo_data: pendingProjectPhotoData
  };
  if (!payload.name) return showToast("Podaj nazwę projektu.", "warning");

  try {
    let data;
    const wasEditing = Boolean(editingProjectId);
    if (editingProjectId) {
      data = await apiRequest(`/api/projects/${editingProjectId}`, { method: "PATCH", body: JSON.stringify(payload) });
      const index = projects.findIndex(p => p.id === editingProjectId);
      if (index >= 0) projects[index] = data.project;
      activeProjectId = editingProjectId;
    } else {
      data = await apiRequest("/api/projects", { method: "POST", body: JSON.stringify(payload) });
      projects.unshift(data.project);
      activeProjectId = data.project.id;
    }
    resetProjectForm();
    if (deductFromStash) {
      await loadYarnsFromServer();
    }
    renderProjectList();
    renderActiveProject();
    await Promise.all([loadProjectHistory(), loadProjectChecklist(), loadSubcounters(), loadTimerState()]);
    document.getElementById("projectDetailsCard").open = true;
    showToast(wasEditing ? "Projekt został zaktualizowany." : "Projekt został dodany.", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function duplicateCurrentProject() {
  if (!activeProjectId) return showToast("Najpierw wybierz projekt.", "warning");
  try {
    const data = await apiRequest(`/api/projects/${activeProjectId}/duplicate`, { method: "POST" });
    projects.unshift(data.project);
    activeProjectId = data.project.id;
    renderProjectList();
    renderActiveProject();
    await Promise.all([loadProjectHistory(), loadProjectChecklist(), loadSubcounters(), loadTimerState()]);
    showToast(`Utworzono kopię szablonu: ${data.project.name}`, "success");
  } catch (err) {
    showToast(err.message, "error");
  }
}

function resetProjectForm() {
  const form = document.getElementById("projectForm");
  form?.reset();
  editingProjectId = null;
  pendingProjectPhotoData = "";
  document.getElementById("projectFormHeading").textContent = "Dodaj nowy projekt";
  document.getElementById("projectSubmitBtn").textContent = "＋ Dodaj projekt";
  document.getElementById("cancelProjectEdit").hidden = true;
  const warningEl = document.getElementById("projectYarnStockWarning");
  if (warningEl) warningEl.style.display = "none";
}

function editCurrentProject() {
  const p = projects.find(item => item.id === activeProjectId);
  if (!p) return showToast("Najpierw wybierz projekt.", "warning");
  editingProjectId = p.id;
  const fields = {
    projectName: "name",
    projectCategory: "category",
    needleSize: "tools",
    projectDifficulty: "difficulty",
    projectStartDate: "start_date",
    projectTargetDate: "target_date",
    projectStatusInput: "status",
    projectSize: "size_label",
    projectTargetRows: "target_rows",
    projectSourceUrl: "source_url",
    projectYarnSelect: "yarn_id",
    projectYarnSkeinsUsed: "yarn_skeins_used",
    projectYarnDetails: "yarn_details",
    projectGauge: "gauge",
    projectDimensions: "dimensions",
    projectFormNotes: "notes",
    shapingRuleInput: "shaping_rule"
  };
  Object.entries(fields).forEach(([id, key]) => {
    const el = document.getElementById(id);
    if (el) el.value = p[key] ?? "";
  });
  document.getElementById("projectDeductYarn").checked = false;
  pendingProjectPhotoData = p.photo_data || "";
  document.getElementById("projectFormHeading").textContent = `Edytujesz: ${p.name}`;
  document.getElementById("projectSubmitBtn").textContent = "Zapisz zmiany";
  document.getElementById("cancelProjectEdit").hidden = false;
  checkProjectYarnAvailability();
  document.querySelector("#projects .collapsible-card").open = true;
  document.getElementById("projects").scrollIntoView({ behavior: "smooth" });
}

function selectProject(id) {
  if (!id || !projects.some(p => p.id === id)) return;
  clearTimeout(notesSaveTimeout);
  clearTimeout(shapingSaveTimeout);
  clearTimeout(historyBatchTimeout);
  historyBatchStartRows = null;
  lastRowUndoSnapshot = null;
  activeProjectId = id;
  renderProjectList();
  renderActiveProject();
  loadProjectHistory();
  loadProjectChecklist();
  loadSubcounters();
  loadTimerState();
}

function updateRowProgressUI(project) {
  const wrap = document.getElementById("rowProgressWrap");
  if (!wrap) return;
  const goal = Number(project.target_rows) || 0;
  if (goal <= 0) {
    wrap.style.display = "none";
    return;
  }
  wrap.style.display = "block";
  const pct = Math.min(100, Math.round((project.rows / goal) * 100));
  document.getElementById("rowProgressText").textContent = `Postęp: ${project.rows} / ${goal} rz. (${pct}%)`;
  document.getElementById("rowProgressBar").style.width = `${pct}%`;

  const etaEl = document.getElementById("rowEtaText");
  const remaining = Math.max(0, goal - project.rows);
  if (remaining === 0) {
    etaEl.textContent = "🎉 Cel osiągnięty!";
  } else if (project.rows > 0 && timerSeconds >= 60) {
    const secPerRow = timerSeconds / project.rows;
    const estSeconds = Math.round(remaining * secPerRow);
    const estH = Math.floor(estSeconds / 3600);
    const estM = Math.round((estSeconds % 3600) / 60);
    etaEl.textContent = `Szacowany czas: ~${estH > 0 ? `${estH} h ` : ""}${estM} min`;
  } else {
    etaEl.textContent = `Pozostało: ${remaining} rz.`;
  }
}

function updateShapingBanner(project) {
  const alertEl = document.getElementById("shapingAlert");
  if (!alertEl) return;
  const rule = (project.shaping_rule || "").trim();
  if (!rule) {
    alertEl.style.display = "none";
    return;
  }

  const match = rule.match(/co\s+(\d+)/i);
  const interval = match ? parseInt(match[1], 10) : null;

  if (interval && interval > 0 && project.rows > 0 && project.rows % interval === 0) {
    alertEl.textContent = `🔔 Rząd ${project.rows} (wielokrotność ${interval}): ${rule}`;
    alertEl.style.display = "block";
  } else if (interval && interval > 0) {
    const nextRow = (Math.floor(project.rows / interval) + 1) * interval;
    alertEl.textContent = `📌 Reguła: ${rule} (następna zmiana w rzędzie ${nextRow})`;
    alertEl.style.display = "block";
  } else {
    alertEl.textContent = `📌 Reguła: ${rule}`;
    alertEl.style.display = "block";
  }
}

function renderActiveProject() {
  const card = document.getElementById("activeProjectCard");
  const project = projects.find(p => p.id === activeProjectId);

  if (!project) {
    card.style.display = "none";
    return;
  }

  card.style.display = "block";
  card.open = true;
  document.getElementById("currentProjectSummaryTitle").textContent = `Aktywny: ${project.name}`;
  document.getElementById("currentProjectTitle").textContent = project.name;
  document.getElementById("currentProjectTools").textContent = `Narzędzia: ${project.tools}`;
  document.getElementById("projectStatusSelect").value = project.status || "in_progress";
  document.getElementById("rowCount").textContent = project.rows;
  document.getElementById("secondaryRowCount").textContent = project.secondary_rows || 0;
  document.getElementById("stitchCount").textContent = project.stitches || 0;
  document.getElementById("repeatCount").textContent = project.repeats;

  updateCounterYarnAlert(project);
  updateRowProgressUI(project);
  renderChartTracker(project);

  const shaping = document.getElementById("counterShapingRule");
  if (shaping) shaping.value = project.shaping_rule || "";
  const notes = document.getElementById("projectNotes");
  if (notes) notes.value = project.notes || "";

  const quickNotes = document.getElementById("counterQuickNotes");
  if (quickNotes) quickNotes.value = project.notes || "";
  const quickStatus = document.getElementById("counterQuickNotesStatus");
  if (quickStatus) quickStatus.textContent = "Zsynchronizowano z projektem";

  const quickMeta = document.getElementById("counterPatternMeta");
  if (quickMeta) {
    const metaInfo = [
      project.category ? `Kategoria: ${project.category}` : "",
      project.size_label ? `Rozmiar: ${project.size_label}` : "",
      project.gauge ? `Próbka: ${project.gauge}` : "",
      project.yarn_details ? `Włóczka: ${project.yarn_details}` : ""
    ].filter(Boolean);
    quickMeta.textContent = metaInfo.join(" · ");
    quickMeta.style.display = metaInfo.length ? "block" : "none";
  }

  const patternLink = document.getElementById("counterPatternLink");
  if (patternLink) {
    if (project.source_url) {
      patternLink.href = project.source_url;
      patternLink.style.display = "inline-block";
    } else {
      patternLink.style.display = "none";
    }
  }

  const detail = document.getElementById("projectDetailsSummary");
  if (detail) {
    detail.innerHTML = "";
    const linkedYarn = project.yarn_id ? yarns.find(y => y.id === project.yarn_id) : null;
    const yarnText = linkedYarn
      ? `${linkedYarn.name}${project.yarn_skeins_used ? ` (${project.yarn_skeins_used} mot.)` : ""}`
      : project.yarn_details;

    const lines = [
      ["Status", PROJECT_STATUS_LABELS[project.status] || project.status],
      ["Kategoria", project.category],
      ["Cel rzędów", project.target_rows > 0 ? `${project.rows} / ${project.target_rows}` : ""],
      ["Rozpoczęcie", project.start_date],
      ["Termin", project.target_date],
      ["Narzędzia", project.tools],
      ["Trudność", project.difficulty],
      ["Rozmiar", project.size_label],
      ["Włóczka", yarnText],
      ["Próbka", project.gauge],
      ["Wymiary", project.dimensions]
    ].filter(x => x[1]);

    lines.forEach(([label, value]) => {
      const row = document.createElement("p");
      const strong = document.createElement("strong");
      strong.textContent = label + ": ";
      row.append(strong, document.createTextNode(value));
      detail.appendChild(row);
    });

    if (project.source_url) {
      const a = document.createElement("a");
      a.href = project.source_url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = "Otwórz link do wzoru ↗";
      detail.appendChild(a);
    }

    if (project.photo_data) {
      const img = document.createElement("img");
      img.src = project.photo_data;
      img.alt = "Zdjęcie projektu";
      img.className = "project-photo-preview";
      img.title = "Kliknij, aby powiększyć";
      img.onclick = () => openLightbox(project.photo_data, project.name);
      detail.appendChild(img);
    }
  }

  const saveStatus = document.getElementById("saveStatus");
  if (saveStatus) saveStatus.textContent = "Zapisano w bazie";
  updateShapingBanner(project);
}

function renderProjectList() {
  const list = document.getElementById("projectList");
  if (!list) return;
  list.innerHTML = "";
  const search = (document.getElementById("projectSearch")?.value || "").toLocaleLowerCase("pl-PL").trim();
  const filter = document.getElementById("projectFilter")?.value || "all";
  const filtered = projects.filter(p => {
    const haystack = [p.name, p.category, p.yarn_details, p.tools, p.notes].join(" ").toLocaleLowerCase("pl-PL");
    return (!search || haystack.includes(search)) && (filter === "all" || p.status === filter);
  });
  if (!filtered.length) {
    const li = document.createElement("li");
    li.textContent = projects.length ? "Brak projektów pasujących do wyszukiwania." : "Brak zapisanych projektów. Dodaj pierwszy powyżej!";
    li.style.cursor = "default";
    list.appendChild(li);
  }
  filtered.forEach(project => {
    const li = document.createElement("li");
    li.className = project.id === activeProjectId ? "selected" : "";
    const main = document.createElement("div");
    main.className = "project-list-main";
    const name = document.createElement("strong");
    name.textContent = project.name;
    const meta = document.createElement("small");
    const rowLabel = project.target_rows > 0 ? `Rząd ${project.rows}/${project.target_rows}` : `Rząd ${project.rows}`;
    meta.textContent = [PROJECT_STATUS_LABELS[project.status] || "", project.category, rowLabel].filter(Boolean).join(" · ");
    main.append(name, meta);
    li.appendChild(main);
    if (project.id === activeProjectId) li.setAttribute("aria-current", "true");
    li.addEventListener("click", () => selectProject(project.id));
    list.appendChild(li);
  });

  const select = document.getElementById("counterProjectSelect");
  if (select) {
    const selected = String(activeProjectId || "");
    select.innerHTML = "";
    if (!projects.length) {
      const o = document.createElement("option");
      o.value = "";
      o.textContent = "Najpierw dodaj projekt";
      select.appendChild(o);
    }
    projects.forEach(p => {
      const o = document.createElement("option");
      o.value = p.id;
      o.textContent = p.name;
      select.appendChild(o);
    });
    select.value = selected;
  }
}

async function patchProject(projectId, payload) {
  const data = await apiRequest(`/api/projects/${projectId}`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
  const idx = projects.findIndex(p => p.id === projectId);
  if (idx !== -1) {
    projects[idx] = data.project;
  }
  renderProjectList();
  return data.project;
}

async function changeProjectStatus() {
  const project = projects.find(p => p.id === activeProjectId);
  if (!project) return;
  const status = document.getElementById("projectStatusSelect").value;
  const statusInput = document.getElementById("projectStatusInput");
  if (statusInput) statusInput.value = status;

  try {
    const updated = await patchProject(project.id, { status });
    showToast(`Status zmieniony na: ${PROJECT_STATUS_LABELS[status] || status}`, "success", 2200);

    if (status === "completed" && updated.yarn_id && Number(updated.yarn_skeins_used) > 0) {
      const yarn = yarns.find(y => y.id === updated.yarn_id);
      const yarnName = yarn ? yarn.name : "przypisanej włóczki";
      const ok = await showConfirm(
        `Projekt oznaczono jako ukończony. Czy odjąć ${updated.yarn_skeins_used} mot. włóczki „${yarnName}” z zapasu?`,
        { title: "Zużycie włóczki", confirmText: "Odejmij motki" }
      );
      if (ok && yarn) {
        const nextSkeins = Math.max(0, Math.round(((Number(yarn.skeins) || 0) - Number(updated.yarn_skeins_used)) * 100) / 100);
        await apiRequest(`/api/yarns/${yarn.id}`, {
          method: "PATCH",
          body: JSON.stringify({ skeins: nextSkeins })
        });
        await loadYarnsFromServer();
        updateCounterYarnAlert(updated);
        showToast(`Zaktualizowano zapas „${yarnName}” (${nextSkeins} mot.).`, "info");
      }
    }
  } catch (err) {
    showToast(err.message, "error");
  }
}

function scheduleGroupedHistoryLog(projectId, previousRows, currentRows) {
  if (historyBatchStartRows === null) {
    historyBatchStartRows = previousRows;
  }
  clearTimeout(historyBatchTimeout);
  historyBatchTimeout = setTimeout(() => {
    const startR = historyBatchStartRows;
    historyBatchStartRows = null;
    if (startR === null || currentRows <= startR) return;
    const diff = currentRows - startR;
    const note = diff === 1
      ? `Przerobiono rząd ${currentRows}.`
      : `Przerobiono ${diff} rz. (od ${startR} do ${currentRows}).`;
    apiRequest(`/api/projects/${projectId}/history`, {
      method: "POST",
      body: JSON.stringify({ note })
    }).then(loadProjectHistory).catch(() => { });
  }, 3000);
}

async function changeRow(amount) {
  const project = projects.find(p => p.id === activeProjectId);
  if (!project) return;

  const prevRows = project.rows;
  lastRowUndoSnapshot = { projectId: project.id, rows: prevRows };
  const nextRows = Math.max(0, prevRows + amount);
  document.getElementById("rowCount").textContent = nextRows;

  const patchData = { rows: nextRows };
  if (project.chart_data && document.getElementById("chartSyncWithMain")?.checked) {
    const total = Math.max(1, project.chart_total_rows || 20);
    const nextChartRow = ((project.chart_current_row - 1 + amount) % total + total) % total + 1;
    patchData.chart_current_row = nextChartRow;
  }

  try {
    const updated = await patchProject(project.id, patchData);
    if (amount > 0) {
      scheduleGroupedHistoryLog(project.id, prevRows, updated.rows);
    }
    document.getElementById("rowCount").textContent = updated.rows;
    updateRowProgressUI(updated);
    updateShapingBanner(updated);
    renderChartTracker(updated);
  } catch (err) {
    showToast(err.message, "error");
    await loadProjectsFromServer();
  }
}

async function jumpToRow() {
  const project = projects.find(p => p.id === activeProjectId);
  if (!project) return;

  const input = document.getElementById("jumpRowInput");
  const targetRow = parseInt(input?.value, 10);
  if (isNaN(targetRow) || targetRow < 0) {
    showToast("Podaj poprawny numer rzędu (0 lub więcej).", "warning");
    return;
  }

  const prevRows = project.rows;
  if (targetRow === prevRows) {
    input.value = "";
    return;
  }

  if (targetRow < prevRows) {
    const ok = await showConfirm(
      `Cofnąć licznik z rzędu ${prevRows} na rząd ${targetRow} (np. po pruciu)?`,
      { title: "Cofnięcie rzędów", confirmText: "Ustaw rząd", danger: true }
    );
    if (!ok) return;
  }

  lastRowUndoSnapshot = { projectId: project.id, rows: prevRows };
  const patchData = { rows: targetRow };

  if (project.chart_data && document.getElementById("chartSyncWithMain")?.checked) {
    const total = Math.max(1, project.chart_total_rows || 20);
    patchData.chart_current_row = targetRow > 0 ? ((targetRow - 1) % total) + 1 : 1;
  }

  try {
    const updated = await patchProject(project.id, patchData);
    document.getElementById("rowCount").textContent = updated.rows;
    input.value = "";
    updateRowProgressUI(updated);
    updateShapingBanner(updated);
    renderChartTracker(updated);
    await apiRequest(`/api/projects/${project.id}/history`, {
      method: "POST",
      body: JSON.stringify({ note: `Przeskok z rzędu ${prevRows} na ${updated.rows}.` })
    }).then(loadProjectHistory).catch(() => { });
    showToast(`Ustawiono rząd ${updated.rows}.`, "success", 2400);
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function undoLastRowStep() {
  if (!lastRowUndoSnapshot || lastRowUndoSnapshot.projectId !== activeProjectId) {
    showToast("Brak ostatniej zmiany rzędów do cofnięcia.", "info");
    return;
  }
  const restoreRows = lastRowUndoSnapshot.rows;
  lastRowUndoSnapshot = null;
  clearTimeout(historyBatchTimeout);
  historyBatchStartRows = null;
  try {
    const updated = await patchProject(activeProjectId, { rows: restoreRows });
    document.getElementById("rowCount").textContent = updated.rows;
    updateRowProgressUI(updated);
    updateShapingBanner(updated);
    showToast(`Przywrócono rząd ${updated.rows}.`, "info", 2200);
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function resetRow() {
  const confirmed = await showConfirm(
    "Czy na pewno chcesz wyzerować główny licznik rzędów?",
    { title: "Wyzeruj licznik", confirmText: "Wyzeruj", danger: true }
  );
  if (!confirmed) return;

  const project = projects.find(p => p.id === activeProjectId);
  if (!project) return;

  lastRowUndoSnapshot = { projectId: project.id, rows: project.rows };
  try {
    const updated = await patchProject(project.id, { rows: 0 });
    document.getElementById("rowCount").textContent = 0;
    updateRowProgressUI(updated);
    updateShapingBanner(updated);
    showToast("Licznik rzędów został wyzerowany.", "info");
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function changeSecondaryRow(amount) {
  const project = projects.find(p => p.id === activeProjectId);
  if (!project) return;
  const nextVal = Math.max(0, (project.secondary_rows || 0) + amount);
  document.getElementById("secondaryRowCount").textContent = nextVal;
  try {
    const updated = await patchProject(project.id, { secondary_rows: nextVal });
    document.getElementById("secondaryRowCount").textContent = updated.secondary_rows;
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function resetSecondaryRow() {
  const project = projects.find(p => p.id === activeProjectId);
  if (!project || !(project.secondary_rows > 0)) return;
  if (!(await showConfirm("Wyzerować licznik pomocniczy?", { confirmText: "Wyzeruj", danger: true }))) return;
  try {
    await patchProject(project.id, { secondary_rows: 0 });
    document.getElementById("secondaryRowCount").textContent = 0;
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function changeStitch(amount) {
  const project = projects.find(p => p.id === activeProjectId);
  if (!project) return;

  const nextStitches = Math.max(0, (project.stitches || 0) + amount);
  document.getElementById("stitchCount").textContent = nextStitches;

  try {
    const updated = await patchProject(project.id, { stitches: nextStitches });
    document.getElementById("stitchCount").textContent = updated.stitches;
  } catch (err) {
    showToast(err.message, "error");
    await loadProjectsFromServer();
  }
}

async function resetStitch() {
  const project = projects.find(p => p.id === activeProjectId);
  if (!project || !(project.stitches > 0)) return;
  if (!(await showConfirm("Wyzerować licznik oczek?", { confirmText: "Wyzeruj", danger: true }))) return;

  try {
    await patchProject(project.id, { stitches: 0 });
    document.getElementById("stitchCount").textContent = 0;
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function changeRepeat(amount) {
  const project = projects.find(p => p.id === activeProjectId);
  if (!project) return;

  const nextRepeats = Math.max(0, project.repeats + amount);
  document.getElementById("repeatCount").textContent = nextRepeats;

  try {
    const updated = await patchProject(project.id, { repeats: nextRepeats });
    document.getElementById("repeatCount").textContent = updated.repeats;
  } catch (err) {
    showToast(err.message, "error");
    await loadProjectsFromServer();
  }
}

async function resetRepeat() {
  const project = projects.find(p => p.id === activeProjectId);
  if (!project || !(project.repeats > 0)) return;
  if (!(await showConfirm("Wyzerować licznik powtórzeń wzoru?", { confirmText: "Wyzeruj", danger: true }))) return;

  try {
    await patchProject(project.id, { repeats: 0 });
    document.getElementById("repeatCount").textContent = 0;
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function loadSubcounters() {
  const box = document.getElementById("subcountersList");
  if (!box || !activeProjectId) return;
  try {
    const data = await apiRequest(`/api/projects/${activeProjectId}/subcounters`);
    box.innerHTML = "";
    (data.subcounters || []).forEach(sc => {
      const card = document.createElement("div");
      card.className = "sub-counter-box";

      const left = document.createElement("span");
      left.innerHTML = `${escapeHtml(sc.name)}: <strong>${sc.value}</strong>`;

      const right = document.createElement("div");
      const btnMinus = document.createElement("button");
      btnMinus.type = "button";
      btnMinus.className = "btn-small";
      btnMinus.textContent = "−";
      btnMinus.onclick = () => updateSubcounterValue(sc.id, Math.max(0, sc.value - 1));

      const btnPlus = document.createElement("button");
      btnPlus.type = "button";
      btnPlus.className = "btn-small";
      btnPlus.textContent = "+1";
      btnPlus.onclick = () => updateSubcounterValue(sc.id, sc.value + 1);

      const btnZero = document.createElement("button");
      btnZero.type = "button";
      btnZero.className = "btn-small";
      btnZero.textContent = "0";
      btnZero.onclick = async () => {
        if (sc.value > 0 && !(await showConfirm(`Wyzerować licznik „${sc.name}”?`, { confirmText: "Wyzeruj", danger: true }))) return;
        updateSubcounterValue(sc.id, 0);
      };

      const btnDel = document.createElement("button");
      btnDel.type = "button";
      btnDel.className = "btn-danger";
      btnDel.textContent = "✕";
      btnDel.title = "Usuń mini-licznik";
      btnDel.onclick = async () => {
        if (!(await showConfirm(`Usunąć mini-licznik „${sc.name}”?`, { confirmText: "Usuń", danger: true }))) return;
        await apiRequest(`/api/projects/${activeProjectId}/subcounters/${sc.id}`, { method: "DELETE" });
        await loadSubcounters();
      };

      right.append(btnMinus, btnPlus, btnZero, btnDel);
      card.append(left, right);
      box.appendChild(card);
    });
  } catch (err) {
    console.warn(err);
  }
}

async function addSubcounter() {
  if (!activeProjectId) return;
  const input = document.getElementById("newSubcounterName");
  const name = input.value.trim();
  if (!name) return showToast("Wpisz nazwę mini-licznika.", "warning");
  try {
    await apiRequest(`/api/projects/${activeProjectId}/subcounters`, {
      method: "POST",
      body: JSON.stringify({ name })
    });
    input.value = "";
    await loadSubcounters();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function updateSubcounterValue(subId, value) {
  if (!activeProjectId) return;
  try {
    await apiRequest(`/api/projects/${activeProjectId}/subcounters/${subId}`, {
      method: "PATCH",
      body: JSON.stringify({ value })
    });
    await loadSubcounters();
  } catch (err) {
    showToast(err.message, "error");
  }
}

function renderChartTracker(project) {
  const box = document.getElementById("chartTrackerBox");
  const removeBtn = document.getElementById("removeChartBtn");
  if (!box || !removeBtn) return;

  if (!project.chart_data) {
    box.style.display = "none";
    removeBtn.style.display = "none";
    return;
  }

  box.style.display = "block";
  removeBtn.style.display = "inline-flex";
  document.getElementById("chartImageEl").src = project.chart_data;

  const total = Math.max(1, project.chart_total_rows || 20);
  const current = Math.min(total, Math.max(1, project.chart_current_row || 1));
  document.getElementById("chartTotalRowsInput").value = total;
  document.getElementById("chartCurrentRowInput").value = current;

  const bottomPct = ((current - 0.5) / total) * 100;
  const ruler = document.getElementById("chartRulerLine");
  ruler.style.bottom = `${Math.min(98, Math.max(2, bottomPct))}%`;
  document.getElementById("chartRulerBadge").textContent = `Rząd ${current} / ${total}`;
}

async function handleChartUpload(event) {
  const file = event.target.files?.[0];
  if (!file || !activeProjectId) return;
  try {
    const compressed = await compressImageToDataUrl(file, 1024, 0.82);
    const updated = await patchProject(activeProjectId, { chart_data: compressed, chart_current_row: 1 });
    renderChartTracker(updated);
    showToast("Schemat został dodany do projektu.", "success");
  } catch {
    showToast("Nie udało się wgrać schematu.", "error");
  } finally {
    event.target.value = "";
  }
}

async function removeProjectChart() {
  if (!activeProjectId) return;
  const ok = await showConfirm("Usunąć obraz schematu z tego projektu?", {
    title: "Usuwanie schematu",
    confirmText: "Usuń schemat",
    danger: true
  });
  if (!ok) return;
  const updated = await patchProject(activeProjectId, { chart_data: "" });
  renderChartTracker(updated);
  showToast("Schemat został usunięty.", "info");
}

async function updateChartSettings() {
  if (!activeProjectId) return;
  const total = Math.max(1, parseInt(document.getElementById("chartTotalRowsInput").value, 10) || 20);
  const current = Math.min(total, Math.max(1, parseInt(document.getElementById("chartCurrentRowInput").value, 10) || 1));
  const updated = await patchProject(activeProjectId, { chart_total_rows: total, chart_current_row: current });
  renderChartTracker(updated);
}

async function stepChartRow(delta) {
  const project = projects.find(p => p.id === activeProjectId);
  if (!project || !project.chart_data) return;
  const total = Math.max(1, project.chart_total_rows || 20);
  const next = ((project.chart_current_row - 1 + delta) % total + total) % total + 1;
  const updated = await patchProject(project.id, { chart_current_row: next });
  renderChartTracker(updated);
}

function onShapingInput() {
  const project = projects.find(p => p.id === activeProjectId);
  if (!project) return;

  const ruleValue = document.getElementById("counterShapingRule").value;
  const formRule = document.getElementById("shapingRuleInput");
  if (formRule) formRule.value = ruleValue;
  project.shaping_rule = ruleValue;
  updateShapingBanner(project);

  clearTimeout(shapingSaveTimeout);
  shapingSaveTimeout = setTimeout(async () => {
    try {
      await patchProject(project.id, { shaping_rule: ruleValue });
    } catch {
      // ciche ponowienie
    }
  }, 400);
}

function scheduleNotesAutoSave(project, notesValue) {
  const statusEl = document.getElementById("saveStatus");
  const quickStatusEl = document.getElementById("counterQuickNotesStatus");
  if (statusEl) statusEl.textContent = "Zapisywanie...";
  if (quickStatusEl) quickStatusEl.textContent = "Zapisywanie...";

  project.notes = notesValue;

  clearTimeout(notesSaveTimeout);
  notesSaveTimeout = setTimeout(async () => {
    try {
      await patchProject(project.id, { notes: notesValue });
      if (statusEl) statusEl.textContent = "Zapisano w bazie";
      if (quickStatusEl) quickStatusEl.textContent = "Zapisano w bazie";
    } catch {
      if (statusEl) statusEl.textContent = "Błąd zapisu";
      if (quickStatusEl) quickStatusEl.textContent = "Błąd zapisu";
    }
  }, 400);
}

function onNotesInput() {
  const project = projects.find(p => p.id === activeProjectId);
  if (!project) return;
  const notesValue = document.getElementById("projectNotes").value;
  const quickNotesEl = document.getElementById("counterQuickNotes");
  if (quickNotesEl) quickNotesEl.value = notesValue;
  scheduleNotesAutoSave(project, notesValue);
}

function onCounterQuickNotesInput() {
  const project = projects.find(p => p.id === activeProjectId);
  if (!project) return;
  const notesValue = document.getElementById("counterQuickNotes").value;
  const mainNotesEl = document.getElementById("projectNotes");
  if (mainNotesEl) mainNotesEl.value = notesValue;
  scheduleNotesAutoSave(project, notesValue);
}

async function deleteCurrentProject() {
  const project = projects.find(p => p.id === activeProjectId);
  if (!project) return;

  const confirmed = await showConfirm(
    `Czy na pewno chcesz trwale usunąć projekt „${project.name}” wraz z historią i listą kontrolną?`,
    { title: "Usuwanie projektu", confirmText: "Usuń projekt", danger: true }
  );
  if (!confirmed) return;

  try {
    await apiRequest(`/api/projects/${project.id}`, { method: "DELETE" });
    projects = projects.filter(p => p.id !== project.id);
    activeProjectId = projects.length > 0 ? projects[0].id : null;
    renderProjectList();
    renderActiveProject();
    if (activeProjectId) {
      await Promise.all([loadProjectHistory(), loadProjectChecklist(), loadSubcounters(), loadTimerState()]);
    }
    showToast("Projekt został usunięty.", "info");
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function loadProjectChecklist() {
  const list = document.getElementById("projectChecklistList");
  if (!list || !activeProjectId) return;
  try {
    const data = await apiRequest(`/api/projects/${activeProjectId}/checklist`);
    list.innerHTML = "";
    if (!data.items.length) {
      list.innerHTML = "<li>Brak etapów na liście kontrolnej. Dodaj pierwszy powyżej!</li>";
      return;
    }
    data.items.forEach(item => {
      const li = document.createElement("li");
      li.className = "reminder-item";

      const label = document.createElement("label");
      label.className = "checkbox-inline";
      if (item.is_done) label.classList.add("is-done");

      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = Boolean(item.is_done);
      cb.onchange = async () => {
        await apiRequest(`/api/projects/${activeProjectId}/checklist/${item.id}`, {
          method: "PATCH",
          body: JSON.stringify({ is_done: cb.checked })
        });
        await loadProjectChecklist();
      };

      const span = document.createElement("span");
      span.textContent = item.title;
      label.append(cb, span);

      const del = document.createElement("button");
      del.type = "button";
      del.className = "btn-danger";
      del.textContent = "🗑️";
      del.title = "Usuń etap";
      del.onclick = async () => {
        if (!(await showConfirm(`Usunąć etap „${item.title}”?`, { confirmText: "Usuń", danger: true }))) return;
        await apiRequest(`/api/projects/${activeProjectId}/checklist/${item.id}`, { method: "DELETE" });
        await loadProjectChecklist();
      };

      li.append(label, del);
      list.appendChild(li);
    });
  } catch (err) {
    console.warn(err);
  }
}

async function addChecklistItem() {
  if (!activeProjectId) return showToast("Najpierw wybierz projekt.", "warning");
  const input = document.getElementById("checklistNewTitle");
  const title = input.value.trim();
  if (!title) return showToast("Wpisz nazwę etapu.", "warning");
  try {
    await apiRequest(`/api/projects/${activeProjectId}/checklist`, {
      method: "POST",
      body: JSON.stringify({ title })
    });
    input.value = "";
    await loadProjectChecklist();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function loadProjectHistory() {
  const list = document.getElementById("projectHistoryList");
  if (!list || !activeProjectId) return;
  try {
    const d = await apiRequest(`/api/projects/${activeProjectId}/history`);
    list.innerHTML = "";
    if (!d.history.length) {
      list.innerHTML = "<li>Brak wpisów — dodaj pierwszy postęp.</li>";
      return;
    }
    d.history.forEach(entry => {
      const li = document.createElement("li");
      const date = new Date(entry.created_at.replace(" ", "T") + "Z");
      li.textContent = `${date.toLocaleString("pl-PL")} · rząd ${entry.rows}${entry.note ? " · " + entry.note : ""}`;
      list.appendChild(li);
    });
  } catch (e) {
    console.warn(e);
  }
}

async function saveProgressNote() {
  if (!activeProjectId) return showToast("Najpierw wybierz projekt.", "warning");
  const input = document.getElementById("historyNote");
  const note = input.value.trim();
  if (!note) return showToast("Wpisz krótką notatkę.", "warning");
  try {
    await apiRequest(`/api/projects/${activeProjectId}/history`, { method: "POST", body: JSON.stringify({ note }) });
    input.value = "";
    await loadProjectHistory();
    showToast("Zapisano wpis w dzienniku.", "success");
  } catch (e) {
    showToast(e.message, "error");
  }
}

function getRowSideLabel(rows) {
  const r = Number(rows) || 0;
  if (r <= 0) return "Start (przed rzędem 1)";
  // Rzędy nieparzyste (1, 3, 5...) = prawa strona (RS), parzyste = lewa strona (WS)
  return r % 2 === 1 ? "Prawa strona (RS)" : "Lewa strona (WS)";
}

function updateRowSideBadge(project) {
  const badge = document.getElementById("rowSideBadge");
  if (!badge || !project) return;
  const label = getRowSideLabel(project.rows);
  badge.textContent = label;
  badge.dataset.side = (Number(project.rows) || 0) === 0
    ? "start"
    : ((Number(project.rows) % 2 === 1) ? "rs" : "ws");
}