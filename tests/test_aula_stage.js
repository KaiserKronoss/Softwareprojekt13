import assert from "node:assert/strict";
import test from "node:test";
import { AULA_STAGE, createLayout, getRoomPlacementConflicts, getSeats, getSeatsWithNeighbors } from "../js/rooms.js";
import { generateSeating, placeStudent } from "../js/seating.js";
import { classData, readClass } from "../js/storage.js";

test("builds the three stage ensembles within the preset bounds without collisions", () => {
  for (const [layout, stands, chairs, standingPlaces, percussion] of [
    ["ensemble", 31, 29, 8, ["marimba", "schlagzeug"]],
    ["ensemble-shared", 18, 36, 0, []],
    ["ensemble-single", 24, 24, 0, []]
  ]) {
    const room = createLayout({ ...AULA_STAGE, tables: [], objects: [] }, layout);
    assert.equal(room.widthCm, 1070);
    assert.equal(room.heightCm, 640);
    assert.equal(room.tables.length, 0);
    assert.equal(room.objects.filter(object => object.type === "notenstaender").length, stands);
    assert.equal(room.objects.filter(object => object.type === "stehplatz").length, standingPlaces);
    const seats = getSeatsWithNeighbors(room);
    assert.equal(seats.length, chairs + standingPlaces);
    const conductor = room.objects.find(object => object.type === "pult");
    assert.equal(conductor.rotation, 270, "The straight edge of the podium faces the audience");
    assert.ok(seats.every(seat => seat.y < conductor.y + conductor.height / 2));
    assert.ok(room.objects.filter(object => percussion.includes(object.type)).every(object => object.y < conductor.y));
    assert.deepEqual(room.objects.filter(object => ["marimba", "schlagzeug"].includes(object.type))
      .map(object => object.type), percussion);
    assert.equal(getRoomPlacementConflicts(room).message, "");
    for (const object of room.objects) {
      assert.ok(object.x >= 0 && object.x + object.width <= room.widthCm);
      assert.ok(object.y >= 0 && object.y + object.height <= room.heightCm);
    }
  }
  assert.throws(() => createLayout({ ...AULA_STAGE, widthCm: 900 }, "ensemble"), /Aulabühne auswählen/);
});

test("each percussion instrument has a matching place centered behind it", () => {
  const room = createLayout({ ...AULA_STAGE, tables: [], objects: [] }, "ensemble");
  for (const [instrument, place] of [["marimba", "stehplatz"], ["schlagzeug", "sitzplatz"]]) {
    const target = room.objects.find(object => object.type === instrument);
    assert.ok(room.objects.some(object => object.type === place
      && object.x + object.width / 2 === target.x + target.width / 2
      && object.y + object.height <= target.y));
  }
});

test("fills the first stage places from the audience side", () => {
  const room = createLayout({ ...AULA_STAGE, tables: [], objects: [] }, "ensemble");
  const seats = getSeatsWithNeighbors(room);
  const assignments = generateSeating([{ id: "ada", name: "Ada Beispiel" }], seats);
  assert.equal(seats.find(seat => Object.hasOwn(assignments, seat.id)).y, Math.max(...seats.map(seat => seat.y)));
});

test("stage chairs support neighbor rules, fixed seats and saving a class plan", () => {
  const room = createLayout({ ...AULA_STAGE, tables: [], objects: [] }, "ensemble-shared");
  const seats = getSeatsWithNeighbors(room);
  const [first, second] = seats;
  assert.ok(first.neighborSeatIds.has(second.id));
  assert.ok(second.neighborSeatIds.has(first.id));
  const students = [{ id: "ada", name: "Ada Beispiel" }, { id: "ben", name: "Ben Beispiel" }];
  const fixedAssignments = { [first.id]: "ada" };
  const wishPairs = [["ada", "ben"]];
  const assignments = generateSeating(students, seats, { fixedAssignments, wishPairs });
  assert.equal(assignments[first.id], "ada");
  const saved = classData({
    ...readClass({ className: "Ensemble", students, wishPairs }),
    room, assignments, fixedSeats: [first.id]
  });
  assert.deepEqual(readClass(JSON.parse(JSON.stringify(saved))), saved);
});

test("standing places accept manual assignments and retain them when saved", () => {
  const room = createLayout({ ...AULA_STAGE, tables: [], objects: [] }, "ensemble");
  const place = room.objects.find(object => object.type === "stehplatz");
  assert.ok(getSeats(room).some(seat => seat.id === place.id));
  const state = { className: "Ensemble", students: [{ id: "ada", name: "Ada Beispiel" }], room, assignments: {}, fixedSeats: [] };
  placeStudent(state, place.id, "ada");
  const restored = readClass(JSON.parse(JSON.stringify(classData(state)))).seatingPlan;
  assert.equal(restored.assignments[place.id], "ada");
  assert.deepEqual(restored.fixedSeats, [place.id]);
});

test("random distribution fills all eight standing places in a full ensemble", () => {
  const room = createLayout({ ...AULA_STAGE, tables: [], objects: [] }, "ensemble");
  const students = Array.from({ length: 37 }, (_, i) => ({ id: `s${i}`, name: `Person ${i}` }));
  const assignments = generateSeating(students, getSeatsWithNeighbors(room));
  assert.equal(new Set(Object.values(assignments)).size, students.length);
  for (const place of room.objects.filter(object => object.type === "stehplatz")) {
    assert.ok(assignments[place.id]);
  }
});
