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

function tableOf(seat) {
  return seat.tableId ?? seat.id;
}

function areAtSameTable(firstSeat, secondSeat) {
  return firstSeat != null && secondSeat != null && tableOf(firstSeat) === tableOf(secondSeat);
}

function areNeighborSeats(firstSeat, secondSeat) {
  return areAtSameTable(firstSeat, secondSeat)
    || (firstSeat != null && secondSeat != null && firstSeat.neighborSeatIds?.has(secondSeat.id) === true);
}

function violatesVeto(firstSeat, secondSeat) {
  if (firstSeat == null || secondSeat == null) return false;
  return areAtSameTable(firstSeat, secondSeat) || firstSeat.neighborTableIds?.has(tableOf(secondSeat)) === true;
}

function scoreAssignment(seatsByStudentId, wishPairs, vetoPairs) {
  const vetoViolations = vetoPairs.reduce((count, [firstId, secondId]) => (
    count + Number(violatesVeto(seatsByStudentId.get(firstId), seatsByStudentId.get(secondId)))
  ), 0);
  const unfulfilledWishes = wishPairs.reduce((count, [firstId, secondId]) => (
    count + Number(!areNeighborSeats(seatsByStudentId.get(firstId), seatsByStudentId.get(secondId)))
  ), 0);

  return { vetoViolations, unfulfilledWishes };
}

function isBetterScore(candidate, best) {
  return candidate.vetoViolations < best.vetoViolations
    || (candidate.vetoViolations === best.vetoViolations
      && candidate.unfulfilledWishes < best.unfulfilledWishes);
}

function toAssignments(seatsByStudentId) {
  return Object.fromEntries(
    Array.from(seatsByStudentId, ([studentId, seat]) => [seat.id, studentId])
  );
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
      bestAssignment = toAssignments(seatsByStudentId);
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
  return {
    vetoes: vetoPairs.filter(([a, b]) => violatesVeto(seatsByStudentId.get(a), seatsByStudentId.get(b))),
    wishes: wishPairs.filter(([a, b]) => seatsByStudentId.has(a) && seatsByStudentId.has(b)
      && !areNeighborSeats(seatsByStudentId.get(a), seatsByStudentId.get(b)))
  };
}

