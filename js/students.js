// Team A: Schülerliste, Hinzufügen und Entfernen.
import { clearSeat } from "./seating.js";
import { STUDENT_GRADE_FIELDS, STUDENT_GRADES } from "./student-grades.js";

export { STUDENT_GRADE_FIELDS, STUDENT_GRADES } from "./student-grades.js";
export const STUDENT_GENDERS = { F: "Weiblich", M: "Männlich", D: "Divers" };
const LEGACY_GRADES = ["++", "+", "0", "0", "-", "--"];

export function readStudentGender(value) {
  const gender = typeof value === "string" ? value.trim().toUpperCase() : "";
  return Object.hasOwn(STUDENT_GENDERS, gender) ? { gender } : {};
}

export function legacyGradeToSymbol(grade) {
  return Number.isInteger(grade) ? LEGACY_GRADES[grade - 1] : undefined;
}

function checkGrade(field, grade) {
  if (grade !== undefined && !STUDENT_GRADES.includes(grade)) {
    throw new Error(`Ungültige Note für ${STUDENT_GRADE_FIELDS[field]}. Erlaubt sind --, -, 0, + und ++.`);
  }
}

export function readStudentGrades(data) {
  const grades = {};
  for (const field of Object.keys(STUDENT_GRADE_FIELDS)) {
    let grade = data[field];
    if (field === "qualityGrade" && grade === undefined && data.grade !== undefined) {
      grade = legacyGradeToSymbol(data.grade) ?? data.grade;
    }
    checkGrade(field, grade);
    if (grade !== undefined) grades[field] = grade;
  }
  return grades;
}

export function renderStudents(listElement, students) {
  listElement.replaceChildren();
  for (const student of students) {
    const item = document.createElement("li");
    const name = document.createElement("span");
    name.textContent = student.name;
    const details = [STUDENT_GENDERS[student.gender], ...(student.courses ?? [])].filter(Boolean);
    if (details.length) {
      const description = document.createElement("small");
      description.textContent = ` · ${details.join(", ")}`;
      name.append(description);
    }
    const grades = document.createElement("div");
    grades.className = "student-grades";
    for (const [field, label] of Object.entries(STUDENT_GRADE_FIELDS)) {
      const caption = `Einschätzung ${label}`;
      const control = document.createElement("div");
      control.className = "student-grade";
      const gradeLabel = document.createElement("label");
      gradeLabel.textContent = `${caption}: `;
      const grade = document.createElement("input");
      grade.type = "range";
      grade.id = `grade-${student.id}-${field}`;
      grade.min = "-1";
      grade.max = String(STUDENT_GRADES.length - 1);
      grade.step = "1";
      grade.value = String(STUDENT_GRADES.indexOf(student[field]));
      grade.dataset.studentId = student.id;
      grade.dataset.gradeField = field;
      grade.setAttribute("aria-label", `${caption} für ${student.name}`);
      gradeLabel.htmlFor = grade.id;

      const value = document.createElement("span");
      value.className = "student-grade-value";
      value.setAttribute("aria-hidden", "true");
      function showGradeValue() {
        const symbol = STUDENT_GRADES[grade.valueAsNumber];
        const text = symbol ?? "Keine Auswahl";
        value.textContent = text;
        value.classList.toggle("has-grade", symbol !== undefined);
        grade.setAttribute("aria-valuetext", text);
      }
      grade.addEventListener("input", showGradeValue);
      showGradeValue();
      gradeLabel.append(value);
      control.append(gradeLabel, grade);
      grades.append(control);
    }

    const actions = document.createElement("div");
    actions.className = "student-row-actions";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "outline";
    edit.dataset.studentId = student.id;
    edit.dataset.studentAction = "edit";
    edit.setAttribute("aria-label", `${student.name} bearbeiten`);
    edit.setAttribute("aria-haspopup", "dialog");
    edit.textContent = "Bearbeiten";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "row-remove";
    remove.dataset.studentId = student.id;
    remove.dataset.studentAction = "remove";
    remove.setAttribute("aria-label", `${student.name} entfernen`);
    remove.textContent = "×";
    actions.append(edit, remove);
    item.append(name, actions, grades);
    listElement.append(item);
  }
}

export function addStudent(state, name, data = {}) {
  name = name.trim();
  if (!name) throw new Error("Bitte einen Namen eingeben.");
  if (name.length > 120) throw new Error("Ein Name darf höchstens 120 Zeichen haben.");
  const grades = readStudentGrades(data);
  let number = state.students.length + 1;
  while (state.students.some(student => student.id === `student-${number}`)) number++;
  state.students.push({ id: `student-${number}`, name, ...grades, ...readStudentGender(data.gender) });
}

export function setStudentGrade(state, id, field, grade) {
  if (!Object.hasOwn(STUDENT_GRADE_FIELDS, field)) throw new Error("Notenfeld nicht gefunden.");
  checkGrade(field, grade);
  const index = state.students.findIndex(student => student.id === id);
  if (index === -1) throw new Error("Schüler nicht gefunden.");
  const updated = { ...state.students[index] };
  if (grade === undefined) delete updated[field];
  else updated[field] = grade;
  state.students = state.students.with(index, updated);
}

function comparisonKey(value) {
  return value.trim().replace(/\s+/g, " ").normalize("NFC").toLowerCase();
}

export function setStudentDetails(state, id, { gender, courses }) {
  const index = state.students.findIndex(student => student.id === id);
  if (index === -1) throw new Error("Schüler nicht gefunden.");
  const uniqueCourses = new Map();
  for (const name of courses) {
    const course = name.trim();
    if (!course) continue;
    if (course.length > 120) throw new Error("Ein Kursname darf höchstens 120 Zeichen haben.");
    const key = comparisonKey(course);
    if (!uniqueCourses.has(key)) uniqueCourses.set(key, course);
  }
  const updated = { ...state.students[index] };
  delete updated.gender;
  delete updated.courses;
  Object.assign(updated, readStudentGender(gender));
  if (uniqueCourses.size) updated.courses = [...uniqueCourses.values()];
  state.students = state.students.with(index, updated);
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

  for (const person of people) {
    const { vorname, name, kurs } = person;
    const fullName = `${vorname} ${name}`.trim();
    if (!isCourseList) {
      addStudent(draft, fullName, person);
      continue;
    }

    const grades = readStudentGrades(person);
    const gender = readStudentGender(person.gender);
    const key = comparisonKey(fullName);
    let index = byName.get(key);
    if (index === -1) throw new Error(`Der Name „${fullName}“ ist mehrfach vorhanden und kann keinem Kurs eindeutig zugeordnet werden.`);
    if (index === undefined) {
      index = draft.students.length;
      addStudent(draft, fullName);
      byName.set(key, index);
    }
    const course = kurs?.trim();
    if (course?.length > 120) throw new Error("Ein Kursname darf höchstens 120 Zeichen haben.");
    const courseKey = comparisonKey(course ?? "");
    const student = draft.students[index];
    const courses = student.courses ?? [];
    const addCourse = courseKey && !courses.some(item => comparisonKey(item) === courseKey);
    if (addCourse || Object.keys(grades).length || gender.gender) {
      draft.students[index] = {
        ...student,
        ...(addCourse ? { courses: [...courses, course] } : {}),
        ...grades,
        ...gender
      };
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
