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

function scoreAssignment(seatsByStudentId, wishPairs, restrictions) {
  const violations = restrictions.reduce((count, [firstId, secondId, blocks]) => (
    count + Number(blocks(seatsByStudentId.get(firstId), seatsByStudentId.get(secondId)))
  ), 0);
  const unfulfilledWishes = wishPairs.reduce((count, [firstId, secondId]) => (
    count + Number(!areNeighborSeats(seatsByStudentId.get(firstId), seatsByStudentId.get(secondId)))
  ), 0);

  return { violations, unfulfilledWishes };
}

function toAssignments(seatsByStudentId) {
  return Object.fromEntries(
    Array.from(seatsByStudentId, ([studentId, seat]) => [seat.id, studentId])
  );
}

// Alle Zufallsversuche nutzen die vordersten Plätze und variieren die Belegung.
function findRandomAssignment(students, seats, fixedSeatsByStudent, wishPairs, restrictions, seatDepth) {
  const attempts = wishPairs.length || restrictions.length ? SEARCH_ATTEMPTS : 1;
  const cutoff = seatDepth.get(seats[students.length - 1]);
  const frontSeats = seats.filter(seat => seatDepth.get(seat) < cutoff);
  const cutoffSeats = seats.filter(seat => seatDepth.get(seat) === cutoff);
  const cutoffCount = students.length - frontSeats.length;
  let bestAssignment;
  let bestScore;

  for (let attempt = 0; attempt < attempts; attempt++) {
    const selectedSeats = cutoffCount < cutoffSeats.length
      ? [...frontSeats, ...shuffle(cutoffSeats).slice(0, cutoffCount)]
      : seats.slice(0, students.length);
    const shuffledSeats = shuffle(selectedSeats);
    const seatsByStudentId = new Map([
      ...fixedSeatsByStudent,
      ...students.map((student, index) => [student.id, shuffledSeats[index]])
    ]);
    const score = scoreAssignment(seatsByStudentId, wishPairs, restrictions);

    if (!bestScore || score.violations < bestScore.violations
      || (score.violations === bestScore.violations
        && score.unfulfilledWishes < bestScore.unfulfilledWishes)) {
      bestAssignment = toAssignments(seatsByStudentId);
      bestScore = score;
      if (score.violations === 0 && score.unfulfilledWishes === 0) break;
    }
  }

  return { bestAssignment, bestScore };
}

export function getSeatingConflicts(assignments, seats, wishPairs, vetoPairs, coursePairs = []) {
  const seatsByStudentId = new Map();
  for (const seat of seats) {
    if (Object.hasOwn(assignments, seat.id)) seatsByStudentId.set(assignments[seat.id], seat);
  }
  return {
    vetoes: vetoPairs.filter(([a, b]) => violatesVeto(seatsByStudentId.get(a), seatsByStudentId.get(b))),
    courses: coursePairs.filter(([a, b]) => areNeighborSeats(seatsByStudentId.get(a), seatsByStudentId.get(b))),
    wishes: wishPairs.filter(([a, b]) => seatsByStudentId.has(a) && seatsByStudentId.has(b)
      && !areNeighborSeats(seatsByStudentId.get(a), seatsByStudentId.get(b)))
  };
}

