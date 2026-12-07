import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_TABLE, getSeats, getSeatsWithNeighbors, snapTableMovement } from "../js/rooms.js";
import { generateSeating, getSeatingConflicts } from "../js/seating.js";

const students = [
  { id: "student-1", name: "Alice" },
  { id: "student-2", name: "Bob" },
  { id: "student-3", name: "Charlie" },
  { id: "student-4", name: "Dan" }
];

function seatsWithTables(tableIds) {
  return tableIds.map((tableId, index) => ({
    id: `seat-${index + 1}`,
    tableId
  }));
}

function doubleTable(id, x, y, rotation = 0) {
  return {
    ...DEFAULT_TABLE, id, x, y, rotation,
    seats: [{ id: `${id}-left`, x: 31.25, y: 91 }, { id: `${id}-right`, x: 93.75, y: 91 }]
  };
}

function useRandomValues(values, callback) {
  const originalRandom = Math.random;
  let index = 0;
  Math.random = () => values[index++] ?? 0;

  try {
    return callback();
  } finally {
    Math.random = originalRandom;
  }
}

test("assigns each student a unique existing seat without mutating inputs", () => {
  const seats = seatsWithTables(["table-1", "table-1", "table-2", "table-2"]);
  const originalStudents = structuredClone(students);
  const originalSeats = structuredClone(seats);

  const result = generateSeating(students, seats);

  assert.equal(Object.keys(result).length, students.length);
  assert.deepEqual(new Set(Object.keys(result)), new Set(seats.map(seat => seat.id)));
  assert.deepEqual(new Set(Object.values(result)), new Set(students.map(student => student.id)));
  assert.deepEqual(students, originalStudents);
  assert.deepEqual(seats, originalSeats);
});

test("throws when there are not enough seats", () => {
  assert.throws(
    () => generateSeating(students, seatsWithTables(["table-1", "table-1"])),
    /nicht genug Sitze/
  );
});

test("includes table identity when flattening room seats", () => {
  const room = {
    tables: [
      { id: "table-1", seats: [{ id: "seat-1" }] },
      { id: "table-2", seats: [{ id: "seat-2" }] }
    ]
  };

  assert.deepEqual(getSeats(room), [
    { id: "seat-1", tableId: "table-1" },
    { id: "seat-2", tableId: "table-2" }
  ]);
  assert.deepEqual(room.tables[0].seats, [{ id: "seat-1" }]);
});

test("prefers separating students in a veto pair", () => {
  const seats = seatsWithTables(["table-1", "table-1", "table-2", "table-2"]);
  const vetoPairs = [["student-1", "student-2"]];

  const result = useRandomValues([0.999, 0.999, 0.999], () => (
    generateSeating(students, seats, { vetoPairs })
  ));

  const seatIdByStudent = Object.fromEntries(
    Object.entries(result).map(([seatId, studentId]) => [studentId, seatId])
  );
  const seatById = Object.fromEntries(seats.map(seat => [seat.id, seat]));
  const firstSeat = seatById[seatIdByStudent["student-1"]];
  const secondSeat = seatById[seatIdByStudent["student-2"]];

  assert.notEqual(firstSeat.tableId, secondSeat.tableId);
});

test("prefers satisfying wish pairs when no veto pair is violated", () => {
  const seats = seatsWithTables(["table-1", "table-2", "table-2", "table-1"]);
  const wishPairs = [["student-1", "student-2"]];

  const result = useRandomValues([0.999, 0.999, 0.999], () => (
    generateSeating(students, seats, { wishPairs })
  ));

  const seatIdByStudent = Object.fromEntries(
    Object.entries(result).map(([seatId, studentId]) => [studentId, seatId])
  );
  const seatById = Object.fromEntries(seats.map(seat => [seat.id, seat]));
  const firstSeat = seatById[seatIdByStudent["student-1"]];
  const secondSeat = seatById[seatIdByStudent["student-2"]];

  assert.equal(firstSeat.tableId, secondSeat.tableId);
});

test("keeps a fixed seat and finds a valid plan when the random attempts all violate a veto", () => {
  const seats = seatsWithTables(["table-1", "table-1", "table-2", "table-2"]);
  const fixedAssignments = { "seat-1": "student-1" };
  const vetoPairs = [["student-1", "student-2"]];

  // With the free seats left in order every random attempt puts student-2 at seat-2.
  const assignments = useRandomValues(Array(3000).fill(0.999), () => (
    generateSeating(students, seats, { fixedAssignments, vetoPairs })
  ));

  assert.equal(assignments["seat-1"], "student-1");
  assert.notEqual(assignments["seat-2"], "student-2");
  assert.deepEqual(new Set(Object.values(assignments)), new Set(students.map(student => student.id)));
});

