// Einstiegspunkt: verbindet die Fachmodule mit Formularen und Raumansicht.
import { state } from "../data/empty-project.js";
import { renderStudents, addStudent, removeStudent, setStudentGrade, STUDENT_GRADES, importStudents, getCoursePairs } from "./students.js";
import { parseXlsx } from "./excel-import.js";
import {
  addRoomObject, addTables, aulaObjectImage, createLayout, defaultBoard, DEFAULT_TABLE, DIRECTIONS, fitRoomObject,
  getRoomObjectPlacementError, getRoomObjects, getSeats, getSeatsWithNeighbors, getTablePlacementError, MIN_WIDTH_PER_SEAT,
  resizeRoom, ROOM_OBJECT_TYPES, rotateTableAndFit, updateTable
} from "./rooms.js";
import { connectRoomEditor, createRoomTemplatePreview, renderRoom } from "./editor.js";
import { clearSeat, generateSeating, getCourseConflicts, getSeatingConflicts, placeStudent, setSeatFixed } from "./seating.js";
import { classData, exportData, importData, loadWorkspace, saveWorkspace } from "./storage.js";

const element = id => document.getElementById(id);
const library = { rooms: [], classes: [] };
const selection = { seatId: "", tableIds: [], studentId: "", objectId: "" };
const pairLabels = { wishPairs: "Wunschpaar", vetoPairs: "Vetopaar" };
const studentList = element("student-list");
const studentOptions = element("student-options");
const seatStudent = element("seat-student");
const pairStudents = [element("pair-first"), element("pair-second")];
const tableForm = element("table-form");
const newTableForm = element("new-table-form");
const roomObjectDirection = element("room-object-direction");
const newBoardDirection = element("new-board-direction");
const addObjectButton = element("add-object");
const roomLayoutForm = element("layout-form");
const loadRoomForm = element("load-room-form");
const loadClassForm = element("load-class-form");
const alertDialog = element("alert-dialog");
let alertQueue = Promise.resolve();
let activeSuccessToast;
let successToastTimer;
let savedTableFields;
let objectToPlace;
let loadingRoom = false;
let loadingClass = false;
const undoStack = [];

function saveHistory() {
  undoStack.push(structuredClone(state));
}

function undo() {
  if (undoStack.length === 0) return;

  const previousState = undoStack.pop();

  if (state.className !== previousState.className) element("class-name").value = previousState.className;
  Object.assign(state, previousState);

  objectToPlace = undefined;
  if (!selectedRoomObject()) selection.objectId = "";
  const tableIds = new Set(state.room.tables.map(table => table.id));
  selection.tableIds = selection.tableIds.filter(id => tableIds.has(id));
  setSeatSelection(getSeats(state.room).some(seat => seat.id === selection.seatId) ? selection.seatId : "");
  syncTableForm();
  syncRoomObjectForm();
  render();
  persistWorkspace();
}

function showStatus(message, isError, feedback) {
  feedback.textContent = message;
  feedback.classList.toggle("error", isError);
}

function showAlert(message, { title = "Hinweis", confirmLabel } = {}) {
  alertQueue = alertQueue.then(() => new Promise(resolve => {
    element("alert-title").textContent = title;
    element("alert-message").textContent = message;
    element("alert-cancel").hidden = !confirmLabel;
    element("alert-accept").textContent = confirmLabel ?? "OK";
    alertDialog.returnValue = "";
    alertDialog.addEventListener("close", () => resolve(alertDialog.returnValue === "accept"), { once: true });
    alertDialog.showModal();
  }));
  return alertQueue;
}

function showError(message, feedback) {
  if (feedback) showStatus("", false, feedback);
  return showAlert(message, { title: "Fehler" });
}

function requestConfirmation(message, confirmLabel = "Bestätigen") {
  return showAlert(message, { title: "Bitte bestätigen", confirmLabel });
}

function showSuccess(message) {
  const toast = document.querySelector(".tabbed-dialog[open] > .success-toast") ?? element("success-toast");
  clearTimeout(successToastTimer);
  if (activeSuccessToast && activeSuccessToast !== toast) activeSuccessToast.textContent = "";
  activeSuccessToast = toast;
  toast.textContent = message;
  successToastTimer = setTimeout(() => { toast.textContent = ""; }, 5000);
}

function showMoveError(error) {
  const feedback = element("move-feedback");
  if (feedback.textContent !== error) showStatus(error, Boolean(error), feedback);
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
  const list = element("pair-list");
  list.replaceChildren();
  element("pair-submit").disabled = state.students.length < 2;

  for (const [type, label] of Object.entries(pairLabels)) {
    const isVeto = type === "vetoPairs";
    const conflictingPairs = isVeto ? conflicts.vetoes : conflicts.wishes;

    for (const pair of state[type]) {
      const [first, second] = pair.map(id => names.get(id));
      const index = list.children.length;
      const row = document.createElement("li");
      const sentence = document.createElement("span");
      const relation = isVeto ? "soll nicht" : "würde gerne";
      const firstName = document.createElement("strong");
      firstName.textContent = first;
      const secondName = document.createElement("strong");
      secondName.textContent = second;
      sentence.append(firstName, ` ${relation} neben `, secondName, " sitzen.");
      if (conflictingPairs.includes(pair)) {
        const status = document.createElement("small");
        status.textContent = isVeto ? " · Veto verletzt" : " · Wunsch offen";
        sentence.append(status);
      }

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "row-remove";
      remove.textContent = "×";
      remove.setAttribute("aria-label", `${label} ${first} / ${second} löschen`);
      remove.addEventListener("click", () => {
        const scrollTop = list.scrollTop;
        perform(() => {
          state[type] = state[type].filter(entry => entry !== pair);
        }, element("pair-feedback"));
        list.scrollTop = scrollTop;
        const nextRow = list.children[Math.min(index, list.children.length - 1)];
        (nextRow?.querySelector("button") ?? pairStudents[0]).focus();
      });
      row.append(sentence, remove);
      list.append(row);
    }
  }
  element("pair-list-section").hidden = list.childElementCount === 0;
}

