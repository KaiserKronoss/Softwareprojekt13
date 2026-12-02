// Einstiegspunkt: verbindet die Fachmodule mit Formularen und Raumansicht.
import { state } from "../data/empty-project.js";
import { renderStudents, addStudent, removeStudent } from "./students.js";
import { parseXlsx } from "./excel-import.js";
import {
  addTables, createLayout, DEFAULT_TABLE, DIRECTIONS, getSeats, MIN_WIDTH_PER_SEAT,
  resizeRoom, rotateTableAndFit, updateTable
} from "./rooms.js";
import { connectRoomEditor, renderRoom } from "./editor.js";
import { clearSeat, generateSeating, getSeatingConflicts, placeStudent, setSeatFixed } from "./seating.js";
import { classData, exportData, importData, loadWorkspace, saveWorkspace } from "./storage.js";

const element = id => document.getElementById(id);
const library = { rooms: [], classes: [] };
const selection = { seatId: "", tableId: "", studentId: "" };
const pairLabels = { wishPairs: "Wunschpaar", vetoPairs: "Vetopaar" };
const studentOptions = element("student-options");
const seatStudent = element("seat-student");
const pairStudents = [element("pair-first"), element("pair-second")];
const tableForm = element("table-form");
const newTableForm = element("new-table-form");
let savedTableFields;
const undoStack = [];

function saveHistory() {
  undoStack.push(structuredClone(state));
}

function undo() {
  if (undoStack.length === 0) return;

  const previousState = undoStack.pop();

  Object.assign(state, previousState);

  render();
  saveWorkspace(state, library);
}

function showStatus(message, isError, feedback) {
  feedback.textContent = message;
  feedback.classList.toggle("error", isError);
}

function setOptions(id, options, prompt, value = element(id).value) {
  const select = element(id);
  select.replaceChildren(new Option(prompt, ""), ...options.map(([key, label]) => new Option(label, key)));
  select.value = options.some(([key]) => key === value) ? value : "";
}

function studentIdFor(input) {
  const label = input.value.trim();
  return Array.from(studentOptions.children).find(option => option.value === label)?.dataset.studentId ?? "";
}

function validateStudent(input) {
  input.setCustomValidity(input.value && !studentIdFor(input) ? "Bitte einen Namen aus der Klassenliste auswählen." : "");
}

function renderStudentOptions() {
  const selectedPairIds = pairStudents.map(studentIdFor);
  const people = state.students.map(({ id, name }) => [id, name.trim().replace(/\s+/g, " ")]);
  const counts = new Map();
  for (const [, name] of people) counts.set(name, (counts.get(name) ?? 0) + 1);
  const reserved = new Set(counts.keys());
  const names = new Map();
  const options = people.map(([id, name]) => {
    let label = name;
    if (counts.get(name) > 1) {
      let number = 0;
      do label = `${name} (${++number})`; while (reserved.has(label));
      reserved.add(label);
    }
    names.set(id, label);
    const option = new Option(label, label);
    option.dataset.studentId = id;
    return option;
  });
  studentOptions.replaceChildren(...options);
  seatStudent.value = names.get(selection.studentId) ?? "";
  pairStudents.forEach((input, index) => {
    if (selectedPairIds[index]) input.value = names.get(selectedPairIds[index]) ?? "";
  });
  for (const input of [seatStudent, ...pairStudents]) validateStudent(input);
  return names;
}

function renderPairs(names, conflicts) {
  element("add-pair").disabled = state.students.length < 2;
  const list = element("pair-list");
  list.replaceChildren();

  for (const [type, label] of Object.entries(pairLabels)) {
    state[type].forEach((pair, index) => {
      const item = document.createElement("li");
      const text = document.createElement("span");
      const conflict = (type === "vetoPairs" ? conflicts.vetoes : conflicts.wishes).includes(pair);
      text.textContent = `${label} · ${names.get(pair[0])} / ${names.get(pair[1])}`;
      if (conflict) {
        text.textContent += type === "vetoPairs" ? " · verletzt" : " · offen";
        text.className = type === "vetoPairs" ? "error" : "unseated";
      }
      const button = document.createElement("button");
      button.type = "button";
      button.className = "remove-button";
      button.dataset.pairType = type;
      button.dataset.pairIndex = index;
      button.setAttribute("aria-label", `${text.textContent} entfernen`);
      button.textContent = "×";
      item.append(text, button);
      list.append(item);
    });
  }
}

