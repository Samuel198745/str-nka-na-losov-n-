"use strict";

const STORAGE_KEY = "tridni-derby-v1";
const DEFAULT_STUDENTS = [
  "Anna Nováková",
  "Jan Dvořák",
  "Eliška Svobodová",
  "Tomáš Černý",
  "Tereza Procházková",
  "Matěj Kučera"
];

const elements = {
  activeCount: document.querySelector("#active-count"),
  totalCount: document.querySelector("#total-count"),
  historyCount: document.querySelector("#history-count"),
  raceNumber: document.querySelector("#race-number"),
  raceSubtitle: document.querySelector("#race-subtitle"),
  trackLanes: document.querySelector("#track-lanes"),
  emptyTrack: document.querySelector("#empty-track"),
  studentList: document.querySelector("#student-list"),
  historyList: document.querySelector("#history-list"),
  emptyHistory: document.querySelector("#empty-history"),
  durationSlider: document.querySelector("#duration-slider"),
  durationValue: document.querySelector("#duration-value"),
  eliminateWinner: document.querySelector("#eliminate-winner"),
  startRace: document.querySelector("#start-race"),
  resetDraw: document.querySelector("#reset-draw"),
  addStudentForm: document.querySelector("#add-student-form"),
  studentName: document.querySelector("#student-name"),
  bulkImportForm: document.querySelector("#bulk-import-form"),
  bulkStudents: document.querySelector("#bulk-students"),
  storageNotice: document.querySelector("#storage-notice"),
  soundToggle: document.querySelector("#sound-toggle"),
  soundIcon: document.querySelector("#sound-icon"),
  themeToggle: document.querySelector("#theme-toggle"),
  themeIcon: document.querySelector("#theme-icon"),
  fullscreenToggle: document.querySelector("#fullscreen-toggle"),
  winnerDialog: document.querySelector("#winner-dialog"),
  winnerName: document.querySelector("#winner-name"),
  closeWinner: document.querySelector("#close-winner"),
  winnerNext: document.querySelector("#winner-next")
};

function createId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function createInitialState() {
  return {
    students: DEFAULT_STUDENTS.map((name) => ({ id: createId(), name, eliminated: false })),
    history: [],
    duration: 10,
    eliminateWinner: false,
    soundMuted: false,
    darkMode: false
  };
}

function loadState() {
  // LocalStorage může být zakázané nebo obsahovat neplatná data; v takovém případě zobrazíme výchozí třídu.
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return createInitialState();

    const parsed = JSON.parse(saved);
    if (!parsed || !Array.isArray(parsed.students) || !Array.isArray(parsed.history)) {
      throw new Error("Uložená data nemají očekávaný formát.");
    }

    const students = parsed.students
      .filter((student) => student && typeof student.name === "string" && student.name.trim())
      .map((student) => ({
        id: typeof student.id === "string" ? student.id : createId(),
        name: student.name.trim(),
        eliminated: student.eliminated === true
      }));
    const history = parsed.history
      .filter((entry) => entry && typeof entry.name === "string")
      .map((entry, index) => ({
        name: entry.name,
        time: typeof entry.time === "string" ? entry.time : new Date().toISOString(),
        order: Number.isInteger(entry.order) ? entry.order : index + 1
      }));

    return {
      students,
      history,
      duration: Number.isInteger(parsed.duration) && parsed.duration >= 3 && parsed.duration <= 15 ? parsed.duration : 10,
      eliminateWinner: parsed.eliminateWinner === true,
      soundMuted: parsed.soundMuted === true,
      darkMode: parsed.darkMode === true
    };
  } catch (error) {
    elements.storageNotice.textContent = `Uložená data se nepodařilo načíst: ${error.message} Výchozí seznam zůstává k dispozici.`;
    return createInitialState();
  }
}

let state = loadState();
let raceTimer = null;
let raceRunning = false;
let audioContext = null;

function saveState() {
  // Po každé změně ukládáme celý stav jako JSON, aby se seznam i historie obnovily po návratu.
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    elements.storageNotice.textContent = "";
  } catch (error) {
    elements.storageNotice.textContent = `Změny se nepodařilo uložit do prohlížeče: ${error.message}`;
  }
}

function activeStudents() {
  return state.students.filter((student) => !student.eliminated);
}