function render() {
  showMoveError("");
  const seats = getSeatsWithNeighbors(state.room);
  const names = renderStudentOptions();
  const seatOptions = state.room.tables.flatMap((table, index) => table.seats.map((seat, seatIndex) => [
    seat.id, `Tisch ${index + 1} · Platz ${seatIndex + 1}${state.fixedSeats.includes(seat.id) ? " (fixiert)" : ""}`
  ]));
  const assigned = Object.keys(state.assignments).length;
  const studentCount = state.students.length;
  element("project-title").textContent = `${state.className} • ${studentCount} Schüler`;
  element("project-info").textContent =
    `${state.room.name} • ${assigned}/${studentCount} Schüler platziert`;

  renderStudents(studentList, state.students);
  element("clear-class").hidden = studentCount === 0;
  updateLayoutAction();
  renderRoom(element("room-svg"), state.room, state.students, state.assignments, { ...selection, fixedSeats: state.fixedSeats });

  element("table-panel").hidden = Boolean(selection.seatId || selection.objectId || objectToPlace);
  element("room-object-panel").hidden = !selection.objectId || Boolean(objectToPlace);
  element("object-placement").hidden = !objectToPlace;
  const tableTitle = element("table-title");
  const selectedTableCount = selection.tableIds.length;
  tableTitle.hidden = selectedTableCount === 0;
  tableTitle.textContent = selectedTableCount > 1 ? `${selectedTableCount} Tische ausgewählt` : "Tisch bearbeiten";
  element("seat-panel").hidden = !selection.seatId;
  setOptions("seat-select", seatOptions, "Platz auswählen", selection.seatId);
  const occupant = state.assignments[selection.seatId];
  element("place-btn").disabled = !selection.seatId || !selection.studentId;
  element("clear-seat").disabled = !occupant;
  element("fix-seat").disabled = !occupant;
  element("fix-seat").checked = state.fixedSeats.includes(selection.seatId);

  const coursePairs = state.separateCourses ? getCoursePairs(state.students) : [];
  const courseConflicts = getCourseConflicts(state.assignments, seats, coursePairs);
  element("separate-courses").checked = state.separateCourses;
  element("prefer-mixed-neighbors").checked = state.preferMixedNeighbors;
  element("course-warning").textContent = courseConflicts.length
    ? `Nachbarpaare aus demselben Kurs: ${courseConflicts.length}`
    : "";
  element("course-warning").hidden = courseConflicts.length === 0;
  const conflicts = getSeatingConflicts(state.assignments, seats, state.wishPairs, state.vetoPairs);
  element("pair-warning").textContent = conflicts.vetoes.length
    ? `Vetoverstöße im aktuellen Plan: ${conflicts.vetoes.length}`
    : "";
  element("pair-warning").hidden = conflicts.vetoes.length === 0;
  renderPairs(names, conflicts);

  setOptions("saved-room", library.rooms.map(room => [room.name, room.name]),
    library.rooms.length ? "Raum auswählen" : "Keine gespeicherten Räume");
  setOptions("saved-class", library.classes.map(item => [item.className, item.className]),
    library.classes.length ? "Klasse auswählen" : "Keine gespeicherten Klassen");
  updateLoadButtons();
}

function updateLoadButtons() {
  const fromFile = loadRoomForm.elements.source.value === "file";
  element("load-room-browser-field").hidden = fromFile;
  element("load-room-file-field").hidden = !fromFile;
  element("load-room").disabled = loadingRoom
    || (fromFile ? !element("import-room").files.length : !element("saved-room").value);
  updateClassStorageForm();
}

function updateClassStorageForm() {
  const fromFile = loadClassForm.elements.source.value === "file";
  element("load-class-browser-field").hidden = fromFile;
  element("load-class-file-field").hidden = !fromFile;
  element("load-class").disabled = loadingClass
    || (fromFile ? !element("import-class").files.length : !element("saved-class").value);
  element("new-class").disabled = loadingClass;
  element("save-class").disabled = loadingClass;
  element("export-class").disabled = loadingClass;
}

function persistWorkspace() {
  try {
    saveWorkspace(state, library);
    return true;
  } catch {
    showError("Der Browser konnte die Änderungen nicht dauerhaft speichern.");
    return false;
  }
}

