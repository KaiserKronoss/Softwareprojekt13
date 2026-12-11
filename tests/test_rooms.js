import assert from "node:assert/strict";
import test from "node:test";
import {
  addRoomObject, createLayout, fitRoomObject, getRoomAlignmentGuides, getRoomItemsForMovement, getRoomObjectPlacementError, getRoomPlacementConflicts,
  getSeats, getTablePlacementError, getTableSeatPositions, ROOM_OBJECT_TYPES, roomWithItemPositions, updateRoomItemDimensions
} from "../js/rooms.js";
import { readRoom } from "../js/storage.js";

const board = { id: "board-1", type: "board", x: 100, y: 12, width: 230, height: 42 };
const room = { name: "Raum", widthCm: 450, heightCm: 600, tables: [], objects: [board] };

test("shows the current position from the lower-left corner and marks exact half meters", () => {
  const cabinet = { id: "cabinet-1", type: "cabinet", x: 65, y: 380, width: 70, height: 45 };
  const input = { ...room, widthCm: 480, heightCm: 640 };

  assert.deepEqual(getRoomAlignmentGuides(input, [cabinet]), [
    { axis: "x", value: 100, centimeters: 100, aligned: true },
    { axis: "y", value: 402.5, centimeters: 237.5, aligned: false }
  ]);
  assert.deepEqual(getRoomAlignmentGuides(input, [{ ...cabinet, x: 435, y: 30, width: 40 }]), [
    { axis: "x", value: 455, centimeters: 455, aligned: false },
    { axis: "y", value: 52.5, centimeters: 587.5, aligned: false }
  ]);
});

test("snaps a dragged object to half meters only below two centimeters", () => {
  const cabinet = { id: "cabinet-1", type: "cabinet", x: 65, y: 380, width: 70, height: 45 };
  const input = { ...room, heightCm: 640, objects: [cabinet] };
  const [snapped] = getRoomItemsForMovement(input, [cabinet], 1.5, -11);
  assert.equal(snapped.x, 65);
  assert.equal(snapped.y, 367.5);
  assert.ok(getRoomAlignmentGuides(input, [snapped]).every(guide => guide.aligned));
  const [outside] = getRoomItemsForMovement(input, [cabinet], 2, -10.5);
  assert.equal(outside.x, 67);
  assert.equal(outside.y, 369.5);
});

test("snaps a selection as a group and skips snapping that would cause a collision", () => {
  const first = { id: "cabinet-1", type: "cabinet", x: 41, y: 200, width: 50, height: 40, rotation: 0 };
  const second = { ...first, id: "cabinet-2", x: 111 };
  const group = [first, second];
  const input = { ...room, objects: group };
  assert.deepEqual(getRoomItemsForMovement(input, group, 0, 0).map(object => object.x), [40, 110]);
  const obstacle = { ...first, id: "obstacle", x: 6, width: 34.5 };
  assert.deepEqual(getRoomItemsForMovement({ ...input, objects: [...group, obstacle] }, group, 0, 0)
    .map(object => object.x), [41, 111]);
});

test("resizes selected objects and tables together while keeping positions, seat IDs and other dimensions", () => {
  const table = {
    id: "table-1", x: 30, y: 200, width: 125, height: 65, rotation: 0,
    seats: getTableSeatPositions(125, 65, 2).map((seat, index) => ({ ...seat, id: `seat-${index + 1}` }))
  };
  const input = { ...room, tables: [table] };
  const updated = updateRoomItemDimensions(input, { tableIds: [table.id], objectIds: [board.id] }, { width: 110 });
  assert.deepEqual(updated.tables[0].seats, getTableSeatPositions(110, 65, 2)
    .map((seat, index) => ({ ...seat, id: table.seats[index].id })));
  assert.deepEqual(updated.objects[0], { ...board, width: 110, rotation: 0 });
  assert.equal(updated.tables[0].x, table.x);
  assert.equal(updated.tables[0].height, table.height);
  assert.equal(input.tables[0].width, 125);
});