function renderPrintRoster() {
  const roster = element("print-roster");
  roster.replaceChildren();
  const names = new Map(state.students.map(student => [student.id, student.name]));
  for (const [index, table] of state.room.tables.entries()) {
    const entry = document.createElement("p");
    const heading = document.createElement("strong");
    heading.textContent = `T${index + 1} · `;
    const seats = table.seats.map((seat, seatIndex) =>
      `${seatIndex + 1}. ${names.get(state.assignments[seat.id]) ?? "frei"}`);
    entry.append(heading, seats.join("  /  "));
    roster.append(entry);
  }
}

function render() {
  const seats = getSeats(state.room);
  const names = renderStudentOptions();
  const seatOptions = state.room.tables.flatMap((table, index) => table.seats.map((seat, seatIndex) => [
    seat.id, `Tisch ${index + 1} · Platz ${seatIndex + 1}${state.fixedSeats.includes(seat.id) ? " (fixiert)" : ""}`
  ]));
  const assigned = Object.keys(state.assignments).length;
  const studentCount = state.students.length;
  element("project-title").textContent = `${state.className} • ${studentCount} Schüler`;
  element("project-info").textContent =
    `${state.room.name} • ${assigned}/${studentCount} Schüler platziert`;

  renderStudents(element("student-list"), state.students, state.assignments);
  element("clear-class").disabled = state.students.length === 0;
  element("clear-room").disabled = state.room.tables.length === 0;
  renderRoom(element("room-svg"), state.room, state.students, state.assignments, { ...selection, fixedSeats: state.fixedSeats });
  renderPrintRoster();

  element("table-panel").hidden = Boolean(selection.seatId);
  element("seat-panel").hidden = !selection.seatId;
  setOptions("seat-select", seatOptions, "Platz auswählen", selection.seatId);
  const occupant = state.assignments[selection.seatId];
  element("place-btn").disabled = !selection.seatId || !selection.studentId;
  element("clear-seat").disabled = !occupant;
  element("fix-seat").disabled = !occupant;
  element("fix-seat").checked = state.fixedSeats.includes(selection.seatId);

  const conflicts = getSeatingConflicts(state.assignments, seats, state.wishPairs, state.vetoPairs);
  element("pair-warning").textContent = conflicts.vetoes.length
    ? `Vetoverstöße im aktuellen Plan: ${conflicts.vetoes.length}`
    : "";
  element("pair-warning").hidden = conflicts.vetoes.length === 0;
  renderPairs(names, conflicts);

  setOptions("saved-room", library.rooms.map(room => [room.name, room.name]), "Raum auswählen");
  setOptions("saved-class", library.classes.map(item => [item.className, item.className]), "Klasse auswählen");
  updateLoadButtons();
}

function updateLoadButtons() {
  element("load-room").disabled = !element("saved-room").value;
  element("load-class").disabled = !element("saved-class").value;
}

function perform(action, feedback) {
  try {
    saveHistory();

    const message = action();
    render();
    try {
      saveWorkspace(state, library);
    } catch {
      const error = "Der Browser konnte die Änderungen nicht dauerhaft speichern.";
      element("app-error").textContent = error;
      if (feedback.closest("dialog[open]")) throw new Error(`${message} ${error}`);
    }
    showStatus(message, false, feedback);
  } catch (error) {
    showStatus(error.message, true, feedback);
  }
}

element("undo-btn").addEventListener("click", undo);

function syncRoomForm() {
  element("room-name").value = state.room.name;
  element("room-width").value = state.room.widthCm;
  element("room-height").value = state.room.heightCm;
}

function roomFormHasChanges() {
  return element("room-name").value !== state.room.name
    || element("room-width").valueAsNumber !== state.room.widthCm
    || element("room-height").valueAsNumber !== state.room.heightCm;
}

function syncTableForm() {
  const table = state.room.tables.find(item => item.id === selection.tableId);
  const fields = element("table-fields");
  fields.hidden = !table;
  fields.disabled = !table;
  if (table) {
    setTableDimensions(tableForm, { ...table, seatCount: table.seats.length });
    element("table-x").value = table.x;
    element("table-y").value = table.y;
  }
  savedTableFields = tableFieldValues();
  showStatus("", false, element("table-feedback"));
}

