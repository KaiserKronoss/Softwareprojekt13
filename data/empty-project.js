import { defaultBoard } from "../js/rooms.js";

const widthCm = 700;

export const state = {
  className: "Neue Klasse",
  students: [],
  room: {
    name: "Neuer Raum",
    widthCm,
    heightCm: 900,
    tables: [],
    objects: [defaultBoard(widthCm)]
  },
  assignments: {},
  fixedSeats: [],
  wishPairs: [],
  vetoPairs: [],
  separateCourses: false,
  preferMixedNeighbors: false,
  preferBalancedPerformance: false
};