function perform(action, feedback, warning) {
  try {
    saveHistory();
    const message = action();
    render();
    if (feedback) showStatus("", false, feedback);
    if (!persistWorkspace()) return;
    if (message) showSuccess(message);
    if (warning) showAlert(warning);
  } catch (error) {
    showError(error.message, feedback);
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

function selectedTableId() {
  return selection.tableIds.length === 1 ? selection.tableIds[0] : "";
}

function selectedRoomObject() {
  return getRoomObjects(state.room).find(object => object.id === selection.objectId);
}

function syncRoomObjectForm() {
  const object = selectedRoomObject();
  if (!object) return;
  const { label } = ROOM_OBJECT_TYPES[object.type];
  element("room-object-title").textContent = `${label} bearbeiten`;
  element("room-object-width").value = object.width;
  element("room-object-height").value = object.height;
  roomObjectDirection.value = object.rotation ?? 0;
  element("update-room-object").textContent = `${label} ändern`;
  element("remove-room-object").textContent = `${label} entfernen`;
  showStatus("", false, element("room-object-feedback"));
}

function syncTableForm() {
  const id = selectedTableId();
  const table = state.room.tables.find(item => item.id === id);
  const fields = element("table-fields");
  fields.hidden = !table;
  fields.disabled = !table;
  if (table) {
    setTableDimensions(tableForm, { ...table, seatCount: table.seats.length });
  }
  savedTableFields = tableFieldValues();
  showStatus("", false, element("table-feedback"));
  updateTablePlacementFeedback();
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

function readUpdatedTable(table) {
  const dimensions = readTableDimensions(tableForm);
  const rotationOnly = dimensions.rotation !== table.rotation && dimensions.width === table.width
    && dimensions.height === table.height && dimensions.seatCount === table.seats.length;
  if (rotationOnly) return rotateTableAndFit(state.room, table, dimensions.rotation - table.rotation);
  return updateTable(state.room, table, { ...dimensions, x: table.x, y: table.y });
}

function updateTablePlacementFeedback() {
  const table = state.room.tables.find(item => item.id === selectedTableId());
  let error = "";
  if (table && tableForm.matches(":valid")) {
    try {
      readUpdatedTable(table);
    } catch (placementError) {
      error = placementError.message;
    }
  }
  element("update-table").disabled = Boolean(error);
  const feedback = element("table-placement-feedback");
  feedback.hidden = !error;
  if (feedback.textContent !== error) showStatus(error, Boolean(error), feedback);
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

function confirmDiscardEditorDraft() {
  const object = selectedRoomObject();
  if (object && (element("room-object-width").valueAsNumber !== object.width
      || element("room-object-height").valueAsNumber !== object.height
      || Number(roomObjectDirection.value) !== (object.rotation ?? 0))) {
    return requestConfirmation(`Ungespeicherte Änderungen an „${ROOM_OBJECT_TYPES[object.type].label}“ verwerfen?`, "Verwerfen");
  }
  return tableFieldValues() === savedTableFields
    || requestConfirmation('Ungespeicherte Tischänderungen verwerfen? Mit „Tisch ändern“ kannst du sie übernehmen.', "Verwerfen");
}

function readName(id) {
  const name = element(id).value.trim();
  if (!name) throw new Error("Bitte einen Namen eingeben.");
  return name;
}

document.addEventListener("invalid", event => {
  const field = event.target;
  const form = field.form;
  if (!form) return;
  event.preventDefault();
  const firstInvalid = Array.from(form.elements).find(control => control.willValidate && !control.validity.valid);
  if (field === firstInvalid) {
    showError(field.validationMessage, form.querySelector(".form-feedback")).then(() => field.focus());
  }
}, true);

function onSubmit(id, action, prepare) {
  const form = element(id);
  const feedback = form.querySelector(".form-feedback");
  if (feedback) {
    form.addEventListener("input", () => showStatus("", false, feedback));
  }
  form.addEventListener("submit", async event => {
    event.preventDefault();
    try {
      const prepared = prepare ? await prepare() : undefined;
      if (!prepare || prepared) perform(() => action(prepared), feedback);
    } catch (error) {
      showError(error.message, feedback);
    }
  });
}

// Schülerliste und Excel-Import
const studentName = element("student-name");

element("rename-class").addEventListener("click", event => {
  const form = element("class-form");
  form.hidden = !form.hidden;
  event.currentTarget.setAttribute("aria-expanded", !form.hidden);
  if (!form.hidden) {
    const name = element("class-name");
    name.value = state.className;
    showStatus("", false, form.querySelector(".form-feedback"));
    name.focus();
  }
});

onSubmit("class-form", () => {
  state.className = readName("class-name");
  element("class-name").value = state.className;
  return "Klassenname geändert.";
});

onSubmit("add-student-form", () => {
  addStudent(state, readName("student-name"));
  studentName.value = "";
  studentName.focus();
});

element("clear-class").addEventListener("click", async () => {
  if (!await requestConfirmation("Alle Schüler, Paarregeln und Sitzzuordnungen dieser Klasse löschen?", "Löschen")) return;
  perform(() => {
    Object.assign(state, { students: [], wishPairs: [], vetoPairs: [], separateCourses: false, preferMixedNeighbors: false });
    resetAssignments();
  }, element("class-feedback"));
  studentName.focus();
});

studentList.addEventListener("change", event => {
  const slider = event.target.closest('input[type="range"][data-grade-field]');
  if (!slider) return;
  const { studentId, gradeField } = slider.dataset;
  const grade = STUDENT_GRADES[slider.valueAsNumber];
  const fieldId = slider.id;
  const scrollTop = studentList.scrollTop;
  perform(() => {
    setStudentGrade(state, studentId, gradeField, grade);
    if (grade !== undefined) return "Einschätzung gespeichert.";
  }, element("class-feedback"));
  studentList.scrollTop = scrollTop;
  element(fieldId)?.focus({ preventScroll: true });
});

studentList.addEventListener("click", event => {
  const id = event.target.closest("button[data-student-id]")?.dataset.studentId;
  const index = state.students.findIndex(student => student.id === id);
  if (index === -1) return;

  const scrollTop = studentList.scrollTop;
  perform(() => {
    removeStudent(state, id);
    if (selection.studentId === id) selection.studentId = "";
  }, element("class-feedback"));
  studentList.scrollTop = scrollTop;
  const nextRow = studentList.children[Math.min(index, studentList.children.length - 1)];
  (nextRow?.querySelector("button") ?? studentName).focus({ preventScroll: true });
});

async function applySelectedFile(input, action, feedback) {
  const file = input.files[0];
  if (!file || input.disabled) return;
  input.disabled = true;
  showStatus("Datei wird gelesen …", false, feedback);
  try {
    await action(file);
  } catch (error) {
    showError(error.message, feedback);
  } finally {
    input.disabled = false;
    input.value = "";
  }
}

const excelInput = element("excelFile");
const excelFeedback = element("excel-feedback");

async function importExcelStudents(file) {
  if (!file.name.toLowerCase().endsWith(".xlsx")) throw new Error("Bitte eine Excel-Datei im Format .xlsx auswählen.");
  const currentStudents = state.students;
  const people = await parseXlsx(await file.arrayBuffer());
  if (people.length === 0) throw new Error("Keine Namen gefunden. Bitte die Spaltenüberschriften prüfen.");
  if (currentStudents !== state.students) throw new Error("Die Klassenliste wurde während des Imports geändert.");
  perform(() => {
    state.students = importStudents(state.students, people);
    return `Excel-Import abgeschlossen. Namenszeilen verarbeitet: ${people.length}.`;
  }, excelFeedback);
}

excelInput.addEventListener("change", () => showStatus("", false, excelFeedback));
element("excel-student-form").addEventListener("submit", async event => {
  event.preventDefault();
  const button = element("excel-student-submit");
  if (button.disabled) return;
  button.disabled = true;
  try {
    await applySelectedFile(excelInput, importExcelStudents, excelFeedback);
  } finally {
    button.disabled = false;
  }
});

// Raum bearbeiten und Vorlagen anwenden
function setSeatSelection(id = "") {
  if (selection.seatId !== id) showStatus("", false, element("seat-feedback"));
  selection.seatId = id;
  selection.studentId = state.assignments[id] ?? "";
}

async function selectTables(ids, seatId = "") {
  if (selection.objectId || ids.length !== selection.tableIds.length || ids.some(id => !selection.tableIds.includes(id))) {
    if (!await confirmDiscardEditorDraft()) return false;
    selection.objectId = "";
    selection.tableIds = ids;
    syncTableForm();
  }
  setSeatSelection(seatId);
  return true;
}

function setRoomObjectSelection(id) {
  selection.objectId = id;
  selection.tableIds = [];
  setSeatSelection();
  syncTableForm();
  syncRoomObjectForm();
}

function cancelObjectPlacement() {
  if (!objectToPlace) return;
  objectToPlace = undefined;
  render();
}

async function beginRoomObjectPlacement(object, feedback) {
  let fitted;
  try {
    fitted = fitRoomObject(state.room, { ...object, id: "" });
  } catch (error) {
    showError(error.message, feedback);
    return;
  }
  if (!await selectTables([])) return;
  showStatus("", false, feedback);
  element("new-object-dialog").close();
  objectToPlace = fitted;
  const { label } = ROOM_OBJECT_TYPES[fitted.type];
  element("object-placement-hint").textContent = `Wähle im Raumplan die Position für „${label}“.`;
  render();
  element("cancel-object-placement").focus();
}

element("add-board").addEventListener("click", () => {
  const board = { ...defaultBoard(state.room.widthCm), rotation: Number(newBoardDirection.value) };
  beginRoomObjectPlacement(board, element("new-board-feedback"));
});

function connectAulaObjectOptions() {
  const options = element("aula-object-options");
  const feedback = element("new-aula-object-feedback");
  const meters = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  for (const [type, { label, width, height }] of Object.entries(ROOM_OBJECT_TYPES)) {
    if (type === "board") continue;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary preview-option";

    const icon = new Image(48, 36);
    icon.src = aulaObjectImage(type);
    icon.alt = "";
    const name = document.createElement("span");
    name.textContent = label;
    const size = document.createElement("span");
    size.className = "preview-option-detail";
    size.textContent = `${meters.format(width / 100)}m × ${meters.format(height / 100)}m`;

    button.append(icon, name, size);
    button.addEventListener("click", () => beginRoomObjectPlacement({ type, width, height, x: 0, y: 0 }, feedback));
    options.append(button);
  }
}

element("cancel-object-placement").addEventListener("click", () => {
  cancelObjectPlacement();
  addObjectButton.focus();
});

function fitRoomObjectUpdate(object, changes) {
  const updated = fitRoomObject(state.room, { ...object, ...changes });
  const error = getRoomObjectPlacementError(state.room, updated);
  if (error) throw new Error(error);
  return updated;
}

function replaceRoomObject(object) {
  state.room.objects = getRoomObjects(state.room).map(item => item.id === object.id ? object : item);
}

onSubmit("room-object-form", () => {
  const object = selectedRoomObject();
  if (!object) throw new Error("Bitte ein Raumobjekt auswählen.");
  const updated = fitRoomObjectUpdate(object, {
    width: element("room-object-width").valueAsNumber,
    height: element("room-object-height").valueAsNumber,
    rotation: Number(roomObjectDirection.value)
  });
  replaceRoomObject(updated);
  syncRoomObjectForm();
  return `${ROOM_OBJECT_TYPES[object.type].label} geändert.`;
});

async function removeSelectedRoomObject() {
  const object = selectedRoomObject();
  if (!object || !await confirmDiscardEditorDraft()) return;
  perform(() => {
    state.room.objects = getRoomObjects(state.room).filter(item => item.id !== object.id);
    selection.objectId = "";
  }, element("room-object-feedback"));
  addObjectButton.focus();
}

element("remove-room-object").addEventListener("click", removeSelectedRoomObject);

async function selectSeat(id) {
  const seat = getSeats(state.room).find(item => item.id === id);
  const tableId = seat?.tableId ?? selectedTableId();
  if (!await selectTables(tableId ? [tableId] : [], seat?.id)) {
    element("seat-select").value = selection.seatId;
    return;
  }
  render();
  if (!seat) element("table-title").focus();
}

connectRoomEditor(element("room-svg"), {
  getRoom: () => state.room,
  getObjectToPlace: () => objectToPlace,
  placeRoomObject(object) {
    const warning = getRoomObjectPlacementError(state.room, object);
    perform(() => {
      const added = addRoomObject(state.room, object);
      objectToPlace = undefined;
      setRoomObjectSelection(added.id);
    }, element("room-object-feedback"), warning);
  },
  async selectRoomObject(id) {
    if (selection.objectId === id || !await confirmDiscardEditorDraft()) return;
    setRoomObjectSelection(id);
    render();
  },
  async moveRoomObject(object, warning) {
    if (!await confirmDiscardEditorDraft()) {
      render();
      return;
    }
    perform(() => {
      replaceRoomObject(object);
      setRoomObjectSelection(object.id);
      return `${ROOM_OBJECT_TYPES[object.type].label} verschoben.`;
    }, element("room-object-feedback"), warning);
  },
  async selectTable(id, extend) {
    const ids = new Set(id && extend ? selection.tableIds : []);
    if (ids.has(id)) ids.delete(id);
    else if (id) ids.add(id);
    if (await selectTables([...ids])) render();
  },
  async selectTableArea(ids, extend) {
    const next = extend ? [...new Set([...selection.tableIds, ...ids])] : ids;
    if (await selectTables(next)) render();
  },
  selectSeat,
  rotateSelection,
  showMoveError,
  async moveTables(positions, warning) {
    const byId = new Map(positions.map(({ id, x, y }) => [id, { x, y }]));
    if (!await confirmDiscardEditorDraft()) {
      render();
      return;
    }
    perform(() => {
      for (const table of state.room.tables) {
        const position = byId.get(table.id);
        if (position) Object.assign(table, position);
      }
      selection.tableIds = [...byId.keys()];
      selection.objectId = "";
      setSeatSelection();
      syncTableForm();
    }, element("table-feedback"), warning);
  }
});

function applyRoomDetails(room) {
  state.room = room;
  syncRoomForm();
  syncTableForm();
  syncRoomObjectForm();
}

onSubmit("room-form", room => {
  applyRoomDetails(room);
  return "Raum geändert.";
}, async () => {
  const room = resizeRoom(state.room, readName("room-name"),
    element("room-width").valueAsNumber, element("room-height").valueAsNumber);
  if (await confirmDiscardEditorDraft()) return room;
});

function resetAssignments() {
  state.assignments = {};
  state.fixedSeats = [];
  setSeatSelection();
}

async function confirmRoomReplacement({ keepRoomFields = false } = {}) {
  if (!keepRoomFields && roomFormHasChanges() &&
      !await requestConfirmation("Ungespeicherte Raumänderungen verwerfen?", "Verwerfen")) return false;
  return confirmDiscardEditorDraft();
}

function replaceRoom(room, { keepRoomFields = false } = {}) {
  state.room = room;
  resetAssignments();
  selection.tableIds = [];
  selection.objectId = "";
  objectToPlace = undefined;
  if (!keepRoomFields) syncRoomForm();
  syncTableForm();
}

function addRoomTemplateOption(options, field, value, title, room, detail) {
  const choice = document.createElement("label");
  choice.className = "preview-choice";
  const radio = document.createElement("input");
  radio.type = "radio";
  radio.className = "visually-hidden";
  radio.name = field;
  radio.value = value;
  radio.defaultChecked = value === "";

  const card = document.createElement("span");
  card.className = "preview-option";
  const preview = createRoomTemplatePreview(room);
  const caption = document.createElement("span");
  caption.textContent = title;
  card.append(preview, caption);
  if (detail) {
    const description = document.createElement("span");
    description.className = "preview-option-detail";
    description.textContent = detail;
    card.append(description);
  }
  choice.append(radio, card);
  options.append(choice);
  return preview;
}

function connectRoomTemplateOptions() {
  const sizes = element("room-size-options");
  const layouts = element("room-layout-options");
  const currentRoom = { ...state.room, objects: [] };
  const sizePreview = addRoomTemplateOption(sizes, "roomSize", "", "Maße beibehalten", { ...currentRoom, tables: [] });
  const layoutPreview = addRoomTemplateOption(layouts, "layout", "", "Anordnung beibehalten", currentRoom);

  const meters = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 });
  for (const [title, widthCm, heightCm] of [
    ["B-Trakt", 675, 840],
    ["H-Trakt", 700, 800],
    ["H 0.05 / H 006", 800, 650],
    ["H 0.05 + H 0.06", 1600, 650],
    ["Kunst", 670, 950],
    ["D-Trakt", 950, 800],
    ["E-Trakt", 600, 900]
  ]) {
    const detail = `${meters.format(widthCm / 100)}m × ${meters.format(heightCm / 100)}m`;
    addRoomTemplateOption(sizes, "roomSize", `${widthCm}x${heightCm}`, title,
      { widthCm, heightCm, tables: [], objects: [] }, detail);
  }

  const referenceRoom = { widthCm: 900, heightCm: 800, tables: [], objects: [] };
  for (const [value, title] of [
    ["rows", "Reihen"],
    ["groups", "Gruppen"],
    ["exam", "Klausur"],
    ["e", "E-Form"],
    ["empty", "Leerer Raum"]
  ]) {
    const room = createLayout(referenceRoom, value);
    const count = getSeats(room).length;
    addRoomTemplateOption(layouts, "layout", value, title, room, count ? `${count} Plätze` : undefined);
  }

  return { sizePreview, layoutPreview };
}

function refreshCurrentTemplatePreviews() {
  const room = { ...state.room, objects: [] };
  renderRoom(roomTemplatePreviews.sizePreview, { ...room, tables: [] }, []);
  renderRoom(roomTemplatePreviews.layoutPreview, room, []);
}

function updateLayoutAction() {
  const layout = roomLayoutForm.elements.layout.value;
  const hasSize = Boolean(roomLayoutForm.elements.roomSize.value);
  const clearRoom = layout === "empty";
  const button = element("apply-layout");
  if (hasSize && !layout) button.textContent = "Raummaße übernehmen";
  else if (!hasSize && clearRoom) button.textContent = "Raum leeren";
  else if (!hasSize && layout) button.textContent = "Anordnung übernehmen";
  else button.textContent = "Vorlagen übernehmen";
  button.disabled = !hasSize && (!layout || (clearRoom && state.room.tables.length === 0));
  if (element("room-dialog").open) refreshCurrentTemplatePreviews();
}

roomLayoutForm.addEventListener("change", updateLayoutAction);

onSubmit("layout-form", ({ room, size, layout }) => {
  if (!layout) {
    applyRoomDetails(room);
    return "Raummaße übernommen.";
  }
  replaceRoom(room, { keepRoomFields: !size });
  if (layout === "empty") return size ? "Raummaße übernommen." : undefined;
  const message = size ? "Raummaße und Anordnung übernommen." : "Vorlage angewendet.";
  return `${message} ${getSeats(room).length} Plätze vorhanden.`;
}, async () => {
  const size = roomLayoutForm.elements.roomSize.value;
  const layout = roomLayoutForm.elements.layout.value;
  const clearRoom = layout === "empty";
  if (!size && !layout) throw new Error("Bitte eine Vorlage auswählen.");
  if ((size || !clearRoom) && roomFormHasChanges()) {
    throw new Error('Bitte zuerst die Änderungen im Tab „Raumdaten“ übernehmen.');
  }
  const [widthCm, heightCm] = size ? size.split("x").map(Number) : [state.room.widthCm, state.room.heightCm];
  if (!layout) {
    const room = resizeRoom(state.room, state.room.name, widthCm, heightCm);
    if (await confirmDiscardEditorDraft()) return { room, size, layout };
    return;
  }

  const room = createLayout({ ...state.room, widthCm, heightCm }, layout);
  const confirmation = clearRoom
    ? "Alle Tische und Sitzzuordnungen aus dem Raum entfernen?"
    : "Die Vorlage ersetzt alle aktuellen Tische und Sitzzuordnungen. Anwenden?";
  if (state.room.tables.length && !await requestConfirmation(confirmation, clearRoom ? "Raum leeren" : "Anwenden")) return;
  if (await confirmRoomReplacement({ keepRoomFields: !size })) return { room, size, layout };
});

function removeSeats(seats) {
  for (const seat of seats) {
    clearSeat(state, seat.id);
    if (selection.seatId === seat.id) setSeatSelection();
  }
}

onSubmit("new-table-form", room => {
  state.room = room;
  selection.tableIds = [room.tables.at(-1).id];
  selection.objectId = "";
  setSeatSelection();
  syncTableForm();
}, async () => {
  const count = element("table-quantity").valueAsNumber;
  const room = addTables(state.room, readTableDimensions(newTableForm), count);
  if (await confirmDiscardEditorDraft()) return room;
});

onSubmit("table-form", () => {
  const id = selectedTableId();
  const index = state.room.tables.findIndex(table => table.id === id);
  if (index === -1) throw new Error("Bitte einen Tisch auswählen.");
  const table = state.room.tables[index];
  const { x, y } = table;
  const updated = readUpdatedTable(table);
  removeSeats(table.seats.slice(updated.seats.length));
  state.room.tables[index] = updated;
  syncTableForm();
  return updated.x !== x || updated.y !== y
    ? "Tisch geändert. Die Position wurde an die Raumgrenzen angepasst."
    : "Tisch geändert.";
});

async function rotateSelectedTable(degrees) {
  const index = state.room.tables.findIndex(table => table.id === selectedTableId());
  if (index === -1) return;
  const feedback = element(selection.seatId ? "seat-feedback" : "table-feedback");
  showMoveError("");

  let rotated;
  try {
    rotated = rotateTableAndFit(state.room, state.room.tables[index], degrees);
  } catch (error) {
    showError(error.message, feedback);
    return;
  }
  if (!await confirmDiscardEditorDraft()) return;
  const warning = getTablePlacementError(state.room, [rotated]);
  perform(() => {
    state.room.tables[index] = rotated;
    syncTableForm();
    return "Tisch gedreht.";
  }, feedback, warning);
}

async function rotateSelection(degrees) {
  const object = selectedRoomObject();
  if (!object) {
    return rotateSelectedTable(degrees);
  }
  const feedback = element("room-object-feedback");
  showMoveError("");
  const rotation = ((object.rotation ?? 0) + degrees + 360) % 360;
  let rotated;
  try {
    rotated = fitRoomObjectUpdate(object, { rotation });
  } catch (error) {
    showError(error.message, feedback);
    return;
  }
  if (!await confirmDiscardEditorDraft()) return;
  perform(() => {
    replaceRoomObject(rotated);
    syncRoomObjectForm();
    return `${ROOM_OBJECT_TYPES[object.type].label} gedreht.`;
  }, feedback);
}

document.addEventListener("keydown", event => {
  if (event.defaultPrevented || event.isComposing || event.target.closest?.("dialog")) return;
  if (event.key === "Escape" && objectToPlace) {
    element("cancel-object-placement").click();
    return;
  }
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target.closest?.("input, textarea, select, [contenteditable]")) return;

  if ((event.key === "Backspace" || event.key === "Delete") && !objectToPlace && !selection.seatId
      && (selection.objectId || selection.tableIds.length)) {
    event.preventDefault();
    if (selection.objectId) removeSelectedRoomObject();
    else removeSelectedTables();
    return;
  }

  if (event.key.toLowerCase() !== "r" || !(selectedTableId() || selection.objectId)) return;
  event.preventDefault();
  rotateSelection(event.shiftKey ? -90 : 90);
});

async function removeSelectedTables() {
  const ids = new Set(selection.tableIds);
  const tables = state.room.tables.filter(table => ids.has(table.id));
  if (!tables.length || !await confirmDiscardEditorDraft()) return;
  perform(() => {
    removeSeats(tables.flatMap(table => table.seats));
    state.room.tables = state.room.tables.filter(table => !ids.has(table.id));
    selection.tableIds = [];
    syncTableForm();
  }, element("table-feedback"));
}

element("remove-table").addEventListener("click", removeSelectedTables);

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
}, element("seat-feedback")));

