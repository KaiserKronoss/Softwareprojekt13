import assert from "node:assert/strict";
import test from "node:test";
import { classData, importData, readClass } from "../js/storage.js";
import { importStudents, setStudentGrade } from "../js/students.js";

const anna = { vorname: "Anna", name: "Bauer" };
const ben = { vorname: "Ben", name: "Weber" };

test("imports both grades independently and keeps existing grades for empty course cells", () => {
  const students = importStudents([], [{ ...anna, qualityGrade: "++", quantityGrade: "0" }, ben]);
  assert.deepEqual(students, [
    { id: "student-1", name: "Anna Bauer", qualityGrade: "++", quantityGrade: "0" },
    { id: "student-2", name: "Ben Weber" }
  ]);

  const course = importStudents(students, [
    { ...anna, kurs: "Mathe" }, { ...ben, kurs: "Mathe", quantityGrade: "-" }
  ]);
  const revised = importStudents(course, [
    { ...anna, qualityGrade: "+" }, { ...ben, kurs: "Mathe" }
  ]);
  assert.deepEqual(revised, [
    { id: "student-1", name: "Anna Bauer", courses: ["Mathe"], qualityGrade: "+", quantityGrade: "0" },
    { id: "student-2", name: "Ben Weber", courses: ["Mathe"], quantityGrade: "-" }
  ]);
  assert.equal(course[0].qualityGrade, "++");
  assert.throws(() => importStudents(course, [{ ...anna, kurs: "Mathe", quantityGrade: "+++" }]), /Quantität/);
});

test("edits or clears one grade without changing the other grade or prior snapshot", () => {
  const students = importStudents([], [{ ...anna, kurs: "Mathe", quantityGrade: "+" }]);
  const state = { students };
  setStudentGrade(state, "student-1", "qualityGrade", "--");
  assert.equal(students[0].qualityGrade, undefined);
  assert.equal(state.students[0].qualityGrade, "--");
  assert.equal(state.students[0].quantityGrade, "+");
  assert.throws(() => setStudentGrade(state, "student-1", "qualityGrade", 4.5), /Qualität/);
  assert.throws(() => setStudentGrade(state, "student-1", "name", "+"), /Notenfeld/);
  setStudentGrade(state, "student-1", "qualityGrade", undefined);
  assert.deepEqual(state.students, students);
});

test("round-trips both optional grades and validates saved grade values", async () => {
  const students = importStudents([], [{ ...anna, qualityGrade: "0", quantityGrade: "+" }, ben]);
  const saved = classData(readClass({ className: "Klasse", students }));
  const restored = await importData({
    text: async () => JSON.stringify({ type: "class", version: 1, ...saved })
  }, "class");
  assert.deepEqual(restored, saved);
  assert.throws(() => readClass({ ...saved, students: [{ ...students[0], qualityGrade: 0 }] }), /Qualität/);
});

test("migrates legacy grades to quality and keeps explicit quality grades", () => {
  const students = [1, 2, 3, 4, 5, 6].map(grade => ({ id: `student-${grade}`, name: `Schüler ${grade}`, grade }));
  const migrated = readClass({ className: "Klasse", students }).students;
  assert.deepEqual(migrated.map(student => student.qualityGrade), ["++", "+", "0", "0", "-", "--"]);
  assert.ok(migrated.every(student => !("grade" in student) && !("quantityGrade" in student)));
  assert.equal(readClass({ className: "Klasse", students: [{ ...students[0], qualityGrade: "+" }] })
    .students[0].qualityGrade, "+");
});
