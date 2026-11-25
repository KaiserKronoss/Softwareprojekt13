import assert from "node:assert/strict";
import test from "node:test";
import { getSeats } from "../js/rooms.js";
import { generateSeating } from "../js/seating.js";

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

  const result = useRandomValues( () => (
    generateSeating(students, seats, { vetoPairs })
  ));

  const seatIdByStudent = Object.fromEntries(
    Object.entries(result).map(([seatId, studentId]) => [studentId, seatId])
  );
  const seatById = Object.fromEntries(seats.map(seat =[0.999, 0.999, 0.999]> [seat.id, seat]));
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
