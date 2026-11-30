// Einstiegspunkt: verbindet die Fachmodule mit Formularen und Raumansicht.
import { state } from "../data/example-project.js";
import { renderStudents, addStudent, removeStudent } from "./students.js";
import { parseXlsx } from "./excel-import.js";
import {
  createLayout, DEFAULT_TABLE, DIRECTIONS, getSeats, newTable, resizeRoom, rotateTableAndFit, updateTable
} from "./rooms.js";
import { connectRoomEditor, renderRoom } from "./editor.js";
import { clearSeat, generateSeating, getSeatingConflicts, placeStudent, setSeatFixed } from "./seating.js";
import { classData, exportData, importData, loadWorkspace, saveWorkspace } from "./storage.js";

const element = id => document.getElementById(id);
const library = { rooms: [], classes: [] };
const selection = { seatId: "", tableId: "", studentId: "" };
const pairLabels = { wishPairs: "Wunschpaar", vetoPairs: "Vetopaar" };

function showStatus(message, isError = false) {
  element("status").textContent = message;
  element("status").classList.toggle("error", isError);
}

function setOptions(id, options, prompt, value = element(id).value) {
  const select = element(id);
  select.replaceChildren(new Option(prompt, ""), ...options.map(([key, label]) => new Option(label, key)));
  select.value = options.some(([key]) => key === value) ? value : "";
}

function renderPairs(studentOptions, conflicts) {
  const names = new Map(studentOptions);
  setOptions("pair-first", studentOptions, "Auswählen");
  setOptions("pair-second", studentOptions, "Auswählen");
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
  const studentOptions = state.students.map(student => [student.id, student.name]);
  const tableOptions = state.room.tables.map((table, index) => [table.id, `Tisch ${index + 1}`]);
  const seatOptions = state.room.tables.flatMap((table, index) => table.seats.map((seat, seatIndex) => [
    seat.id, `Tisch ${index + 1} · Platz ${seatIndex + 1}${state.fixedSeats.includes(seat.id) ? " (fixiert)" : ""}`
  ]));
  const assigned = Object.keys(state.assignments).length;
  element("project-info").textContent =
    `${state.className} · ${state.room.name} · ${state.students.length} in der Liste · ${assigned} von ${seats.length} Plätzen belegt`;

  renderStudents(element("student-list"), state.students, state.assignments);
  renderRoom(element("room-svg"), state.room, state.students, state.assignments, { ...selection, fixedSeats: state.fixedSeats });
  renderPrintRoster();

  setOptions("seat-select", seatOptions, "Platz auswählen", selection.seatId);
  setOptions("seat-student", studentOptions, "Schüler/in auswählen", selection.studentId);
  setOptions("table-select", tableOptions, "Neuer Tisch", selection.tableId);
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
  renderPairs(studentOptions, conflicts);

  setOptions("saved-room", library.rooms.map(room => [room.name, room.name]), "Raum auswählen");
  setOptions("saved-class", library.classes.map(item => [item.className, item.className]), "Klasse auswählen");
  updateLoadButtons();
}

function updateLoadButtons() {
  element("load-room").disabled = !element("saved-room").value;
  element("load-class").disabled = !element("saved-class").value;
}

function perform(action) {
  try {
    const message = action();
    render();
    try {
      saveWorkspace(state, library);
    } catch {
      throw new Error(`${message} Der Browser konnte die Änderungen nicht dauerhaft speichern.`);
    }
    showStatus(message);
  } catch (error) {
    showStatus(error.message, true);
  }
}

function syncRoomForm() {
  element("room-name").value = state.room.name;
  element("room-width").value = state.room.widthCm;
  element("room-height").value = state.room.heightCm;
}

function syncTableForm() {
  const table = state.room.tables.find(item => item.id === selection.tableId);
  element("table-width").value = table?.width ?? DEFAULT_TABLE.width;
  element("table-height").value = table?.height ?? DEFAULT_TABLE.height;
  element("table-seats").value = table?.seats.length ?? DEFAULT_TABLE.seatCount;
  element("table-direction").value = table?.rotation ?? DEFAULT_TABLE.rotation;
  element("table-x").value = table?.x ?? "";
  element("table-y").value = table?.y ?? "";
  element("table-position").hidden = !table;
  element("table-x").disabled = !table;
  element("table-y").disabled = !table;
  element("remove-table").hidden = !table;
  element("save-table").textContent = table ? "Tisch ändern" : "Tisch hinzufügen";
}

function readName(id) {
  const name = element(id).value.trim();
  if (!name) throw new Error("Bitte einen Namen eingeben.");
  return name;
}

function onSubmit(id, action) {
  element(id).addEventListener("submit", event => {
    event.preventDefault();
    action();
  });
}

// Schülerliste und Excel-Import
onSubmit("class-form", () => perform(() => {
  state.className = readName("class-name");
  element("class-name").value = state.className;
  return "Klassenname geändert.";
}));

