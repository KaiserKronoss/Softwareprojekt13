// Einstiegspunkt: verbindet Module und Oberfläche. Hier möglichst wenig Fachlogik schreiben.
import { state } from "../data/example-project.js";
import { renderStudents, addStudent } from "./students.js";
import { parseXlsx } from "./excel-import.js";
import { getSeats } from "./rooms.js";
import { renderRoom } from "./editor.js";
import { generateSeating } from "./seating.js";

const elements = {
  info: document.getElementById("project-info"),
  studentList: document.getElementById("student-list"),
  roomSvg: document.getElementById("room-svg"),
  status: document.getElementById("status"),
  addStudentForm: document.getElementById("add-student-form"),
  studentName: document.getElementById("student-name"),
  excelFile: document.getElementById("excelFile"),
  shuffleButton: document.getElementById("shuffle-btn"),
  printButton: document.getElementById("print-btn")
};

function showStatus(message, isError = false) {
  elements.status.textContent = message;
  elements.status.classList.toggle("error", isError);
}

function render() {
  elements.info.textContent = `${state.className} · ${state.room.name} · ${state.students.length} Schüler`;
  renderStudents(elements.studentList, state.students);
  renderRoom(elements.roomSvg, state.room, state.students, state.assignments);
}

function perform(action) {
  try {
    action();
    render();
  } catch (error) {
    showStatus(error.message, true);
  }
}

elements.addStudentForm.addEventListener("submit", event => {
  event.preventDefault();
  const name = elements.studentName.value.trim();
  if (!name) return;
  perform(() => {
    addStudent(state, name);
    elements.studentName.value = "";
    showStatus("Schüler hinzugefügt.");
  });
});

elements.excelFile.addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;
  elements.excelFile.disabled = true;
  showStatus("Datei wird verarbeitet …");
  try {
    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      throw new Error("Bitte eine Excel-Datei im Format .xlsx auswählen.");
    }
    const arrayBuffer = await file.arrayBuffer();
    const personen = await parseXlsx(arrayBuffer);
    if (personen.length === 0) {
      showStatus("Keine Namen oder Spalten 'Vorname' / 'Name' (oder 'Nachname') gefunden.", true);
      return;
    }
    personen.forEach(p => addStudent(state, `${p.vorname} ${p.name}`));
    render();
    showStatus(`${personen.length} Schüler aus Excel hinzugefügt.`);
  } catch (error) {
    console.error(error);
    showStatus("Fehler beim Lesen der Excel-Datei: " + error.message, true);
  } finally {
    elements.excelFile.disabled = false;
    elements.excelFile.value = "";
  }
});

elements.shuffleButton.addEventListener("click", () => {
  perform(() => {
    state.assignments = generateSeating(state.students, getSeats(state.room));
    showStatus("Neue Verteilung erstellt.");
  });
});

elements.printButton.addEventListener("click", () => window.print());

render();
showStatus("Beispielprojekt geladen.");