function render(preserveTrack = false) {
  document.body.classList.toggle("dark-mode", state.darkMode);
  elements.themeIcon.textContent = state.darkMode ? "☀️" : "🌙";
  elements.themeToggle.setAttribute("aria-label", state.darkMode ? "Přepnout na světlý režim" : "Přepnout na tmavý režim");
  elements.soundIcon.textContent = state.soundMuted ? "🔇" : "🔊";
  elements.soundToggle.setAttribute("aria-pressed", String(state.soundMuted));
  elements.soundToggle.setAttribute("aria-label", state.soundMuted ? "Zapnout zvuk" : "Vypnout zvuk");
  elements.durationSlider.value = String(state.duration);
  elements.durationValue.textContent = String(state.duration);
  elements.eliminateWinner.checked = state.eliminateWinner;
  elements.activeCount.textContent = String(activeStudents().length);
  elements.totalCount.textContent = String(state.students.length);
  elements.historyCount.textContent = String(state.history.length);
  elements.raceNumber.textContent = `ZÁVOD ${String(state.history.length + 1).padStart(2, "0")}`;
  elements.startRace.disabled = raceRunning || activeStudents().length === 0;
  elements.durationSlider.disabled = raceRunning;
  elements.eliminateWinner.disabled = raceRunning;
  elements.addStudentForm.querySelector("button").disabled = raceRunning;
  elements.studentName.disabled = raceRunning;
  elements.bulkImportForm.querySelector("button").disabled = raceRunning;
  elements.bulkStudents.disabled = raceRunning;
  elements.resetDraw.disabled = raceRunning;

  if (!preserveTrack) renderTrack();
  renderStudents();
  renderHistory();
}

function renderTrack() {
  const students = activeStudents();
  elements.trackLanes.replaceChildren();
  elements.emptyTrack.hidden = students.length > 0;
  elements.raceSubtitle.textContent = students.length
    ? "Všichni závodníci čekají na startovní signál."
    : "Připravte další závod přidáním studentů nebo resetováním losování.";

  students.forEach((student) => {
    const lane = document.createElement("div");
    lane.className = "track-lane";
    lane.setAttribute("aria-label", `Dráha pro ${student.name}`);

    const runner = document.createElement("div");
    runner.className = "runner";
    runner.dataset.studentId = student.id;
    runner.style.setProperty("--runner-color", colorForStudent(student.id));
    runner.setAttribute("aria-label", student.name);

    const horse = document.createElement("span");
    horse.className = "runner-horse";
    horse.setAttribute("aria-hidden", "true");
    horse.textContent = "🐎";

    const name = document.createElement("span");
    name.className = "runner-name";
    name.textContent = student.name;

    runner.append(horse, name);
    lane.append(runner);
    elements.trackLanes.append(lane);
  });

  if (students.length > 0) {
    const finish = document.createElement("div");
    finish.className = "finish-line";
    finish.setAttribute("aria-hidden", "true");
    elements.trackLanes.append(finish);
  }

  students.forEach((student) => setRunnerProgress(student.id, 0));
}

function renderStudents() {
  elements.studentList.replaceChildren();
  if (state.students.length === 0) {
    const empty = document.createElement("li");
    empty.className = "empty-students";
    empty.textContent = "Startovní listina je prázdná. Přidejte studenty níže.";
    elements.studentList.append(empty);
    return;
  }

  state.students.forEach((student) => {
    const item = document.createElement("li");
    item.className = `student-item${student.eliminated ? " eliminated" : ""}`;

    const color = document.createElement("span");
    color.className = "student-color";
    color.style.setProperty("--student-color", colorForStudent(student.id));
    color.setAttribute("aria-hidden", "true");

    const name = document.createElement("span");
    name.className = "student-name";
    name.textContent = student.name;

    const status = document.createElement("span");
    status.className = "student-status";
    status.textContent = student.eliminated ? "vyřazen" : "závodí";

    const remove = document.createElement("button");
    remove.className = "remove-student";
    remove.type = "button";
    remove.dataset.studentId = student.id;
    remove.setAttribute("aria-label", `Odebrat studenta ${student.name}`);
    remove.title = "Odebrat studenta";
    remove.textContent = "×";
    remove.disabled = raceRunning;

    item.append(color, name, status, remove);
    elements.studentList.append(item);
  });
}