onSubmit("add-student-form", () => perform(() => {
  addStudent(state, readName("student-name"));
  element("student-name").value = "";
  element("student-name").focus();
  return "Name hinzugefügt.";
}));

element("student-list").addEventListener("click", event => {
  const id = event.target.dataset.studentId;
  if (!id) return;
  perform(() => {
    removeStudent(state, id);
    if (selection.studentId === id) selection.studentId = "";
    return "Name aus der Klassenliste entfernt.";
  });
});

function onFile(id, action) {
  const input = element(id);
  input.addEventListener("change", async () => {
    const file = input.files[0];
    if (!file) return;
    input.disabled = true;
    showStatus("Datei wird gelesen …");
    try {
      await action(file);
    } catch (error) {
      showStatus(error.message, true);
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
  });
});

// Raum bearbeiten und Vorlagen anwenden
function selectTable(id) {
  if (selection.tableId !== id) {
    selection.tableId = id;
    syncTableForm();
  }
}

function selectSeat(id) {
  selection.seatId = id;
  selection.studentId = state.assignments[id] ?? "";
  const seat = getSeats(state.room).find(item => item.id === id);
  if (seat) selectTable(seat.tableId);
  render();
}

connectRoomEditor(element("room-svg"), {
  getRoom: () => state.room,
  selectTable(id) {
    selectTable(id);
    render();
  },
  selectSeat,
  rotateSelectedTable,
  moveTable(id, position) {
    perform(() => {
      Object.assign(state.room.tables.find(table => table.id === id), position);
      selection.tableId = id;
      syncTableForm();
      return "Tisch verschoben.";
    });
  }
});

element("table-select").addEventListener("change", event => {
  selectTable(event.target.value);
  render();
});

onSubmit("room-form", () => perform(() => {
  state.room = resizeRoom(state.room, readName("room-name"),
    element("room-width").valueAsNumber, element("room-height").valueAsNumber);
  syncRoomForm();
  syncTableForm();
  return "Raum geändert.";
}));

function resetAssignments() {
  state.assignments = {};
  state.fixedSeats = [];
  selection.seatId = "";
  selection.studentId = "";
}

function replaceRoom(room) {
  state.room = room;
  resetAssignments();
  selection.tableId = "";
  syncRoomForm();
  syncTableForm();
}

onSubmit("layout-form", () => perform(() => {
  const room = createLayout(state.room, element("layout-select").value, state.students.length);
  if (state.room.tables.length && !window.confirm("Die Vorlage ersetzt alle aktuellen Tische und Sitzzuordnungen. Anwenden?")) {
    return "Vorlage abgebrochen.";
  }
  replaceRoom(room);
  return `Vorlage angewendet. ${getSeats(room).length} Plätze vorhanden.`;
}));

function removeSeats(seats) {
  for (const seat of seats) {
    clearSeat(state, seat.id);
    if (selection.seatId === seat.id) {
      selection.seatId = "";
      selection.studentId = "";
    }
  }
}

onSubmit("table-form", () => perform(() => {
  const index = state.room.tables.findIndex(table => table.id === selection.tableId);
  const tableData = {
    width: element("table-width").valueAsNumber,
    height: element("table-height").valueAsNumber,
    seatCount: Number(element("table-seats").value),
    rotation: Number(element("table-direction").value)
  };
  if (index === -1) {
    selection.tableId = newTable(state, tableData).id;
  } else {
    const table = state.room.tables[index];
    const updated = updateTable(state.room, table, {
      ...tableData, x: element("table-x").valueAsNumber, y: element("table-y").valueAsNumber
    });
    removeSeats(table.seats.slice(updated.seats.length));
    state.room.tables[index] = updated;
  }
  syncTableForm();
  return index === -1 ? "Tisch hinzugefügt." : "Tisch geändert.";
}));

function rotateSelectedTable(degrees) {
  perform(() => {
    const index = state.room.tables.findIndex(table => table.id === selection.tableId);
    const table = state.room.tables[index];
    state.room.tables[index] = rotateTableAndFit(state.room, table, degrees);
    syncTableForm();
    return "Tisch gedreht.";
  });
}

document.addEventListener("keydown", event => {
  if (event.key.toLowerCase() !== "r" || !selection.tableId || event.repeat) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target.closest?.("input, textarea, select, [contenteditable]")) return;
  event.preventDefault();
  rotateSelectedTable(event.shiftKey ? -90 : 90);
});

element("remove-table").addEventListener("click", () => perform(() => {
  const id = selection.tableId;
  removeSeats(state.room.tables.find(table => table.id === id).seats);
  state.room.tables = state.room.tables.filter(table => table.id !== id);
  selection.tableId = "";
  syncTableForm();
  return "Tisch entfernt.";
}));

// Schüler setzen, Plätze fixieren und zufällig verteilen
element("seat-select").addEventListener("change", event => selectSeat(event.target.value));
element("seat-student").addEventListener("change", event => {
  selection.studentId = event.target.value;
  element("place-btn").disabled = !selection.seatId || !selection.studentId;
});

