// Die Außenkontur jedes Symbols reicht bis zu allen vier Kanten seiner ViewBox.
function circle(cx, cy, radius) {
  const diameter = radius * 2;
  return `M${cx - radius} ${cy} a${radius} ${radius} 0 1 1 ${diameter} 0 a${radius} ${radius} 0 1 1 ${-diameter} 0 Z`;
}

function bezierPoint(points, t) {
  if (points.length === 1) return points[0];
  return bezierPoint(points.slice(1).map(([x, y], index) => {
    const [previousX, previousY] = points[index];
    return [previousX + (x - previousX) * t, previousY + (y - previousY) * t];
  }), t);
}

function symbolWithFootprint(width, height, start, segments) {
  const path = [`M${start.join(" ")}`];
  const points = [start];
  let previous = start;
  for (const segment of segments) {
    path.push(`${"LQC"[segment.length - 1]}${segment.flat().join(" ")}`);
    const end = segment.at(-1);
    if (segment.length === 1) {
      points.push(end);
    } else {
      const controlPoints = [previous, ...segment];
      for (let step = 1; step <= 16; step++) points.push(bezierPoint(controlPoints, step / 16));
    }
    previous = end;
  }
  if (previous[0] === start[0] && previous[1] === start[1]) points.pop();
  return {
    viewBox: `0 0 ${width} ${height}`,
    outline: [...path, "Z"].join(" "),
    footprint: points.map(([x, y]) => [x / width, y / height])
  };
}

export const AULA_SYMBOLS = {
  fluegel: symbolWithFootprint(274, 156, [8, 0], [
    [[224, 0]],
    [[252, 0], [274, 20], [274, 44]],
    [[274, 76], [252, 92], [214, 98]],
    [[137, 108]],
    [[111, 111], [101, 122], [90, 140]],
    [[84, 150], [77, 156], [64, 156]],
    [[8, 156]],
    [[0, 156], [0, 148]],
    [[0, 8]],
    [[0, 0], [8, 0]]
  ]),
  marimba: {
    viewBox: "0 0 200 90",
    outline: `M4 34 H51 L28 4 Q26 0 30 0 H34 Q36 0 38 3 L65 34
      H135 L162 3 Q164 0 166 0 H170 Q174 0 172 4 L149 34
      H196 Q200 34 200 38 V86 Q200 90 196 90 H4 Q0 90 0 86 V38 Q0 34 4 34 Z`,
    mark: `M30 2 H35 L87 57 C106 56 105 80 91 76 C84 75 80 68 82 62 Z
      M170 2 H165 L113 57 C94 56 95 80 109 76 C116 75 120 68 118 62 Z`
  },
  schlagzeug: {
    viewBox: "0 0 180 150",
    outline: `M0 94 C0 68 25 48 56 42 L34 5 Q31 0 37 0 H42 Q44 0 46 3 L70 39
      Q90 36 110 39 L134 3 Q136 0 138 0 H143 Q149 0 146 5 L124 42
      C155 48 180 68 180 94 C180 125 140 150 90 150 C40 150 0 125 0 94 Z`,
    mark: `M36 2 H43 L82 79 C95 79 94 98 83 97 C76 96 73 90 75 85 Z
      M144 2 H137 L98 79 C85 79 86 98 97 97 C104 96 107 90 105 85 Z`
  },
  lautsprecher: {
    viewBox: "0 0 40 40",
    outline: `M4 0 H36 Q40 0 40 4 V33 Q40 37 36 37 H34 V40 H27 V37
      H13 V40 H6 V37 H4 Q0 37 0 33 V4 Q0 0 4 0 Z`,
    detail: [circle(20, 10, 5.5), circle(20, 10, 2.2), circle(20, 26, 8), circle(20, 26, 3.5)].join(" ")
  },
  notenstaender: {
    viewBox: "0 0 75 75",
    outline: `M17 0 H58 Q60 0 61 2 L73 24 Q75 25 75 27 Q75 29 73 29 H40 V52
      L69 70 L66 74 L40 58 V75 H35 V58 L9 74 L6 70 L35 52 V29 H2
      Q0 29 0 27 Q0 25 2 24 L14 2 Q15 0 17 0 Z`,
    detail: "M3 24 H72"
  },
  pult: symbolWithFootprint(80, 70, [3, 0], [
    [[34, 0]],
    [[60, 0], [80, 16], [80, 35]],
    [[80, 54], [60, 70], [34, 70]],
    [[3, 70]],
    [[0, 70], [0, 67]],
    [[0, 3]],
    [[0, 0], [3, 0]]
  ]),
  stagebox: {
    viewBox: "0 0 50 25",
    outline: "M2 0 H48 Q50 0 50 2 V23 Q50 25 48 25 H2 Q0 25 0 23 V2 Q0 0 2 0 Z"
  },
  sitzplatz: {
    viewBox: "0 0 50 50",
    outline: circle(25, 25, 25),
    mark: "M6 9 L9 6 L25 22 L41 6 L44 9 L28 25 L44 41 L41 44 L25 28 L9 44 L6 41 L22 25 Z"
  },
  stehplatz: {
    viewBox: "0 0 60 60",
    outline: circle(30, 30, 30)
  }
};
