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
  // TODO A1: Namen prüfen, eindeutige ID vergeben und Schüler hinzufügen.
  throw new Error("Noch offen: Schüler hinzufügen (Ticket A1).");
}
