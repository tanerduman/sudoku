import { generate, hashString, mulberry32, sharesHouse } from "./engine.js";

const STORAGE_KEY = "murekkep.v1";
const RULE = "Satır, sütun ve kutu. Her biri 1’den 9’a bir kez.";
const LABELS = { kolay: "Kolay", orta: "Orta", zor: "Zor", usta: "Usta" };

const state = {
  mode: "free",
  level: "orta",
  dateKey: "",
  puzzle: new Uint8Array(81),
  solution: new Uint8Array(81),
  values: new Uint8Array(81),
  notes: new Uint16Array(81),
  seconds: 0,
  mistakes: 0,
  hints: 0,
  paused: false,
  won: false,
  peeking: false,
  notesMode: false,
  selected: 0,
  ready: false,
  history: [],
};

const ui = {};
const cells = [];
const keys = [];
let busy = false;

function init() {
  ui.board = document.querySelector("#board");
  ui.status = document.querySelector("#status");
  ui.timer = document.querySelector("#timer");
  ui.mistakes = document.querySelector("#mistakes");
  ui.hints = document.querySelector("#hints");
  ui.edition = document.querySelector("#edition");
  ui.today = document.querySelector("#today");
  ui.veil = document.querySelector("#veil");
  ui.win = document.querySelector("#win");
  ui.winTitle = document.querySelector("#win-title");
  ui.winDetail = document.querySelector("#win-detail");
  ui.pause = document.querySelector("#pause");
  ui.note = document.querySelector("#tool-note");
  ui.confirm = document.querySelector("#confirm");
  ui.confirmCopy = document.querySelector("#confirm-copy");
  ui.confirmOk = document.querySelector("#confirm-ok");
  ui.pad = document.querySelector("#pad");

  buildBoard();
  buildPad();
  bind();
  paintDate();

  if (!restore()) void openGame("free", "orta", { confirm: false });
  else {
    render();
    syncOverlays();
    setStatus(state.won ? "Bu kâğıt bitmiş." : "Kaldığın yerden.");
  }

  window.setInterval(tick, 1000);
}

function buildBoard() {
  for (let i = 0; i < 81; i += 1) {
    const r = (i / 9) | 0;
    const c = i % 9;
    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "cell";
    cell.setAttribute("role", "gridcell");
    cell.setAttribute("aria-rowindex", String(r + 1));
    cell.setAttribute("aria-colindex", String(c + 1));
    if ((c + 1) % 3 === 0 && c !== 8) cell.classList.add("edge-r");
    if ((r + 1) % 3 === 0 && r !== 8) cell.classList.add("edge-b");
    const value = document.createElement("span");
    value.className = "value";
    value.setAttribute("aria-hidden", "true");
    const notes = document.createElement("span");
    notes.className = "notes";
    notes.setAttribute("aria-hidden", "true");
    for (let n = 1; n <= 9; n += 1) {
      const mark = document.createElement("i");
      notes.append(mark);
    }
    cell.append(value, notes);
    cell.addEventListener("click", () => select(i));
    ui.board.append(cell);
    cells.push(cell);
  }
}

function buildPad() {
  for (let n = 1; n <= 9; n += 1) {
    const key = document.createElement("button");
    key.type = "button";
    key.className = "key";
    key.textContent = String(n);
    key.addEventListener("click", () => inputDigit(n));
    ui.pad.append(key);
    keys.push(key);
  }
}

function bind() {
  document.querySelectorAll(".levels button").forEach((button) => {
    button.addEventListener("click", () => openGame("free", button.dataset.level));
  });
  document.querySelector("#new-game").addEventListener("click", () => openGame("free", state.level));
  document.querySelector("#daily").addEventListener("click", () => openGame("daily", state.level));
  document.querySelector("#win-again").addEventListener("click", () => openGame(state.mode, state.level));
  document.querySelector("#win-look").addEventListener("click", () => {
    state.peeking = true;
    ui.win.hidden = true;
  });
  ui.pause.addEventListener("click", () => (state.paused ? resume() : pause()));
  document.querySelector("#resume").addEventListener("click", resume);
  ui.note.addEventListener("click", toggleNotes);
  document.querySelector("#tool-erase").addEventListener("click", erase);
  document.querySelector("#tool-undo").addEventListener("click", undo);
  document.querySelector("#tool-hint").addEventListener("click", hint);
  document.addEventListener("keydown", onKey);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") save();
  });
}

