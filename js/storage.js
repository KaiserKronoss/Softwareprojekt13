// Projekt und gespeicherte Vorlagen liegen im Browser. JSON-Dateien lassen sich weitergeben.
import { checkRoomSize, checkTableSize, defaultBoard, fitRoomObject, fitTablePosition, getSeats } from "./rooms.js";
import { readStudentGender, readStudentGrades } from "./students.js";

const STORAGE_KEY = "sitzplan-generator";

function invalid(part) {
  throw new Error(`Ungültige Daten für ${part}.`);
}

function getName(value, part) {
  if (typeof value !== "string" || !value.trim() || value.length > 120) invalid(part);
  return value;
}

function getId(value, ids, part) {
  if (typeof value !== "string" || !/^[a-z0-9][a-z0-9_-]{0,79}$/i.test(value)
      || Object.hasOwn(Object.prototype, value) || ids.has(value)) invalid(part);
  ids.add(value);
  return value;
}

function getEntries(value, part) {
  if (!Array.isArray(value)) invalid(part);
  return value;
}

export function readRoom(data) {
  if (!data || typeof data !== "object") invalid("den Raum");
  const { name, widthCm, heightCm } = data;
  getName(name, "den Raumnamen");
  checkRoomSize(widthCm, heightCm);
  const room = { name, widthCm, heightCm, tables: [], objects: [] };
  const objectIds = new Set();
  const objects = data.objects === undefined ? [defaultBoard(widthCm)] : getEntries(data.objects, "die Raumobjekte");
  room.objects = objects.map(object => {
    if (!object) invalid("ein Raumobjekt");
    const { id, type, x, y, width, height, rotation } = object;
    return fitRoomObject(room, { id: getId(id, objectIds, "eine Objekt-ID"), type, x, y, width, height, rotation });
  });
  const tableIds = new Set();
  const seatIds = new Set();

  for (const entry of getEntries(data.tables, "die Tische")) {
    if (!entry || typeof entry.rotation !== "number") invalid("einen Tisch");
    const { id, x, y, width, height, rotation } = entry;
    const seats = getEntries(entry.seats, "die Sitzplätze").map(seat => {
      if (!seat || !Number.isFinite(seat.x) || !Number.isFinite(seat.y)) invalid("einen Sitzplatz");
      return { id: getId(seat.id, seatIds, "eine Sitzplatz-ID"), x: seat.x, y: seat.y };
    });
    checkTableSize({ width, height, rotation, seatCount: seats.length });
    const table = { id: getId(id, tableIds, "eine Tisch-ID"), width, height, rotation, seats };
    room.tables.push({ ...table, ...fitTablePosition(room, table, x, y) });
  }
  return room;
}

export function readClass(data) {
  if (!data || typeof data !== "object") invalid("die Klasse");
  const className = getName(data.className, "den Klassennamen");
  const studentIds = new Set();
  const students = getEntries(data.students, "die Schülerliste").map(student => {
    if (!student) invalid("einen Schüler");
    return {
      id: getId(student.id, studentIds, "eine Schüler-ID"),
      name: getName(student.name, "einen Schülernamen"),
      ...readStudentGrades(student),
      ...readStudentGender(student.gender),
      ...(student.courses === undefined ? {} : {
        courses: getEntries(student.courses, "die Kurse").map(course => getName(course, "einen Kursnamen"))
      })
    };
  });

  // Jede Regel verbindet zwei verschiedene IDs aus dieser Klassenliste.
  const seen = new Set();
  function readPairs(pairs) {
    return getEntries(pairs ?? [], "die Paarregeln").map(pair => {
      if (!Array.isArray(pair) || pair.length !== 2 || pair[0] === pair[1]
          || !pair.every(id => studentIds.has(id))) invalid("eine Paarregel");
      const key = [...pair].sort().join(":");
      if (seen.has(key)) invalid("eine doppelte Paarregel");
      seen.add(key);
      return pair;
    });
  }
  const { separateCourses = false, preferMixedNeighbors = false } = data;
  if (typeof separateCourses !== "boolean") invalid("die Kurstrennung");
  if (typeof preferMixedNeighbors !== "boolean") invalid("die gemischte Sitzverteilung");
  return { className, students, wishPairs: readPairs(data.wishPairs), vetoPairs: readPairs(data.vetoPairs),
    separateCourses, preferMixedNeighbors };
}

export function classData(project) {
  const { className, students, wishPairs, vetoPairs, separateCourses, preferMixedNeighbors } = project;
  return { className, students, wishPairs, vetoPairs, separateCourses, preferMixedNeighbors };
}

function readProject(data) {
  const project = { ...readClass(data), room: readRoom(data.room), assignments: {}, fixedSeats: [] };
  const seatIds = new Set(getSeats(project.room).map(seat => seat.id));
  const studentIds = new Set(project.students.map(student => student.id));
  // Alte Daten können noch keine fixierten Plätze oder Paarregeln enthalten.
  for (const [seatId, studentId] of Object.entries(data.assignments ?? {})) {
    if (!seatIds.has(seatId) || !studentIds.has(studentId)) invalid("eine Sitzzuordnung");
    project.assignments[seatId] = studentId;
    studentIds.delete(studentId);
  }
  project.fixedSeats = [...new Set(getEntries(data.fixedSeats ?? [], "die fixierten Plätze"))];
  if (!project.fixedSeats.every(id => Object.hasOwn(project.assignments, id))) invalid("die fixierten Plätze");
  return project;
}

export function loadWorkspace() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  const data = JSON.parse(raw);
  return {
    project: readProject(data.project),
    rooms: getEntries(data.rooms ?? [], "die gespeicherten Räume").map(readRoom),
    classes: getEntries(data.classes ?? [], "die gespeicherten Klassenlisten").map(readClass)
  };
}

export function saveWorkspace(project, library) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ project, ...library }));
}

export async function importData(file, type) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error("Bitte eine gültige JSON-Datei auswählen.");
  }
  if (data?.type && (data.type !== type || data.version !== 1)) invalid("diesen Import");
  return type === "room" ? readRoom(data) : readClass(data);
}

export function exportData(data, type) {
  const file = new Blob([JSON.stringify({ type, version: 1, ...data }, null, 2)], { type: "application/json" });
  const name = (type === "room" ? data.name : data.className).replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = `${name}-${type === "room" ? "raum" : "klasse"}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
