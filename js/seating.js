// Sitzverteilung und Paarregeln sind unabhängig von der Oberfläche.
const SEARCH_ATTEMPTS = 1000;
const SEARCH_LIMIT = 30000;

function shuffle(items) {
  const shuffled = [...items];

  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  return shuffled;
}

function areNeighbors(firstStudentId, secondStudentId, seatsByStudentId) {
  const firstSeat = seatsByStudentId.get(firstStudentId);
  const secondSeat = seatsByStudentId.get(secondStudentId);

  return firstSeat != null && secondSeat != null
    && (firstSeat.tableId ?? firstSeat.id) === (secondSeat.tableId ?? secondSeat.id);
}

function scoreAssignment(seatsByStudentId, wishPairs, vetoPairs) {
  const vetoViolations = vetoPairs.reduce((count, [firstId, secondId]) => (
    count + Number(areNeighbors(firstId, secondId, seatsByStudentId))
  ), 0);
  const unfulfilledWishes = wishPairs.reduce((count, [firstId, secondId]) => (
    count + Number(!areNeighbors(firstId, secondId, seatsByStudentId))
  ), 0);

  return { vetoViolations, unfulfilledWishes };
}

function isBetterScore(candidate, best) {
  return candidate.vetoViolations < best.vetoViolations
    || (candidate.vetoViolations === best.vetoViolations
      && candidate.unfulfilledWishes < best.unfulfilledWishes);
}

// Tobias' Zufallssuche bewertet zuerst Verstöße gegen Vetos und dann offene Wünsche.
function findRandomAssignment(students, seats, fixedSeatsByStudent, wishPairs, vetoPairs) {
  const attempts = wishPairs.length || vetoPairs.length ? SEARCH_ATTEMPTS : 1;
  let bestAssignment;
  let bestScore;

  for (let attempt = 0; attempt < attempts; attempt++) {
    const shuffledSeats = shuffle(seats);
    const seatsByStudentId = new Map([
      ...fixedSeatsByStudent,
      ...students.map((student, index) => [student.id, shuffledSeats[index]])
    ]);
    const score = scoreAssignment(seatsByStudentId, wishPairs, vetoPairs);

    if (!bestScore || isBetterScore(score, bestScore)) {
      bestAssignment = Object.fromEntries(
        Array.from(seatsByStudentId, ([studentId, seat]) => [seat.id, studentId])
      );
      bestScore = score;
      if (score.vetoViolations === 0 && score.unfulfilledWishes === 0) break;
    }
  }

  return { bestAssignment, bestScore };
}

export function getSeatingConflicts(assignments, seats, wishPairs, vetoPairs) {
  const seatsByStudentId = new Map();
  for (const seat of seats) {
    if (Object.hasOwn(assignments, seat.id)) seatsByStudentId.set(assignments[seat.id], seat);
  }
  function areSeatedTogether([firstId, secondId]) {
    return areNeighbors(firstId, secondId, seatsByStudentId);
  }
  return {
    vetoes: vetoPairs.filter(areSeatedTogether),
    wishes: wishPairs.filter(pair => pair.every(id => seatsByStudentId.has(id)) && !areSeatedTogether(pair))
  };
}

function findTables(students, availableSeats, tablesByStudent, wishPairs, vetoPairs, maxBrokenWishes) {
  // Sitzplätze am selben Tisch sind für Paarregeln gleichwertig.
  const seatsByTable = new Map();
  for (const seat of availableSeats) {
    const tableId = seat.tableId ?? seat.id;
    if (!seatsByTable.has(tableId)) seatsByTable.set(tableId, []);
    seatsByTable.get(tableId).push(seat);
  }
  const tables = [...seatsByTable.keys()];
  const placesLeft = new Map(tables.map(id => [id, seatsByTable.get(id).length]));
  const wishes = new Map(students.map(student => [student.id, []]));
  const vetoes = new Map(students.map(student => [student.id, []]));
  for (const [a, b] of wishPairs) {
    wishes.get(a).push(b);
    wishes.get(b).push(a);
  }
  for (const [a, b] of vetoPairs) {
    vetoes.get(a).push(b);
    vetoes.get(b).push(a);
  }

  // Schüler ohne Paarregeln kommen zum Schluss auf die übrigen freien Plätze.
  const remaining = shuffle(students.map(student => student.id))
    .filter(id => !tablesByStudent.has(id) && wishes.get(id).length + vetoes.get(id).length > 0);
  const toPlace = [];
  const planned = new Set(tablesByStudent.keys());

  // Verbundene Personen möglichst direkt nacheinander prüfen, damit Wunschplätze früh besetzt werden.
  function priority(id) {
    const partners = [...vetoes.get(id), ...wishes.get(id)];
    return partners.length + 2 * partners.filter(partner => planned.has(partner)).length;
  }
  while (remaining.length) {
    remaining.sort((a, b) => priority(b) - priority(a));
    const id = remaining.shift();
    toPlace.push(id);
    planned.add(id);
  }

  let attempts = 0;
  let bestTables;
  let bestBrokenWishes = maxBrokenWishes;
  const fixedWishes = wishPairs.filter(([a, b]) => tablesByStudent.has(a) && tablesByStudent.has(b));
  const brokenFixedWishes = fixedWishes.filter(([a, b]) => tablesByStudent.get(a) !== tablesByStudent.get(b)).length;

  // Einen Tisch ausprobieren und die Wahl zurücknehmen, wenn sie in eine Sackgasse führt.
  // Offene Wünsche können sich dabei nur vermehren. Schlechtere Wege lassen wir aus.
  function search(index, brokenWishes) {
    if (attempts >= SEARCH_LIMIT || brokenWishes >= bestBrokenWishes) return;
    attempts++;
    if (index === toPlace.length) {
      bestTables = new Map(tablesByStudent);
      bestBrokenWishes = brokenWishes;
      return;
    }

    const id = toPlace[index];
    const wanted = wishes.get(id).filter(partner => tablesByStudent.has(partner));
    const hasFutureWish = wanted.length < wishes.get(id).length;
    const forbidden = new Set(vetoes.get(id).map(partner => tablesByStudent.get(partner)));
    const choices = tables.filter(table => placesLeft.get(table) > 0 && !forbidden.has(table))
      .map(table => ({ table, broken: wanted.filter(partner => tablesByStudent.get(partner) !== table).length }))
      .sort((a, b) => a.broken - b.broken
        || (hasFutureWish ? placesLeft.get(b.table) - placesLeft.get(a.table) : 0));
    const occupied = new Set(tablesByStudent.values());
    const emptySizes = new Set();

    for (const { table, broken } of choices) {
      if (attempts >= SEARCH_LIMIT || bestBrokenWishes === brokenFixedWishes) break;
      const free = placesLeft.get(table);
      // Leere Tische mit gleich vielen Plätzen erzeugen dieselben Möglichkeiten.
      if (!occupied.has(table)) {
        if (emptySizes.has(free)) continue;
        emptySizes.add(free);
      }
      tablesByStudent.set(id, table);
      placesLeft.set(table, free - 1);
      search(index + 1, brokenWishes + broken);
      placesLeft.set(table, free);
      tablesByStudent.delete(id);
    }
  }

  search(0, brokenFixedWishes);
  if (!bestTables && maxBrokenWishes === Infinity) {
    if (attempts >= SEARCH_LIMIT) throw new Error("Die Suche hat ihr Limit erreicht. Bitte erneut versuchen oder Regeln anpassen.");
    throw new Error("Mit den fixierten Plätzen und Vetopaaren gibt es keine gültige Verteilung.");
  }
  return { bestTables, seatsByTable };
}

