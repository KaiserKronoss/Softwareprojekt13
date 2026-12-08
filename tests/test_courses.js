import assert from "node:assert/strict";
import test from "node:test";
import { classData, importData, readClass } from "../js/storage.js";
import { getCoursePairs, importStudents } from "../js/students.js";
import { createLayout, getSeatsWithNeighbors } from "../js/rooms.js";
import { generateSeating, getCourseConflicts } from "../js/seating.js";

const existing = [{ id: "student-1", name: "Anna Bauer" }];
const anna = { vorname: "Anna", name: "Bauer" };
const ben = { vorname: "Ben", name: "Müller" };
const clara = { vorname: "Clara", name: "Wagner" };

test("imports several courses and keeps one student with multiple memberships", () => {
  const first = importStudents(existing, [
    { ...anna, kurs: "Mathe" }, { ...ben, kurs: "Mathe" }, { ...clara, kurs: "Physik" }
  ]);
  const both = importStudents(first, [
    { ...anna, name: "BAUER", kurs: "Physik" },
    { ...anna, kurs: " mathe " }, { ...ben, kurs: "Mathe" }
  ]);

  assert.deepEqual(existing, [{ id: "student-1", name: "Anna Bauer" }]);
  assert.deepEqual(both, [
    { id: "student-1", name: "Anna Bauer", courses: ["Mathe", "Physik"] },
    { id: "student-2", name: "Ben Müller", courses: ["Mathe"] },
    { id: "student-3", name: "Clara Wagner", courses: ["Physik"] }
  ]);
  assert.deepEqual(getCoursePairs(both), [["student-1", "student-2"], ["student-1", "student-3"]]);
  assert.equal(getCoursePairs(importStudents(both, [{ ...anna, kurs: "Chemie" }, { ...ben, kurs: "Chemie" }])).length, 2);
});

test("plain import still appends students and course import rejects ambiguous matches", () => {
  const repeated = importStudents(existing, [anna]);
  assert.equal(repeated.length, 2);
  assert.deepEqual(getCoursePairs(repeated), []);
  assert.throws(() => importStudents(repeated, [{ ...clara, kurs: "Mathe" }, { ...anna, kurs: "Mathe" }]), /mehrfach vorhanden/);
  assert.deepEqual(repeated, [
    { id: "student-1", name: "Anna Bauer" },
    { id: "student-2", name: "Anna Bauer" }
  ]);
});

test("blank course cells do not create memberships in a mixed file", () => {
  const students = importStudents(existing, [
    { ...anna, kurs: " " }, { ...ben, kurs: "Physik" }, { ...clara, kurs: "" }
  ]);
  assert.deepEqual(students, [
    existing[0],
    { id: "student-2", name: "Ben Müller", courses: ["Physik"] },
    { id: "student-3", name: "Clara Wagner" }
  ]);
  assert.deepEqual(getCoursePairs(students), []);
});

test("keeps course memberships and the option in class files and accepts old files", async () => {
  const legacy = { className: "Klasse", students: existing };
  const project = readClass(legacy);
  assert.equal(project.separateCourses, false);
  assert.deepEqual(project.students, existing);

  const students = importStudents(existing, [{ ...anna, kurs: "Mathe" }, { ...ben, kurs: "Mathe" }]);
  const saved = classData({ ...project, students, separateCourses: true });
  const restored = await importData({
    text: async () => JSON.stringify({ type: "class", version: 1, ...saved })
  }, "class");
  assert.deepEqual(restored, saved);
});

test("separates a full class with overlapping courses in the row layout", t => {
  const people = Array.from({ length: 28 }, (_, index) => ({
    vorname: "Schüler", name: String(index), kurs: ["Mathe", "Bio", "Kunst"][index % 3]
  }));
  const club = people.filter((_, index) => index % 4 === 0).map(person => ({ ...person, kurs: "AG" }));
  const students = importStudents(importStudents([], people), club);
  const coursePairs = getCoursePairs(students);
  const room = createLayout({ widthCm: 1000, heightCm: 1000, tables: [] }, "rows");
  const seats = getSeatsWithNeighbors(room);
  t.mock.method(Math, "random", () => 0.999);

  const assignments = generateSeating(students, seats, { coursePairs });

  assert.equal(Object.keys(assignments).length, students.length);
  assert.deepEqual(getCourseConflicts(assignments, seats, coursePairs), []);
});
