import assert from "node:assert/strict";
import test from "node:test";
import { classData, importData, readClass } from "../js/storage.js";
import { getCoursePairs, importStudents } from "../js/students.js";

const existing = [{ id: "student-1", name: "Anna Bauer" }];
const anna = { vorname: "Anna", name: "Bauer" };
const ben = { vorname: "Ben", name: "Müller" };
const clara = { vorname: "Clara", name: "Wagner" };

test("imports several courses and keeps one student with multiple memberships", () => {
  const math = importStudents(existing, [anna, ben, ben], "Mathe");
  const both = importStudents(math, [{ ...anna, name: "BAUER" }, clara], "Physik");
  const repeated = importStudents(both, [anna, ben], " mathe ");

  assert.deepEqual(existing, [{ id: "student-1", name: "Anna Bauer" }]);
  assert.deepEqual(repeated, [
    { id: "student-1", name: "Anna Bauer", courses: ["Mathe", "Physik"] },
    { id: "student-2", name: "Ben Müller", courses: ["Mathe"] },
    { id: "student-3", name: "Clara Wagner", courses: ["Physik"] }
  ]);
  assert.deepEqual(getCoursePairs(repeated), [["student-1", "student-2"], ["student-1", "student-3"]]);
  assert.equal(getCoursePairs(importStudents(repeated, [anna, ben], "Chemie")).length, 2);
});

test("plain import still appends students and named import rejects ambiguous matches", () => {
  const repeated = importStudents(existing, [anna]);
  assert.equal(repeated.length, 2);
  assert.deepEqual(getCoursePairs(repeated), []);
  assert.throws(() => importStudents(repeated, [clara, anna], "Mathe"), /mehrfach vorhanden/);
  assert.deepEqual(repeated, [
    { id: "student-1", name: "Anna Bauer" },
    { id: "student-2", name: "Anna Bauer" }
  ]);
});

test("keeps course memberships and the option in class files and accepts old files", async () => {
  const legacy = { className: "Klasse", students: existing };
  const project = readClass(legacy);
  assert.equal(project.separateCourses, false);
  assert.deepEqual(project.students, existing);

  const students = importStudents(existing, [anna, ben], "Mathe");
  const saved = classData({ ...project, students, separateCourses: true });
  const restored = await importData({
    text: async () => JSON.stringify({ type: "class", version: 1, ...saved })
  }, "class");
  assert.deepEqual(restored, saved);
});