function findSeatAssignment(students, availableSeats, fixedSeatsByStudent, wishPairs, restrictions, seatDepth, {
  depth: initialDepth, unfulfilledWishes, prioritizeWishes = false
}) {
  const seatsByStudent = new Map(fixedSeatsByStudent);
  const freeSeats = new Set(availableSeats);
  const wishes = new Map(students.map(student => [student.id, []]));
  const exclusions = new Map(students.map(student => [student.id, []]));
  for (const [a, b] of wishPairs) {
    wishes.get(a).push(b);
    wishes.get(b).push(a);
  }
  for (const [a, b, blocks] of restrictions) {
    exclusions.get(a).push({ partner: b, blocks });
    exclusions.get(b).push({ partner: a, blocks });
  }

  // Schüler ohne Paarregeln kommen zum Schluss auf die übrigen freien Plätze.
  const remaining = shuffle(students.map(student => student.id))
    .filter(id => !seatsByStudent.has(id) && wishes.get(id).length + exclusions.get(id).length > 0);
  const toPlace = [];
  const planned = new Set(seatsByStudent.keys());
  const hasMovableExclusion = remaining.some(id => exclusions.get(id).length > 0);
  const canGroupByTable = !hasMovableExclusion
    && !availableSeats.some(seat => seat.neighborSeatIds?.size || seatDepth.get(seat) !== seatDepth.get(availableSeats[0]));

  // Verbundene Personen möglichst direkt nacheinander prüfen.
  function priority(id) {
    const partners = [...exclusions.get(id).map(({ partner }) => partner), ...wishes.get(id)];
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
  let bestDepth = initialDepth;
  let bestBrokenWishes = unfulfilledWishes;
  const movableCount = students.length - fixedSeatsByStudent.size;
  const brokenFixedWishes = wishPairs.filter(([a, b]) => seatsByStudent.has(a) && seatsByStudent.has(b)
    && !areNeighborSeats(seatsByStudent.get(a), seatsByStudent.get(b))).length;

  function canUseSeat(id, seat) {
    return exclusions.get(id).every(({ partner, blocks }) => (
      partner !== id && !blocks(seat, seatsByStudent.get(partner))
    ));
  }

  function hasFreeSeat(id) {
    for (const seat of freeSeats) {
      if (canUseSeat(id, seat)) return true;
    }
    return false;
  }

  function minimumRemainingDepth(count) {
    let depth = 0;
    for (const seat of availableSeats) {
      if (count === 0) break;
      if (!freeSeats.has(seat)) continue;
      depth += seatDepth.get(seat);
      count--;
    }
    return depth;
  }

  const frontDepth = minimumRemainingDepth(movableCount);

  function canImprove(depth, brokenWishes) {
    if (prioritizeWishes && brokenWishes !== bestBrokenWishes) return brokenWishes < bestBrokenWishes;
    return depth < bestDepth || (depth === bestDepth && brokenWishes < bestBrokenWishes);
  }

  function search(index, depth, brokenWishes) {
    if (attempts >= SEARCH_LIMIT) return;
    const minimumDepth = depth + minimumRemainingDepth(movableCount - index);
    if (!canImprove(minimumDepth, brokenWishes)) return;
    attempts++;
    if (index === toPlace.length) {
      bestSeats = new Map(seatsByStudent);
      bestDepth = minimumDepth;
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
      .sort((a, b) => {
        const depthDifference = seatDepth.get(a.seat) - seatDepth.get(b.seat);
        const wishDifference = a.broken - b.broken;
        return (prioritizeWishes ? wishDifference || depthDifference : depthDifference || wishDifference)
          || (hasFutureWish ? freeByTable.get(tableOf(b.seat)) - freeByTable.get(tableOf(a.seat)) : 0);
      });
    const occupiedTables = new Set([...seatsByStudent.values()].map(tableOf));
    const triedTables = new Set();
    const emptyTableSizes = new Set();
    const unseatedPartners = exclusions.get(id)
      .map(({ partner }) => partner).filter(partner => !seatsByStudent.has(partner));

    for (const { seat, broken } of choices) {
      if (attempts >= SEARCH_LIMIT || (bestDepth === frontDepth && bestBrokenWishes === brokenFixedWishes)) break;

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
      if (unseatedPartners.every(hasFreeSeat)) {
        search(index + 1, depth + seatDepth.get(seat), brokenWishes + broken);
      }
      freeSeats.add(seat);
      seatsByStudent.delete(id);
    }
  }

  search(0, 0, brokenFixedWishes);
  if (!bestSeats) {
    if (initialDepth === Infinity) {
      if (attempts >= SEARCH_LIMIT) throw new Error("Die Suche hat ihr Limit erreicht. Bitte erneut versuchen oder Regeln anpassen.");
      if (restrictions.some(([, , blocks]) => blocks === areNeighborSeats)) {
        throw new Error("Mit der Kurstrennung und den übrigen Regeln gibt es keine gültige Verteilung.");
      }
      throw new Error("Mit den fixierten Plätzen und Vetopaaren gibt es keine gültige Verteilung.");
    }
    return undefined;
  }

  const occupiedSeats = new Set(bestSeats.values());
  const remainingSeats = availableSeats.filter(seat => !occupiedSeats.has(seat));
  let index = 0;
  for (const student of shuffle(students)) {
    if (!bestSeats.has(student.id)) bestSeats.set(student.id, remainingSeats[index++]);
  }
  return toAssignments(bestSeats);
}

export function generateSeating(students, seats, {
  wishPairs = [], vetoPairs = [], coursePairs = [], fixedAssignments = {}
} = {}) {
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
  if (coursePairs.some(([a, b]) => areNeighborSeats(fixedSeatsByStudent.get(a), fixedSeatsByStudent.get(b)))) {
    throw new Error("Zwei fixierte Personen aus demselben Kurs sitzen nebeneinander. Bitte einen der Plätze freigeben.");
  }
  const restrictions = [
    ...vetoPairs.map(([a, b]) => [a, b, violatesVeto]),
    ...coursePairs.map(([a, b]) => [a, b, areNeighborSeats])
  ];

  const availableSeats = seats.filter(seat => !Object.hasOwn(fixedAssignments, seat.id));
  const unassignedStudents = students.filter(student => !fixedSeatsByStudent.has(student.id));
  // Kleine y-Koordinaten liegen vorne. Plätze ohne Koordinaten kommen zuletzt.
  const roomDepth = seat => Number.isFinite(seat.y) ? seat.y : Infinity;
  const depths = [...new Set(seats.map(roomDepth))].sort((a, b) => a - b);
  const rank = new Map(depths.map((depth, index) => [depth, index]));
  const seatDepth = new Map(availableSeats.map(seat => [seat, rank.get(roomDepth(seat))]));
  const frontToBack = availableSeats.sort((a, b) => seatDepth.get(a) - seatDepth.get(b));
  const { bestAssignment, bestScore } = findRandomAssignment(
    unassignedStudents, frontToBack, fixedSeatsByStudent, wishPairs, restrictions, seatDepth
  );
  if (bestScore.violations === 0 && bestScore.unfulfilledWishes === 0) return bestAssignment;

  const orderedSeats = shuffle(availableSeats).sort((a, b) => seatDepth.get(a) - seatDepth.get(b));
  const frontDepth = frontToBack.slice(0, unassignedStudents.length).reduce((sum, seat) => sum + seatDepth.get(seat), 0);
  const frontAssignment = findSeatAssignment(
    students, orderedSeats, fixedSeatsByStudent, wishPairs, restrictions, seatDepth, {
      depth: bestScore.violations === 0 ? frontDepth : Infinity,
      unfulfilledWishes: bestScore.unfulfilledWishes
    }
  ) ?? bestAssignment;
  if (!wishPairs.length) return frontAssignment;

  const { wishes } = getSeatingConflicts(frontAssignment, seats, wishPairs, vetoPairs);
  if (!wishes.length) return frontAssignment;

  const takenSeats = frontToBack.filter(seat => Object.hasOwn(frontAssignment, seat.id));
  if (!takenSeats.length) return frontAssignment;

  // Für offene Wünsche höchstens eine zusätzliche Reihe hinter der vorderen Verteilung zulassen.
  const lastRow = seatDepth.get(takenSeats[takenSeats.length - 1]);
  const seatsWithinOneRow = orderedSeats.filter(seat => seatDepth.get(seat) <= lastRow + 1);
  return findSeatAssignment(
    students, seatsWithinOneRow, fixedSeatsByStudent, wishPairs, restrictions, seatDepth, {
      depth: takenSeats.reduce((sum, seat) => sum + seatDepth.get(seat), 0),
      unfulfilledWishes: wishes.length,
      prioritizeWishes: true
    }
  ) ?? frontAssignment;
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