function setTableDimensions(form, data) {
  const { width, height, seatCount, rotation } = form.elements;
  width.value = data.width;
  height.value = data.height;
  seatCount.value = data.seatCount;
  rotation.value = data.rotation;
  syncTableWidthLimit(form);
}

function readTableDimensions(form) {
  const { width, height, seatCount, rotation } = form.elements;
  return {
    width: width.valueAsNumber,
    height: height.valueAsNumber,
    seatCount: Number(seatCount.value),
    rotation: Number(rotation.value)
  };
}

function syncTableWidthLimit(form) {
  const { width, seatCount } = form.elements;
  width.min = Number(seatCount.value) * MIN_WIDTH_PER_SEAT;
  width.setCustomValidity(width.validity.rangeUnderflow
    ? `Für die gewählte Platzzahl sind mindestens ${width.min} cm Breite nötig.`
    : "");
}

function tableFieldValues() {
  return Array.from(tableForm.elements)
    .filter(field => field.matches("input:enabled, select:enabled"))
    .map(field => field.validity.badInput ? null : field.value)
    .join("|");
}

function confirmDiscardTableDraft() {
  return tableFieldValues() === savedTableFields
    || window.confirm('Ungespeicherte Tischänderungen verwerfen? Mit „Tisch ändern“ kannst du sie übernehmen.');
}

function readName(id) {
  const name = element(id).value.trim();
  if (!name) throw new Error("Bitte einen Namen eingeben.");
  return name;
}

function onSubmit(id, action) {
  const form = element(id);
  const feedback = form.querySelector(".form-feedback");
  if (feedback) {
    form.addEventListener("invalid", event => {
      if (event.target === form.querySelector("input:invalid, select:invalid")) {
        showStatus(event.target.validationMessage, true, feedback);
      }
    }, true);
    form.addEventListener("focusout", event => {
      if (event.target.validity && !event.target.validity.valid) {
        showStatus(event.target.validationMessage, true, feedback);
      }
    });
    form.addEventListener("input", () => showStatus("", false, feedback));
  }
  form.addEventListener("submit", event => {
    event.preventDefault();
    perform(action, feedback);
  });
}

// Schülerliste und Excel-Import
onSubmit("class-form", () => {
  state.className = readName("class-name");
  element("class-name").value = state.className;
  return "Klassenname geändert.";
});

onSubmit("add-student-form", () => {
  addStudent(state, readName("student-name"));
  element("student-name").value = "";
  element("student-name").focus();
  return "Name hinzugefügt.";
});

element("clear-class").addEventListener("click", () => {
  if (!window.confirm("Alle Schüler, Paarregeln und Sitzzuordnungen dieser Klasse löschen?")) return;
  perform(() => {
    Object.assign(state, { students: [], wishPairs: [], vetoPairs: [] });
    resetAssignments();
    return "Klassenliste geleert.";
  }, element("class-feedback"));
});

element("student-list").addEventListener("click", event => {
  const id = event.target.dataset.studentId;
  if (!id) return;
  perform(() => {
    removeStudent(state, id);
    if (selection.studentId === id) selection.studentId = "";
    return "Name aus der Klassenliste entfernt.";
  }, element("class-feedback"));
});

function onFile(id, action, feedback) {
  const input = element(id);
  input.addEventListener("change", async () => {
    const file = input.files[0];
    if (!file) return;
    input.disabled = true;
    showStatus("Datei wird gelesen …", false, feedback);
    try {
      await action(file);
    } catch (error) {
      showStatus(error.message, true, feedback);
    } finally {
      input.disabled = false;
      input.value = "";
    }
  });
}

onFile("excelFile", async file => {
  if (!file.name.toLowerCase().endsWith(".xlsx")) throw new Error("Bitte eine Excel-Datei im Format .xlsx auswählen.");
  const currentStudents = state.students;
  const people = await parseXlsx(await file.arrayBuffer());
  if (people.length === 0) throw new Error("Keine Namen gefunden. Bitte die Spaltenüberschriften prüfen.");
  if (currentStudents !== state.students) throw new Error("Die Klassenliste wurde während des Imports geändert.");
  perform(() => {
    // Erst alle Namen prüfen. Bei einem Fehler bleibt die bisherige Liste erhalten.
    const draft = { students: [...state.students] };
    for (const person of people) addStudent(draft, `${person.vorname} ${person.name}`);
    state.students = draft.students;
    return `${people.length} Namen aus Excel hinzugefügt.`;
  }, element("excel-feedback"));
}, element("excel-feedback"));