function findSeatAssignment(students, availableSeats, fixedSeatsByStudent, wishPairs, vetoPairs, maxBrokenWishes) {
  const seatsByStudent = new Map(fixedSeatsByStudent);
  const freeSeats = new Set(availableSeats);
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
    .filter(id => !seatsByStudent.has(id) && wishes.get(id).length + vetoes.get(id).length > 0);
  const toPlace = [];
  const planned = new Set(seatsByStudent.keys());
  const hasMovableVeto = remaining.some(id => vetoes.get(id).length > 0);
  const canGroupByTable = !hasMovableVeto
    && !availableSeats.some(seat => seat.neighborSeatIds?.size);

  // Verbundene Personen möglichst direkt nacheinander prüfen.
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
  let bestSeats;
  let bestBrokenWishes = maxBrokenWishes;
  const brokenFixedWishes = wishPairs.filter(([a, b]) => seatsByStudent.has(a) && seatsByStudent.has(b)
    && !areNeighborSeats(seatsByStudent.get(a), seatsByStudent.get(b))).length;

  function canUseSeat(id, seat) {
    return vetoes.get(id).every(partner => partner !== id && !violatesVeto(seat, seatsByStudent.get(partner)));
  }

  function hasFreeSeat(id) {
    for (const seat of freeSeats) {
      if (canUseSeat(id, seat)) return true;
    }
    return false;
  }

  function search(index, brokenWishes) {
    if (attempts >= SEARCH_LIMIT || brokenWishes >= bestBrokenWishes) return;
    attempts++;
    if (index === toPlace.length) {
      bestSeats = new Map(seatsByStudent);
      bestBrokenWishes = brokenWishes;
      return;
    }

    const id = toPlace[index];
    const wanted = wishes.get(id)
      .filter(partner => partner !== id && seatsByStudent.has(partner))
      .map(partner => seatsByStudent.get(partner));
    const hasFutureWish = wishes.get(id).some(partner => partner !== id && !seatsByStudent.has(partner));
    const freeByTable = new Map();
    for (const seat of freeSeats) {
      const table = tableOf(seat);
      freeByTable.set(table, (freeByTable.get(table) ?? 0) + 1);
    }
    const choices = [...freeSeats].filter(seat => canUseSeat(id, seat))
      .map(seat => ({
        seat,
        broken: wanted.filter(partnerSeat => !areNeighborSeats(partnerSeat, seat)).length
      }))
      .sort((a, b) => a.broken - b.broken
        || (hasFutureWish ? freeByTable.get(tableOf(b.seat)) - freeByTable.get(tableOf(a.seat)) : 0));
    const occupiedTables = new Set([...seatsByStudent.values()].map(tableOf));
    const triedTables = new Set();
    const emptyTableSizes = new Set();
    const unseatedVetoPartners = vetoes.get(id).filter(partner => !seatsByStudent.has(partner));

    for (const { seat, broken } of choices) {
      if (attempts >= SEARCH_LIMIT || bestBrokenWishes === brokenFixedWishes) break;
      if (brokenWishes + broken >= bestBrokenWishes) break;

      // Bei Wünschen über Tischgrenzen hinweg kommt es auf den einzelnen Platz an.
      if (canGroupByTable) {
        const table = tableOf(seat);
        if (triedTables.has(table)) continue;
        triedTables.add(table);
        if (!occupiedTables.has(table)) {
          const size = freeByTable.get(table);
          if (emptyTableSizes.has(size)) continue;
          emptyTableSizes.add(size);
        }
      }

      seatsByStudent.set(id, seat);
      freeSeats.delete(seat);
      if (unseatedVetoPartners.every(hasFreeSeat)) {
        search(index + 1, brokenWishes + broken);
      }
      freeSeats.add(seat);
      seatsByStudent.delete(id);
    }
  }

  search(0, brokenFixedWishes);
  if (!bestSeats) {
    if (maxBrokenWishes === Infinity) {
      if (attempts >= SEARCH_LIMIT) throw new Error("Die Suche hat ihr Limit erreicht. Bitte erneut versuchen oder Regeln anpassen.");
      throw new Error("Mit den fixierten Plätzen und Vetopaaren gibt es keine gültige Verteilung.");
    }
    return undefined;
  }

  const occupiedSeats = new Set(bestSeats.values());
  const remainingSeats = shuffle(availableSeats.filter(seat => !occupiedSeats.has(seat)));
  let index = 0;
  for (const student of shuffle(students)) {
    if (!bestSeats.has(student.id)) bestSeats.set(student.id, remainingSeats[index++]);
  }
  return toAssignments(bestSeats);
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
  if (vetoPairs.some(([a, b]) => violatesVeto(fixedSeatsByStudent.get(a), fixedSeatsByStudent.get(b)))) {
    throw new Error("Ein fixiertes Vetopaar sitzt am selben oder an benachbarten Tischen. Bitte einen der Plätze freigeben.");
  }

  const availableSeats = seats.filter(seat => !Object.hasOwn(fixedAssignments, seat.id));
  const unassignedStudents = students.filter(student => !fixedSeatsByStudent.has(student.id));
  const { bestAssignment, bestScore } = findRandomAssignment(
    unassignedStudents, availableSeats, fixedSeatsByStudent, wishPairs, vetoPairs
  );
  if (bestScore.vetoViolations === 0 && bestScore.unfulfilledWishes === 0) return bestAssignment;

  const maxBrokenWishes = bestScore.vetoViolations === 0 ? bestScore.unfulfilledWishes : Infinity;
  return findSeatAssignment(
    students, shuffle(availableSeats), fixedSeatsByStudent, wishPairs, vetoPairs, maxBrokenWishes
  ) ?? bestAssignment;
}

export function placeStudent(state, seatId, studentId) {
  const previousSeat = Object.keys(state.assignments).find(id => state.assignments[id] === studentId);
  if (previousSeat && previousSeat !== seatId) {
    const occupant = state.assignments[seatId];
    if (occupant) {
      state.assignments[previousSeat] = occupant;
      state.assignments[seatId] = studentId;
      return true;
    }
    clearSeat(state, previousSeat);
  }
  state.assignments[seatId] = studentId;
  setSeatFixed(state, seatId, true);
  return false;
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
