import { bounds, extrude, scale, stroke, translate, union, type Paths } from "./geom";

// Rounded single-line glyphs keep short embossed labels printable even offline.
// Pairs are (x,y) on a 6 × 8 grid, with spaces between pen strokes.
const letters: Record<string, string> = {
  A: "003860 1454", B: "00084867655404 5463614000", C: "671807011060",
  D: "00083866623000", E: "68080060 0454", F: "000868 0454",
  G: "671807011050616434", H: "0008 6068 0464", I: "0868 3830 0060",
  J: "186861502001", K: "0008 680460", L: "080060", M: "0008346860",
  N: "00086068", O: "105061675818070110", P: "00085867655404", Q: "105061675818070110 3260",
  R: "00085867655404 3460", S: "68180705145463615000", T: "0868 3830",
  U: "080110506168", V: "083068", W: "0800346068", X: "0860 0068",
  Y: "083468 3430", Z: "08680060",
  "0": "105061675818070110 1167", "1": "163830 1050", "2": "0618586765340060",
  "3": "085867655424 5463615000", "4": "5058 380363", "5": "6808045463615000",
  "6": "58180701105061635404", "7": "086820", "8": "145465675818070514031050616354",
  "9": "6454140507185867615010", "!": "3833 3031", "?": "06185867653433 3031", "-": "1464",
};

export function lettering(text: string, width: number, height: number) {
  const paths: Paths = [];
  Array.from(text).forEach((letter, i) => {
    for (const line of letters[letter]?.split(" ") ?? []) {
      const points = line.match(/../g)!.map(([x, y]): [number, number] => [i * 9 + Number(x), Number(y)]);
      paths.push(...stroke(points, 1.7));
    }
  });
  const b = bounds(paths);
  if (!b) return null;
  const factor = Math.min(width / b.w, height / b.h);
  return extrude(scale(translate(union(paths), -b.cx, -b.cy), factor), 1.05, -.32);
}
