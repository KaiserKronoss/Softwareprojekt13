// Einstiegspunkt: verbindet die Fachmodule mit Formularen und Raumansicht.
import { state } from "../data/empty-project.js";
import {
  addStudent, getCoursePairs, importStudents, removeStudent, renderStudents, setStudentDetails, setStudentGrade,
  STUDENT_GENDERS, STUDENT_GRADES
} from "./students.js";
import { parseXlsx } from "./excel-import.js";
import {
  addRoomObject, addTable, AULA_LAYOUTS, AULA_STAGE, checkTableSize, createLayout, defaultBoard, DEFAULT_LAYOUT_TABLE_COUNTS, DEFAULT_TABLE,
  fitRoomItem, getRoomItemPlacementError, getRoomObjects, getRoomPlacementConflicts, getSeats, getSeatsWithNeighbors,
  getTableSeatPositions, isAulaStage, isStandaloneSeat, MIN_WIDTH_PER_SEAT, resizeRoom, ROOM_OBJECT_TYPES,
  roomWithItemPositions, rotateTableAndFit, updateRoomItemDimensions, updateTable
} from "./rooms.js";
import {
  connectRoomEditor, createRoomObjectPreview, createRoomTemplatePreview, renderRoom, renderRoomObjectPreview, renderTablePreview
} from "./editor.js";
import { clearSeat, generateSeating, getCourseConflicts, getSeatingConflicts, placeStudent, setSeatFixed } from "./seating.js";
import { classData, exportData, importData, loadWorkspace, saveWorkspace } from "./storage.js";

const element = id => document.getElementById(id);
const themeModes = { auto: "Auto", light: "Hell", dark: "Dunkel" };
const themeStorageKey = "sitzplan-theme";
const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
let themeMode = "auto";
try {
  const savedTheme = localStorage.getItem(themeStorageKey);
  if (Object.hasOwn(themeModes, savedTheme)) themeMode = savedTheme;
} catch {
  // Das Farbschema lässt sich auch ohne Browserspeicher für diese Sitzung umstellen.
}