element("fix-seat").addEventListener("change", event => perform(() => {
  setSeatFixed(state, selection.seatId, event.target.checked);
  return event.target.checked ? "Platz fixiert." : "Platz freigegeben.";
}, element("seat-feedback")));

element("shuffle-btn").addEventListener("click", () => {
  perform(() => {
    const seats = getSeatsWithNeighbors(state.room);
    const fixedAssignments = Object.fromEntries(state.fixedSeats.map(id => [id, state.assignments[id]]));
    const coursePairs = state.separateCourses ? getCoursePairs(state.students) : [];
    state.assignments = generateSeating(state.students, seats, {
      wishPairs: state.wishPairs, vetoPairs: state.vetoPairs, coursePairs, fixedAssignments,
      preferMixedNeighbors: state.preferMixedNeighbors
    });
    selection.studentId = state.assignments[selection.seatId] ?? "";
    const { wishes } = getSeatingConflicts(state.assignments, seats, state.wishPairs, state.vetoPairs);
    return wishes.length ? `Neue Verteilung erstellt. Offene Wunschpaare: ${wishes.length}.` : "Neue Verteilung erstellt.";
  });
});

onSubmit("pair-form", () => {
  const [first, second] = pairStudents.map(studentIdFor);
  if (!first || !second || first === second) throw new Error("Bitte zwei verschiedene Personen auswählen.");
  const exists = [...state.wishPairs, ...state.vetoPairs].some(pair => pair.includes(first) && pair.includes(second));
  if (exists) throw new Error("Für dieses Paar ist bereits eine Regel vorhanden.");
  const type = element("pair-form").elements.relation.value;
  state[type].push([first, second]);
  for (const input of pairStudents) input.value = "";
});