export function generateSeating(students, seats, { wishPairs = [], vetoPairs = [], fixedAssignments = {} } = {}) {
  if (seats.length < students.length) throw new Error("Es gibt nicht genug Sitze für alle Schüler.");

  const seatById = new Map(seats.map(seat => [seat.id, seat]));
  const studentIds = new Set(students.map(student => student.id));
  const fixedSeatsByStudent = new Map();
  for (const [seatId, studentId] of Object.entries(fixedAssignments)) {
    const seat = seatById.get(seatId);
    if (!seat || !studentIds.has(studentId) || fixedSeatsByStudent.has(studentId)) {
      throw new Error("Die fixierten Plätze enthalten eine ungültige Zuordnung.");
    }
    fixedSeatsByStudent.set(studentId, seat);
  }
  if (vetoPairs.some(([a, b]) => areNeighbors(a, b, fixedSeatsByStudent))) {
    throw new Error("Ein Vetopaar sitzt fixiert am selben Tisch. Bitte einen der Plätze freigeben.");
  }

  const availableSeats = seats.filter(seat => !Object.hasOwn(fixedAssignments, seat.id));
  const unassignedStudents = students.filter(student => !fixedSeatsByStudent.has(student.id));
  const { bestAssignment, bestScore } = findRandomAssignment(
    unassignedStudents, availableSeats, fixedSeatsByStudent, wishPairs, vetoPairs
  );
  if (bestScore.vetoViolations === 0 && bestScore.unfulfilledWishes === 0) return bestAssignment;

  // Die Tischsuche sucht eine gültige Verteilung oder verbessert den besten gültigen Versuch.
  const tablesByStudent = new Map(
    Array.from(fixedSeatsByStudent, ([studentId, seat]) => [studentId, seat.tableId ?? seat.id])
  );
  const maxBrokenWishes = bestScore.vetoViolations === 0 ? bestScore.unfulfilledWishes : Infinity;
  const { bestTables, seatsByTable } = findTables(
    students, shuffle(availableSeats), tablesByStudent, wishPairs, vetoPairs, maxBrokenWishes
  );
  if (!bestTables) return bestAssignment;

  const assignments = { ...fixedAssignments };
  for (const [studentId, tableId] of bestTables) {
    if (tablesByStudent.has(studentId)) continue;
    const seat = seatsByTable.get(tableId).pop();
    assignments[seat.id] = studentId;
    tablesByStudent.set(studentId, tableId);
  }
  const freeSeats = shuffle([...seatsByTable.values()].flat());
  let index = 0;
  for (const student of shuffle(students)) {
    if (!tablesByStudent.has(student.id)) assignments[freeSeats[index++].id] = student.id;
  }
  return assignments;
}

// Beim Platzieren eines bereits sitzenden Schülers wechseln beide die Plätze.
export function placeStudent(state, seatId, studentId) {
  const previousSeat = Object.keys(state.assignments).find(id => state.assignments[id] === studentId);
  if (previousSeat && previousSeat !== seatId) {
    const occupant = state.assignments[seatId];
    clearSeat(state, previousSeat);
    if (occupant) {
      state.assignments[previousSeat] = occupant;
      setSeatFixed(state, previousSeat, true);
    }
  }
  state.assignments[seatId] = studentId;
  setSeatFixed(state, seatId, true);
}

export function setSeatFixed(state, seatId, fixed) {
  const fixedSeats = new Set(state.fixedSeats);
  if (fixed) fixedSeats.add(seatId);
  else fixedSeats.delete(seatId);
  state.fixedSeats = [...fixedSeats];
}

export function clearSeat(state, seatId) {
  delete state.assignments[seatId];
  setSeatFixed(state, seatId, false);
}