function updateTheme() {
  const dark = themeMode === "dark" || (themeMode === "auto" && systemTheme.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  element("theme-toggle").textContent = `Design: ${themeModes[themeMode]}`;
  const logo = dark ? "./assets/logodarkmode.png" : "./assets/logolightmode.png";
  element("sidebar-logo").src = logo;
  element("app-icon").href = logo;
}

element("theme-toggle").addEventListener("click", () => {
  const modes = Object.keys(themeModes);
  themeMode = modes[(modes.indexOf(themeMode) + 1) % modes.length];
  updateTheme();
  try {
    localStorage.setItem(themeStorageKey, themeMode);
  } catch {
    // Die Auswahl bleibt für diese Sitzung aktiv.
  }
});
systemTheme.addEventListener("change", updateTheme);
updateTheme();

const library = { rooms: [], classes: [] };
const selection = { seatId: "", tableIds: [], studentId: "", objectIds: [] };
const pairLabels = { wishPairs: "Wunschpaar", vetoPairs: "Vetopaar" };
const AULA_STAGE_SIZE = `${AULA_STAGE.widthCm}x${AULA_STAGE.heightCm}`;
const STANDARD_CLASSROOM = { name: "Standard-Klassenraum", widthCm: 700, heightCm: 900 };
const STANDARD_CLASSROOM_SIZE = `${STANDARD_CLASSROOM.widthCm}x${STANDARD_CLASSROOM.heightCm}`;
const objectCatalog = { table: { label: "Tisch", category: "room", ...DEFAULT_TABLE }, ...ROOM_OBJECT_TYPES };
const studentList = element("student-list");
const studentOptions = element("student-options");
const seatStudent = element("seat-student");
const tableSeatOptions = element("table-seat-options");
const sidebarContent = tableSeatOptions.closest(".sidebar-content");
const pairStudents = [element("pair-first"), element("pair-second")];
const roomSvg = element("room-svg");
const roomPlacementFeedback = element("room-placement-feedback");
const tableForm = element("table-form");
const roomObjectForm = element("room-object-form");
const groupForm = element("group-form");
const newObjectForm = element("new-object-form");
const addObjectButton = element("add-object");
const roomLayoutForm = element("layout-form");
const layoutTableCount = element("layout-table-count");
const loadRoomForm = element("load-room-form");
const classSwitcher = element("class-switcher");
const alertDialog = element("alert-dialog");
let alertQueue = Promise.resolve();
let activeSuccessToast;
let successToastTimer;
let savedTableFields;
let catalogObjectType = "table";
let placement;
let currentPlacementError = "";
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

  placement = undefined;
  const objectIds = new Set(getRoomObjects(state.room).map(object => object.id));
  selection.objectIds = selection.objectIds.filter(id => objectIds.has(id));
  const tableIds = new Set(state.room.tables.map(table => table.id));
  selection.tableIds = selection.tableIds.filter(id => tableIds.has(id));
  setSeatSelection(getSeats(state.room).some(seat => seat.id === selection.seatId) ? selection.seatId : "");
  syncTableForm();
  syncRoomObjectForm();
  syncGroupForm();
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

function showPlacementError(message = currentPlacementError) {
  if (message !== roomPlacementFeedback.textContent) roomPlacementFeedback.textContent = message;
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

function updateSeatPlacement() {
  const occupantId = state.assignments[selection.seatId];
  const student = state.students.find(item => item.id === selection.studentId);
  const sameStudent = Boolean(student && student.id === occupantId);
  const button = element("place-btn");
  const studentDetail = element("seat-student-detail");
  const actionDetail = element("seat-action-detail");

  button.textContent = occupantId ? "Platz neu besetzen" : "Hier platzieren";
  button.disabled = !selection.seatId || !seatStudent.value.trim() || sameStudent;
  studentDetail.textContent = "";
  actionDetail.textContent = "";
  if (!student) return;
  if (sameStudent) {
    studentDetail.textContent = "Dieser Schüler sitzt bereits hier.";
    return;
  }

  const previousSeat = Object.keys(state.assignments).find(id => state.assignments[id] === student.id);
  studentDetail.textContent = previousSeat ? "Hat bereits einen Platz" : "Hat noch keinen Platz";
  const occupant = state.students.find(item => item.id === occupantId);
  if (occupant && previousSeat) {
    const firstName = student.name.trim().split(/\s+/)[0];
    button.textContent = `Mit ${firstName} tauschen`;
    actionDetail.textContent = `${occupant.name} übernimmt den bisherigen Platz von ${student.name}.`;
    if (state.fixedSeats.includes(selection.seatId) || state.fixedSeats.includes(previousSeat)) {
      actionDetail.textContent += " Die Plätze behalten ihre Fixierungen.";
    }
    return;
  }

  if (previousSeat) button.textContent = "Hierher verschieben";
  actionDetail.textContent = occupant
    ? `${occupant.name} hat danach keinen Platz. Der neue Schüler wird hier fixiert.`
    : "Der Platz wird dabei fixiert.";
}

function renderSeatPanel(names) {
  const table = state.room.tables.find(item => item.id === selectedTableId());
  const standaloneSeat = selection.objectIds.includes(selection.seatId);
  tableSeatOptions.hidden = !table;
  const seats = table?.seats ?? [];
  for (const [index, button] of Array.from(tableSeatOptions.children).entries()) {
    const seat = seats[index];
    button.hidden = !seat;
    if (!seat) continue;
    button.dataset.editSeat = seat.id;
    button.setAttribute("aria-pressed", seat.id === selection.seatId);
    button.querySelector("small").textContent = names.get(state.assignments[seat.id]) ?? "Frei";
  }

  const seatIndex = seats.findIndex(seat => seat.id === selection.seatId);
  element("seat-panel").hidden = seatIndex === -1 && !standaloneSeat;
  if (element("seat-panel").hidden) return;

  element("seat-title").textContent = standaloneSeat
    ? `${ROOM_OBJECT_TYPES[selectedRoomObject().type].label} bearbeiten`
    : `Platz ${seatIndex + 1} bearbeiten`;
  const occupant = names.get(state.assignments[selection.seatId]);
  element("seat-occupant").textContent = occupant ?? "Platz frei";
  element("clear-seat").hidden = !occupant;
  element("seat-student-label").textContent = occupant ? "Anderen Schüler auswählen" : "Schüler auswählen";
  element("fix-seat").disabled = !occupant;
  element("fix-seat").checked = state.fixedSeats.includes(selection.seatId);
  element("seat-fix-detail").textContent = occupant
    ? "Bei zufälliger Verteilung bleibt der Schüler hier."
    : "Sobald der Platz belegt ist, kannst du ihn fixieren.";
  updateSeatPlacement();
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

function selectionHint(studentCount, seatCount, assigned) {
  if (!studentCount) return "Trage zuerst deine Schüler ein: 1. Schüler/Klasse verwalten.";
  if (!seatCount) return "Richte jetzt den Raum ein: 2. Raum verwalten.";
  if (seatCount < studentCount) {
    return `Es fehlen noch ${studentCount - seatCount} Plätze. Füge Tische hinzu: 2. Raum verwalten.`;
  }
  if (assigned < studentCount) return "Verteile jetzt die Schüler: 3. Schüler zufällig verteilen.";
  return "Klicke auf einen Platz, um ihn zu ändern, oder auf einen Tisch, um ihn zu verschieben.";
}

function render() {
  const seats = getSeatsWithNeighbors(state.room);
  const names = renderStudentOptions();
  const assigned = Object.keys(state.assignments).length;
  const studentCount = state.students.length;
  element("current-class-name").textContent = state.className;
  element("project-title").textContent = `${state.className} • ${studentCount} Schüler`;
  element("project-info").textContent =
    `${state.room.name} • ${assigned}/${studentCount} Schüler platziert`;
  sidebarContent.querySelector(".selection-hint").textContent = selectionHint(studentCount, seats.length, assigned);

  renderStudents(studentList, state.students);
  element("clear-class").hidden = studentCount === 0;
  updateLayoutAction();
  const placementConflicts = getRoomPlacementConflicts(state.room);
  renderRoom(roomSvg, state.room, state.students, state.assignments,
    { ...selection, fixedSeats: state.fixedSeats }, { placementConflicts, showRulers: true });
  currentPlacementError = placementConflicts.message;
  showPlacementError();

  const count = selectedItemCount();
  const singleRoomObject = count === 1 && selection.objectIds.length === 1;
  element("table-panel").hidden = Boolean(placement || count > 1 || (singleRoomObject && !selection.seatId));
  element("group-panel").hidden = Boolean(placement || count < 2);
  element("group-title").textContent = `${count} Objekte bearbeiten`;
  element("room-object-panel").hidden = !singleRoomObject || Boolean(placement);
  element("object-placement").hidden = !placement;
  const tableTitle = element("table-title");
  tableTitle.hidden = count === 0 || singleRoomObject;
  const selectedItemLabel = selection.objectIds.length ? "Objekte" : "Tische";
  tableTitle.textContent = count > 1 ? `${count} ${selectedItemLabel} ausgewählt` : "Tisch bearbeiten";
  renderSeatPanel(names);

  const coursePairs = state.separateCourses ? getCoursePairs(state.students) : [];
  const courseConflicts = getCourseConflicts(state.assignments, seats, coursePairs);
  element("separate-courses").checked = state.separateCourses;
  element("prefer-mixed-neighbors").checked = state.preferMixedNeighbors;
  element("prefer-balanced-performance").checked = state.preferBalancedPerformance;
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
  renderClassSwitcher();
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
  for (const button of element("saved-class").querySelectorAll("button")) button.disabled = loadingClass;
  element("import-class-button").disabled = loadingClass;
  element("new-class").disabled = loadingClass;
  element("save-class").disabled = loadingClass;
  element("export-class").disabled = loadingClass;
}

function renderClassSwitcher() {
  const list = element("saved-class");
  const choices = library.classes.filter(item => item.className !== state.className);
  list.replaceChildren(...choices.map(({ className }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "outline";
    button.textContent = className;
    button.dataset.className = className;
    return button;
  }));
  if (!choices.length) {
    const empty = document.createElement("p");
    empty.className = "hint";
    empty.textContent = "Keine weitere Klasse gespeichert.";
    list.append(empty);
  }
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

function perform(action, feedback) {
  try {
    saveHistory();
    const message = action();
    render();
    if (feedback) showStatus("", false, feedback);
    if (!persistWorkspace()) return;
    if (message) showSuccess(message);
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

function selectedItemCount() {
  return selection.tableIds.length + selection.objectIds.length;
}

function selectedTableId() {
  return selectedItemCount() === 1 ? selection.tableIds[0] : undefined;
}

function selectedRoomObject() {
  const [id] = selection.objectIds;
  if (id && selectedItemCount() === 1) return getRoomObjects(state.room).find(object => object.id === id);
}

function syncRoomObjectForm() {
  const object = selectedRoomObject();
  if (!object) return;
  const { label } = ROOM_OBJECT_TYPES[object.type];
  element("room-object-title").textContent = `${label} bearbeiten`;
  const { width, height, rotation } = roomObjectForm.elements;
  width.value = object.width;
  height.value = object.height;
  rotation.value = object.rotation ?? 0;
  element("remove-room-object").textContent = `${label} entfernen`;
  showStatus("", false, element("room-object-feedback"));
  updateRoomObjectPreview();
}

function updateRoomObjectPreview() {
  const object = selectedRoomObject();
  if (!object) return;
  const { width, height, rotation } = readObjectDimensions(roomObjectForm);
  renderRoomObjectPreview(element("room-object-edit-preview"), {
    type: object.type,
    width: width >= 1 ? width : object.width,
    height: height >= 1 ? height : object.height,
    rotation
  });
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

function readObjectDimensions(form) {
  const { width, height, rotation } = form.elements;
  return {
    width: width.valueAsNumber,
    height: height.valueAsNumber,
    rotation: Number(rotation.value)
  };
}

function readTableDimensions(form) {
  return { ...readObjectDimensions(form), seatCount: Number(form.elements.seatCount.value) };
}

function readUpdatedTable(table, dimensions = readTableDimensions(tableForm)) {
  const rotationOnly = dimensions.rotation !== table.rotation && dimensions.width === table.width
    && dimensions.height === table.height && dimensions.seatCount === table.seats.length;
  if (rotationOnly) return rotateTableAndFit(state.room, table, dimensions.rotation - table.rotation);
  return updateTable(state.room, table, { ...dimensions, x: table.x, y: table.y });
}

function updateTablePlacementFeedback() {
  const table = state.room.tables.find(item => item.id === selectedTableId());
  let error = "";
  if (table) {
    const dimensions = readTableDimensions(tableForm);
    renderTablePreview(element("table-preview"), {
      ...dimensions,
      width: dimensions.width > 0 ? dimensions.width : table.width,
      height: dimensions.height > 0 ? dimensions.height : table.height
    });
    if (tableForm.matches(":valid")) {
      try {
        readUpdatedTable(table, dimensions);
      } catch (placementError) {
        error = placementError.message;
      }
    }
  }
  element("update-table").disabled = Boolean(error);
  const feedback = element("table-placement-feedback");
  feedback.hidden = !error;
  if (feedback.textContent !== error) showStatus(error, Boolean(error), feedback);
}

function syncTableWidthLimit(form) {
  const { width, seatCount } = form.elements;
  const count = Number(seatCount.value);
  width.min = count * MIN_WIDTH_PER_SEAT;
  const places = count === 1 ? "1 Platz" : "2 Plätzen";
  const hint = element(form === tableForm ? "table-width-hint" : "new-object-width-hint");
  hint.textContent = `Mindestens ${width.min} cm Breite bei ${places}`;
  width.setCustomValidity(width.validity.rangeUnderflow
    ? `Für die gewählte Platzzahl sind mindestens ${width.min} cm Breite nötig.`
    : "");
}

function tableFieldValues() {
  if (element("table-fields").disabled) return "";
  const { width, height, seatCount, rotation } = tableForm.elements;
  return [width, height, seatCount, rotation]
    .map(field => field.validity?.badInput ? null : field.value).join("|");
}

function confirmDiscardEditorDraft() {
  if (groupFieldsChanged()) {
    return requestConfirmation("Ungespeicherte Änderungen an der Auswahl verwerfen?", "Verwerfen");
  }
  const object = selectedRoomObject();
  if (object) {
    const { width, height, rotation } = readObjectDimensions(roomObjectForm);
    if (width !== object.width || height !== object.height || rotation !== (object.rotation ?? 0)) {
      return requestConfirmation(`Ungespeicherte Änderungen an „${ROOM_OBJECT_TYPES[object.type].label}“ verwerfen?`, "Verwerfen");
    }
  }
  return tableFieldValues() === savedTableFields
    || requestConfirmation('Ungespeicherte Tischänderungen verwerfen? Mit „Änderungen übernehmen“ kannst du sie speichern.', "Verwerfen");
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
const studentDetailsDialog = element("student-details-dialog");
const studentDetailsForm = element("student-details-form");
const studentGender = element("student-gender");
const studentCourses = element("student-courses");
let studentDetailsId = "";
let studentDetailsScroll = 0;
setOptions("student-gender", Object.entries(STUDENT_GENDERS), "Keine Angabe");

function openStudentDetails(student) {
  studentDetailsId = student.id;
  studentDetailsScroll = studentList.scrollTop;
  element("student-details-title").textContent = `${student.name} bearbeiten`;
  studentGender.value = student.gender ?? "";
  studentCourses.value = (student.courses ?? []).map(course => course.replace(/[\r\n]+/g, " ")).join("\n");
  showStatus("", false, studentDetailsForm.querySelector(".form-feedback"));
  studentDetailsDialog.showModal();
  studentGender.focus();
}

onSubmit("student-details-form", () => {
  setStudentDetails(state, studentDetailsId, { gender: studentGender.value, courses: studentCourses.value.split("\n") });
  studentDetailsDialog.close();
  return "Schülerdaten gespeichert.";
});

studentDetailsDialog.addEventListener("close", () => {
  studentList.scrollTop = studentDetailsScroll;
  const edit = studentList.querySelector(`button[data-student-id="${CSS.escape(studentDetailsId)}"][data-student-action="edit"]`);
  edit?.focus({ preventScroll: true });
  studentDetailsId = "";
});

const renameClassButton = element("rename-class");
const classNameForm = element("class-form");
const newClassForm = element("new-class-form");
const newClassButton = element("new-class");

function classNameExists(name) {
  return library.classes.some(item => item.className.toLowerCase() === name.toLowerCase());
}

function rememberClass() {
  if (state.className === "Neue Klasse" && !state.students.length) return;
  const saved = structuredClone(classData(state));
  const index = library.classes.findIndex(item => item.className === saved.className);
  if (index === -1) library.classes.push(saved);
  else library.classes[index] = saved;
}

function setClassNameEditing(editing) {
  classNameForm.hidden = !editing;
  element("class-name-actions").hidden = editing;
  classSwitcher.open = false;
  renameClassButton.setAttribute("aria-expanded", editing);
  newClassButton.hidden = editing;
  element("class-name").value = state.className;
}

renameClassButton.addEventListener("click", () => {
  newClassForm.hidden = true;
  newClassButton.setAttribute("aria-expanded", "false");
  setClassNameEditing(true);
  element("class-name").focus();
  element("class-name").select();
});

element("cancel-class-rename").addEventListener("click", () => {
  setClassNameEditing(false);
  renameClassButton.focus();
});
classNameForm.addEventListener("keydown", event => {
  if (event.key !== "Escape") return;
  event.preventDefault();
  element("cancel-class-rename").click();
});
element("students-dialog").addEventListener("close", () => setClassNameEditing(false));

onSubmit("class-form", () => {
  const name = readName("class-name");
  const index = library.classes.findIndex(item => item.className === state.className);
  if (library.classes.some((item, savedIndex) => savedIndex !== index && item.className.toLowerCase() === name.toLowerCase())) {
    throw new Error("Es gibt bereits eine Klasse mit diesem Namen.");
  }
  state.className = name;
  if (index !== -1) library.classes[index] = structuredClone(classData(state));
  setClassNameEditing(false);
  renameClassButton.focus();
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
    Object.assign(state, {
      students: [], wishPairs: [], vetoPairs: [], separateCourses: false, preferMixedNeighbors: false,
      preferBalancedPerformance: false
    });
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
  const button = event.target.closest("button[data-student-action]");
  if (!button) return;
  const { studentId: id, studentAction } = button.dataset;
  const index = state.students.findIndex(student => student.id === id);
  if (index === -1) return;
  if (studentAction === "edit") {
    openStudentDetails(state.students[index]);
    return;
  }

  const scrollTop = studentList.scrollTop;
  perform(() => {
    removeStudent(state, id);
    if (selection.studentId === id) resetSeatStudent();
  }, element("class-feedback"));
  studentList.scrollTop = scrollTop;
  const nextRow = studentList.children[Math.min(index, studentList.children.length - 1)];
  (nextRow?.querySelector(".row-remove") ?? studentName).focus({ preventScroll: true });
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

const excelButton = element("excel-student-submit");
excelButton.addEventListener("click", () => excelInput.click());
excelInput.addEventListener("change", async () => {
  if (excelButton.disabled || !excelInput.files.length) return;
  excelButton.disabled = true;
  try {
    await applySelectedFile(excelInput, importExcelStudents, excelFeedback);
  } finally {
    excelButton.disabled = false;
  }
});

// Raum bearbeiten und Vorlagen anwenden
function resetSeatStudent() {
  selection.studentId = "";
  seatStudent.form.reset();
}

function setSeatSelection(id = "") {
  if (selection.seatId !== id) showStatus("", false, element("seat-feedback"));
  selection.seatId = id;
  resetSeatStudent();
}

function sameIds(first, second) {
  return first.length === second.length && first.every(id => second.includes(id));
}

async function selectItems(tableIds, objectIds = [], seatId = "") {
  if (!sameIds(tableIds, selection.tableIds) || !sameIds(objectIds, selection.objectIds)) {
    if (!await confirmDiscardEditorDraft()) return false;
    setItemSelection(tableIds, objectIds, seatId);
  } else {
    setSeatSelection(seatId);
  }
  return true;
}

function setItemSelection(tableIds, objectIds = [], seatId = "") {
  selection.tableIds = tableIds;
  selection.objectIds = objectIds;
  setSeatSelection(seatId);
  syncTableForm();
  syncRoomObjectForm();
  syncGroupForm();
}

function toggleId(ids, id) {
  return ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id];
}

function groupFieldsChanged() {
  return selectedItemCount() > 1 && Array.from(groupForm.elements).some(field => (
    field.name && (field.name === "rotation" ? field.value !== "" : field.value !== field.defaultValue || field.validity.badInput)
  ));
}

function syncGroupForm() {
  const items = [
    ...state.room.tables.filter(table => selection.tableIds.includes(table.id)),
    ...getRoomObjects(state.room).filter(object => selection.objectIds.includes(object.id))
  ];
  for (const name of ["width", "height"]) {
    const field = groupForm.elements[name];
    const common = items[0] && items.every(item => item[name] === items[0][name]);
    field.defaultValue = common ? String(items[0][name]) : "";
    field.value = field.defaultValue;
    field.placeholder = common ? "" : "Unterschiedlich";
  }
  groupForm.elements.rotation.value = "";
  element("update-group").disabled = true;
}

groupForm.addEventListener("input", () => {
  element("update-group").disabled = !groupFieldsChanged();
});
onSubmit("group-form", () => {
  const dimensions = {};
  for (const name of ["width", "height", "rotation"]) {
    const value = groupForm.elements[name].value;
    if (value !== "") dimensions[name] = Number(value);
  }
  state.room = updateRoomItemDimensions(state.room, selection, dimensions);
  syncGroupForm();
  return `${selectedItemCount()} Objekte geändert.`;
});

function cancelObjectPlacement() {
  if (!placement) return;
  placement = undefined;
  render();
}

function updatePlacementHint() {
  const { object, remaining, total } = placement;
  const { label } = objectCatalog[object.type];
  const instruction = `Wähle im Raumplan die Position für „${label}“.`;
  element("object-placement-hint").textContent = total > 1
    ? `Noch ${remaining} platzieren. ${instruction}` : instruction;
}

async function beginObjectPlacement(object, count = 1) {
  if (!await selectItems([])) return;
  element("new-object-dialog").close();
  placement = { object, remaining: count, total: count };
  updatePlacementHint();
  render();
  element("cancel-object-placement").focus();
}

function catalogDefaults(type) {
  return type === "board" ? defaultBoard(state.room.widthCm) : objectCatalog[type];
}

function updateCatalogPreview() {
  const isTable = catalogObjectType === "table";
  if (isTable) syncTableWidthLimit(newObjectForm);
  const { width, height, rotation, seatCount } = readTableDimensions(newObjectForm);
  const defaults = catalogDefaults(catalogObjectType);
  const draft = {
    type: catalogObjectType, rotation, seatCount,
    width: width > 0 ? width : defaults.width,
    height: height > 0 ? height : defaults.height
  };
  const preview = element("new-object-preview");
  if (isTable) renderTablePreview(preview, draft);
  else renderRoomObjectPreview(preview, draft);

  const count = newObjectForm.elements.quantity.valueAsNumber;
  const multipleLabel = isTable ? "Tische platzieren" : "Objekte platzieren";
  element("place-new-object").textContent = Number.isSafeInteger(count) && count > 1
    ? `${count} ${multipleLabel}` : "Im Raum platzieren";
}

function selectCatalogObject(type) {
  catalogObjectType = type;
  const isTable = type === "table";
  const tableFields = element("new-object-table-fields");
  tableFields.hidden = !isTable;
  tableFields.disabled = !isTable;
  element("new-object-width-hint").hidden = !isTable;
  element("new-object-name").textContent = objectCatalog[type].label;
  newObjectForm.reset();
  const defaults = catalogDefaults(type);
  const { width, height } = newObjectForm.elements;
  width.value = defaults.width;
  width.min = "1";
  width.setCustomValidity("");
  height.value = defaults.height;
  height.min = isTable ? "30" : "1";
  for (const button of element("object-catalog-options").children) {
    button.setAttribute("aria-pressed", button.dataset.objectType === type);
  }
  updateCatalogPreview();
}

function connectObjectCatalog() {
  const options = element("object-catalog-options");
  for (const [type, { label, category = "aula" }] of Object.entries(objectCatalog)) {
    const { width, height, seatCount } = catalogDefaults(type);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary preview-option";
    button.dataset.objectType = type;
    button.dataset.category = category;
    const icon = createRoomObjectPreview({ type, width, height, seatCount, rotation: 0 });
    const name = document.createElement("span");
    name.textContent = label;
    button.append(icon, name);
    button.addEventListener("click", () => {
      if (catalogObjectType !== type) selectCatalogObject(type);
    });
    options.append(button);
  }

  element("object-catalog-filter").addEventListener("change", event => {
    const filter = event.target.value;
    for (const button of options.children) {
      button.hidden = filter !== "all" && button.dataset.category !== filter;
    }
  });
  newObjectForm.addEventListener("input", updateCatalogPreview);
  newObjectForm.addEventListener("change", event => {
    if (event.target.name === "seatCount") updateCatalogPreview();
  });
  selectCatalogObject(catalogObjectType);
}

element("cancel-object-placement").addEventListener("click", () => {
  cancelObjectPlacement();
  addObjectButton.focus();
});

function fitRoomObjectUpdate(object, changes) {
  const updated = fitRoomItem(state.room, { ...object, ...changes });
  const error = getRoomItemPlacementError(state.room, updated);
  if (error) throw new Error(error);
  return updated;
}

function replaceRoomObject(object) {
  state.room.objects = getRoomObjects(state.room).map(item => item.id === object.id ? object : item);
}

onSubmit("room-object-form", () => {
  const object = selectedRoomObject();
  if (!object) throw new Error("Bitte ein Raumobjekt auswählen.");
  const updated = fitRoomObjectUpdate(object, readObjectDimensions(roomObjectForm));
  replaceRoomObject(updated);
  syncRoomObjectForm();
  return `${ROOM_OBJECT_TYPES[object.type].label} geändert.`;
});
roomObjectForm.addEventListener("input", updateRoomObjectPreview);

async function selectSeat(id) {
  const seat = getSeats(state.room).find(item => item.id === id);
  if (!seat || !await selectItems([seat.tableId], [], seat.id)) return;
  render();
  sidebarContent.scrollTop = 0;
}

tableSeatOptions.addEventListener("click", event => {
  const id = event.target.closest("button[data-edit-seat]")?.dataset.editSeat;
  if (id) selectSeat(id);
});

connectRoomEditor(roomSvg, {
  getRoom: () => state.room,
  getObjectToPlace: () => placement?.object,  //? gibt einfach undefiened zurück wenn placement undefined ist
  showPlacementError,
  placeObject(object) {
    const isTable = object.type === "table";
    perform(() => {
      const added = isTable ? addTable(state.room, object, { allowOverlap: true }) : addRoomObject(state.room, object);
      placement.remaining--;
      if (placement.remaining > 0) {
        updatePlacementHint();
      } else {
        placement = undefined;
        if (isTable) setItemSelection([added.id]);
        else setItemSelection([], [added.id]);
      }
    }, element(isTable ? "table-feedback" : "room-object-feedback"));
  },
  async moveItems(items, warning) {
    if (!await confirmDiscardEditorDraft()) {
      render();
      return;
    }
    const tableIds = items.filter(item => item.type === "table").map(item => item.id);
    const objectIds = items.filter(item => item.type !== "table").map(item => item.id);
    const singleRoomObject = items.length === 1 && objectIds.length === 1;
    perform(() => {
      state.room = roomWithItemPositions(state.room, items);
      setItemSelection(tableIds, objectIds);
      if (singleRoomObject && !warning) return `${ROOM_OBJECT_TYPES[items[0].type].label} verschoben.`;
    }, element(singleRoomObject ? "room-object-feedback" : "table-feedback"));
  },
  async selectItem(item, extend) {
    const { id, type } = item;
    let tableIds = extend ? selection.tableIds : [];
    let objectIds = extend ? selection.objectIds : [];
    if (type === "table") tableIds = toggleId(tableIds, id);
    else objectIds = toggleId(objectIds, id);
    const seatId = isStandaloneSeat(item) && !extend ? id : "";
    if (await selectItems(tableIds, objectIds, seatId)) {
      render();
      if ((type === "table" || seatId) && !extend) sidebarContent.scrollTop = 0;
    }
  },
  async selectArea(tableIds, objectIds, extend) {
    if (extend) {
      tableIds = [...new Set([...selection.tableIds, ...tableIds])];
      objectIds = [...new Set([...selection.objectIds, ...objectIds])];
    }
    if (await selectItems(tableIds, objectIds)) render();
  },
  selectSeat,
  rotateSelection
});

function applyRoomDetails(room) {
  state.room = room;
  syncRoomForm();
  syncTableForm();
  syncRoomObjectForm();
  syncGroupForm();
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
  selection.objectIds = [];
  placement = undefined;
  if (!keepRoomFields) syncRoomForm();
  syncTableForm();
  syncGroupForm();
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
    [STANDARD_CLASSROOM.name, STANDARD_CLASSROOM.widthCm, STANDARD_CLASSROOM.heightCm],
    [AULA_STAGE.name, AULA_STAGE.widthCm, AULA_STAGE.heightCm],
    ["B-Trakt", 675, 840],
    ["H-Trakt", 700, 800],
    ["H 0.05 / H 006", 800, 650],
    ["H 0.05 + H 0.06", 1600, 650],
    ["Kunst", 670, 950],
    ["D-Trakt", 950, 800],
    ["E-Trakt", 600, 900]
  ]) {
    const detail = title === AULA_STAGE.name ? "10,70 m × 6,40 m"
      : `${meters.format(widthCm / 100)} m × ${meters.format(heightCm / 100)} m`;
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
    const count = DEFAULT_LAYOUT_TABLE_COUNTS[value];
    addRoomTemplateOption(layouts, "layout", value, title, room, count ? `${count} Tische im Standard` : undefined);
  }
  for (const [value, title] of Object.entries(AULA_LAYOUTS)) {
    const room = createLayout({ ...AULA_STAGE, tables: [], objects: [] }, value);
    addRoomTemplateOption(layouts, "layout", value, title, room, `${getSeats(room).length} Plätze`);
  }

  return { sizePreview, layoutPreview };
}

function refreshCurrentTemplatePreviews() {
  const room = { ...state.room, objects: [] };
  renderRoom(roomTemplatePreviews.sizePreview, { ...room, tables: [] }, []);
  renderRoom(roomTemplatePreviews.layoutPreview, room, []);
}

function getRoomForLayout(size) {
  if (!size) return state.room;
  if (size === AULA_STAGE_SIZE) return { ...state.room, ...AULA_STAGE };
  const [widthCm, heightCm] = size.split("x").map(Number);
  if (size === STANDARD_CLASSROOM_SIZE || isAulaStage(state.room)) {
    const name = size === STANDARD_CLASSROOM_SIZE ? STANDARD_CLASSROOM.name : "Klassenraum";
    return { name, widthCm, heightCm, tables: [], objects: [defaultBoard(widthCm)] };
  }
  return { ...state.room, widthCm, heightCm };
}

function readLayoutTableCount() {
  if (layoutTableCount.value || layoutTableCount.validity.badInput) return layoutTableCount.valueAsNumber;
}

function layoutCapacityLabel(room) {
  const tables = room.tables.length;
  if (isAulaStage(room) && !tables) {
    const stands = room.objects.filter(object => object.type === "notenstaender").length;
    return `${stands} Notenpulte · ${getSeats(room).length} Plätze`;
  }
  return `${tables} ${tables === 1 ? "Tisch" : "Tische"} · ${getSeats(room).length} Plätze`;
}

function updateLayoutPreview(layout, size) {
  const preview = element("layout-preview");
  const feedback = element("layout-preview-error");
  let room;
  try {
    room = createLayout(getRoomForLayout(size), layout, readLayoutTableCount());
  } catch (error) {
    preview.hidden = true;
    feedback.textContent = error.message;
    feedback.hidden = false;
    return false;
  }
  feedback.textContent = "";
  feedback.hidden = true;
  preview.hidden = false;
  renderRoom(element("layout-result-preview"), room, []);
  element("layout-preview-count").textContent = layoutCapacityLabel(room);
  return true;
}

function updateLayoutAction() {
  const size = roomLayoutForm.elements.roomSize.value;
  const stage = size === AULA_STAGE_SIZE || (!size && isAulaStage(state.room));
  const chooseClassroomLayout = size === STANDARD_CLASSROOM_SIZE || (size && !stage && isAulaStage(state.room));
  const keepLayout = size !== AULA_STAGE_SIZE && !chooseClassroomLayout;
  const layoutOptions = [...roomLayoutForm.querySelectorAll('input[name="layout"]')];
  for (const option of layoutOptions) {
    const visible = option.value === "" ? keepLayout : Object.hasOwn(AULA_LAYOUTS, option.value) === stage;
    option.disabled = !visible;
    option.closest("label").hidden = !visible;
  }
  const currentLayout = layoutOptions.find(option => option.checked);
  if (!currentLayout || currentLayout.disabled) {
    const defaultLayout = stage ? "ensemble" : chooseClassroomLayout ? "rows" : "";
    layoutOptions.find(option => option.value === defaultLayout).checked = true;
  }
  const layout = roomLayoutForm.elements.layout.value;
  const ensemble = Object.hasOwn(AULA_LAYOUTS, layout);
  const hasSize = Boolean(size);
  const hasTables = Object.hasOwn(DEFAULT_LAYOUT_TABLE_COUNTS, layout);
  element("layout-options-title").textContent = stage ? "Ensemble-Anordnung" : "Tischanordnung";
  element("layout-table-settings").hidden = !hasTables && !ensemble;
  element("layout-table-count-field").hidden = !hasTables;
  layoutTableCount.disabled = !hasTables;
  if (hasTables) layoutTableCount.placeholder = String(DEFAULT_LAYOUT_TABLE_COUNTS[layout]);
  const clearRoom = layout === "empty";
  const button = element("apply-layout");
  if (size === AULA_STAGE_SIZE) button.textContent = "Aulabühne übernehmen";
  else if (size === STANDARD_CLASSROOM_SIZE) button.textContent = "Klassenraum übernehmen";
  else if (hasSize && !layout) button.textContent = "Raummaße übernehmen";
  else if (!hasSize && clearRoom) button.textContent = "Raum leeren";
  else if (!hasSize && layout) button.textContent = "Anordnung übernehmen";
  else button.textContent = "Vorlagen übernehmen";
  button.disabled = !hasSize && (!layout || (clearRoom && state.room.tables.length === 0));
  if (element("room-dialog").open) {
    refreshCurrentTemplatePreviews();
    if (hasTables || ensemble) button.disabled = !updateLayoutPreview(layout, size);
  }
}

roomLayoutForm.addEventListener("input", updateLayoutAction);

onSubmit("layout-form", ({ room, size, layout }) => {
  if (!layout) {
    applyRoomDetails(room);
    return "Raummaße übernommen.";
  }
  replaceRoom(room, { keepRoomFields: !size });
  roomLayoutForm.reset();
  if (layout === "empty") return size ? "Raummaße übernommen." : undefined;
  const message = size ? "Raummaße und Anordnung übernommen." : "Vorlage angewendet.";
  return `${message} ${layoutCapacityLabel(room)}.`;
}, async () => {
  const size = roomLayoutForm.elements.roomSize.value;
  const layout = roomLayoutForm.elements.layout.value;
  const clearRoom = layout === "empty";
  if (!size && !layout) throw new Error("Bitte eine Vorlage auswählen.");
  if ((size || !clearRoom) && roomFormHasChanges()) {
    throw new Error('Bitte zuerst die Änderungen im Tab „Raumdaten“ übernehmen.');
  }
  const roomForLayout = getRoomForLayout(size);
  if (!layout) {
    const room = resizeRoom(state.room, state.room.name, roomForLayout.widthCm, roomForLayout.heightCm);
    if (await confirmDiscardEditorDraft()) return { room, size, layout };
    return;
  }

  const room = createLayout(roomForLayout, layout, clearRoom ? undefined : readLayoutTableCount());
  const replacesObjects = Object.hasOwn(AULA_LAYOUTS, layout) || roomForLayout.objects !== state.room.objects;
  const confirmation = replacesObjects ? "Die Vorlage ersetzt die aktuelle Einrichtung und Sitzzuordnung. Anwenden?"
    : clearRoom ? "Alle Tische und Sitzzuordnungen aus dem Raum entfernen?"
      : "Die Vorlage ersetzt alle aktuellen Tische und Sitzzuordnungen. Anwenden?";
  const hasItems = state.room.tables.length || Object.keys(state.assignments).length
    || (replacesObjects && getRoomObjects(state.room).some(object => object.type !== "board"));
  if (hasItems && !await requestConfirmation(confirmation, clearRoom ? "Raum leeren" : "Anwenden")) return;
  if (await confirmRoomReplacement({ keepRoomFields: !size })) return { room, size, layout };
});

function removeSeats(seats) {
  for (const seat of seats) {
    clearSeat(state, seat.id);
    if (selection.seatId === seat.id) setSeatSelection();
  }
}

newObjectForm.addEventListener("submit", async event => {
  event.preventDefault();
  const type = catalogObjectType;
  const { width, height, rotation, seatCount } = readTableDimensions(newObjectForm);
  const count = newObjectForm.elements.quantity.valueAsNumber;
  const feedback = element("new-object-feedback");
  try {
    if (!Number.isSafeInteger(count) || count < 1) throw new Error("Bitte eine gültige Anzahl eingeben.");
    const object = { type, width, height, rotation, x: 0, y: 0 };
    if (type === "table") {
      checkTableSize({ width, height, rotation, seatCount });
      object.seatCount = seatCount;
      object.seats = getTableSeatPositions(width, height, seatCount);
    }
    await beginObjectPlacement(fitRoomItem(state.room, object), count);
  } catch (error) {
    showError(error.message, feedback);
  }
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

  let rotated;
  try {
    rotated = rotateTableAndFit(state.room, state.room.tables[index], degrees);
  } catch (error) {
    showError(error.message, feedback);
    return;
  }
  if (!await confirmDiscardEditorDraft()) return;
  perform(() => {
    state.room.tables[index] = rotated;
    syncTableForm();
    return "Tisch gedreht.";
  }, feedback);
}

async function rotateSelection(degrees) {
  const object = selectedRoomObject();
  if (!object) {
    return rotateSelectedTable(degrees);
  }
  const feedback = element("room-object-feedback");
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
  if (event.key === "Escape" && placement) {
    element("cancel-object-placement").click();
    return;
  }
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target.closest?.("input, textarea, select, [contenteditable]")) return;

  if ((event.key === "Backspace" || event.key === "Delete") && !placement && !selection.seatId
      && selectedItemCount()) {
    event.preventDefault();
    removeSelectedItems();
    return;
  }

  if (event.key.toLowerCase() !== "r" || selectedItemCount() !== 1) return;
  event.preventDefault();
  rotateSelection(event.shiftKey ? -90 : 90);
});

async function removeSelectedItems() {
  if (!selectedItemCount() || !await confirmDiscardEditorDraft()) return;
  const tableIds = new Set(selection.tableIds);
  const objectIds = new Set(selection.objectIds);
  const singleRoomObject = objectIds.size === 1 && !tableIds.size;
  perform(() => {
    if (tableIds.size) {
      const tables = state.room.tables.filter(table => tableIds.has(table.id));
      removeSeats(tables.flatMap(table => table.seats));
      state.room.tables = state.room.tables.filter(table => !tableIds.has(table.id));
    }
    if (objectIds.size) {
      removeSeats(getRoomObjects(state.room).filter(object => isStandaloneSeat(object) && objectIds.has(object.id)));
      state.room.objects = getRoomObjects(state.room).filter(object => !objectIds.has(object.id));
    }
    setItemSelection([]);
  }, element(singleRoomObject ? "room-object-feedback" : "table-feedback"));
  if (singleRoomObject) addObjectButton.focus();
}

element("remove-table").addEventListener("click", removeSelectedItems);
element("remove-room-object").addEventListener("click", removeSelectedItems);

// Schüler setzen, Plätze fixieren und zufällig verteilen
for (const input of pairStudents) {
  input.addEventListener("input", () => validateStudent(input));
}
seatStudent.addEventListener("input", () => {
  validateStudent(seatStudent);
  selection.studentId = studentIdFor(seatStudent);
  updateSeatPlacement();
});

onSubmit("seat-form", () => {
  if (!selection.seatId || !selection.studentId) throw new Error("Bitte einen Platz und einen Namen auswählen.");
  if (state.assignments[selection.seatId] === selection.studentId) return;
  const swapped = placeStudent(state, selection.seatId, selection.studentId);
  resetSeatStudent();
  return swapped ? "Plätze getauscht." : "Platzierung gespeichert und fixiert.";
});

element("clear-seat").addEventListener("click", () => perform(() => {
  clearSeat(state, selection.seatId);
  resetSeatStudent();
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
      preferMixedNeighbors: state.preferMixedNeighbors,
      preferBalancedPerformance: state.preferBalancedPerformance
    });
    resetSeatStudent();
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

element("prefer-balanced-performance").addEventListener("change", event => perform(() => {
  state.preferBalancedPerformance = event.target.checked;
  return state.preferBalancedPerformance ? "Sitzregel nach Leistung aktiviert." : "Sitzregel nach Leistung deaktiviert.";
}, element("balanced-performance-feedback")));

for (const button of document.querySelectorAll("[data-dialog]")) {
  button.addEventListener("click", () => {
    cancelObjectPlacement();
    const dialog = element(button.dataset.dialog);
    dialog.classList.remove("dialog-anchored");
    dialog.showModal();
    if (button.dataset.dialogTab) element(button.dataset.dialogTab).click();
    if (dialog.id === "room-dialog") updateLayoutAction();
    if (dialog.matches(".object-catalog-dialog")) {
      const { height } = dialog.getBoundingClientRect();
      dialog.style.setProperty("--dialog-opening-height", `${height}px`);
      dialog.classList.add("dialog-anchored");
    }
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

function replaceClass(data) {
  const { seatingPlan, ...settings } = data;
  Object.assign(state, settings);
  if (seatingPlan) {
    replaceRoom(seatingPlan.room);
    state.assignments = seatingPlan.assignments;
    state.fixedSeats = seatingPlan.fixedSeats;
  } else {
    resetAssignments();
  }
  for (const input of pairStudents) input.value = "";
  setClassNameEditing(false);
}

function libraryActions(type, entries, current, name, replace, label, confirmReplace) {
  const select = type === "room" ? element("saved-room") : undefined;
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
      if (select) select.value = key;
      updateLoadButtons();
    },
    async load(feedback, key = select?.value) {
      const data = entries.find(item => name(item) === key);
      if (!data) return;
      if (confirmReplace && !await confirmReplace(data)) {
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
      if (confirmReplace && !await confirmReplace(data)) {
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
  const importClass = element("import-class");
  newClassButton.addEventListener("click", () => {
    classSwitcher.open = false;
    newClassForm.hidden = !newClassForm.hidden;
    newClassButton.setAttribute("aria-expanded", !newClassForm.hidden);
    if (!newClassForm.hidden) element("new-class-name").focus();
  });
  onSubmit("new-class-form", () => {
    const className = readName("new-class-name");
    if (className.toLowerCase() === state.className.toLowerCase() || classNameExists(className)) {
      throw new Error("Es gibt bereits eine Klasse mit diesem Namen.");
    }
    rememberClass();
    replaceClass({
      className, students: [], wishPairs: [], vetoPairs: [],
      separateCourses: false, preferMixedNeighbors: false, preferBalancedPerformance: false
    });
    rememberClass();
    newClassForm.reset();
    newClassForm.hidden = true;
    newClassButton.setAttribute("aria-expanded", "false");
    element("student-list-tab").click();
    studentName.focus();
    return "Neue Klasse angelegt.";
  });

  element("save-class").addEventListener("click", () => actions.save(saveFeedback));
  element("export-class").addEventListener("click", () => actions.download());

  element("saved-class").addEventListener("click", async event => {
    const button = event.target.closest("button[data-class-name]");
    if (!button || loadingClass) return;
    loadingClass = true;
    updateClassStorageForm();
    try {
      await actions.load(loadFeedback, button.dataset.className);
    } finally {
      loadingClass = false;
      classSwitcher.open = false;
      updateClassStorageForm();
      classSwitcher.querySelector("summary").focus();
    }
  });

  element("import-class-button").addEventListener("click", () => importClass.click());
  importClass.addEventListener("change", async () => {
    if (loadingClass || !importClass.files.length) return;
    loadingClass = true;
    updateClassStorageForm();
    try {
      await applySelectedFile(importClass, file => actions.upload(file, loadFeedback), loadFeedback);
    } finally {
      loadingClass = false;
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
  const date = new Date().toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
  const heading = `${state.className} · ${state.room.name} · ${date}`;
  for (const label of document.querySelectorAll(".print-header span")) {
    label.textContent = heading;
    label.style.setProperty("--heading-length", heading.length);
  }
  const includeGrades = element("export-grades").checked;
  for (const legend of document.querySelectorAll(".print-grade-legend")) legend.hidden = !includeGrades;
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

connectObjectCatalog();
const roomTemplatePreviews = connectRoomTemplateOptions();
for (const [prefix, form, refresh] of [
  ["turn-table", tableForm, updateTablePlacementFeedback],
  ["turn-room-object", roomObjectForm, updateRoomObjectPreview],
  ["turn-new-object", newObjectForm, updateCatalogPreview]
]) {
  for (const [side, degrees] of [["left", -90], ["right", 90]]) {
    element(`${prefix}-${side}`).addEventListener("click", () => {
      const rotation = form.elements.rotation;
      rotation.value = String((Number(rotation.value) + 360 + degrees) % 360);
      refresh();
    });
  }
}
for (const event of ["input", "change"]) {
  tableForm.addEventListener(event, () => {
    syncTableWidthLimit(tableForm);
    updateTablePlacementFeedback();
  });
}
connectRoomLibrary(libraryActions("room", library.rooms, () => state.room, room => room.name, replaceRoom, "Raum",
  () => confirmRoomReplacement()));
connectClassLibrary(libraryActions("class", library.classes, () => classData(state), data => data.className,
  data => {
    rememberClass();
    replaceClass(data);
  }, "Klasse", data => !data.seatingPlan || confirmRoomReplacement()));
element("class-name").value = state.className;
syncRoomForm();
syncTableForm();
render();