function renderHistory() {
  elements.historyList.replaceChildren();
  elements.historyList.hidden = state.history.length === 0;
  elements.emptyHistory.hidden = state.history.length > 0;

  [...state.history].reverse().forEach((entry) => {
    const item = document.createElement("li");
    item.className = "history-item";

    const rank = document.createElement("span");
    rank.className = "history-rank";
    rank.textContent = `#${entry.order}`;
    rank.setAttribute("aria-label", `${entry.order}. vylosovaný`);

    const details = document.createElement("span");
    details.className = "history-details";

    const name = document.createElement("strong");
    name.textContent = entry.name;

    const time = document.createElement("time");
    const date = new Date(entry.time);
    time.dateTime = entry.time;
    time.textContent = Number.isNaN(date.getTime())
      ? "Čas nezjištěn"
      : new Intl.DateTimeFormat("cs-CZ", { hour: "2-digit", minute: "2-digit" }).format(date);

    const status = document.createElement("span");
    status.className = "history-status";
    status.textContent = "vylosován";
    details.append(name, time);
    item.append(rank, details, status);
    elements.historyList.append(item);
  });
}

function colorForStudent(id) {
  const index = state.students.findIndex((student) => student.id === id);
  const hue = (Math.max(index, 0) * 137.508) % 360;
  return `hsl(${hue.toFixed(3)} 56% 42%)`;
}

function setRunnerProgress(id, progress) {
  const runner = [...elements.trackLanes.querySelectorAll(".runner")]
    .find((element) => element.dataset.studentId === id);
  const finishLine = elements.trackLanes.querySelector(".finish-line");
  if (!runner || !finishLine) return;

  // Cíl i běžec měříme v pixelech, aby 100 % pokroku vždy končilo přesně na cílové pásce.
  const trackRect = elements.trackLanes.getBoundingClientRect();
  const trackWidth = trackRect.width;
  const finishLeft = finishLine.getBoundingClientRect().left - trackRect.left;
  const startLeft = trackWidth * 0.052 + 8;
  const finishLeftForRunner = finishLeft - runner.getBoundingClientRect().width;
  const progressRatio = Math.min(100, Math.max(0, progress)) / 100;
  const left = startLeft + (finishLeftForRunner - startLeft) * progressRatio;
  runner.style.left = `${left}px`;
}

function setRunnerStatus(id, status) {
  const runner = [...elements.trackLanes.querySelectorAll(".runner")]
    .find((element) => element.dataset.studentId === id);
  const label = runner?.querySelector(".runner-name");
  if (!label) return;

  label.classList.toggle("is-finished", status !== "racing");
  label.classList.toggle("is-selected", status === "selected");
}

function getAudioContext() {
  if (!audioContext) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    audioContext = new AudioContextClass();
  }
  if (audioContext.state === "suspended") void audioContext.resume();
  return audioContext;
}

function playTone(frequency, start, duration, type = "sine", volume = 0.09) {
  const context = getAudioContext();
  if (!context || state.soundMuted) return;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, context.currentTime + start);
  gain.gain.setValueAtTime(0.0001, context.currentTime + start);
  gain.gain.exponentialRampToValueAtTime(volume, context.currentTime + start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + start + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(context.currentTime + start);
  oscillator.stop(context.currentTime + start + duration + 0.03);
}

function playStartSound() {
  playTone(190, 0, 0.16, "square", 0.08);
  playTone(125, 0.02, 0.22, "sawtooth", 0.045);
}

function playVictorySound() {
  [523, 659, 784, 1047].forEach((frequency, index) => {
    playTone(frequency, index * 0.13, 0.34, "triangle", 0.1);
  });
}