element("separate-courses").addEventListener("change", event => perform(() => {
  state.separateCourses = event.target.checked;
  return state.separateCourses ? "Kurstrennung aktiviert." : "Kurstrennung deaktiviert.";
}, element("course-feedback")));

element("prefer-mixed-neighbors").addEventListener("change", event => perform(() => {
  state.preferMixedNeighbors = event.target.checked;
  return state.preferMixedNeighbors ? "Gemischte Sitznachbarschaft aktiviert." : "Gemischte Sitznachbarschaft deaktiviert.";
}, element("mixed-neighbors-feedback")));

for (const button of document.querySelectorAll("[data-dialog]")) {
  button.addEventListener("click", () => {
    cancelObjectPlacement();
    const dialog = element(button.dataset.dialog);
    if (dialog.id === "room-dialog") refreshCurrentTemplatePreviews();
    dialog.showModal();
  });
}

for (const dialog of document.querySelectorAll("dialog")) {
  let pressedOnBackdrop = false;
  const toast = dialog.querySelector(".success-toast");
  if (toast) {
    dialog.addEventListener("close", () => { toast.textContent = ""; });
  }

  function isBackdrop(event) {
    if (event.target !== dialog) return false;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    return event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom;
  }

  dialog.addEventListener("pointerdown", event => {
    pressedOnBackdrop = event.isPrimary && event.button === 0 && isBackdrop(event);
  });
  dialog.addEventListener("pointercancel", () => { pressedOnBackdrop = false; });
  dialog.addEventListener("click", event => {
    const close = pressedOnBackdrop && isBackdrop(event);
    pressedOnBackdrop = false;
    if (close) dialog.close();
  });
}

