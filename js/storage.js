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
  const seatIds = new Set(room.objects.filter(object => object.type === "sitzplatz").map(object => object.id));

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

function readClassSettings(data) {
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
  const { separateCourses = false, preferMixedNeighbors = false, preferBalancedPerformance = false } = data;
  if (typeof separateCourses !== "boolean") invalid("die Kurstrennung");
  if (typeof preferMixedNeighbors !== "boolean") invalid("die gemischte Sitzverteilung");
  if (typeof preferBalancedPerformance !== "boolean") invalid("die Sitzverteilung nach Leistung");
  return { className, students, wishPairs: readPairs(data.wishPairs), vetoPairs: readPairs(data.vetoPairs),
    separateCourses, preferMixedNeighbors, preferBalancedPerformance };
}

export function readClass(data) {
  const saved = readClassSettings(data);
  if (data.seatingPlan === undefined) return saved;
  const plan = data.seatingPlan;
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) invalid("die Sitzverteilung");
  const room = readRoom(plan.room);
  return { ...saved, seatingPlan: { room, ...readSeatAssignments(plan, room, saved.students) } };
}

export function classData(project) {
  const {
    className, students, wishPairs, vetoPairs, separateCourses, preferMixedNeighbors, preferBalancedPerformance = false,
    room, assignments = {}, fixedSeats = []
  } = project;
  const saved = { className, students, wishPairs, vetoPairs, separateCourses, preferMixedNeighbors, preferBalancedPerformance };
  if (room && Object.keys(assignments).length) return { ...saved, seatingPlan: { room, assignments, fixedSeats } };
  if (!room && project.seatingPlan) return { ...saved, seatingPlan: project.seatingPlan };
  return saved;
}

function readSeatAssignments(data, room, students) {
  const assignments = {};
  const entries = data.assignments ?? {};
  if (typeof entries !== "object" || Array.isArray(entries)) invalid("die Sitzzuordnungen");
  const seatIds = new Set(getSeats(room).map(seat => seat.id));
  const studentIds = new Set(students.map(student => student.id));
  for (const [seatId, studentId] of Object.entries(entries)) {
    if (!seatIds.has(seatId) || !studentIds.has(studentId)) invalid("eine Sitzzuordnung");
    assignments[seatId] = studentId;
    studentIds.delete(studentId);
  }
  const fixedSeats = [...new Set(getEntries(data.fixedSeats ?? [], "die fixierten Plätze"))];
  if (!fixedSeats.every(id => Object.hasOwn(assignments, id))) invalid("die fixierten Plätze");
  return { assignments, fixedSeats };
}

function readProject(data) {
  const settings = readClassSettings(data);
  const room = readRoom(data.room);
  return { ...settings, room, ...readSeatAssignments(data, room, settings.students) };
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
