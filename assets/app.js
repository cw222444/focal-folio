(function () {
  "use strict";
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const clamp = window.ColorAnalysis.clamp;
  const canvas = $("#study-canvas"), ctx = canvas.getContext("2d", { willReadFrequently: true });
  const stage = $("#stage"), panel = $("#tool-panel"), panelBody = $("#panel-body"), dialogBack = $("#dialog-backdrop"), dialog = $("#dialog");
  const defaults = {
    theme: "dark", colorFormat: "HEX", markers: true, numbers: false, lines: false, grid: false, frame: false, thirds: false, fibonacci: false,
    markerSize: 8, sampleSize: 1, gridRows: 4, gridCols: 4, gridColor: "rgba(235,239,237,.66)", tips: true
  };
  const state = {
    mode: "normal", panel: "", imageReady: false, sourceName: "", sourceBlob: null, sourceCanvas: null, originalData: null, processedData: null,
    picks: [], activePick: -1, selectionMode: false, selectedPicks: new Set(), extractorKind: "dominant", extractorCount: 6,
    controls: { levels: 5, brightness: 0, colorize: "off", smoothing: "none", detail: 8, method: "clusters", threshold: 128, invert: false, balance: 0, edges: false },
    settings: { ...defaults }, zoom: 1, panX: 0, panY: 0, pointer: null, toastTimer: 0, temporaryUrl: ""
  };
  try { state.settings = { ...defaults, ...JSON.parse(localStorage.getItem("focal-folio-settings") || "{}") }; } catch (_) {}
  try { state.picks = JSON.parse(localStorage.getItem("focal-folio-picks") || "[]").slice(0, 24); } catch (_) { state.picks = []; }
  try { state.controls = { ...state.controls, ...JSON.parse(localStorage.getItem("focal-folio-controls") || "{}") }; } catch (_) {}
  try { const savedMode = localStorage.getItem("focal-folio-mode"); if (["normal", "values", "simplify", "notan", "temperature"].includes(savedMode)) state.mode = savedMode; } catch (_) {}

  function persistSettings() { try { localStorage.setItem("focal-folio-settings", JSON.stringify(state.settings)); } catch (_) {} }
  function persistPicks() { try { localStorage.setItem("focal-folio-picks", JSON.stringify(state.picks)); } catch (_) {} }
  function persistControls() { try { localStorage.setItem("focal-folio-controls", JSON.stringify(state.controls)); } catch (_) {} }
  function showToast(message) {
    const toast = $("#toast"); toast.textContent = message; toast.classList.add("show");
    clearTimeout(state.toastTimer); state.toastTimer = setTimeout(() => toast.classList.remove("show"), 2400);
  }
  function setTheme() {
    const theme = state.settings.theme;
    const actual = theme === "system" ? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : theme;
    document.body.classList.toggle("light-theme", actual === "light");
    document.body.classList.toggle("dark-theme", actual !== "light");
  }
  function modeLabel(mode = state.mode) { return ({ normal: "Normal", values: "Values", simplify: "Simplify", notan: "Notan", temperature: "Temperature" })[mode] || "Normal"; }
  function setMode(mode) {
    if (!({ normal: 1, values: 1, simplify: 1, notan: 1, temperature: 1 })[mode]) return;
    state.mode = mode;
    try { localStorage.setItem("focal-folio-mode", mode); } catch (_) {}
    $$(".view-button").forEach((button) => button.classList.toggle("is-active", button.dataset.mode === mode));
    if (state.imageReady) renderCanvas();
    if (state.panel === "view") renderModePanel();
    if (state.panel === "extract") renderExtractionPanel();
  }
  function setReady(ready) {
    state.imageReady = ready;
    canvas.hidden = !ready;
    $("#empty-state").hidden = ready;
    $("#stage-toolbar").hidden = !ready;
    $("#picked-row").hidden = !ready || state.picks.length === 0;
    ["#extract-action", "#export-action"].forEach((id) => { $(id).disabled = !ready; });
    $("#mix-action").disabled = !ready || !state.picks.length;
    $("#select-action").disabled = !ready || !state.picks.length;
    if (!ready) {
      canvas.width = 1; canvas.height = 1; canvas.style.transform = "";
      state.sourceCanvas = null; state.originalData = null; state.processedData = null;
      state.zoom = 1; state.panX = 0; state.panY = 0;
    }
    renderPicks();
  }
  function persistImage(blob) {
    if (blob) window.LocalStore.set("image", blob).catch(() => showToast("This browser could not save the image locally."));
  }
  function scaledSize(width, height) {
    const cap = 1500, scale = Math.min(1, cap / Math.max(width, height));
    return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
  }
  function setImage(image, blob, name) {
    const [width, height] = scaledSize(image.naturalWidth || image.width, image.naturalHeight || image.height);
    const sourceCanvas = document.createElement("canvas"); sourceCanvas.width = width; sourceCanvas.height = height;
    const sourceCtx = sourceCanvas.getContext("2d", { willReadFrequently: true });
    sourceCtx.drawImage(image, 0, 0, width, height);
    state.sourceCanvas = sourceCanvas;
    state.originalData = sourceCtx.getImageData(0, 0, width, height);
    state.sourceName = name || "Reference image";
    state.sourceBlob = blob || null;
    state.zoom = 1; state.panX = 0; state.panY = 0;
    canvas.width = width; canvas.height = height;
    canvas.style.transform = "";
    setReady(true);
    renderCanvas();
    if (blob) persistImage(blob);
    else sourceCanvas.toBlob((saved) => { if (saved) { state.sourceBlob = saved; persistImage(saved); } }, "image/png");
    $("#stage-hint").hidden = true;
    showToast(`${state.sourceName} is ready to study`);
  }
  function loadImageSource(src, blob, name, revokeAfter = false) {
    const image = new Image();
    image.onload = () => {
      setImage(image, blob, name);
      if (revokeAfter) URL.revokeObjectURL(src);
    };
    image.onerror = () => {
      if (revokeAfter) URL.revokeObjectURL(src);
      showToast("That image could not be opened. Try a different photo.");
    };
    image.src = src;
  }
  function loadSample() { loadImageSource("../assets/sample-coast.jpg", null, "Coastal village sample"); }
  function openFilePicker() { $("#image-input").click(); }

  function currentSourceForView() {
    if (!state.sourceCanvas) return null;
    if (state.mode === "normal" || !state.controls.smoothing || state.controls.smoothing === "none") return state.originalData;
    const copy = document.createElement("canvas"); copy.width = state.sourceCanvas.width; copy.height = state.sourceCanvas.height;
    const c = copy.getContext("2d", { willReadFrequently: true });
    c.filter = state.controls.smoothing === "strong" ? "blur(2px)" : "blur(.7px)";
    c.drawImage(state.sourceCanvas, 0, 0); c.filter = "none";
    return c.getImageData(0, 0, copy.width, copy.height);
  }
  function renderCanvas() {
    if (!state.imageReady || !state.originalData) return;
    const source = currentSourceForView();
    const options = { ...state.controls, edges: state.mode === "simplify" && state.controls.edges };
    state.processedData = window.ColorAnalysis.processImage(source, state.mode, options);
    ctx.putImageData(state.processedData, 0, 0);
    drawOverlays(ctx, canvas.width, canvas.height);
    updateCursor();
  }
  function drawOverlays(targetCtx, width, height) {
    if (!state.imageReady) return;
    targetCtx.save();
    if (state.settings.frame) {
      targetCtx.strokeStyle = "rgba(240,239,232,.82)"; targetCtx.lineWidth = Math.max(1, width / 900); targetCtx.strokeRect(1, 1, width - 2, height - 2);
    }
    if (state.settings.grid) {
      const rows = clamp(Number(state.settings.gridRows) || 4, 2, 20), cols = clamp(Number(state.settings.gridCols) || 4, 2, 20);
      targetCtx.strokeStyle = state.settings.gridColor; targetCtx.lineWidth = Math.max(1, width / 1400); targetCtx.setLineDash([width / 200, width / 240]);
      for (let r = 1; r < rows; r++) { const y = height * r / rows; targetCtx.beginPath(); targetCtx.moveTo(0, y); targetCtx.lineTo(width, y); targetCtx.stroke(); }
      for (let c = 1; c < cols; c++) { const x = width * c / cols; targetCtx.beginPath(); targetCtx.moveTo(x, 0); targetCtx.lineTo(x, height); targetCtx.stroke(); }
      targetCtx.setLineDash([]);
    }
    if (state.settings.thirds) {
      targetCtx.save();
      targetCtx.setLineDash([]);
      targetCtx.lineWidth = Math.max(1.25, width / 1100);
      targetCtx.strokeStyle = "rgba(10,13,16,.58)";
      for (let i = 1; i <= 2; i++) {
        const x = width * i / 3, y = height * i / 3;
        targetCtx.beginPath(); targetCtx.moveTo(x, 0); targetCtx.lineTo(x, height); targetCtx.stroke();
        targetCtx.beginPath(); targetCtx.moveTo(0, y); targetCtx.lineTo(width, y); targetCtx.stroke();
      }
      targetCtx.lineWidth = Math.max(0.8, width / 1800);
      targetCtx.strokeStyle = "rgba(255,255,248,.82)";
      for (let i = 1; i <= 2; i++) {
        const x = width * i / 3, y = height * i / 3;
        targetCtx.beginPath(); targetCtx.moveTo(x, 0); targetCtx.lineTo(x, height); targetCtx.stroke();
        targetCtx.beginPath(); targetCtx.moveTo(0, y); targetCtx.lineTo(width, y); targetCtx.stroke();
      }
      targetCtx.restore();
    }
    if (state.settings.fibonacci) {
      const phi = (1 + Math.sqrt(5)) / 2, growth = 2 * Math.log(phi) / Math.PI, turns = Math.PI * 4;
      const start = Math.exp(-growth * turns), rx = width * .48, ry = height * .48;
      targetCtx.save(); targetCtx.beginPath();
      for (let i = 0; i <= 720; i++) {
        const angle = turns * i / 720, radius = start * Math.exp(growth * angle);
        const x = width / 2 + rx * radius * Math.cos(angle), y = height / 2 + ry * radius * Math.sin(angle);
        if (i === 0) targetCtx.moveTo(x, y); else targetCtx.lineTo(x, y);
      }
      targetCtx.lineCap = "round"; targetCtx.lineJoin = "round";
      targetCtx.strokeStyle = "rgba(10,13,16,.66)"; targetCtx.lineWidth = Math.max(3, width / 420); targetCtx.stroke();
      targetCtx.strokeStyle = "rgba(255,255,248,.88)"; targetCtx.lineWidth = Math.max(1.2, width / 1100); targetCtx.stroke();
      targetCtx.restore();
    }
    if (state.settings.markers && state.picks.length) {
      const radius = clamp(Number(state.settings.markerSize) || 8, 4, 18) * Math.max(1, width / 900);
      state.picks.forEach((pick, i) => {
        const x = pick.x * width, y = pick.y * height;
        if (state.settings.lines) {
          targetCtx.beginPath(); targetCtx.moveTo(x, y); targetCtx.lineTo(x + (x < width / 2 ? -1 : 1) * radius * 2.2, y + radius * 2.2);
          targetCtx.strokeStyle = "rgba(20,24,28,.72)"; targetCtx.lineWidth = Math.max(1.5, radius * .22); targetCtx.stroke();
        }
        targetCtx.beginPath(); targetCtx.arc(x, y, radius * 1.55, 0, Math.PI * 2); targetCtx.fillStyle = "rgba(16,20,23,.54)"; targetCtx.fill();
        targetCtx.beginPath(); targetCtx.arc(x, y, radius, 0, Math.PI * 2); targetCtx.fillStyle = pick.hex; targetCtx.fill(); targetCtx.strokeStyle = "#f6f6f0"; targetCtx.lineWidth = Math.max(1.5, radius * .24); targetCtx.stroke();
        if (state.settings.numbers) {
          targetCtx.beginPath(); targetCtx.arc(x + radius * 1.05, y - radius * 1.05, radius * .72, 0, Math.PI * 2); targetCtx.fillStyle = "#f5f4ef"; targetCtx.fill();
          targetCtx.fillStyle = "#222"; targetCtx.font = `600 ${Math.max(9, radius)}px -apple-system, sans-serif`; targetCtx.textAlign = "center"; targetCtx.textBaseline = "middle"; targetCtx.fillText(String(i + 1), x + radius * 1.05, y - radius * 1.05);
        }
      });
    }
    targetCtx.restore();
  }
  function updateCursor() {
    canvas.style.cursor = state.pointer === "picker" ? "crosshair" : state.zoom > 1 ? (state.dragging ? "grabbing" : "grab") : "crosshair";
    $("#picker-button").classList.toggle("is-on", state.pointer === "picker");
    $("#stage-hint").hidden = !(state.imageReady && state.pointer === "picker");
  }
  function updateTransform() { canvas.style.transform = `translate(${state.panX}px,${state.panY}px) scale(${state.zoom})`; }
  function addColor(rgb, x, y, source = "picked") {
    if (state.picks.length >= 24) { showToast("You can keep up to 24 colors in this study."); return; }
    const color = { rgb: rgb.map((v) => Math.round(v)), hex: window.ColorAnalysis.hex(rgb), x: clamp(x, 0, 1), y: clamp(y, 0, 1), source, name: colorName(rgb), id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}` };
    state.picks.push(color); state.activePick = state.picks.length - 1; persistPicks(); renderPicks(); renderCanvas();
    if (state.panel === "color") renderColorPanel();
    $("#mix-action").disabled = false; $("#select-action").disabled = false;
    showToast(`${color.name} added to your colors`);
  }
  function colorName(rgb) {
    const [r, g, b] = rgb, light = window.ColorAnalysis.luminance(r, g, b), sat = window.ColorAnalysis.saturation(r, g, b);
    if (sat < .12) return light > .78 ? "Soft light" : light < .22 ? "Deep neutral" : "Quiet neutral";
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min; let h = 0;
    if (d) { if (max === r) h = ((g - b) / d) % 6; else if (max === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h = (h * 60 + 360) % 360; }
    const hue = h < 18 || h >= 345 ? "red" : h < 45 ? "ochre" : h < 68 ? "yellow" : h < 165 ? "green" : h < 200 ? "teal" : h < 255 ? "blue" : h < 290 ? "violet" : h < 345 ? "rose" : "red";
    const quality = light > .74 ? "Pale" : light < .27 ? "Deep" : sat < .38 ? "Muted" : sat > .72 ? "Clear" : "Soft";
    return `${quality} ${hue}`;
  }
  function colorAtEvent(event) {
    const rect = canvas.getBoundingClientRect();
    const x = clamp(Math.round((event.clientX - rect.left) / rect.width * canvas.width), 0, canvas.width - 1);
    const y = clamp(Math.round((event.clientY - rect.top) / rect.height * canvas.height), 0, canvas.height - 1);
    const color = window.ColorAnalysis.sampleColor(state.originalData, x, y, Number(state.settings.sampleSize) || 1);
    return { color, x: x / canvas.width, y: y / canvas.height };
  }
  function renderPicks() {
    const row = $("#picked-row"), list = $("#picked-colors");
    list.innerHTML = "";
    state.picks.forEach((pick, index) => {
      const button = document.createElement("button");
      button.type = "button"; button.className = `pick-chip${index === state.activePick ? " is-selected" : ""}${state.selectedPicks.has(index) ? " is-selecting" : ""}`;
      button.style.setProperty("--swatch", pick.hex); button.setAttribute("aria-label", `${pick.name}, ${pick.hex}${state.selectionMode ? ", toggle selection" : ", show details"}`); button.title = `${pick.name} · ${pick.hex}`;
      button.addEventListener("click", () => {
        if (state.selectionMode) { state.selectedPicks.has(index) ? state.selectedPicks.delete(index) : state.selectedPicks.add(index); renderPicks(); if (state.panel === "select") renderSelectPanel(); return; }
        state.activePick = index; renderPicks(); renderCanvas(); showPanel("color");
      });
      list.append(button);
    });
    row.hidden = !state.imageReady || state.picks.length === 0;
    $("#pick-count").textContent = `${state.picks.length} / 24`;
    $("#mix-action").disabled = !state.imageReady || state.picks.length === 0;
    $("#select-action").disabled = !state.imageReady || state.picks.length === 0;
  }
  function openPanel(type) {
    state.panel = type; panel.hidden = false;
    $("#panel-kicker").textContent = type === "display" ? "Workspace" : type === "view" ? "Study view" : type === "extract" ? "Color analysis" : type === "color" ? "Picked color" : type === "mix" ? "Paint study" : "Palette";
    if (type === "display") { $("#panel-title").textContent = "Display"; renderDisplayPanel(); }
    else if (type === "view") renderModePanel();
    else if (type === "extract") { $("#panel-title").textContent = "Extracted colors"; renderExtractionPanel(); }
    else if (type === "color") { $("#panel-title").textContent = "Color details"; renderColorPanel(); }
    else if (type === "mix") { $("#panel-title").textContent = "Local mix study"; renderMixPanel(); }
    else if (type === "select") { $("#panel-title").textContent = "Select colors"; renderSelectPanel(); }
    $$(".tool-button").forEach((button) => button.classList.toggle("is-active", button.id === ({ display: "display-action", extract: "extract-action", mix: "mix-action", select: "select-action" })[type]));
  }
  function closePanel() { panel.hidden = true; state.panel = ""; $$(".tool-button").forEach((b) => b.classList.remove("is-active")); }
  function showPanel(type) { if (!state.imageReady && type !== "display") return; if (state.panel === type) { closePanel(); return; } openPanel(type); }
  function controlGroup(title, contents, extra = "") { return `<div class="control-group ${extra}"><div class="control-label">${title}</div>${contents}</div>`; }
  function rangeControl(label, id, min, max, value, display, step = 1) { return controlGroup(`<span>${label}</span><span class="control-value" id="${id}-value">${display}</span>`, `<input type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-control="${id}" aria-label="${label}">`); }
  function segments(label, attribute, options, current, full = false) {
    const buttons = options.map(([value, text]) => `<button type="button" class="segment${current === value ? " is-active" : ""}" data-${attribute}="${value}">${text}</button>`).join("");
    return controlGroup(label, `<div class="segmented">${buttons}</div>`, full ? "full" : "");
  }
  function renderDisplayPanel() {
    panelBody.innerHTML = `
      <div class="control-group full"><div class="control-label">On the image <span class="control-value">Overlays</span></div><div class="setting-pair">
        <label class="check-row"><input type="checkbox" data-setting="markers" ${state.settings.markers ? "checked" : ""}> Markers</label>
        <label class="check-row"><input type="checkbox" data-setting="numbers" ${state.settings.numbers ? "checked" : ""}> Numbers</label>
        <label class="check-row"><input type="checkbox" data-setting="lines" ${state.settings.lines ? "checked" : ""}> Connector lines</label>
        <label class="check-row"><input type="checkbox" data-setting="grid" ${state.settings.grid ? "checked" : ""}> Grid</label>
        <label class="check-row"><input type="checkbox" data-setting="thirds" ${state.settings.thirds ? "checked" : ""}> Rule of thirds</label>
        <label class="check-row"><input type="checkbox" data-setting="fibonacci" ${state.settings.fibonacci ? "checked" : ""}> Fibonacci curve</label>
        <label class="check-row"><input type="checkbox" data-setting="frame" ${state.settings.frame ? "checked" : ""}> Frame</label>
      </div></div>
      ${rangeControl("Marker size", "markerSize", 4, 18, state.settings.markerSize, `${state.settings.markerSize}px`)}
      ${rangeControl("Grid rows", "gridRows", 2, 12, state.settings.gridRows, state.settings.gridRows)}
      ${rangeControl("Grid columns", "gridCols", 2, 12, state.settings.gridCols, state.settings.gridCols)}
      ${segments("Color sampling", "sample", [[1,"1 px"],[3,"3 × 3"],[5,"5 × 5"],[11,"11 × 11"]], Number(state.settings.sampleSize), true)}
      <div class="control-group full"><button class="panel-action" type="button" data-action="reset-display">Reset display defaults</button></div>`;
  }
  function renderModePanel() {
    $("#panel-title").textContent = `${modeLabel()} controls`;
    const mode = state.mode; let html = "";
    if (mode === "normal") html = `<div class="control-group full"><div class="panel-note">Click anywhere on the reference to add a color to your study. Use the eyedropper for a precise sample.</div></div><div class="control-group full"><button class="panel-action" type="button" data-action="open">Choose another photo</button></div>`;
    if (mode === "values") html = `${rangeControl("Number of value steps", "levels", 2, 9, state.controls.levels, state.controls.levels)}${rangeControl("Brightness shift", "brightness", -40, 40, state.controls.brightness, `${state.controls.brightness > 0 ? "+" : ""}${state.controls.brightness}`)}${segments("Color mode", "colorize", [["off","Grayscale"],["hue","Hue tint"],["false","False color"]], state.controls.colorize, true)}${segments("Smoothing", "smoothing", [["none","None"],["subtle","Subtle"],["strong","Strong"]], state.controls.smoothing, true)}`;
    if (mode === "simplify") html = `${rangeControl("Shape detail", "detail", 3, 18, state.controls.detail, state.controls.detail)}${segments("Simplification", "method", [["clusters","Color masses"],["poster","Posterize"]], state.controls.method, true)}${segments("Smoothing", "smoothing", [["none","None"],["subtle","Subtle"],["strong","Strong"]], state.controls.smoothing, true)}<div class="control-group full"><label class="check-row"><input type="checkbox" data-control="edges" ${state.controls.edges ? "checked" : ""}> Show shape edges</label></div>`;
    if (mode === "notan") html = `${rangeControl("Light / dark balance", "threshold", 20, 235, state.controls.threshold, state.controls.threshold)}${segments("Smoothing", "smoothing", [["none","None"],["subtle","Subtle"],["strong","Strong"]], state.controls.smoothing, true)}<div class="control-group full"><label class="check-row"><input type="checkbox" data-control="invert" ${state.controls.invert ? "checked" : ""}> Invert black and white</label></div>`;
    if (mode === "temperature") html = `${rangeControl("Warm / cool balance", "balance", -80, 80, state.controls.balance, state.controls.balance === 0 ? "Balanced" : state.controls.balance > 0 ? `Warmer ${state.controls.balance}` : `Cooler ${Math.abs(state.controls.balance)}`)}${segments("Smoothing", "smoothing", [["none","None"],["subtle","Subtle"],["strong","Strong"]], state.controls.smoothing, true)}<div class="control-group full"><div class="temp-legend"><span><i class="legend-cool"></i>Cooler areas</span><span><i class="legend-warm"></i>Warmer areas</span></div></div>`;
    html += `<div class="control-group full panel-footer-actions"><button class="panel-action" type="button" data-action="reset-view">Reset ${modeLabel()} settings</button><button class="panel-action" type="button" data-action="export">Export view</button></div>`;
    panelBody.innerHTML = html;
  }
  function renderExtractionPanel() {
    $("#panel-title").textContent = "Extracted colors";
    const colors = state.originalData ? window.ColorAnalysis.extractedColors(state.originalData, state.extractorCount, state.extractorKind) : [];
    const swatches = colors.map((color, index) => `<button class="extract-swatch" type="button" data-extract-index="${index}" aria-label="Select extracted color ${color.hex}, ${color.pct.toFixed(0)} percent"><span class="extract-color" style="--swatch:${color.hex}"></span><span class="extract-caption"><b>${color.hex.slice(1)}</b><span>${Math.max(1,Math.round(color.pct))}%</span></span></button>`).join("");
    panelBody.innerHTML = `<div class="control-group full"><div class="extraction-tabs"><button type="button" data-extractor="dominant" class="${state.extractorKind === "dominant" ? "is-active" : ""}">Dominant</button><button type="button" data-extractor="range" class="${state.extractorKind === "range" ? "is-active" : ""}">Range</button><button type="button" data-extractor="accents" class="${state.extractorKind === "accents" ? "is-active" : ""}">Accents</button></div></div>${rangeControl("Number of colors", "extractorCount", 3, 12, state.extractorCount, state.extractorCount)}<div class="control-group full"><div class="swatch-grid">${swatches || "<span class='panel-note'>No colors found in this image.</span>"}</div></div><div class="control-group full"><button class="panel-action" type="button" data-action="add-extracted">＋ Add all colors to study</button></div><div class="control-group full"><p class="panel-note">Color samples and percentages are calculated locally from your image.</p></div>`;
  }
  function renderColorPanel() {
    const pick = state.picks[state.activePick]; if (!pick) { panelBody.innerHTML = "<p class='panel-note'>Pick a color from the image to see its details.</p>"; return; }
    const lab = window.ColorAnalysis.rgbToLab(...pick.rgb), h = pick.hex;
    const light = Math.round(window.ColorAnalysis.luminance(...pick.rgb) * 100);
    const sat = Math.round(window.ColorAnalysis.saturation(...pick.rgb) * 100);
    const temp = lab[2] > 8 ? "Warm" : lab[2] < -8 ? "Cool" : "Near neutral";
    panelBody.innerHTML = `<div class="control-group full"><div class="pick-summary"><span class="large-swatch" style="--swatch:${h}"></span><div><div class="summary-name">${pick.name}</div><div class="summary-code">${window.ColorAnalysis.formatColor(pick.rgb, state.settings.colorFormat)}</div></div><button class="panel-action" type="button" data-action="copy-color">Copy</button></div></div><div class="control-group"><div class="control-label"><span>Value</span><span class="control-value">${light}%</span></div><div class="detail-meter"><i style="width:${light}%"></i></div></div><div class="control-group"><div class="control-label"><span>Saturation</span><span class="control-value">${sat}%</span></div><div class="detail-meter"><i style="width:${sat}%"></i></div></div><div class="control-group"><div class="control-label"><span>Temperature</span><span class="control-value">${temp}</span></div></div><div class="control-group"><div class="control-label"><span>Position</span><span class="control-value">${Math.round(pick.x * 100)}%, ${Math.round(pick.y * 100)}%</span></div></div><div class="control-group full"><div class="panel-footer-actions"><button class="panel-action" type="button" data-action="mix">Study a local mix</button><button class="panel-action" type="button" data-action="delete-current">Remove this color</button></div></div>`;
  }
  const paintPalette = [
    { name: "Titanium white", hex: "#F2EEE0", rgb: [242,238,224] }, { name: "Cadmium yellow", hex: "#E7BD3F", rgb: [231,189,63] },
    { name: "Cadmium red", hex: "#B54A3D", rgb: [181,74,61] }, { name: "Ultramarine", hex: "#394F91", rgb: [57,79,145] },
    { name: "Yellow ochre", hex: "#B88A48", rgb: [184,138,72] }, { name: "Burnt umber", hex: "#674638", rgb: [103,70,56] }
  ];
  function approximateMix(target) {
    let best = { error: Infinity, mix: [0,0,0], weights: [] };
    const linear = (c) => Math.pow(c / 255, 2.2), encoded = (c) => Math.round(Math.pow(clamp(c,0,1), 1 / 2.2) * 255);
    for (let a = 0; a < paintPalette.length; a++) for (let b = a + 1; b < paintPalette.length; b++) {
      for (let step = 0; step <= 100; step++) {
        const wa = step / 100, wb = 1 - wa;
        const mix = [0,1,2].map((ch) => encoded(linear(paintPalette[a].rgb[ch]) * wa + linear(paintPalette[b].rgb[ch]) * wb));
        const error = Math.hypot((mix[0]-target[0])*.84, mix[1]-target[1], (mix[2]-target[2])*.9);
        if (error < best.error) best = { error, mix, weights: [[a, wa], [b, wb]] };
      }
    }
    return best;
  }
  function renderMixPanel() {
    const pick = state.picks[state.activePick];
    if (!pick) { panelBody.innerHTML = "<p class='panel-note'>Pick a target color before opening the local mix study.</p>"; return; }
    const result = approximateMix(pick.rgb);
    const used = result.weights.filter(([, weight]) => weight > .06);
    const paints = paintPalette.map((paint, index) => {
      const portion = result.weights.find(([i]) => i === index)?.[1] || 0;
      return `<div class="mix-paint"><span style="--swatch:${paint.hex}"></span><span>${paint.name}</span><b>${portion ? `${Math.round(portion*100)}%` : ""}</b></div>`;
    }).join("");
    const recipe = used.map(([index, weight]) => `${paintPalette[index].name} ${Math.round(weight*100)}%`).join(" · ");
    panelBody.innerHTML = `<div class="control-group full"><div class="pick-summary"><span class="large-swatch" style="--swatch:${pick.hex}"></span><div><div class="summary-name">Target · ${pick.name}</div><div class="summary-code">${pick.hex}</div></div></div></div><div class="control-group full"><div class="control-label"><span>Closest screen mix</span><span class="control-value">${result.error.toFixed(0)} ΔRGB</span></div><div class="mix-result"><span class="large-swatch" style="--swatch:${window.ColorAnalysis.hex(result.mix)}"></span><span>${window.ColorAnalysis.hex(result.mix)}</span><span aria-hidden="true">↔</span><span class="large-swatch" style="--swatch:${pick.hex}"></span></div></div><div class="control-group full"><div class="control-label">Limited studio palette</div><div class="mix-paints">${paints}</div></div><div class="control-group full"><p class="panel-note">${recipe || "Adjust your palette to explore this color."}</p><p class="panel-note">A visual starting point only. Real paint pigments behave differently from screen colors; this estimate stays on your device.</p></div>`;
  }
  function renderSelectPanel() {
    state.selectionMode = true;
    const list = state.picks.map((pick, i) => `<label class="select-color-row"><input type="checkbox" data-select-pick="${i}" ${state.selectedPicks.has(i) ? "checked" : ""}><span class="select-color-dot" style="--swatch:${pick.hex}"></span><span>${pick.name}</span><code>${pick.hex}</code></label>`).join("");
    panelBody.innerHTML = `<div class="control-group full"><p class="panel-note">Choose the colors you want to remove from this study.</p><div class="select-color-list">${list || "<p class='panel-note'>No picked colors yet.</p>"}</div></div><div class="control-group full panel-footer-actions"><button class="panel-action" type="button" data-action="select-all">Select all</button><button class="panel-action" type="button" data-action="delete-selected" ${state.selectedPicks.size ? "" : "disabled"}>Remove selected</button><button class="panel-action" type="button" data-action="done-selecting">Done</button></div>`;
  }
  function renderSettingsDialog() {
    dialog.innerHTML = `<div class="dialog-head"><div><h2 id="dialog-title">Settings</h2><p class="dialog-lede">Make the studio feel like your own. Preferences stay on this device.</p></div><button class="dialog-close" type="button" aria-label="Close">×</button></div><div class="settings-row"><div><label for="theme-select">Appearance</label><small>Choose a theme for the studio.</small></div><select id="theme-select"><option value="dark">Dark</option><option value="light">Light</option><option value="system">System</option></select></div><div class="settings-row"><div><label for="format-select">Color code</label><small>Format used in color details and exports.</small></div><select id="format-select"><option>HEX</option><option>RGB</option><option>HSL</option><option>LAB</option></select></div><div class="settings-row"><div><label for="tips-switch">Show helpful hints</label><small>Short notes in the workspace.</small></div><input class="switch" type="checkbox" id="tips-switch" ${state.settings.tips ? "checked" : ""}></div><div class="dialog-foot"><button class="dialog-button" type="button" data-dialog="reset">Reset preferences</button><button class="dialog-button primary" type="button" data-dialog="close">Done</button></div>`;
    $("#theme-select", dialog).value = state.settings.theme; $("#format-select", dialog).value = state.settings.colorFormat;
    openDialog();
  }
  function renderExportDialog() {
    dialog.innerHTML = `<div class="dialog-head"><div><h2 id="dialog-title">Export your study</h2><p class="dialog-lede">Save a local copy to print, paint from, or keep with your notes.</p></div><button class="dialog-close" type="button" aria-label="Close">×</button></div><div class="dialog-options"><button class="export-option" type="button" data-export="view"><span class="export-icon">▧</span><span><strong>${modeLabel()} study · PNG</strong><small>Save the current view with its display overlays.</small></span><span>↧</span></button><button class="export-option" type="button" data-export="map"><span class="export-icon">✣</span><span><strong>Color map · PNG</strong><small>Save the original reference with your markers and grid.</small></span><span>↧</span></button><button class="export-option" type="button" data-export="csv"><span class="export-icon">≡</span><span><strong>Picked colors · CSV</strong><small>Save names, color codes, and positions.</small></span><span>↧</span></button></div><div class="dialog-foot"><button class="dialog-button" type="button" data-dialog="close">Cancel</button></div>`;
    openDialog();
  }
  function openDialog() { dialogBack.hidden = false; document.body.style.overflow = "hidden"; const close = $(".dialog-close", dialog); if (close) close.focus(); }
  function closeDialog() { dialogBack.hidden = true; document.body.style.overflow = ""; }
  function makeExportCanvas(original = false) {
    const output = document.createElement("canvas"); output.width = canvas.width; output.height = canvas.height;
    const outputCtx = output.getContext("2d");
    if (original) outputCtx.drawImage(state.sourceCanvas, 0, 0);
    else outputCtx.putImageData(state.processedData || state.originalData, 0, 0);
    drawOverlays(outputCtx, output.width, output.height);
    return output;
  }
  function downloadCanvas(output, filename) {
    output.toBlob((blob) => {
      if (!blob) { showToast("This browser could not create the export."); return; }
      const url = URL.createObjectURL(blob), link = document.createElement("a"); link.href = url; link.download = filename; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1200); showToast("Your PNG was saved to this device.");
    }, "image/png");
  }
  function exportCsv() {
    const escape = (value) => `"${String(value).replaceAll('"', '""')}"`;
    const rows = [["Number", "Name", "Color", "X", "Y", "Color format"], ...state.picks.map((pick, i) => [i + 1, pick.name, pick.hex, `${(pick.x * 100).toFixed(1)}%`, `${(pick.y * 100).toFixed(1)}%`, window.ColorAnalysis.formatColor(pick.rgb, state.settings.colorFormat)])];
    const blob = new Blob(["\uFEFF" + rows.map((row) => row.map(escape).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob), link = document.createElement("a"); link.href = url; link.download = "focal-folio-picks.csv"; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1200); showToast("Your color list was saved as CSV.");
  }
  function removePicks(indices) {
    if (!indices.length || !window.confirm(`Remove ${indices.length} ${indices.length === 1 ? "color" : "colors"} from this study?`)) return;
    const remove = new Set(indices); state.picks = state.picks.filter((_, index) => !remove.has(index));
    state.activePick = Math.min(state.activePick, state.picks.length - 1); state.selectedPicks.clear(); persistPicks(); renderPicks(); renderCanvas();
    if (!state.picks.length) closePanel(); else if (state.panel === "select") renderSelectPanel();
    showToast(`${remove.size} ${remove.size === 1 ? "color" : "colors"} removed`);
  }
  function resetView() {
    if (state.mode === "values") Object.assign(state.controls, { levels: 5, brightness: 0, colorize: "off", smoothing: "none" });
    if (state.mode === "simplify") Object.assign(state.controls, { detail: 8, method: "clusters", smoothing: "none", edges: false });
    if (state.mode === "notan") Object.assign(state.controls, { threshold: 128, smoothing: "none", invert: false });
    if (state.mode === "temperature") Object.assign(state.controls, { balance: 0, smoothing: "none" });
    persistControls();
    renderCanvas(); renderModePanel(); showToast(`${modeLabel()} controls reset`);
  }

  function handlePanelInput(event) {
    const el = event.target;
    if (el.matches("[data-setting]")) {
      state.settings[el.dataset.setting] = el.checked; persistSettings(); renderCanvas();
      if (el.dataset.setting === "grid" && el.checked) showToast("Grid enabled. Adjust rows and columns here.");
      return;
    }
    if (el.matches("[data-control]")) {
      const key = el.dataset.control;
      if (el.type === "checkbox") state.controls[key] = el.checked;
      else state.controls[key] = Number(el.value);
      const value = $(`#${key}-value`, panelBody);
      if (value) {
        if (key === "brightness") value.textContent = `${state.controls[key] > 0 ? "+" : ""}${state.controls[key]}`;
        else if (key === "balance") value.textContent = state.controls[key] === 0 ? "Balanced" : state.controls[key] > 0 ? `Warmer ${state.controls[key]}` : `Cooler ${Math.abs(state.controls[key])}`;
        else if (key === "markerSize") value.textContent = `${state.controls[key]} px`;
        else value.textContent = state.controls[key];
      }
      if (key === "extractorCount") state.extractorCount = Number(el.value);
      if (key === "markerSize") state.settings.markerSize = Number(el.value);
      if (key === "gridRows") state.settings.gridRows = Number(el.value);
      if (key === "gridCols") state.settings.gridCols = Number(el.value);
      if (key === "markerSize" || key === "gridRows" || key === "gridCols") persistSettings();
      if (key === "extractorCount") { renderExtractionPanel(); return; }
      persistControls();
      renderCanvas();
      return;
    }
    if (el.matches("[data-select-pick]")) {
      const index = Number(el.dataset.selectPick);
      el.checked ? state.selectedPicks.add(index) : state.selectedPicks.delete(index);
      const remove = $("[data-action='delete-selected']", panelBody); if (remove) remove.disabled = !state.selectedPicks.size;
    }
  }
  function handlePanelClick(event) {
    const button = event.target.closest("button"); if (!button) return;
    const data = button.dataset;
    if (data.sample) { state.settings.sampleSize = Number(data.sample); persistSettings(); renderDisplayPanel(); return; }
    if (data.colorize) { state.controls.colorize = data.colorize; persistControls(); renderModePanel(); renderCanvas(); return; }
    if (data.method) { state.controls.method = data.method; persistControls(); renderModePanel(); renderCanvas(); return; }
    if (data.smoothing) { state.controls.smoothing = data.smoothing; persistControls(); renderModePanel(); renderCanvas(); return; }
    if (data.extractor) { state.extractorKind = data.extractor; renderExtractionPanel(); return; }
    if (data.extractIndex !== undefined) {
      const colors = window.ColorAnalysis.extractedColors(state.originalData, state.extractorCount, state.extractorKind), found = colors[Number(data.extractIndex)];
      if (found) { addColor(found.rgb, found.x / canvas.width, found.y / canvas.height, "extracted"); }
      return;
    }
    if (data.action === "reset-display") { state.settings = { ...state.settings, ...defaults }; persistSettings(); renderCanvas(); renderDisplayPanel(); showToast("Display defaults restored"); }
    if (data.action === "reset-view") resetView();
    if (data.action === "export") renderExportDialog();
    if (data.action === "open") openFilePicker();
    if (data.action === "mix") showPanel("mix");
    if (data.action === "copy-color") {
      const pick = state.picks[state.activePick]; if (!pick) return;
      const value = window.ColorAnalysis.formatColor(pick.rgb, state.settings.colorFormat);
      if (!navigator.clipboard?.writeText) { showToast(value); return; }
      navigator.clipboard.writeText(value).then(() => showToast(`${value} copied`)).catch(() => showToast(value));
    }
    if (data.action === "delete-current") removePicks([state.activePick]);
    if (data.action === "select-all") { state.picks.forEach((_, i) => state.selectedPicks.add(i)); renderPicks(); renderSelectPanel(); }
    if (data.action === "delete-selected") removePicks(Array.from(state.selectedPicks));
    if (data.action === "done-selecting") { state.selectionMode = false; state.selectedPicks.clear(); renderPicks(); closePanel(); }
    if (data.action === "add-extracted") {
      const colors = window.ColorAnalysis.extractedColors(state.originalData, state.extractorCount, state.extractorKind);
      const available = Math.max(0, 24 - state.picks.length);
      colors.slice(0, available).forEach((color) => state.picks.push({ rgb: color.rgb.map(Math.round), hex: color.hex, x: color.x / canvas.width, y: color.y / canvas.height, source: "extracted", name: colorName(color.rgb), id: `${Date.now()}-${Math.random().toString(36).slice(2,7)}` }));
      state.activePick = state.picks.length - 1; persistPicks(); renderPicks(); renderCanvas(); showPanel("extract"); showToast(`${Math.min(colors.length, available)} extracted colors added`);
    }
  }
  function openDialogFromSettings() { renderSettingsDialog(); }
  function handleDialogClick(event) {
    const button = event.target.closest("button"); if (!button) return;
    if (button.classList.contains("dialog-close") || button.dataset.dialog === "close") closeDialog();
    if (button.dataset.dialog === "reset") { state.settings = { ...defaults }; persistSettings(); setTheme(); renderCanvas(); renderSettingsDialog(); showToast("Preferences reset"); }
    if (button.dataset.export === "view") { closeDialog(); downloadCanvas(makeExportCanvas(false), `focal-folio-${state.mode}.png`); }
    if (button.dataset.export === "map") { closeDialog(); downloadCanvas(makeExportCanvas(true), "focal-folio-map.png"); }
    if (button.dataset.export === "csv") { closeDialog(); exportCsv(); }
  }
  function handleDialogChange(event) {
    if (event.target.id === "theme-select") { state.settings.theme = event.target.value; setTheme(); persistSettings(); }
    if (event.target.id === "format-select") { state.settings.colorFormat = event.target.value; persistSettings(); }
    if (event.target.id === "tips-switch") { state.settings.tips = event.target.checked; persistSettings(); }
  }
  function showMoreMenu(show) { $("#more-menu").hidden = !show; }
  function closeCurrentImage() {
    if (!window.confirm("Close this image and clear the picked colors for this study?")) return;
    setReady(false); state.picks = []; state.activePick = -1; persistPicks(); window.LocalStore.remove("image"); closePanel(); showToast("Study closed");
  }
  function setupEvents() {
    $$(".view-button").forEach((button) => button.addEventListener("click", () => setMode(button.dataset.mode)));
    $("#open-image").addEventListener("click", openFilePicker); $("#load-sample").addEventListener("click", loadSample);
    $("#image-input").addEventListener("change", (event) => {
      const file = event.target.files?.[0]; if (!file) return;
      if (!file.type.startsWith("image/")) { showToast("Choose an image file to begin."); event.target.value = ""; return; }
      if (state.temporaryUrl) URL.revokeObjectURL(state.temporaryUrl);
      const url = URL.createObjectURL(file); state.temporaryUrl = url; loadImageSource(url, file, file.name || "Reference image", false); event.target.value = "";
    });
    $("#display-action").addEventListener("click", () => showPanel("display"));
    $("#extract-action").addEventListener("click", () => showPanel("extract"));
    $("#mix-action").addEventListener("click", () => showPanel("mix"));
    $("#select-action").addEventListener("click", () => showPanel("select"));
    $("#export-action").addEventListener("click", renderExportDialog);
    $("#settings-button").addEventListener("click", openDialogFromSettings);
    $("#more-button").addEventListener("click", () => showMoreMenu($("#more-menu").hidden));
    $("#more-menu").addEventListener("click", (event) => {
      const action = event.target.closest("[data-action]")?.dataset.action; showMoreMenu(false);
      if (action === "open") openFilePicker(); if (action === "sample") loadSample(); if (action === "clear") closeCurrentImage();
    });
    $("#panel-close").addEventListener("click", closePanel);
    $("#panel-body").addEventListener("input", handlePanelInput); $("#panel-body").addEventListener("change", handlePanelInput); $("#panel-body").addEventListener("click", handlePanelClick);
    dialog.addEventListener("click", handleDialogClick); dialog.addEventListener("change", handleDialogChange);
    dialogBack.addEventListener("click", (event) => { if (event.target === dialogBack) closeDialog(); });
    $("#picker-button").addEventListener("click", () => { state.pointer = state.pointer === "picker" ? null : "picker"; updateCursor(); if (state.pointer) showToast("Click the image to add a color"); });
    $("#fit-button").addEventListener("click", () => { state.zoom = 1; state.panX = 0; state.panY = 0; updateTransform(); updateCursor(); showToast("Image fitted to the canvas"); });
    canvas.addEventListener("click", (event) => {
      if (!state.imageReady || state.dragged) { state.dragged = false; return; }
      const sample = colorAtEvent(event); addColor(sample.color, sample.x, sample.y); state.pointer = null; updateCursor();
    });
    canvas.addEventListener("pointerdown", (event) => { if (!state.imageReady || state.zoom <= 1.02) return; state.dragging = true; state.dragged = false; state.dragStart = [event.clientX - state.panX, event.clientY - state.panY]; canvas.setPointerCapture(event.pointerId); updateCursor(); });
    canvas.addEventListener("pointermove", (event) => { if (!state.dragging) return; state.panX = event.clientX - state.dragStart[0]; state.panY = event.clientY - state.dragStart[1]; state.dragged = true; updateTransform(); });
    ["pointerup", "pointercancel"].forEach((type) => canvas.addEventListener(type, () => { state.dragging = false; updateCursor(); }));
    canvas.addEventListener("wheel", (event) => { if (!state.imageReady) return; event.preventDefault(); const before = state.zoom; state.zoom = clamp(state.zoom * (event.deltaY < 0 ? 1.12 : .89), 1, 6); if (state.zoom === 1) state.panX = state.panY = 0; else if (before === 1) { state.panX = state.panY = 0; } updateTransform(); updateCursor(); }, { passive: false });
    canvas.addEventListener("dblclick", () => { state.zoom = 1; state.panX = state.panY = 0; updateTransform(); updateCursor(); });
    stage.addEventListener("dragover", (event) => { event.preventDefault(); stage.classList.add("is-dragover"); });
    stage.addEventListener("dragleave", () => stage.classList.remove("is-dragover"));
    stage.addEventListener("drop", (event) => { event.preventDefault(); stage.classList.remove("is-dragover"); const file = Array.from(event.dataTransfer.files || []).find((f) => f.type.startsWith("image/")); if (!file) { showToast("Drop an image file to open it."); return; } const url = URL.createObjectURL(file); if (state.temporaryUrl) URL.revokeObjectURL(state.temporaryUrl); state.temporaryUrl = url; loadImageSource(url, file, file.name, false); });
    window.addEventListener("paste", (event) => { const item = Array.from(event.clipboardData?.items || []).find((i) => i.type.startsWith("image/")); if (!item) return; const file = item.getAsFile(); if (file) { const url = URL.createObjectURL(file); if (state.temporaryUrl) URL.revokeObjectURL(state.temporaryUrl); state.temporaryUrl = url; loadImageSource(url, file, "Pasted image", false); } });
    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape") { if (!dialogBack.hidden) closeDialog(); else closePanel(); showMoreMenu(false); }
      if (event.target.matches("input,select,textarea") || event.metaKey || event.ctrlKey || event.altKey) return;
      const keyMap = { "1":"normal", "2":"values", "3":"simplify", "4":"notan", "5":"temperature" };
      if (keyMap[event.key]) setMode(keyMap[event.key]);
      if (event.key.toLowerCase() === "o") openFilePicker();
      if (event.key.toLowerCase() === "e" && state.imageReady) renderExportDialog();
    });
    window.addEventListener("resize", () => updateTransform());
    if (matchMedia("(prefers-color-scheme: light)").addEventListener) matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => { if (state.settings.theme === "system") setTheme(); });
  }
  async function restoreWorkspace() {
    setTheme(); renderPicks();
    try {
      const blob = await window.LocalStore.get("image");
      if (!blob) return;
      const url = URL.createObjectURL(blob); loadImageSource(url, blob, "Last local image", true);
    } catch (_) {}
  }
  setupEvents(); setTheme(); setMode(state.mode); renderPicks(); setReady(false); restoreWorkspace();
})();
