// Team C: Reine Funktionen. Keine DOM- oder localStorage-Zugriffe in dieser Datei.
const SEARCH_ATTEMPTS = 1000;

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

  return firstSeat?.tableId != null
    && firstSeat.tableId === secondSeat?.tableId;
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

export function generateSeating(students, seats, { wishPairs = [], vetoPairs = [] } = {}) {
  if (seats.length < students.length) {
    throw new Error("Es gibt nicht genug Sitze für alle Schüler!");
  }

  const attempts = wishPairs.length || vetoPairs.length ? SEARCH_ATTEMPTS : 1;
  let bestAssignment;
  let bestScore;

  for (let attempt = 0; attempt < attempts; attempt++) {
    const shuffledSeats = shuffle(seats);
    const seatsByStudentId = new Map(
      students.map((student, index) => [student.id, shuffledSeats[index]])
    );
    const assignment = Object.fromEntries(
      students.map((student, index) => [shuffledSeats[index].id, student.id])
    );
    const score = scoreAssignment(seatsByStudentId, wishPairs, vetoPairs);

    if (!bestScore || isBetterScore(score, bestScore)) {
      bestAssignment = assignment;
      bestScore = score;
    }
  }

  return bestAssignment;
}