function istanbulDateKey(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function paintDate() {
  const now = new Date();
  ui.today.dateTime = istanbulDateKey(now);
  ui.today.textContent = new Intl.DateTimeFormat("tr-TR", {
    timeZone: "Europe/Istanbul",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(now);
}

function formatTime(total) {
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pair = (n) => String(n).padStart(2, "0");
  if (hours) return `${hours}:${pair(minutes)}:${pair(seconds)}`;
  return `${pair(minutes)}:${pair(seconds)}`;
}

function setStatus(text) {
  ui.status.textContent = text || RULE;
}

function locked() {
  return !state.ready || state.paused || state.won;
}

function firstEmpty() {
  for (let i = 0; i < 81; i += 1) if (!state.values[i]) return i;
  return 0;
}

function isDirty() {
  if (state.seconds > 0 || state.hints > 0 || state.mistakes > 0) return true;
  for (let i = 0; i < 81; i += 1) {
    if (state.values[i] !== state.puzzle[i] || state.notes[i]) return true;
  }
  return false;
}

function isSolved() {
  for (let i = 0; i < 81; i += 1) if (state.values[i] !== state.solution[i]) return false;
  return true;
}

function askConfirm(copy, okLabel) {
  ui.confirmCopy.textContent = copy;
  ui.confirmOk.textContent = okLabel;
  return new Promise((resolve) => {
    ui.confirm.addEventListener("close", () => resolve(ui.confirm.returnValue === "ok"), { once: true });
    ui.confirm.showModal();
  });
}

async function openGame(mode, level, options = {}) {
  if (busy || !LABELS[level]) return;
  busy = true;
  try {
    const dateKey = istanbulDateKey();
    const sameDaily =
      mode === "daily" &&
      state.mode === "daily" &&
      state.level === level &&
      state.dateKey === dateKey &&
      state.ready &&
      !state.won;
    if (sameDaily) {
      if (state.paused) resume();
      setStatus("Bugünün kâğıdı zaten açık.");
      return;
    }

    const needsConfirm = options.confirm !== false && state.ready && isDirty() && !state.won;
    if (needsConfirm) {
      const ok = await askConfirm(
        mode === "daily" ? "Bugünün kâğıdı açılırsa bu çalışma silinir." : "Yeni kâğıt açılırsa bu çalışma silinir.",
        "Aç",
      );
      if (!ok) return;
    }

    const seed =
      mode === "daily"
        ? hashString(`${dateKey}:${level}`)
        : Math.floor(Math.random() * 0x100000000);
    const { puzzle, solution } = generate(level, mulberry32(seed));
    state.mode = mode;
    state.level = level;
    state.dateKey = dateKey;
    state.puzzle = puzzle;
    state.solution = solution;
    state.values = puzzle.slice();
    state.notes = new Uint16Array(81);
    state.seconds = 0;
    state.mistakes = 0;
    state.hints = 0;
    state.paused = false;
    state.won = false;
    state.peeking = false;
    state.history = [];
    state.selected = firstEmpty();
    state.ready = true;
    syncOverlays();
    render();
    save();
    setStatus(RULE);
  } finally {
    busy = false;
  }
}

function select(index) {
  if (locked()) return;
  state.selected = index;
  render();
}

function pushHistory() {
  state.history.push({
    values: state.values.slice(),
    notes: state.notes.slice(),
    mistakes: state.mistakes,
    hints: state.hints,
  });
  if (state.history.length > 80) state.history.shift();
}

function clearPeerNotes(index, digit) {
  const keep = ~(1 << digit);
  for (let i = 0; i < 81; i += 1) {
    if (sharesHouse(index, i)) state.notes[i] &= keep;
  }
}

function inputDigit(digit) {
  if (locked()) return;
  const index = state.selected;
  if (state.puzzle[index]) {
    setStatus("Bu rakam kâğıda basılı.");
    return;
  }

  if (state.notesMode) {
    pushHistory();
    state.values[index] = 0;
    state.notes[index] ^= 1 << digit;
    render();
    save();
    setStatus("Not güncellendi.");
    return;
  }

  if (state.values[index] === digit) {
    pushHistory();
    state.values[index] = 0;
    render();
    save();
    setStatus(RULE);
    return;
  }

  pushHistory();
  state.values[index] = digit;
  state.notes[index] = 0;
  const wrong = digit !== state.solution[index];
  if (wrong) state.mistakes += 1;
  clearPeerNotes(index, digit);
  const solved = isSolved();
  if (solved) state.won = true;
  render();
  save();
  if (solved) showWin();
  else setStatus(wrong ? "Bu rakam uymuyor." : RULE);
}

function erase() {
  if (locked()) return;
  const index = state.selected;
  if (state.puzzle[index]) {
    setStatus("Bu rakam kâğıda basılı.");
    return;
  }
  if (!state.values[index] && !state.notes[index]) return;
  pushHistory();
  state.values[index] = 0;
  state.notes[index] = 0;
  render();
  save();
  setStatus(RULE);
}

function undo() {
  if (!state.ready || state.paused) return;
  const previous = state.history.pop();
  if (!previous) {
    setStatus("Geri alınacak hamle yok.");
    return;
  }
  state.values.set(previous.values);
  state.notes.set(previous.notes);
  state.mistakes = previous.mistakes;
  state.hints = previous.hints;
  state.won = false;
  state.peeking = false;
  syncOverlays();
  render();
  save();
  setStatus(RULE);
}

function hint() {
  if (locked()) return;
  const needsWork = (index) => state.puzzle[index] === 0 && state.values[index] !== state.solution[index];
  let index = needsWork(state.selected) ? state.selected : -1;
  if (index < 0) {
    for (let i = 0; i < 81; i += 1) {
      if (needsWork(i)) {
        index = i;
        break;
      }
    }
  }
  if (index < 0) return;
  pushHistory();
  state.selected = index;
  const digit = state.solution[index];
  state.values[index] = digit;
  state.notes[index] = 0;
  state.hints += 1;
  clearPeerNotes(index, digit);
  const solved = isSolved();
  if (solved) state.won = true;
  render();
  cells[index].classList.add("flash");
  window.setTimeout(() => cells[index].classList.remove("flash"), 700);
  save();
  if (solved) showWin();
  else setStatus("Bir kare dolduruldu.");
}

function toggleNotes() {
  if (locked()) return;
  state.notesMode = !state.notesMode;
  render();
  setStatus(state.notesMode ? "Notlar açık." : "Notlar kapalı.");
  save();
}

function pause() {
  if (!state.ready || state.won || state.paused) return;
  state.paused = true;
  syncOverlays();
  render();
  save();
}

function resume() {
  if (!state.paused) return;
  state.paused = false;
  syncOverlays();
  render();
  save();
}

function showWin() {
  const label = LABELS[state.level].toLocaleLowerCase("tr");
  const parts = [label, formatTime(state.seconds)];
  if (state.hints === 1) parts.push("1 ipucu");
  else if (state.hints > 1) parts.push(`${state.hints} ipucu`);
  parts.push(state.mistakes === 0 ? "temiz mürekkep" : state.mistakes === 1 ? "1 hata" : `${state.mistakes} hata`);
  state.peeking = false;
  ui.winTitle.textContent = state.mode === "daily" ? "Bugünün kâğıdı bitti." : "Kâğıt tamam.";
  ui.winDetail.textContent = parts.join(" · ");
  syncOverlays();
  setStatus(ui.winTitle.textContent);
}

function syncOverlays() {
  const covered = state.paused && !state.won;
  ui.veil.hidden = !covered;
  ui.board.parentElement.classList.toggle("is-paused", covered);
  ui.board.toggleAttribute("aria-hidden", covered);
  ui.win.hidden = !state.won || state.peeking;
}

function move(delta) {
  if (locked()) return;
  const index = state.selected;
  const row = (index / 9) | 0;
  const col = index % 9;
  if (delta === -1 && col === 0) return;
  if (delta === 1 && col === 8) return;
  if (delta === -9 && row === 0) return;
  if (delta === 9 && row === 8) return;
  select(index + delta);
  cells[state.selected].focus();
}

function onKey(event) {
  if (ui.confirm.open) return;
  const key = event.key;
  if ((key === "z" || key === "Z") && (event.metaKey || event.ctrlKey) && !event.altKey) {
    event.preventDefault();
    undo();
    return;
  }
  if ((key === "n" || key === "N") && !event.metaKey && !event.ctrlKey && !event.altKey) {
    event.preventDefault();
    toggleNotes();
    return;
  }
  if (key === "Escape" && state.paused) {
    resume();
    return;
  }
  if (locked()) return;
  if (event.repeat && key >= "1" && key <= "9") return;
  if (key >= "1" && key <= "9") {
    event.preventDefault();
    inputDigit(Number(key));
    return;
  }
  if (key === "Backspace" || key === "Delete" || key === "0") {
    event.preventDefault();
    erase();
    return;
  }
  const steps = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 };
  if (steps[key]) {
    event.preventDefault();
    move(steps[key]);
  }
}

function render() {
  const selected = state.selected;
  const selectedValue = state.values[selected] || 0;
  const counts = new Uint8Array(10);
  for (let i = 0; i < 81; i += 1) if (state.values[i]) counts[state.values[i]] += 1;

  for (let i = 0; i < 81; i += 1) {
    const cell = cells[i];
    const value = state.values[i];
    const given = state.puzzle[i] !== 0;
    const valueEl = cell.firstChild;
    const notesEl = valueEl.nextSibling;
    const incorrect = Boolean(value) && !given && value !== state.solution[i];
    cell.classList.toggle("given", given);
    cell.classList.toggle("user", Boolean(value) && !given);
    cell.classList.toggle("wrong", incorrect);
    cell.classList.toggle("selected", i === selected);
    cell.classList.toggle("peer", sharesHouse(i, selected));
    cell.classList.toggle("same", Boolean(value) && value === selectedValue);
    cell.tabIndex = i === selected ? 0 : -1;
    cell.setAttribute("aria-selected", i === selected ? "true" : "false");
    if (incorrect) cell.setAttribute("aria-invalid", "true");
    else cell.removeAttribute("aria-invalid");
    const row = ((i / 9) | 0) + 1;
    const col = (i % 9) + 1;
    let label = `Satır ${row}, sütun ${col}`;
    if (!value) label += ", boş";
    else label += `, ${value}${given ? ", verili" : ""}`;
    cell.setAttribute("aria-label", label);

    if (value) {
      valueEl.hidden = false;
      valueEl.textContent = String(value);
      notesEl.hidden = true;
    } else {
      valueEl.hidden = true;
      valueEl.textContent = "";
      notesEl.hidden = false;
      const mask = state.notes[i];
      for (let n = 1; n <= 9; n += 1) {
        notesEl.children[n - 1].textContent = mask & (1 << n) ? String(n) : "";
      }
    }
  }

  const noteMask = state.notes[selected] || 0;
  for (let n = 1; n <= 9; n += 1) {
    const key = keys[n - 1];
    key.classList.toggle("spent", counts[n] >= 9);
    key.classList.toggle("current", selectedValue === n);
    key.classList.toggle("noted", state.notesMode && Boolean(noteMask & (1 << n)));
    key.disabled = locked();
    key.setAttribute("aria-label", counts[n] >= 9 ? `${n}, dokuzu da kondu` : String(n));
  }

  ui.timer.textContent = formatTime(state.seconds);
  ui.mistakes.textContent = String(state.mistakes);
  ui.mistakes.classList.toggle("alert", state.mistakes > 0);
  ui.hints.textContent = String(state.hints);
  ui.note.setAttribute("aria-pressed", state.notesMode ? "true" : "false");
  ui.note.classList.toggle("on", state.notesMode);
  ui.pause.textContent = state.paused ? "Sürdür" : "Duraklat";
  ui.pause.disabled = !state.ready || state.won;
  for (const id of ["#tool-note", "#tool-erase", "#tool-hint"]) {
    document.querySelector(id).disabled = locked();
  }
  document.querySelector("#tool-undo").disabled = !state.ready || state.paused;
  document.querySelectorAll(".levels button").forEach((button) => {
    button.setAttribute("aria-checked", button.dataset.level === state.level ? "true" : "false");
  });
  const label = LABELS[state.level];
  ui.edition.textContent = state.mode === "daily" ? `Bugün · ${label}` : `Serbest · ${label}`;
}

function tick() {
  if (!state.ready || state.paused || state.won) return;
  state.seconds += 1;
  ui.timer.textContent = formatTime(state.seconds);
  if (state.seconds % 5 === 0) save();
}

function save() {
  if (!state.ready) return;
  const payload = {
    mode: state.mode,
    level: state.level,
    dateKey: state.dateKey,
    puzzle: Array.from(state.puzzle),
    solution: Array.from(state.solution),
    values: Array.from(state.values),
    notes: Array.from(state.notes),
    seconds: state.seconds,
    mistakes: state.mistakes,
    hints: state.hints,
    paused: state.paused,
    won: state.won,
    notesMode: state.notesMode,
    selected: state.selected,
    history: state.history.slice(-40).map((step) => ({
      values: Array.from(step.values),
      notes: Array.from(step.notes),
      mistakes: step.mistakes,
      hints: step.hints,
    })),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // The board still works if the browser refuses storage.
  }
}

function bytes(list, length = 81) {
  if (!Array.isArray(list) || list.length !== length) return null;
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i += 1) {
    const n = list[i];
    if (!Number.isInteger(n) || n < 0 || n > 9) return null;
    out[i] = n;
  }
  return out;
}

function noteBytes(list) {
  if (!Array.isArray(list) || list.length !== 81) return null;
  const out = new Uint16Array(81);
  for (let i = 0; i < 81; i += 1) {
    const n = list[i];
    if (!Number.isInteger(n) || n < 0 || n > 0x3fe) return null;
    out[i] = n;
  }
  return out;
}

function restore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    if (!data || !LABELS[data.level]) return false;
    const puzzle = bytes(data.puzzle);
    const solution = bytes(data.solution);
    const values = bytes(data.values);
    const notes = noteBytes(data.notes);
    if (!puzzle || !solution || !values || !notes) return false;
    for (let i = 0; i < 81; i += 1) {
      if (solution[i] < 1) return false;
      if (puzzle[i] && puzzle[i] !== solution[i]) return false;
      if (puzzle[i] && values[i] !== puzzle[i]) return false;
    }
    state.mode = data.mode === "daily" ? "daily" : "free";
    state.level = data.level;
    state.dateKey = typeof data.dateKey === "string" ? data.dateKey : "";
    state.puzzle = puzzle;
    state.solution = solution;
    state.values = values;
    state.notes = notes;
    state.seconds = clamp(data.seconds, 60 * 60 * 48);
    state.mistakes = clamp(data.mistakes, 999);
    state.hints = clamp(data.hints, 81);
    state.paused = Boolean(data.paused) && !data.won;
    state.won = Boolean(data.won);
    state.notesMode = Boolean(data.notesMode);
    state.selected = clamp(data.selected, 80);
    state.history = Array.isArray(data.history)
      ? data.history.slice(-40).flatMap((step) => {
          const stepValues = bytes(step?.values);
          const stepNotes = noteBytes(step?.notes);
          if (!stepValues || !stepNotes) return [];
          return [{ values: stepValues, notes: stepNotes, mistakes: clamp(step.mistakes, 999), hints: clamp(step.hints, 81) }];
        })
      : [];
    state.ready = true;
    return true;
  } catch {
    return false;
  }
}

function clamp(value, max) {
  const n = value | 0;
  if (n < 0) return 0;
  if (n > max) return max;
  return n;
}

init();
