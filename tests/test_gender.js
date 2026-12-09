import assert from "node:assert/strict";
import test from "node:test";
import { classData, readClass } from "../js/storage.js";
import { importStudents, setStudentDetails } from "../js/students.js";
import { generateSeating, getCourseConflicts, getSeatingConflicts } from "../js/seating.js";

const students = [
  { id: "adam", gender: "M" },
  { id: "ben", gender: "M" },
  { id: "clara", gender: "F" },
  { id: "dana", gender: "F" }
];
const seats = [
  { id: "front-left", tableId: "front", y: 100 },
  { id: "front-right", tableId: "front", y: 100 },
  { id: "rear-left", tableId: "rear", y: 250 },
  { id: "rear-right", tableId: "rear", y: 250 }
];

test("imports M and F with or without a course and preserves saved values and the preference", () => {
  const roster = importStudents([], [
    { vorname: "Anna", name: "Bauer", gender: " f ", qualityGrade: "+" },
    { vorname: "Ben", name: "Weber", gender: " X " }
  ]);
  const updated = importStudents(roster, [
    { vorname: "Anna", name: "Bauer", kurs: "IF1", gender: "" },
    { vorname: "Ben", name: "Weber", kurs: "IF1", gender: "m" }
  ]);
  assert.deepEqual(roster.map(student => student.gender), ["F", undefined]);
  assert.deepEqual(updated.map(student => student.gender), ["F", "M"]);
  assert.equal(updated[0].qualityGrade, "+");
  assert.deepEqual(updated[0].courses, ["IF1"]);
  const old = readClass({ className: "Klasse", students: roster });
  assert.equal(old.preferMixedNeighbors, false);
  const saved = classData({ ...old, students: updated, preferMixedNeighbors: true });
  assert.deepEqual(readClass(JSON.parse(JSON.stringify(saved))), saved);
});

test("edits and clears manual course memberships and gender while preserving other student data", () => {
  const roster = [{ id: "adam", name: "Adam Baum", gender: "M", qualityGrade: "+" }];
  const state = { students: roster };
  setStudentDetails(state, "adam", { gender: "D", courses: [" Mathe ", "mathe", "", " Geschichte "] });
  assert.deepEqual(state.students, [{ ...roster[0], gender: "D", courses: ["Mathe", "Geschichte"] }]);
  assert.equal(roster[0].gender, "M");
  assert.throws(() => setStudentDetails(state, "adam", { gender: "", courses: ["a".repeat(121)] }), /Kursname/);
  const saved = classData(readClass({ className: "Klasse", ...state, preferBalancedPerformance: true }));
  assert.equal(saved.preferBalancedPerformance, true);
  assert.deepEqual(readClass(JSON.parse(JSON.stringify(saved))), saved);

  setStudentDetails(state, "adam", { gender: "", courses: [] });
  assert.deepEqual(state.students, [{ id: "adam", name: "Adam Baum", qualityGrade: "+" }]);
});

test("mixes both tables when enabled and keeps a fixed seat", t => {
  t.mock.method(Math, "random", () => 0.999);
  const fixedAssignments = { "front-left": "adam" };
  const original = generateSeating(students, seats, { fixedAssignments });
  assert.equal(original["front-right"], "ben");
  const plan = generateSeating(students, seats, { fixedAssignments, preferMixedNeighbors: true });
  const genders = new Map(students.map(student => [student.id, student.gender]));
  assert.equal(plan["front-left"], "adam");
  assert.notEqual(genders.get(plan["front-left"]), genders.get(plan["front-right"]));
  assert.notEqual(genders.get(plan["rear-left"]), genders.get(plan["rear-right"]));
});

test("can move to an empty neighboring seat at the same depth and fills the front row first", t => {
  t.mock.method(Math, "random", () => 0.999);
  const plan = generateSeating([students[0], students[2]], [
    { id: "single", tableId: "single", y: 100 }, ...seats
  ], { preferMixedNeighbors: true });
  assert.deepEqual(Object.keys(plan).sort(), ["front-left", "front-right"]);
});

test("keeps a fulfilled wish, a course separation and a veto even if mixing is impossible", t => {
  t.mock.method(Math, "random", () => 0.999);
  const fixedAssignments = { "front-left": "adam" };
  const wishPairs = [["adam", "ben"]];
  const coursePairs = [["ben", "dana"]];
  const vetoPairs = [["adam", "clara"]];
  const plan = generateSeating(students, seats, {
    fixedAssignments, wishPairs, coursePairs, vetoPairs, preferMixedNeighbors: true
  });
  assert.equal(plan["front-left"], "adam");
  assert.equal(plan["front-right"], "ben");
  assert.deepEqual(getSeatingConflicts(plan, seats, wishPairs, vetoPairs), { wishes: [], vetoes: [] });
  assert.deepEqual(getCourseConflicts(plan, seats, coursePairs), []);
});
