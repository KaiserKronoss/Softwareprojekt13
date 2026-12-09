import assert from "node:assert/strict";
import test from "node:test";
import { createLayout } from "../js/rooms.js";
import { classData, importData, readClass } from "../js/storage.js";

const room = createLayout({ name: "Klassenraum", widthCm: 700, heightCm: 900, objects: [] }, "rows", 2);
const students = [{ id: "ada", name: "Ada Beispiel" }, { id: "ben", name: "Ben Beispiel" }];
const className = "Testklasse";

test("saves a class with its room, seat assignments and fixed seats", async () => {
  const project = {
    ...readClass({ className, students }),
    room,
    assignments: { "seat-1": "ada", "seat-4": "ben" },
    fixedSeats: ["seat-4"]
  };
  const saved = classData(project);
  assert.deepEqual(saved.seatingPlan, { room, assignments: project.assignments, fixedSeats: project.fixedSeats });
  const file = { text: async () => JSON.stringify({ type: "class", version: 1, ...saved }) };
  const restored = await importData(file, "class");
  assert.deepEqual(restored, saved);
  assert.deepEqual(classData(restored), saved);
});

test("accepts existing class files and keeps classes without assignments independent of the room", () => {
  const legacy = readClass({ className, students });
  assert.equal(legacy.seatingPlan, undefined);
  assert.deepEqual(classData({ ...legacy, room, assignments: {}, fixedSeats: [] }), legacy);
});

test("checks stored seat assignments against the class list and the saved room", () => {
  const readPlan = (assignments, fixedSeats = []) =>
    readClass({ className, students, seatingPlan: { room, assignments, fixedSeats } });

  assert.throws(() => readPlan({ "seat-5": "ada" }), /Sitzzuordnung/);
  assert.throws(() => readPlan({ "seat-1": "unbekannt" }), /Sitzzuordnung/);
  assert.throws(() => readPlan({ "seat-1": "ada", "seat-2": "ada" }), /Sitzzuordnung/);
  assert.throws(() => readPlan({ "seat-1": "ada" }, ["seat-2"]), /fixierten Plätze/);
});