function connectDialogTabs(tabList) {
  const tabs = Array.from(tabList.querySelectorAll('[role="tab"]'));

  function selectTab(activeTab) {
    for (const tab of tabs) {
      const active = tab === activeTab;
      tab.setAttribute("aria-selected", active);
      tab.tabIndex = active ? 0 : -1;
      const panel = element(tab.getAttribute("aria-controls"));
      panel.inert = !active;
      if (active) panel.querySelector(".dialog-panel-content").scrollTop = 0;
    }
    activeTab.focus();
  }

  for (const tab of tabs) {
    tab.addEventListener("click", () => selectTab(tab));
  }

  tabList.addEventListener("keydown", event => {
    const index = tabs.indexOf(event.target);
    if (index === -1) return;
    const last = tabs.length - 1;
    let next;
    switch (event.key) {
      case "ArrowLeft": next = index === 0 ? last : index - 1; break;
      case "ArrowRight": next = index === last ? 0 : index + 1; break;
      case "Home": next = 0; break;
      case "End": next = last; break;
      default: return;
    }
    event.preventDefault();
    selectTab(tabs[next]);
  });
}

for (const tabList of document.querySelectorAll(".dialog-tabs")) connectDialogTabs(tabList);

// Gespeicherte Räume und Klassenlisten können unabhängig voneinander geladen werden.
function replaceClass(data) {
  Object.assign(state, data);
  resetAssignments();
  for (const input of pairStudents) input.value = "";
  element("class-name").value = state.className;
}