// Raum bearbeiten und Vorlagen anwenden
function setSeatSelection(id = "") {
  if (selection.seatId !== id) showStatus("", false, element("seat-feedback"));
  selection.seatId = id;
  selection.studentId = state.assignments[id] ?? "";
}

function selectTable(id, seatId = "") {
  if (selection.tableId !== id) {
    if (!confirmDiscardTableDraft()) return false;
    selection.tableId = id;
    syncTableForm();
  }
  setSeatSelection(seatId);
  return true;
}

function selectSeat(id) {
  const seat = getSeats(state.room).find(item => item.id === id);
  if (!selectTable(seat?.tableId ?? selection.tableId, seat?.id)) {
    element("seat-select").value = selection.seatId;
    return;
  }
  render();
  if (!seat) element("table-title").focus();
}

connectRoomEditor(element("room-svg"), {
  getRoom: () => state.room,
  selectTable(id) {
    if (selectTable(id)) render();
  },
  selectSeat,
  rotateSelectedTable,
  moveTable(id, position) {
    if (!confirmDiscardTableDraft()) {
      render();
      return;
    }
    perform(() => {
      Object.assign(state.room.tables.find(table => table.id === id), position);
      selection.tableId = id;
      setSeatSelection();
      syncTableForm();
      return "Tisch verschoben.";
    }, element("table-feedback"));
  }
});

onSubmit("room-form", () => {
  const room = resizeRoom(state.room, readName("room-name"),
    element("room-width").valueAsNumber, element("room-height").valueAsNumber);
  if (!confirmDiscardTableDraft()) return "Raumänderung abgebrochen.";
  state.room = room;
  syncRoomForm();
  syncTableForm();
  return "Raum geändert.";
});

function resetAssignments() {
  state.assignments = {};
  state.fixedSeats = [];
  setSeatSelection();
}

function replaceRoom(room, { keepRoomFields = false } = {}) {
  if (!keepRoomFields && roomFormHasChanges() && !window.confirm("Ungespeicherte Raumänderungen verwerfen?")) return false;
  if (!confirmDiscardTableDraft()) return false;
  state.room = room;
  resetAssignments();
  selection.tableId = "";
  if (!keepRoomFields) syncRoomForm();
  syncTableForm();
  return true;
}

onSubmit("layout-form", () => {
  if (roomFormHasChanges()) throw new Error('Bitte zuerst die Eingaben mit „Einstellungen anwenden“ übernehmen.');
  const room = createLayout(state.room, element("layout-select").value);
  if (state.room.tables.length && !window.confirm("Die Vorlage ersetzt alle aktuellen Tische und Sitzzuordnungen. Anwenden?")) {
    return "Vorlage abgebrochen.";
  }
  if (!replaceRoom(room, { keepRoomFields: true })) return "Vorlage abgebrochen.";
  return `Vorlage angewendet. ${getSeats(room).length} Plätze vorhanden.`;
});

element("clear-room").addEventListener("click", () => {
  if (!window.confirm("Alle Tische und Sitzzuordnungen aus dem Raum entfernen?")) return;
  perform(() => {
    const room = createLayout(state.room, "empty");
    return replaceRoom(room, { keepRoomFields: true }) ? "Raum geleert." : "Leeren abgebrochen.";
  }, element("layout-feedback"));
});

function removeSeats(seats) {
  for (const seat of seats) {
    clearSeat(state, seat.id);
    if (selection.seatId === seat.id) setSeatSelection();
  }
}

onSubmit("new-table-form", () => {
  const count = element("table-quantity").valueAsNumber;
  const room = addTables(state.room, readTableDimensions(newTableForm), count);
  if (!confirmDiscardTableDraft()) return "Hinzufügen abgebrochen.";
  state.room = room;
  selection.tableId = room.tables.at(-1).id;
  setSeatSelection();
  syncTableForm();
  return count === 1 ? "Tisch hinzugefügt." : `${count} Tische hinzugefügt.`;
});

