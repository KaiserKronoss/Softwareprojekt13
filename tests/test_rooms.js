import assert from "node:assert/strict";
import test from "node:test";
import {
  addRoomObject, fitRoomObject, getRoomObjectPlacementError, getTablePlacementError, ROOM_OBJECT_TYPES
} from "../js/rooms.js";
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

test("adds and reloads Aula objects with their own dimensions and orientation", () => {
  const aula = { ...room, widthCm: 1200, heightCm: 900, objects: [] };
  const types = Object.entries(ROOM_OBJECT_TYPES).filter(([type]) => type !== "board");
  for (const [index, [type, { width, height }]] of types.entries()) {
    addRoomObject(aula, { type, width, height, x: 40 + (index % 3) * 360, y: 120 + Math.floor(index / 3) * 260 });
  }
  assert.equal(aula.objects.length, 9);
  assert.deepEqual(aula.objects[0], {
    id: "fluegel-1", type: "fluegel", width: 274, height: 156, x: 40, y: 120, rotation: 0
  });
  const marimba = fitRoomObject(aula, { ...aula.objects[1], width: 203, rotation: 90 });
  aula.objects[1] = marimba;
  assert.deepEqual(readRoom(aula).objects, aula.objects);
});

test("reports overlaps with Aula objects and uses their room footprint", () => {
  const speaker = { id: "lautsprecher-1", type: "lautsprecher", x: 220, y: 120, width: 40, height: 40 };
  const table = { id: "table-1", x: 200, y: 100, width: 80, height: 50, seats: [], rotation: 0 };
  assert.match(getRoomObjectPlacementError({ ...room, tables: [table] }, speaker), /^Lautsprecher überlappt/);
  assert.match(getTablePlacementError({ ...room, objects: [speaker] }, [table]), /Raumobjekt/);
});
