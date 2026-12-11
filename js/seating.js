// Sitzverteilung und Paarregeln sind unabhängig von der Oberfläche.
import { getStudentStrength } from "./student-grades.js";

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

function repairCourseAssignment(seatsByStudent, movableIds, restrictions, restrictionsByStudent, freeSeats) {
  function localViolations(id, seat, otherId) {
    return restrictionsByStudent.get(id).reduce((count, { partner, blocks }) => (
      count + Number(partner !== otherId && blocks(seat, seatsByStudent.get(partner)))
    ), 0);
  }

  // Tausche oder versetze bewegliche Schüler, solange dadurch harte Konflikte wegfallen.
  for (let attempt = 0; attempt < movableIds.size; attempt++) {
    const conflict = restrictions.find(([a, b, blocks]) => blocks(seatsByStudent.get(a), seatsByStudent.get(b)));
    if (!conflict) return;

    let bestMove;
    let bestImprovement = 0;
    const [first, second] = conflict;
    for (const id of [first, second]) {
      if (!movableIds.has(id)) continue;
      const seat = seatsByStudent.get(id);
      for (const otherId of movableIds) {
        if (otherId === id) continue;
        const otherSeat = seatsByStudent.get(otherId);
        const improvement = localViolations(id, seat, otherId) + localViolations(otherId, otherSeat, id)
          - localViolations(id, otherSeat, otherId) - localViolations(otherId, seat, id);
        if (improvement > bestImprovement) {
          bestMove = { id, seat: otherSeat, swapWith: otherId };
          bestImprovement = improvement;
        }
      }
      const currentViolations = localViolations(id, seat);
      for (const freeSeat of freeSeats) {
        const improvement = currentViolations - localViolations(id, freeSeat);
        if (improvement > bestImprovement) {
          bestMove = { id, seat: freeSeat };
          bestImprovement = improvement;
        }
      }
    }

    if (!bestMove) return;
    const { id, seat, swapWith } = bestMove;
    const oldSeat = seatsByStudent.get(id);
    seatsByStudent.set(id, seat);
    if (swapWith !== undefined) seatsByStudent.set(swapWith, oldSeat);
    else {
      freeSeats.delete(seat);
      freeSeats.add(oldSeat);
    }
  }
}

// Zufallsversuche beginnen auf den vordersten Plätzen.
function findRandomAssignment(students, seats, fixedSeatsByStudent, wishPairs, restrictions, seatDepth) {
  const attempts = wishPairs.length || restrictions.length ? SEARCH_ATTEMPTS : 1;
  const cutoff = seatDepth.get(seats[students.length - 1]);
  const frontSeats = seats.filter(seat => seatDepth.get(seat) < cutoff);
  const cutoffSeats = seats.filter(seat => seatDepth.get(seat) === cutoff);
  const cutoffCount = students.length - frontSeats.length;
  const movableIds = new Set(students.map(student => student.id));
  const repairCourses = restrictions.some(([, , blocks]) => blocks === areNeighborSeats);
  const restrictionsByStudent = new Map(students.map(student => [student.id, []]));
  if (repairCourses) {
    for (const [a, b, blocks] of restrictions) {
      restrictionsByStudent.get(a)?.push({ partner: b, blocks });
      restrictionsByStudent.get(b)?.push({ partner: a, blocks });
    }
  }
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
    if (repairCourses) {
      const selected = new Set(shuffledSeats);
      const freeSeats = new Set(seats.filter(seat => !selected.has(seat)));
      repairCourseAssignment(seatsByStudentId, movableIds, restrictions, restrictionsByStudent, freeSeats);
    }
    const score = scoreAssignment(seatsByStudentId, wishPairs, restrictions);
    const depth = students.reduce((sum, { id }) => sum + seatDepth.get(seatsByStudentId.get(id)), 0);

    if (!bestScore || score.violations < bestScore.violations
      || (score.violations === bestScore.violations
        && (depth < bestScore.depth
          || (depth === bestScore.depth && score.unfulfilledWishes < bestScore.unfulfilledWishes)))) {
      bestAssignment = toAssignments(seatsByStudentId);
      bestScore = { ...score, depth };
      if (score.violations === 0 && score.unfulfilledWishes === 0) break;
    }
  }

  return { bestAssignment, bestScore };
}

function assignedSeatsByStudent(assignments, seats) {
  const seatsByStudentId = new Map();
  for (const seat of seats) {
    if (Object.hasOwn(assignments, seat.id)) seatsByStudentId.set(assignments[seat.id], seat);
  }
  return seatsByStudentId;
}

export function getCourseConflicts(assignments, seats, coursePairs) {
  if (!coursePairs.length) return [];
  const seatsByStudentId = assignedSeatsByStudent(assignments, seats);
  return coursePairs.filter(([a, b]) => areNeighborSeats(seatsByStudentId.get(a), seatsByStudentId.get(b)));
}

