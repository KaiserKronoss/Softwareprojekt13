// Team A: Schülerliste, Hinzufügen und Entfernen.
import { clearSeat } from "./seating.js";

export function renderStudents(listElement, students, assignments) {
  listElement.replaceChildren();
  const seated = new Set(Object.values(assignments));
  for (const student of students) {
    const item = document.createElement("li");
    const name = document.createElement("span");
    name.textContent = student.name;
    if (!seated.has(student.id)) name.classList.add("unseated");
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "remove-button";
    remove.dataset.studentId = student.id;
    remove.setAttribute("aria-label", `${student.name} entfernen`);
    remove.textContent = "×";
    item.append(name, remove);
    listElement.append(item);
  }
}

export function addStudent(state, name) {
  name = name.trim();
  if (!name) throw new Error("Bitte einen Namen eingeben.");
  if (name.length > 120) throw new Error("Ein Name darf höchstens 120 Zeichen haben.");
  let number = state.students.length + 1;
  while (state.students.some(student => student.id === `student-${number}`)) number++;
  state.students.push({ id: `student-${number}`, name });
}

export function removeStudent(state, id) {
  state.students = state.students.filter(student => student.id !== id);
  state.wishPairs = state.wishPairs.filter(pair => !pair.includes(id));
  state.vetoPairs = state.vetoPairs.filter(pair => !pair.includes(id));
  const seatId = Object.keys(state.assignments).find(seat => state.assignments[seat] === id);
  if (seatId) clearSeat(state, seatId);
}