onSubmit("table-form", () => {
  const index = state.room.tables.findIndex(table => table.id === selection.tableId);
  if (index === -1) throw new Error("Bitte einen Tisch auswählen.");
  const table = state.room.tables[index];
  const x = element("table-x").valueAsNumber;
  const y = element("table-y").valueAsNumber;
  const updated = updateTable(state.room, table, { ...readTableDimensions(tableForm), x, y });
  removeSeats(table.seats.slice(updated.seats.length));
  state.room.tables[index] = updated;
  syncTableForm();
  return updated.x !== x || updated.y !== y
    ? "Tisch geändert. Die Position wurde an die Raumgrenzen angepasst."
    : "Tisch geändert.";
});

function rotateSelectedTable(degrees) {
  if (!confirmDiscardTableDraft()) return;
  perform(() => {
    const index = state.room.tables.findIndex(table => table.id === selection.tableId);
    const table = state.room.tables[index];
    state.room.tables[index] = rotateTableAndFit(state.room, table, degrees);
    syncTableForm();
    return "Tisch gedreht.";
  }, element(selection.seatId ? "seat-feedback" : "table-feedback"));
}

document.addEventListener("keydown", event => {
  if (event.key.toLowerCase() !== "r" || !selection.tableId || event.repeat) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target.closest?.("input, textarea, select, [contenteditable], dialog")) return;
  event.preventDefault();
  rotateSelectedTable(event.shiftKey ? -90 : 90);
});

element("remove-table").addEventListener("click", () => {
  if (!confirmDiscardTableDraft()) return;
  perform(() => {
    const id = selection.tableId;
    removeSeats(state.room.tables.find(table => table.id === id).seats);
    state.room.tables = state.room.tables.filter(table => table.id !== id);
    selection.tableId = "";
    syncTableForm();
    return "Tisch entfernt.";
  }, element("table-feedback"));
});

// Schüler setzen, Plätze fixieren und zufällig verteilen
element("seat-select").addEventListener("change", event => selectSeat(event.target.value));
element("edit-seat-table").addEventListener("click", () => selectSeat(""));
for (const input of [seatStudent, ...pairStudents]) {
  input.addEventListener("input", () => validateStudent(input));
}
seatStudent.addEventListener("input", () => {
  selection.studentId = studentIdFor(seatStudent);
  element("place-btn").disabled = !selection.seatId || !seatStudent.value.trim();
});

onSubmit("seat-form", () => {
  if (!selection.seatId || !selection.studentId) throw new Error("Bitte einen Platz und einen Namen auswählen.");
  const swapped = placeStudent(state, selection.seatId, selection.studentId);
  return swapped ? "Plätze getauscht." : "Platzierung gespeichert und fixiert.";
});

element("clear-seat").addEventListener("click", () => perform(() => {
  clearSeat(state, selection.seatId);
  selection.studentId = "";
  return "Platz geleert.";
}, element("seat-feedback")));

element("fix-seat").addEventListener("change", event => perform(() => {
  setSeatFixed(state, selection.seatId, event.target.checked);
  return event.target.checked ? "Platz fixiert." : "Platz freigegeben.";
}, element("seat-feedback")));

let shuffleFeedbackTimer;
element("shuffle-btn").addEventListener("click", () => {
  const feedback = element("shuffle-feedback");
  clearTimeout(shuffleFeedbackTimer);
  perform(() => {
    const seats = getSeats(state.room);
    const fixedAssignments = Object.fromEntries(state.fixedSeats.map(id => [id, state.assignments[id]]));
    state.assignments = generateSeating(state.students, seats, {
      wishPairs: state.wishPairs, vetoPairs: state.vetoPairs, fixedAssignments
    });
    selection.studentId = state.assignments[selection.seatId] ?? "";
    const { wishes } = getSeatingConflicts(state.assignments, seats, state.wishPairs, state.vetoPairs);
    return wishes.length ? `Neue Verteilung erstellt. Offene Wunschpaare: ${wishes.length}.` : "Neue Verteilung erstellt.";
  }, feedback);
  if (!feedback.classList.contains("error")) {
    shuffleFeedbackTimer = setTimeout(() => showStatus("", false, feedback), 5000);
  }
});

