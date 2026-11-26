// Einstiegspunkt: verbindet Module und Oberfläche. Hier möglichst wenig Fachlogik schreiben.
import { state } from "../data/example-project.js";
import { renderStudents, addStudent } from "./students.js";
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
  shuffleButton: document.getElementById("shuffle-btn"),
  printButton: document.getElementById("print-btn"),
  body: document.getElementById("body")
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

let table_moving = {"id":-1, "x_diff":-1,"y_diff":-1}


elements.body.addEventListener("mouseup", ()=> {
  table_moving.id = -1
  table_moving.x_diff = -1
  table_moving.y_diff = -1
})

elements.roomSvg.addEventListener("mousemove", (event) => {
  if (table_moving.id != -1){
    for (const table of state.room.tables){
      if (table.id == table_moving.id){
        const point = new DOMPoint(event.clientX, event.clientY)
        const { x, y } = point.matrixTransform(elements.roomSvg.getScreenCTM().inverse())
        table.x = x-table_moving.x_diff
        table.y = y-table_moving.y_diff
        renderRoom(elements.roomSvg, state.room, state.students, state.assignments)
      }
    }

  }

})

elements.roomSvg.addEventListener("mousedown", (event) => {
  for (const table of state.room.tables){
    const point = new DOMPoint(event.clientX, event.clientY)
    const { x, y } = point.matrixTransform(elements.roomSvg.getScreenCTM().inverse())
    if (table.x < x && table.x+table.width > x && 
      table.y < y && table.y+table.height > y
    ){
      table_moving.x_diff = x - table.x
      table_moving.y_diff = y - table.y
      table_moving.id = table.id
    }
  }
  
  event.clientX})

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

render();
showStatus("Beispielprojekt geladen.");