export function getSeatingConflicts(assignments, seats, wishPairs, vetoPairs) {
  const seatsByStudentId = assignedSeatsByStudent(assignments, seats);
  return {
    vetoes: vetoPairs.filter(([a, b]) => violatesVeto(seatsByStudentId.get(a), seatsByStudentId.get(b))),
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

export function generateSeating(students, seats, options = {}) {
  const assignments = generateBaseSeating(students, seats, options);
  const preferences = [];
  if (options.preferMixedNeighbors) {
    preferences.push(new Map(students.filter(({ gender }) => gender === "M" || gender === "F")
      .map(({ id, gender }) => [id, gender])));
  }
  if (options.preferBalancedPerformance) {
    preferences.push(new Map(students.map(student => [student.id, getStudentStrength(student)])
      .filter(([, strength]) => strength !== 0)));
  }
  const activePreferences = preferences.filter(values => new Set(values.values()).size > 1);
  return activePreferences.length ? improveNeighbors(students, seats, assignments, activePreferences, options) : assignments;
}

function improveNeighbors(students, seats, assignments, preferences, {
  wishPairs = [], vetoPairs = [], coursePairs = [], fixedAssignments = {}
}) {
  const seatsByStudent = assignedSeatsByStudent(assignments, seats);
  const occupants = new Map([...seatsByStudent].map(([id, seat]) => [seat, id]));
  const movable = students.map(({ id }) => id).filter(id => !Object.hasOwn(fixedAssignments, seatsByStudent.get(id).id));
  const neighborPairs = [];
  for (const [index, seat] of seats.entries()) {
    for (let next = index + 1; next < seats.length; next++) {
      if (areNeighborSeats(seat, seats[next])) neighborPairs.push([seat, seats[next]]);
    }
  }
  if (!neighborPairs.length || !movable.length) return assignments;

  const checks = new Map(movable.map(id => [id, []]));
  function addChecks(pairs, allows) {
    for (const [a, b] of pairs) {
      checks.get(a)?.push([b, allows]);
      checks.get(b)?.push([a, allows]);
    }
  }
  addChecks(vetoPairs, (a, b) => !violatesVeto(a, b));
  addChecks(coursePairs, (a, b) => !areNeighborSeats(a, b));
  addChecks(wishPairs.filter(([a, b]) => areNeighborSeats(seatsByStudent.get(a), seatsByStudent.get(b))), areNeighborSeats);

  function neighborScore() {
    let score = 0;
    for (const [a, b] of neighborPairs) {
      const firstId = occupants.get(a);
      const secondId = occupants.get(b);
      for (const values of preferences) {
        const first = values.get(firstId);
        const second = values.get(secondId);
        if (first !== undefined && second !== undefined && first !== second) score++;
      }
    }
    return score;
  }

  function exchange(id, from, to, other) {
    seatsByStudent.set(id, to);
    occupants.set(to, id);
    if (other === undefined) occupants.delete(from);
    else {
      seatsByStudent.set(other, from);
      occupants.set(from, other);
    }
  }

  function canStay(id) {
    return checks.get(id).every(([partner, allows]) => allows(seatsByStudent.get(id), seatsByStudent.get(partner)));
  }

  // Gleiche Reihenbelegung beibehalten, ebenso Fixierungen und bereits erfüllte Wünsche.
  let score = neighborScore();
  for (;;) {
    let best;
    let bestScore = score;
    const emptySeats = seats.filter(seat => !occupants.has(seat));
    for (const [index, id] of movable.entries()) {
      const from = seatsByStudent.get(id);
      const targets = [
        ...movable.slice(index + 1).map(other => seatsByStudent.get(other)),
        ...emptySeats.filter(seat => seat.y === from.y)
      ];
      for (const to of targets) {
        const other = occupants.get(to);
        if (other !== undefined && preferences.every(values => values.get(id) === values.get(other))) continue;
        exchange(id, from, to, other);
        if (canStay(id) && (other === undefined || canStay(other))) {
          const candidate = neighborScore();
          if (candidate > bestScore) {
            bestScore = candidate;
            best = { id, from, to, other };
          }
        }
        exchange(id, to, from, other);
      }
    }
    if (!best) return toAssignments(seatsByStudent);
    exchange(best.id, best.from, best.to, best.other);
    score = bestScore;
  }
}

function generateBaseSeating(students, seats, {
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
  // Auf der Bühne liegt die Vorderkante unten, im Klassenraum oben.
  const roomDepth = seat => seat.frontDepth ?? (Number.isFinite(seat.y) ? seat.y : Infinity);
  const depths = [...new Set(seats.map(roomDepth))].sort((a, b) => a - b);
  const rank = new Map(depths.map((depth, index) => [depth, index]));
  const seatDepth = new Map(availableSeats.map(seat => [seat, rank.get(roomDepth(seat))]));
  const frontToBack = availableSeats.sort((a, b) => seatDepth.get(a) - seatDepth.get(b));
  const { bestAssignment, bestScore } = findRandomAssignment(
    unassignedStudents, frontToBack, fixedSeatsByStudent, wishPairs, restrictions, seatDepth
  );
  const frontDepth = frontToBack.slice(0, unassignedStudents.length).reduce((sum, seat) => sum + seatDepth.get(seat), 0);
  if (bestScore.violations === 0 && bestScore.depth === frontDepth && bestScore.unfulfilledWishes === 0) return bestAssignment;

  const orderedSeats = shuffle(availableSeats).sort((a, b) => seatDepth.get(a) - seatDepth.get(b));
  const frontAssignment = findSeatAssignment(
    students, orderedSeats, fixedSeatsByStudent, wishPairs, restrictions, seatDepth, {
      depth: bestScore.violations === 0 ? bestScore.depth : Infinity,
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