function startRace() {
  const runners = activeStudents();
  if (raceRunning || runners.length === 0) return;

  raceRunning = true;
  const durationMs = state.duration * 1000;
  const tickMs = 50;
  const progress = new Map(runners.map((student) => [student.id, 0]));
  const finishOrder = [];
  const baseStep = 100 / (durationMs / tickMs);
  render();
  playStartSound();

  raceTimer = window.setInterval(() => {
    const finishedThisTick = [];

    // Každý kůň běží vlastní náhodnou rychlostí; dosažený cíl už jeho další pohyb zastaví.
    for (const student of runners) {
      if (progress.get(student.id) >= 100) continue;

      const randomSpeed = 0.45 + Math.random() * 1.1;
      const previousProgress = progress.get(student.id);
      const nextProgress = previousProgress + baseStep * randomSpeed;
      progress.set(student.id, Math.min(nextProgress, 100));
      setRunnerProgress(student.id, nextProgress);
      if (nextProgress >= 100) {
        setRunnerStatus(student.id, "finished");
        finishedThisTick.push({
          student,
          crossingTime: (100 - previousProgress) / (nextProgress - previousProgress)
        });
      }
    }

    // Pokud více koní protne čáru ve stejném kroku, zachováme jejich skutečné pořadí průběhu.
    finishedThisTick
      .sort((first, second) => first.crossingTime - second.crossingTime)
      .forEach(({ student }) => finishOrder.push(student));

    if (finishOrder.length === runners.length) finishRace(finishOrder.at(-1));
  }, tickMs);
}

function finishRace(lastFinisher) {
  window.clearInterval(raceTimer);
  raceTimer = null;
  raceRunning = false;

  setRunnerProgress(lastFinisher.id, 100);
  setRunnerStatus(lastFinisher.id, "selected");
  const currentStudent = state.students.find((student) => student.id === lastFinisher.id);
  if (currentStudent && state.eliminateWinner) currentStudent.eliminated = true;
  state.history.push({
    name: lastFinisher.name,
    time: new Date().toISOString(),
    order: state.history.length + 1
  });
  saveState();
  elements.raceSubtitle.textContent = "Závod dokončen — poslední v cíli jde k tabuli!";
  render(true);
  playVictorySound();
  elements.winnerName.textContent = lastFinisher.name;
  elements.winnerDialog.showModal();
  elements.winnerNext.focus();
}

function addStudent(name) {
  const cleanName = name.trim();
  if (!cleanName) return;
  state.students.push({ id: createId(), name: cleanName, eliminated: false });
  saveState();
  render();
}

elements.startRace.addEventListener("click", startRace);

elements.durationSlider.addEventListener("input", () => {
  state.duration = Number(elements.durationSlider.value);
  elements.durationValue.textContent = String(state.duration);
  saveState();
});

elements.eliminateWinner.addEventListener("change", () => {
  state.eliminateWinner = elements.eliminateWinner.checked;
  saveState();
});

elements.addStudentForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (raceRunning) return;
  addStudent(elements.studentName.value);
  elements.studentName.value = "";
  elements.studentName.focus();
});

elements.studentList.addEventListener("click", (event) => {
  const button = event.target.closest(".remove-student");
  if (!button || raceRunning) return;
  state.students = state.students.filter((student) => student.id !== button.dataset.studentId);
  saveState();
  render();
});

elements.bulkImportForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (raceRunning) return;
  const names = elements.bulkStudents.value
    .split(/\r?\n/)
    .map((name) => name.trim())
    .filter(Boolean);
  if (!names.length) {
    elements.storageNotice.textContent = "Zadejte alespoň jedno jméno, aby bylo možné seznam nahradit.";
    return;
  }
  state.students = names.map((name) => ({ id: createId(), name, eliminated: false }));
  saveState();
  render();
  elements.bulkStudents.value = "";
  elements.bulkImportForm.closest("details").open = false;
});

elements.resetDraw.addEventListener("click", () => {
  if (raceRunning) return;
  state.students = state.students.map((student) => ({ ...student, eliminated: false }));
  state.history = [];
  saveState();
  render();
});

elements.soundToggle.addEventListener("click", () => {
  state.soundMuted = !state.soundMuted;
  saveState();
  render();
});

elements.themeToggle.addEventListener("click", () => {
  state.darkMode = !state.darkMode;
  saveState();
  render();
});

elements.fullscreenToggle.addEventListener("click", async () => {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else {
      await document.documentElement.requestFullscreen();
    }
  } catch (error) {
    elements.storageNotice.textContent = `Režim celé obrazovky se nepodařilo zapnout: ${error.message}`;
  }
});

function closeWinnerDialog() {
  saveState();
  elements.winnerDialog.close();
}

elements.closeWinner.addEventListener("click", closeWinnerDialog);
elements.winnerNext.addEventListener("click", closeWinnerDialog);

render();