onSubmit("pair-form", () => {
  const [first, second] = pairStudents.map(studentIdFor);
  if (!first || !second || first === second) throw new Error("Bitte zwei verschiedene Personen auswählen.");
  const exists = [...state.wishPairs, ...state.vetoPairs].some(pair => pair.includes(first) && pair.includes(second));
  if (exists) throw new Error("Für dieses Paar ist bereits eine Regel vorhanden.");
  const type = element("pair-type").value;
  state[type].push([first, second]);
  for (const input of pairStudents) input.value = "";
  return `${pairLabels[type]} hinzugefügt.`;
});

element("pair-list").addEventListener("click", event => {
  const { pairType, pairIndex } = event.target.dataset;
  if (!pairType) return;
  perform(() => {
    state[pairType].splice(Number(pairIndex), 1);
    return `${pairLabels[pairType]} entfernt.`;
  }, element("pair-feedback"));
});

for (const button of document.querySelectorAll("[data-dialog]")) {
  button.addEventListener("click", () => element(button.dataset.dialog).showModal());
}

// Gespeicherte Räume und Klassenlisten können unabhängig voneinander geladen werden.
function replaceClass(data) {
  Object.assign(state, data);
  resetAssignments();
  for (const input of pairStudents) input.value = "";
  element("class-name").value = state.className;
}

function connectLibrary(type, entries, current, name, replace, label) {
  const select = element(`saved-${type}`);
  const feedback = element(`saved-${type}-feedback`);
  select.addEventListener("change", updateLoadButtons);
  element(`save-${type}`).addEventListener("click", () => {
    const data = structuredClone(current());
    const key = name(data);
    perform(() => {
      const index = entries.findIndex(item => name(item) === key);
      if (index === -1) entries.push(data);
      else entries[index] = data;
      return `${label} gespeichert.`;
    }, feedback);
    select.value = key;
    updateLoadButtons();
  });
  element(`load-${type}`).addEventListener("click", () => perform(() => {
    const data = entries.find(item => name(item) === select.value);
    if (replace(structuredClone(data)) === false) return "Laden abgebrochen.";
    return `${label} geladen.`;
  }, feedback));
  element(`export-${type}`).addEventListener("click", () => exportData(current(), type));
  onFile(`import-${type}`, async file => {
    const data = await importData(file, type);
    perform(() => {
      if (replace(data) === false) return "Import abgebrochen.";
      return `${label} importiert.`;
    }, feedback);
  }, feedback);
}

element("new-class").addEventListener("click", () => {
  if (state.students.length && !window.confirm("Die neue Klasse ersetzt die aktuelle Liste und ihre Sitzzuordnungen. Fortfahren?")) return;
  perform(() => {
    replaceClass({ className: "Neue Klasse", students: [], wishPairs: [], vetoPairs: [] });
    return "Neue Klassenliste angelegt.";
  }, element("saved-class-feedback"));
});

element("print-btn").addEventListener("click", () => window.print());
element("dismiss-app-error").addEventListener("click", () => {
  element("app-error").textContent = "";
  element("shuffle-btn").focus();
});

try {
  const stored = loadWorkspace();
  if (stored) {
    Object.assign(state, stored.project);
    library.rooms = stored.rooms;
    library.classes = stored.classes;
  }
} catch {
  element("app-error").textContent = "Gespeicherte Daten konnten nicht geladen werden. Ein leerer Sitzplan ist geöffnet.";
}

for (const form of [tableForm, newTableForm]) {
  const { width, seatCount, rotation } = form.elements;
  for (const [value, label] of Object.entries(DIRECTIONS)) {
    rotation.add(new Option(label, value));
  }
  width.addEventListener("input", () => syncTableWidthLimit(form));
  seatCount.addEventListener("change", () => syncTableWidthLimit(form));
}
setTableDimensions(newTableForm, DEFAULT_TABLE);
connectLibrary("room", library.rooms, () => state.room, room => room.name, replaceRoom, "Raum");
connectLibrary("class", library.classes, () => classData(state), data => data.className, replaceClass, "Klassenliste");
element("class-name").value = state.className;
syncRoomForm();
syncTableForm();
render();
