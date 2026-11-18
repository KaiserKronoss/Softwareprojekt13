// Team A: Schülerliste, Hinzufügen, Löschen. Erst einfache Funktionen, dann UI erweitern.
export function renderStudents(listElement, students) {
  listElement.replaceChildren();
  for (const student of students) {
    const item = document.createElement("li");
    item.textContent = student.name;
    listElement.append(item);
  }
}

export function addStudent(state, name) {
  name = name.trim();
  if (!name) throw new Error("Bitte einen Namen eingeben.");
  let number = state.students.length + 1;
  while (state.students.some(student => student.id === `student-${number}`)) number++;
  state.students.push({ id: `student-${number}`, name });
}
