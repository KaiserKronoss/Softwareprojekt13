import assert from "node:assert/strict";
import test from "node:test";
import { getRoomObjectPlacementError, getTablePlacementError, fitRoomObject } from "../js/rooms.js";
import { readRoom } from "../js/storage.js";

const board = { id: "board-1", type: "board", x: 100, y: 12, width: 230, height: 42 };
const room = { name: "Raum", widthCm: 450, heightCm: 600, tables: [], objects: [board] };

test("loads older boards as horizontal and preserves stored directions", () => {
  assert.deepEqual(readRoom(room).objects, [{ ...board, rotation: 0 }]);

  const rotated = { ...board, rotation: 270, y: 150 };
  assert.deepEqual(readRoom({ ...room, objects: [rotated] }).objects, [rotated]);
  assert.throws(() => readRoom({ ...room, objects: [{ ...board, rotation: 45 }] }), /90°/);
});

test("fits and checks a board against its rotated outline", () => {
  const rotated = fitRoomObject(room, { ...board, rotation: 90 });
  assert.equal(rotated.y, 100);
  assert.throws(() => fitRoomObject({ ...room, heightCm: 200 }, rotated), /passt so nicht/);

  const table = { id: "table-1", x: 210, y: 150, width: 80, height: 50, seats: [], rotation: 0 };
  assert.match(getRoomObjectPlacementError({ ...room, tables: [table] }, rotated), /Tischplatte/);
  assert.match(getTablePlacementError({ ...room, objects: [rotated] }, [table]), /Tischplatte/);
  assert.equal(getTablePlacementError(room, [table]), "");
});
