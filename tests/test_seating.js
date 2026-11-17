import { generateSeating } from "../js/seating.js";
const students = [
    {id:1, name: "Alice" },
    {id:2, name: "Bob"},
    {id:3, name: "Charlie"},
    {id:4, name: "Dan"}
];
const seats = [
    {id: 101},
    {id: 102},
    {id: 103},
    {id: 104}
];
const result = generateSeating(students, seats);
console.log(result);

console.assert(
    result.length === students.length,
    "Nicht jeder Schüler hat einen Sitz"
);

const seatIds = result.map(a => a.seatId);

console.assert(
    new Set(seatIds).size === seatIds.length, 
    "Sitze haben Duplikate"
);

console.assert(
    result.every(a => seats.some(s => s.id === a.seatId)),
    "Falscher seat.id"
);

console.assert(
    students.every(s=> 
        result.some(a=> a.studentId === s.Id)),
    "Schüler fehlt"
);