test("rejects the entire resize if the changed objects overlap each other", () => {
  const objects = [20, 120].map((x, index) => ({
    id: `cabinet-${index}`, type: "cabinet", x, y: 100, width: 70, height: 50, rotation: 0
  }));
  const input = { ...room, objects };
  const original = structuredClone(input);
  assert.throws(() => updateRoomItemDimensions(input, {
    tableIds: [], objectIds: objects.map(object => object.id)
  }, { width: 110 }), /Raumobjekte überlappen/);
  assert.deepEqual(input, original);
});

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
  const types = Object.entries(ROOM_OBJECT_TYPES).filter(([, object]) => object.category !== "room");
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

test("allows opposing grand pianos to sit inside each other's bounding rectangles", () => {
  const first = { id: "fluegel-1", type: "fluegel", x: 100, y: 100, width: 280, height: 250, rotation: 0 };
  const second = { ...first, id: "fluegel-2", x: 191, y: 192, rotation: 180 };
  const layout = { ...room, widthCm: 900, objects: [first, second] };
  assert.equal(getRoomObjectPlacementError(layout, second), "");
  assert.equal(getRoomPlacementConflicts(layout).message, "");

  const closer = { ...second, x: 180, y: 172 };
  assert.match(getRoomObjectPlacementError(layout, closer), /überlappen/);
  assert.deepEqual(getRoomPlacementConflicts({ ...layout, objects: [first, closer] }).objectIds,
    new Set([first.id, second.id]));
});

test("uses curved footprints and the stand base for collisions with tables", () => {
  const cases = [
    { type: "door", width: 80, height: 120, rotation: 90, free: [84, 189], occupied: [160, 150] },
    { type: "sitzplatz", width: 50, height: 50, rotation: 0, free: [101, 101], occupied: [120, 120] },
    { type: "stehplatz", width: 60, height: 60, rotation: 0, free: [101, 101], occupied: [125, 125] },
    { type: "pult", width: 80, height: 70, rotation: 0, free: [172, 102], occupied: [160, 125] },
    { type: "notenstaender", width: 75, height: 75, rotation: 0, free: [130, 110], occupied: [134, 157] },
    { type: "schlagzeug", width: 180, height: 150, rotation: 0, free: [140, 110], occupied: [170, 185] }
  ];
  for (const { type, width, height, rotation, free, occupied } of cases) {
    const object = { id: type, type, width, height, rotation, x: 100, y: 100 };
    for (const [[x, y], blocked] of [[free, false], [occupied, true]]) {
      const table = { id: "table-1", x, y, width: 4, height: 4, rotation: 0, seats: [] };
      const layout = { ...room, tables: [table], objects: [object] };
      assert.equal(Boolean(getRoomObjectPlacementError(layout, object)), blocked, type);
      assert.equal(Boolean(getTablePlacementError(layout, [table])), blocked, type);
      assert.equal(Boolean(getRoomPlacementConflicts(layout).message), blocked, type);
    }
  }
});

test("reports visible chair overlaps between tables and permits touching edges", () => {
  const first = {
    id: "table-1", x: 100, y: 100, width: 125, height: 65, rotation: 0,
    seats: getTableSeatPositions(125, 65, 2)
  };
  const second = { ...first, id: "table-2", x: 130, y: 174 };
  const layout = { ...room, tables: [first, second], objects: [] };
  assert.match(getTablePlacementError(layout, [second]), /Stuhl überlappt eine Tischplatte/);
  assert.deepEqual(getRoomPlacementConflicts(layout).tableIds, new Set([first.id, second.id]));
  assert.equal(getTablePlacementError(layout, [{ ...second, y: 176 }]), "");

  const facing = { ...second, x: first.x, y: 181, rotation: 180 };
  assert.match(getTablePlacementError(layout, [facing]), /Stühle überlappen sich/);

  const rotated = { ...first, rotation: 90 };
  const atLeft = { id: "table-2", x: 110, y: 150, width: 10, height: 10, rotation: 0, seats: [] };
  assert.match(getTablePlacementError({ ...layout, tables: [rotated] }, [atLeft]), /Stuhl überlappt eine Tischplatte/);
});

