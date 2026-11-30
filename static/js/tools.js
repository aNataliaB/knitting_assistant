let lastGaugeSummary = "";
let lastLengthCalcRows = 0;
let lastStripesSummary = "";

function calculateGauge() {
  const swWidth = parseFloat(document.getElementById("swatchWidthCm").value);
  const swStitches = parseFloat(document.getElementById("swatchStitches").value);
  const swHeight = parseFloat(document.getElementById("swatchHeightCm").value);
  const swRows = parseFloat(document.getElementById("swatchRows").value);

  const targetWidth = parseFloat(document.getElementById("targetWidthCm").value);
  const targetHeight = parseFloat(document.getElementById("targetHeightCm").value);

  if (!swWidth || !swStitches || !targetWidth) {
    showToast("Wypełnij przynajmniej dane dotyczące szerokości próbki, liczby oczek i docelowej szerokości.", "warning");
    return;
  }

  const stitchesPerCm = swStitches / swWidth;
  const neededStitches = Math.round(stitchesPerCm * targetWidth);

  let neededRows = 0;
  if (swHeight && swRows && targetHeight) {
    const rowsPerCm = swRows / swHeight;
    neededRows = Math.round(rowsPerCm * targetHeight);
  }

  document.getElementById("resStitches").textContent = neededStitches;
  document.getElementById("resRows").textContent = neededRows > 0 ? neededRows : "brak danych";
  document.getElementById("calcResult").style.display = "block";

  lastGaugeSummary = `Próbka (${targetWidth}x${targetHeight || "?"} cm): nabierz ${neededStitches} o.` +
    (neededRows > 0 ? `, przerób ${neededRows} rz.` : "");
}