onSubmit("seat-form", () => perform(() => {
  if (!selection.seatId || !selection.studentId) throw new Error("Bitte einen Platz und einen Namen auswählen.");
  placeStudent(state, selection.seatId, selection.studentId);
  return "Platzierung gespeichert und fixiert.";
}));

element("clear-seat").addEventListener("click", () => perform(() => {
  clearSeat(state, selection.seatId);
  selection.studentId = "";
  return "Platz geleert.";
}));

element("fix-seat").addEventListener("change", event => perform(() => {
  setSeatFixed(state, selection.seatId, event.target.checked);
  return event.target.checked ? "Platz fixiert." : "Platz freigegeben.";
}));

element("shuffle-btn").addEventListener("click", () => perform(() => {
  const seats = getSeats(state.room);
  const fixedAssignments = Object.fromEntries(state.fixedSeats.map(id => [id, state.assignments[id]]));
  state.assignments = generateSeating(state.students, seats, {
    wishPairs: state.wishPairs, vetoPairs: state.vetoPairs, fixedAssignments
  });
  selection.studentId = state.assignments[selection.seatId] ?? "";
  const { wishes } = getSeatingConflicts(state.assignments, seats, state.wishPairs, state.vetoPairs);
  return wishes.length ? `Neue Verteilung erstellt. Offene Wunschpaare: ${wishes.length}.` : "Neue Verteilung erstellt.";
}));

onSubmit("pair-form", () => perform(() => {
  const first = element("pair-first").value;
  const second = element("pair-second").value;
  if (!first || !second || first === second) throw new Error("Bitte zwei verschiedene Personen auswählen.");
  const exists = [...state.wishPairs, ...state.vetoPairs].some(pair => pair.includes(first) && pair.includes(second));
  if (exists) throw new Error("Für dieses Paar ist bereits eine Regel vorhanden.");
  const type = element("pair-type").value;
  state[type].push([first, second]);
  element("pair-first").value = element("pair-second").value = "";
  return `${pairLabels[type]} hinzugefügt.`;
}));

element("pair-list").addEventListener("click", event => {
  const { pairType, pairIndex } = event.target.dataset;
  if (!pairType) return;
  perform(() => {
    state[pairType].splice(Number(pairIndex), 1);
    return `${pairLabels[pairType]} entfernt.`;
  });
});

// Gespeicherte Räume und Klassenlisten können unabhängig voneinander geladen werden.
function replaceClass(data) {
  Object.assign(state, data);
  resetAssignments();
  element("class-name").value = state.className;
}

function connectLibrary(type, entries, current, name, replace, label) {
  const select = element(`saved-${type}`);
  select.addEventListener("change", updateLoadButtons);
  element(`save-${type}`).addEventListener("click", () => {
    const data = structuredClone(current());
    const key = name(data);
    perform(() => {
      const index = entries.findIndex(item => name(item) === key);
      if (index === -1) entries.push(data);
      else entries[index] = data;
      return `${label} gespeichert.`;
    });
    select.value = key;
    updateLoadButtons();
  });
  element(`load-${type}`).addEventListener("click", () => perform(() => {
    const data = entries.find(item => name(item) === select.value);
    replace(structuredClone(data));
    return `${label} geladen.`;
  }));
  element(`export-${type}`).addEventListener("click", () => exportData(current(), type));
  onFile(`import-${type}`, async file => {
    const data = await importData(file, type);
    perform(() => {
      replace(data);
      return `${label} importiert.`;
    });
  });
}

element("new-class").addEventListener("click", () => {
  if (state.students.length && !window.confirm("Die neue Klasse ersetzt die aktuelle Liste und ihre Sitzzuordnungen. Fortfahren?")) return;
  perform(() => {
    replaceClass({ className: "Neue Klasse", students: [], wishPairs: [], vetoPairs: [] });
    return "Neue Klassenliste angelegt.";
  });
});

element("print-btn").addEventListener("click", () => window.print());

// Beim ersten Besuch sind Beispieldaten verfügbar.
let initialStatus = "Beispielprojekt geladen.";
let loadError = false;
try {
  const stored = loadWorkspace();
  if (stored) {
    Object.assign(state, stored.project);
    library.rooms = stored.rooms;
    library.classes = stored.classes;
    initialStatus = "Gespeicherter Sitzplan geladen.";
  }
} catch {
  initialStatus = "Gespeicherte Daten konnten nicht geladen werden. Das Beispielprojekt ist geöffnet.";
  loadError = true;
}

for (const [rotation, label] of Object.entries(DIRECTIONS)) {
  element("table-direction").add(new Option(label, rotation));
}
connectLibrary("room", library.rooms, () => state.room, room => room.name, replaceRoom, "Raum");
connectLibrary("class", library.classes, () => classData(state), data => data.className, replaceClass, "Klassenliste");
element("class-name").value = state.className;
syncRoomForm();
syncTableForm();
render();
showStatus(initialStatus, loadError);
