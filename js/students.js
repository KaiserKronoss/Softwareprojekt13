// Team A: Schülerliste, Hinzufügen und Entfernen.
import { clearSeat } from "./seating.js";

export function renderStudents(listElement, students, assignments) {
  listElement.replaceChildren();
  const seated = new Set(Object.values(assignments));
  for (const student of students) {
    const item = document.createElement("li");
    const name = document.createElement("span");
    name.textContent = student.name;
    if (student.courses?.length) {
      const courses = document.createElement("small");
      courses.textContent = ` · ${student.courses.join(", ")}`;
      name.append(courses);
    }
    if (!seated.has(student.id)) name.classList.add("unseated");
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "row-remove";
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

function comparisonKey(value) {
  return value.trim().replace(/\s+/g, " ").normalize("NFC").toLowerCase();
}

export function importStudents(students, people) {
  const isCourseList = people.some(({ kurs }) => kurs?.trim());
  const draft = { students: [...students] };
  const byName = new Map();
  if (isCourseList) {
    for (const [index, student] of students.entries()) {
      const key = comparisonKey(student.name);
      byName.set(key, byName.has(key) ? -1 : index);
    }
  }

  for (const { vorname, name, kurs } of people) {
    const fullName = `${vorname} ${name}`.trim();
    if (!isCourseList) {
      addStudent(draft, fullName);
      continue;
    }

    const key = comparisonKey(fullName);
    let index = byName.get(key);
    if (index === -1) throw new Error(`Der Name „${fullName}“ ist mehrfach vorhanden und kann keinem Kurs eindeutig zugeordnet werden.`);
    if (index === undefined) {
      index = draft.students.length;
      addStudent(draft, fullName);
      byName.set(key, index);
    }
    const course = kurs?.trim();
    if (!course) continue;
    if (course.length > 120) throw new Error("Ein Kursname darf höchstens 120 Zeichen haben.");
    const courseKey = comparisonKey(course);
    const student = draft.students[index];
    const courses = student.courses ?? [];
    if (!courses.some(item => comparisonKey(item) === courseKey)) {
      draft.students[index] = { ...student, courses: [...courses, course] };
    }
  }
  return draft.students;
}

export function getCoursePairs(students) {
  const membersByCourse = new Map();
  const pairs = [];
  for (const student of students) {
    const partners = new Set();
    for (const course of new Set(student.courses?.map(comparisonKey))) {
      const members = membersByCourse.get(course) ?? [];
      for (const member of members) partners.add(member);
      members.push(student.id);
      membersByCourse.set(course, members);
    }
    for (const partner of partners) pairs.push([partner, student.id]);
  }
  return pairs;
}

export function removeStudent(state, id) {
  state.students = state.students.filter(student => student.id !== id);
  state.wishPairs = state.wishPairs.filter(pair => !pair.includes(id));
  state.vetoPairs = state.vetoPairs.filter(pair => !pair.includes(id));
  const seatId = Object.keys(state.assignments).find(seat => state.assignments[seat] === id);
  if (seatId) clearSeat(state, seatId);
}