function libraryActions(type, entries, current, name, replace, label, confirmReplace) {
  const select = element(`saved-${type}`);
  return {
    save(feedback) {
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
    },
    async load(feedback) {
      const data = entries.find(item => name(item) === select.value);
      if (confirmReplace && !await confirmReplace()) {
        showStatus("Laden abgebrochen.", false, feedback);
        return;
      }
      perform(() => {
        replace(structuredClone(data));
        return `${label} geladen.`;
      }, feedback);
    },
    download() {
      exportData(current(), type);
    },
    async upload(file, feedback) {
      const data = await importData(file, type);
      if (confirmReplace && !await confirmReplace()) {
        showStatus("Import abgebrochen.", false, feedback);
        return;
      }
      perform(() => {
        replace(data);
        return `${label} importiert.`;
      }, feedback);
    }
  };
}

function connectRoomLibrary(actions) {
  const loadFeedback = element("load-room-feedback");
  const source = element("room-load-source");
  const importRoom = element("import-room");
  loadRoomForm.addEventListener("change", () => {
    showStatus("", false, loadFeedback);
    updateLoadButtons();
  });
  loadRoomForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (element("load-room").disabled) return;
    if (loadRoomForm.elements.source.value === "browser") {
      await actions.load(loadFeedback);
      return;
    }

    loadingRoom = true;
    source.disabled = true;
    updateLoadButtons();
    try {
      await applySelectedFile(importRoom, file => actions.upload(file, loadFeedback), loadFeedback);
    } finally {
      loadingRoom = false;
      source.disabled = false;
      updateLoadButtons();
    }
  });

  const saveForm = element("save-room-form");
  const saveFeedback = element("save-room-feedback");
  const saveAsFile = () => saveForm.elements.destination.value === "file";
  saveForm.addEventListener("change", () => {
    element("save-room").textContent = saveAsFile() ? "Raum exportieren" : "Raum speichern";
    showStatus("", false, saveFeedback);
  });
  saveForm.addEventListener("submit", event => {
    event.preventDefault();
    if (saveAsFile()) actions.download();
    else actions.save(saveFeedback);
  });
}

