// Team C: Reine Funktionen. Keine DOM- oder localStorage-Zugriffe in dieser Datei.
export function generateSeating(students, seats) {
  if (seats.length < students.length) {
    throw new Error("Es gibt nicht genug Sitze für alle Schüler!");
  }

  const shuffledSeats = [...seats];

  // Veto-und Wunschpaare zuerst


  // Fisher-Yates, wie in C1 gewünscht
  for (let i = shuffledSeats.length - 1; i>0; i--) {
    const j = Math.floor(Math.random() * (i+1));

    [shuffledSeats[i], shuffledSeats[j]] = [shuffledSeats[j], shuffledSeats[i]];
  }
  // jedem Schüler wird ein Sitz zugeordnet, der Sitz wird allerdings nicht gespeichert
  return students.map((student, index) => ({
    studentID: student.id,
    seatId: shuffledSeats[index].id
  }));
  
  // TODO C1: Schüler zufällig auf Plätze verteilen; keine Duplikate, Fehler bei Platzmangel.
  // Erwartete Rückgabe: { seatId: studentId, ... }.
  // zum Beispiel: [studentId: 1, seatId: 103
  //                studentId: 2, seatId: 101]
  //throw new Error("Noch offen: Sitzverteilung (Ticket C1).");

}