test("improves the best random plan when a wish can still be fulfilled", () => {
  const seats = seatsWithTables(["table-1", "table-1", "table-2", "table-2"]);
  const wishPairs = [["student-1", "student-3"]];

  const assignments = useRandomValues(Array(3000).fill(0.999), () => (
    generateSeating(students, seats, { wishPairs })
  ));

  assert.deepEqual(getSeatingConflicts(assignments, seats, wishPairs, []), { wishes: [], vetoes: [] });
});

test("keeps the best random plan when fixed places prevent satisfying a wish", () => {
  const seats = seatsWithTables(["table-1", "table-1", "table-2", "table-2"]);
  const fixedAssignments = { "seat-1": "student-1", "seat-3": "student-2" };
  const wishPairs = [["student-1", "student-2"]];

  const assignments = useRandomValues([0.999], () => (
    generateSeating(students, seats, { fixedAssignments, wishPairs })
  ));

  assert.equal(assignments["seat-1"], "student-1");
  assert.equal(assignments["seat-3"], "student-2");
  assert.equal(assignments["seat-2"], "student-3");
  assert.equal(assignments["seat-4"], "student-4");
});

test("reports an impossible veto instead of returning a conflicting plan", () => {
  const seats = seatsWithTables(["table-1", "table-1"]);
  const vetoPairs = [["student-1", "student-2"]];

  assert.throws(
    () => generateSeating(students.slice(0, 2), seats, { vetoPairs }),
    /keine gültige Verteilung/
  );
});

test("vetoes cover the same table and directly snapped tables", () => {
  const first = doubleTable("a", 100, 100);
  const second = doubleTable("b", 230, 100);
  const room = { widthCm: 800, heightCm: 600, tables: [first, second], objects: [] };
  const movement = snapTableMovement(room, [second], 0, 0);
  second.x += movement.x;
  second.y += movement.y;
  room.tables.push(
    doubleTable("c", 350, 100),
    doubleTable("d", 100, 166),
    doubleTable("e", 225, 165)
  );
  const seats = getSeatsWithNeighbors(room);
  const pair = [["student-1", "student-2"]];
  const assignmentsAt = seat => ({ "a-left": "student-1", [seat]: "student-2" });
  const vetoesAt = seat => getSeatingConflicts(assignmentsAt(seat), seats, [], pair).vetoes;

  assert.deepEqual(vetoesAt("a-right"), pair);
  assert.deepEqual(vetoesAt("b-right"), pair);
  assert.deepEqual(vetoesAt("c-left"), []);
  assert.deepEqual(vetoesAt("d-left"), []);
  assert.deepEqual(vetoesAt("e-left"), []);
  assert.throws(() => generateSeating(students.slice(0, 2), seats, {
    vetoPairs: pair,
    fixedAssignments: assignmentsAt("b-right")
  }), /benachbarten Tischen/);

  const choices = seats.filter(seat => ["a-left", "b-right", "c-left"].includes(seat.id));
  const assignments = useRandomValues(Array(1100).fill(0.999), () => (
    generateSeating(students.slice(0, 2), choices, {
      vetoPairs: pair,
      fixedAssignments: { "a-left": "student-1" }
    })
  ));
  assert.deepEqual(assignments, assignmentsAt("c-left"));
});

test("the search finds neighboring seats across rotated snapped tables", () => {
  const seats = getSeatsWithNeighbors({
    tables: [doubleTable("a", 100, 100, 90), doubleTable("b", 100, 225, 90)]
  });
  const wishPairs = [["student-1", "student-2"]];
  const fixedAssignments = { "a-right": "student-1", "a-left": "student-3" };
  const assignments = useRandomValues(Array(1100).fill(0), () => (
    generateSeating(students, seats, { fixedAssignments, wishPairs })
  ));

  assert.equal(assignments["b-left"], "student-2");
  assert.deepEqual(getSeatingConflicts(assignments, seats, wishPairs, []).wishes, []);
  assert.deepEqual(getSeatingConflicts({
    "a-right": "student-1", "b-right": "student-2"
  }, seats, wishPairs, []).wishes, wishPairs);
});