function connectClassLibrary(actions) {
  const saveFeedback = element("save-class-feedback");
  const loadFeedback = element("load-class-feedback");
  const source = element("load-class-source");
  const importClass = element("import-class");
  element("new-class").addEventListener("click", async () => {
    if (state.students.length && !await requestConfirmation(
      "Die neue Klasse ersetzt die aktuelle Liste und ihre Sitzzuordnungen. Fortfahren?", "Neue Klasse anlegen"
    )) return;
    perform(() => {
      replaceClass({
        className: "Neue Klasse", students: [], wishPairs: [], vetoPairs: [],
        separateCourses: false, preferMixedNeighbors: false
      });
      return "Neue Klasse angelegt.";
    }, saveFeedback);
  });

  element("save-class").addEventListener("click", () => actions.save(saveFeedback));
  element("export-class").addEventListener("click", () => actions.download());

  loadClassForm.addEventListener("change", () => {
    showStatus("", false, loadFeedback);
    updateClassStorageForm();
  });
  loadClassForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (element("load-class").disabled) return;
    if (loadClassForm.elements.source.value === "browser") {
      await actions.load(loadFeedback);
      return;
    }

    loadingClass = true;
    source.disabled = true;
    updateClassStorageForm();
    try {
      await applySelectedFile(importClass, file => actions.upload(file, loadFeedback), loadFeedback);
    } finally {
      loadingClass = false;
      source.disabled = false;
      updateClassStorageForm();
    }
  });
}

element("export-form").addEventListener("submit", event => {
  event.preventDefault();
  element("export-dialog").close();
  window.print();
});
window.addEventListener("beforeprint", () => {
  const includeGrades = element("export-grades").checked;
  const printSelection = { ...selection, fixedSeats: state.fixedSeats };
  renderRoom(element("room-svg-print"), state.room, state.students, state.assignments,
    printSelection, { includeGrades });
  renderRoom(element("room-svg-flipped"), state.room, state.students, state.assignments,
    printSelection, { includeGrades, labelRotation: 180 });
});
try {
  const stored = loadWorkspace();
  if (stored) {
    Object.assign(state, stored.project);
    library.rooms = stored.rooms;
    library.classes = stored.classes;
  }
} catch {
  showError("Gespeicherte Daten konnten nicht geladen werden. Ein leerer Sitzplan ist geöffnet.");
}

for (const form of [tableForm, newTableForm]) {
  const { width, seatCount, rotation } = form.elements;
  for (const [value, label] of Object.entries(DIRECTIONS)) {
    rotation.add(new Option(label, value));
  }
  width.addEventListener("input", () => syncTableWidthLimit(form));
  seatCount.addEventListener("change", () => syncTableWidthLimit(form));
}
for (const [value, label] of Object.entries({ ...DIRECTIONS, 0: "Nach oben", 180: "Nach unten" })) {
  roomObjectDirection.add(new Option(label, value));
  newBoardDirection.add(new Option(label, value));
}
newBoardDirection.addEventListener("change", () => showStatus("", false, element("new-board-feedback")));
connectAulaObjectOptions();
const roomTemplatePreviews = connectRoomTemplateOptions();
tableForm.addEventListener("input", updateTablePlacementFeedback);
tableForm.addEventListener("change", updateTablePlacementFeedback);
setTableDimensions(newTableForm, DEFAULT_TABLE);
connectRoomLibrary(libraryActions("room", library.rooms, () => state.room, room => room.name, replaceRoom, "Raum",
  confirmRoomReplacement));
connectClassLibrary(libraryActions("class", library.classes, () => classData(state), data => data.className,
  replaceClass, "Klasse"));
element("class-name").value = state.className;
syncRoomForm();
syncTableForm();
render();
