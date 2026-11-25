// Einstiegspunkt: verbindet Module und Oberfläche. Hier möglichst wenig Fachlogik schreiben.
import { state } from "../data/example-project.js";
import { renderStudents, addStudent } from "./students.js";
import { getSeats, newTable } from "./rooms.js";
import { renderRoom } from "./editor.js";
import { generateSeating } from "./seating.js";

const elements = {
  info: document.getElementById("project-info"),
  studentList: document.getElementById("student-list"),
  roomSvg: document.getElementById("room-svg"),
  status: document.getElementById("status"),
  addStudentForm: document.getElementById("add-student-form"),
  studentName: document.getElementById("student-name"),
  shuffleButton: document.getElementById("shuffle-btn"),
  printButton: document.getElementById("print-btn"),
  addTableForm: document.getElementById("add-table-form")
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

elements.shuffleButton.addEventListener("click", () => {
  perform(() => {
    state.assignments = generateSeating(state.students, getSeats(state.room));
    showStatus("Neue Verteilung erstellt.");
  });
});

elements.printButton.addEventListener("click", () => window.print());

// Formular-Event
elements.addTableForm.addEventListener("submit", function(event) {
  // Verhindert das Neuladen der Seite
  event.preventDefault();
  newTable(state);
  render();
});

render();
showStatus("Beispielprojekt geladen.");