test("moves a table and a rotated room object by one offset, bounded by the room walls", () => {
  const table = {
    id: "shared", x: 60, y: 370, width: 125, height: 65, rotation: 0,
    seats: getTableSeatPositions(125, 65, 2)
  };
  const piano = { id: "shared", type: "fluegel", x: 125, y: 100, width: 274, height: 156, rotation: 90 };
  const layout = { ...room, tables: [table], objects: [board, piano] };
  const original = structuredClone(layout);
  const moved = getRoomItemsForMovement(layout, [{ ...table, type: "table" }, piano], 500, 500);
  const updated = roomWithItemPositions(layout, moved);

  assert.deepEqual(updated.tables, [{ ...table, x: 164, y: 480 }]);
  assert.deepEqual(updated.objects, [board, { ...piano, x: 229, y: 210 }]);
  assert.deepEqual(layout, original);
});

test("snaps a group of selected tables to a stationary table with one shared offset", () => {
  const first = {
    id: "first", type: "table", x: 25, y: 120, width: 100, height: 65, rotation: 0,
    seats: getTableSeatPositions(100, 65, 2)
  };
  const second = { ...first, id: "second", x: 125 };
  const target = { ...first, id: "target", x: 300, y: 125 };
  const layout = { ...room, tables: [first, second, target], objects: [] };
  const moved = getRoomItemsForMovement(layout, [first, second], 70, 0);

  assert.deepEqual(moved.map(({ x, y }) => [x, y]), [[100, 125], [200, 125]]);
  assert.equal(getRoomPlacementConflicts(roomWithItemPositions(layout, moved)).message, "");
});

test("tries the table snap for a mixed selection and skips a snap that hits another object", () => {
  const table = {
    id: "table", type: "table", x: 40, y: 100, width: 100, height: 65, rotation: 0,
    seats: getTableSeatPositions(100, 65, 2)
  };
  const target = { ...table, id: "target", x: 250 };
  const cabinet = { id: "cabinet", type: "cabinet", x: 40, y: 240, width: 40, height: 45 };
  const obstacle = { ...cabinet, id: "obstacle", x: 187 };
  const layout = { ...room, tables: [table, target], objects: [cabinet] };
  const items = [table, cabinet];

  assert.deepEqual(getRoomItemsForMovement(layout, items, 105, 0).map(({ x }) => x), [150, 150]);
  const blocked = { ...layout, objects: [cabinet, obstacle] };
  assert.deepEqual(getRoomItemsForMovement(blocked, items, 105, 0).map(({ x }) => x), [145, 145]);
});

test("builds each template with the requested number of tables, including incomplete groups", () => {
  const layoutRoom = { ...room, widthCm: 900, heightCm: 800, objects: [] };
  for (const template of ["rows", "exam", "groups", "e"]) {
    for (const count of [1, 3, 7, 17]) {
      const layout = createLayout(layoutRoom, template, count);
      assert.equal(layout.tables.length, count, template);
      const seats = getSeats(layout);
      assert.equal(seats.length, count * 2, template);
      assert.equal(new Set(seats.map(seat => seat.id)).size, seats.length, template);
      assert.equal(getRoomPlacementConflicts(layout).message, "", template);
    }
  }
});

test("keeps the standard table counts and the larger spacing of the exam layout", () => {
  const layoutRoom = { ...room, widthCm: 900, heightCm: 800 };
  for (const template of ["rows", "exam", "groups"]) {
    assert.equal(createLayout(layoutRoom, template).tables.length, 15);
  }
  assert.equal(createLayout(layoutRoom, "e").tables.length, 16);
  const spacing = template => {
    const [first, second] = createLayout(layoutRoom, template, 7).tables;
    return second.x - first.x;
  };
  assert.ok(spacing("exam") > spacing("rows"));
});

test("rejects invalid counts and counts that cannot fit the chosen room", () => {
  for (const count of [0, -2, 1.5, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => createLayout(room, "rows", count), /ganze Tischanzahl/);
  }
  assert.throws(() => createLayout(room, "exam", 10_000), /Raum zu klein/);
  assert.throws(() => createLayout(room, "e", 17), /mindestens/);
});