async function appendGaugeToNotes() {
  const project = projects.find(p => p.id === activeProjectId);
  if (!project) {
    showToast("Najpierw wybierz lub utwórz projekt w zakładce Projekty.", "warning");
    return;
  }
  if (!lastGaugeSummary) return;

  const updatedNotes = project.notes
    ? `${project.notes}\n${lastGaugeSummary}`
    : lastGaugeSummary;

  try {
    const updated = await patchProject(project.id, { notes: updatedNotes });
    document.getElementById("projectNotes").value = updated.notes;
    const quickNotes = document.getElementById("counterQuickNotes");
    if (quickNotes) quickNotes.value = updated.notes;
    showToast("Dopisano wynik próbki do notatek projektu!", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
}

function calculateShaping() {
  const current = parseInt(document.getElementById("currentStitchesInput").value, 10);
  const target = parseInt(document.getElementById("targetStitchesInput").value, 10);
  const resultBox = document.getElementById("shapingResult");

  if (!current || !target || current < 2 || target < 1) {
    showToast("Podaj poprawne liczby oczek (większe od zera).", "warning");
    return;
  }

  const diff = target - current;
  if (diff === 0) {
    resultBox.innerHTML = "<p>Liczba oczek jest już docelowa – nie musisz nic dodawać ani odejmować.</p>";
    resultBox.style.display = "block";
    return;
  }

  const changes = Math.abs(diff);
  const isIncrease = diff > 0;

  if (!isIncrease && changes > Math.floor(current / 2)) {
    resultBox.innerHTML = `<p>Nie można odjąć ${changes} oczek w jednym rzędzie z ${current} oczek (maksymalnie ${Math.floor(current / 2)}).</p>`;
    resultBox.style.display = "block";
    return;
  }

  const step = current / changes;
  const everyN = Math.floor(step);
  const actionLabel = isIncrease ? "dodaj 1 oczko (narzut / M1)" : "przerób 2 oczka razem (k2tog)";

  resultBox.innerHTML = `
    <p><strong>${isIncrease ? "Dodawanie" : "Odejmowanie"}:</strong> ${changes} oczek (${current} → ${target} o.)</p>
    <p>Wskazówka: <strong>${actionLabel}</strong> średnio co <strong>${everyN}</strong> oczek.</p>
  `;
  resultBox.style.display = "block";
}

function calculateYarnNeeded() {
  const swatchArea = parseFloat(document.getElementById("swatchAreaCm2").value);
  const swatchWeight = parseFloat(document.getElementById("swatchWeightG").value);
  const projectArea = parseFloat(document.getElementById("projectAreaCm2").value);
  const skeinWeight = parseFloat(document.getElementById("skeinWeightG").value);
  const skeinLength = parseFloat(document.getElementById("skeinLengthM").value);
  const bufferPct = parseFloat(document.getElementById("yarnBufferPct").value) || 0;
  const resultBox = document.getElementById("yarnCalcResult");

  if (!swatchArea || !swatchWeight || !projectArea || !skeinWeight) {
    showToast("Wypełnij powierzchnię próbki, wagę próbki, powierzchnię robótki i wagę motka.", "warning");
    return;
  }

  const rawGrams = (projectArea / swatchArea) * swatchWeight;
  const totalGrams = Math.ceil(rawGrams * (1 + bufferPct / 100));
  const skeinsNeeded = Math.ceil(totalGrams / skeinWeight);
  const totalMeters = skeinLength ? Math.round((totalGrams / skeinWeight) * skeinLength) : null;

  resultBox.innerHTML = `
    <p>Szacowana waga włóczki (z zapasem ${bufferPct}%): <strong>${totalGrams} g</strong></p>
    <p>Liczba motków po ${skeinWeight} g: <strong>${skeinsNeeded} szt.</strong></p>
    ${totalMeters ? `<p>Szacowany metraż całkowity: <strong>~${totalMeters} m</strong></p>` : ""}
  `;
  resultBox.style.display = "block";
}

function calculateLengthProgress() {
  const swHeight = parseFloat(document.getElementById("lenSwatchHeightCm").value);
  const swRows = parseFloat(document.getElementById("lenSwatchRows").value);
  const targetCm = parseFloat(document.getElementById("lenTargetCm").value);
  const manualRows = parseInt(document.getElementById("lenCurrentRows").value, 10);
  const resultBox = document.getElementById("lengthProgressResult");

  if (!swHeight || !swRows || !targetCm) {
    showToast("Podaj wysokość próbki, liczbę rzędów w próbce oraz docelową długość elementu.", "warning");
    return;
  }

  const rowsPerCm = swRows / swHeight;
  const neededRows = Math.round(rowsPerCm * targetCm);
  lastLengthCalcRows = neededRows;
  const activeProject = projects.find(p => p.id === activeProjectId);
  const currentRows = !isNaN(manualRows) ? manualRows : (activeProject ? activeProject.rows : 0);
  const currentCm = (currentRows / rowsPerCm).toFixed(1);
  const remainingRows = Math.max(0, neededRows - currentRows);

  resultBox.innerHTML = `
    <p>Gęstość pionowa: <strong>${rowsPerCm.toFixed(2)} rzędów / cm</strong></p>
    <p>Dla <strong>${targetCm} cm</strong> potrzebujesz: <strong>${neededRows} rzędów</strong></p>
    <p>Przy <strong>${currentRows} rz.</strong> masz ok. <strong>${currentCm} cm</strong> (pozostało: <strong>${remainingRows} rz.</strong>).</p>
    <button type="button" onclick="applyGoalRowsToProject()" class="btn-outline-action">
      🎯 Ustaw ${neededRows} rz. jako cel aktywnego projektu
    </button>
  `;
  resultBox.style.display = "block";
}

async function applyGoalRowsToProject() {
  if (!activeProjectId || !lastLengthCalcRows) {
    showToast("Najpierw wybierz projekt.", "warning");
    return;
  }
  try {
    const updated = await patchProject(activeProjectId, { target_rows: lastLengthCalcRows });
    renderActiveProject();
    showToast(`Ustawiono cel: ${updated.target_rows} rzędów.`, "success");
  } catch (err) {
    showToast(err.message, "error");
  }
}

function getReadableTextColor(hexColor) {
  const clean = (hexColor || "").replace("#", "");
  if (clean.length !== 6) return "#1e293b";
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.55 ? "#1e293b" : "#ffffff";
}

function pickWeightedColorIndex(colors, excludeIndex) {
  const candidates = colors
    .map((c, idx) => ({ idx, weight: Math.max(1, c.weight || 1) }))
    .filter(item => colors.length <= 1 || item.idx !== excludeIndex);

  const totalWeight = candidates.reduce((acc, item) => acc + item.weight, 0);
  let r = Math.random() * totalWeight;
  for (const item of candidates) {
    r -= item.weight;
    if (r <= 0) return item.idx;
  }
  return candidates[candidates.length - 1].idx;
}

function generateStripes() {
  const totalRows = Math.max(4, Math.min(500, parseInt(document.getElementById("stripeTotalRows").value, 10) || 48));
  const mode = document.getElementById("stripeMode").value;
  const widthsRaw = document.getElementById("stripeWidths").value;
  const widths = widthsRaw
    .split(",")
    .map(x => parseInt(x.trim(), 10))
    .filter(n => !isNaN(n) && n > 0);

  if (!widths.length) {
    showToast("Podaj przynajmniej jedną szerokość pasa w rzędach (np. 2, 4, 6).", "warning");
    return;
  }

  const colors = [
    {
      label: "Kolor A",
      hex: document.getElementById("stripeColor1").value,
      weight: Math.max(1, parseInt(document.getElementById("stripeWeight1")?.value, 10) || 1)
    },
    {
      label: "Kolor B",
      hex: document.getElementById("stripeColor2").value,
      weight: Math.max(1, parseInt(document.getElementById("stripeWeight2")?.value, 10) || 1)
    }
  ];
  if (document.getElementById("stripeUseColor3").checked) {
    colors.push({
      label: "Kolor C",
      hex: document.getElementById("stripeColor3").value,
      weight: Math.max(1, parseInt(document.getElementById("stripeWeight3")?.value, 10) || 1)
    });
  }

  const rawBands = [];

  if (mode === "symmetric") {
    const forwardColorIndices = colors.map((_, i) => i);
    const mirrorColorIndices = colors.length > 2
      ? [...forwardColorIndices, ...forwardColorIndices.slice(1, -1).reverse()]
      : forwardColorIndices;

    const mirrorWidths = widths.length > 2
      ? [...widths, ...widths.slice(1, -1).reverse()]
      : widths;

    let remaining = totalRows;
    let step = 0;
    while (remaining > 0) {
      const cIdx = mirrorColorIndices[step % mirrorColorIndices.length];
      const w = mirrorWidths[step % mirrorWidths.length];
      const rowsCount = Math.min(remaining, w);
      rawBands.push({ color: colors[cIdx], rows: rowsCount });
      remaining -= rowsCount;
      step++;
    }
  } else {
    let remaining = totalRows;
    let stepIndex = 0;
    let prevColorIdx = -1;

    while (remaining > 0) {
      let colorIdx = stepIndex % colors.length;
      if (mode === "weighted" && colors.length > 1) {
        colorIdx = pickWeightedColorIndex(colors, prevColorIdx);
      } else if (mode === "random" && colors.length > 1) {
        do {
          colorIdx = Math.floor(Math.random() * colors.length);
        } while (colorIdx === prevColorIdx);
      }
      prevColorIdx = colorIdx;

      const chosenWidth = (mode === "random" || mode === "weighted")
        ? widths[Math.floor(Math.random() * widths.length)]
        : widths[stepIndex % widths.length];

      const rowsCount = Math.min(remaining, chosenWidth);
      rawBands.push({ color: colors[colorIdx], rows: rowsCount });
      remaining -= rowsCount;
      stepIndex++;
    }
  }

  let currentRowStart = 1;
  const stripes = rawBands.map(b => {
    const rowEnd = currentRowStart + b.rows - 1;
    const entry = {
      color: b.color,
      rows: b.rows,
      fromRow: currentRowStart,
      toRow: rowEnd
    };
    currentRowStart = rowEnd + 1;
    return entry;
  });

  const preview = document.getElementById("stripePreviewBar");
  const legend = document.getElementById("stripeLegend");
  const diagram = document.getElementById("stripeGridDiagram");
  preview.innerHTML = "";
  legend.innerHTML = "";
  diagram.innerHTML = "";

  const totalsByColor = new Map();
  stripes.forEach(st => {
    const prev = totalsByColor.get(st.color.label) || { ...st.color, rows: 0 };
    prev.rows += st.rows;
    totalsByColor.set(st.color.label, prev);
  });

  totalsByColor.forEach(item => {
    const legItem = document.createElement("span");
    legItem.className = "stripe-legend-item";
    const sw = document.createElement("span");
    sw.className = "stripe-swatch";
    sw.style.background = item.hex;
    const pct = Math.round((item.rows / totalRows) * 100);
    const lbl = document.createElement("span");
    lbl.textContent = `${item.label}: ${item.rows} rz. (${pct}%)`;
    legItem.append(sw, lbl);
    legend.appendChild(legItem);
  });

  stripes.forEach(st => {
    const seg = document.createElement("div");
    seg.style.flex = String(st.rows);
    seg.style.background = st.color.hex;
    seg.title = `${st.color.label}: ${st.rows} rz. (rz. ${st.fromRow}–${st.toRow})`;
    preview.appendChild(seg);

    const band = document.createElement("div");
    band.className = "stripe-band-row";
    band.style.background = st.color.hex;
    band.style.color = getReadableTextColor(st.color.hex);

    const left = document.createElement("span");
    left.textContent = `${st.color.label} · ${st.rows} rz.`;

    const right = document.createElement("span");
    right.className = "stripe-band-rows";
    right.textContent = st.fromRow === st.toRow ? `rz. ${st.fromRow}` : `rz. ${st.fromRow}–${st.toRow}`;

    band.append(left, right);
    diagram.prepend(band);
  });

  const seqText = stripes.map(s => `${s.color.label} (${s.rows} rz.)`).join(" → ");
  lastStripesSummary = `Układ pasków (${totalRows} rz.): ${seqText}`;
  document.getElementById("stripeSummaryText").textContent = lastStripesSummary;
  document.getElementById("stripeResultBox").style.display = "block";
}

async function appendStripesToNotes() {
  const project = projects.find(p => p.id === activeProjectId);
  if (!project) return showToast("Najpierw wybierz projekt.", "warning");
  if (!lastStripesSummary) return;

  const updatedNotes = project.notes ? `${project.notes}\n${lastStripesSummary}` : lastStripesSummary;
  const updated = await patchProject(project.id, { notes: updatedNotes });
  document.getElementById("projectNotes").value = updated.notes;
  const quickNotes = document.getElementById("counterQuickNotes");
  if (quickNotes) quickNotes.value = updated.notes;
  showToast("Schemat pasków dopisano do notatek projektu.", "success");
}

function calculateRaglanSplit() {
  const totalStitches = parseInt(document.getElementById("raglanTotalStitches")?.value, 10);
  const raglanLineStitches = Math.max(0, parseInt(document.getElementById("raglanLineStitches")?.value, 10) || 2);
  const backBias = Math.max(0, parseInt(document.getElementById("raglanBackBias")?.value, 10) || 0);
  const resultBox = document.getElementById("raglanResult");
  if (!resultBox) return;

  const linesTotal = raglanLineStitches * 4;
  if (!totalStitches || totalStitches <= linesTotal + 4) {
    showToast("Podaj większą liczbę oczek początkowych niż suma 4 linii raglanowych.", "warning");
    return;
  }

  const bodyAndSleeves = totalStitches - linesTotal;
  const sleeveStitches = Math.floor(bodyAndSleeves / 4);
  const remainder = bodyAndSleeves - sleeveStitches * 4;

  const extraBack = Math.min(remainder, backBias);
  const backStitches = sleeveStitches + extraBack;
  const frontStitches = Math.max(1, bodyAndSleeves - sleeveStitches * 2 - backStitches);

  resultBox.innerHTML = `
    <p><strong>Szacowany podział (4 linie po ${raglanLineStitches} o.):</strong></p>
    <p>Tył: <strong>${backStitches} o.</strong> · Przód: <strong>${frontStitches} o.</strong> · Każdy rękaw: <strong>${sleeveStitches} o.</strong></p>
    <p><small>Zawsze dopasuj podział do własnego wykrójnika/dekoltu i rzędów skróconych.</small></p>
  `;
  resultBox.style.display = "block";
}

function calculateGermanShortRows() {
  const totalStitches = parseInt(document.getElementById("gsrTotalStitches")?.value, 10);
  const turnCount = parseInt(document.getElementById("gsrTurnsCount")?.value, 10);
  const stepStitches = parseInt(document.getElementById("gsrStepStitches")?.value, 10);
  const resultBox = document.getElementById("gsrResult");
  if (!resultBox) return;

  if (!totalStitches || !turnCount || !stepStitches || totalStitches < 6 || turnCount < 1 || stepStitches < 1) {
    showToast("Podaj poprawne wartości dla rzędów skróconych (GSR).", "warning");
    return;
  }

  const maxTurns = Math.floor((totalStitches - 2) / (stepStitches * 2));
  if (turnCount > maxTurns) {
    showToast(`Dla ${totalStitches} o. i kroku ${stepStitches} o. bezpiecznie zmieścisz maksymalnie ${Math.max(1, maxTurns)} zawrotów na stronę.`, "warning");
    return;
  }

  const center = Math.floor(totalStitches / 2);
  const firstTurnOffset = turnCount * stepStitches;
  const startPoint = Math.max(2, center - firstTurnOffset);

  resultBox.innerHTML = `
    <p><strong>Plan zawrotów GSR (${turnCount} zawrotów na stronę, krok co ${stepStitches} o.):</strong></p>
    <p>Pierwszy zawrót okolice <strong>${startPoint}. oczka</strong>, następnie co <strong>${stepStitches} o.</strong> w stronę środka (${center}. o.).</p>
    <p><small>Pamiętaj o przerobieniu „podwójnego oczka” (DS) razem w rzędach roboczych.</small></p>
  `;
  resultBox.style.display = "block";
}

async function copyStripesSummaryToClipboard() {
  if (!lastStripesSummary) {
    showToast("Najpierw wygeneruj układ pasków.", "warning");
    return;
  }
  try {
    await navigator.clipboard.writeText(lastStripesSummary);
    showToast("Skopiowano układ pasków do schowka.", "success");
  } catch {
    showToast("Nie udało się skopiować automatycznie — zaznacz tekst ręcznie.", "info");
  }
}