// Writes the body figure the macOS widgets light (Widget/Pictures.swift) as JSON: the Exercises
// Library's artwork (src/calendar/bodyShapes.ts), front and back, every muscle the artwork draws
// on a side by the app's id (`SLUG_MUSCLE`) — the widget shows each, grey until worked, so a
// muscle seen from both sides is on both — and every path in absolute M, L, C, Q and Z, arcs as
// curves, so the widget reads it with no SVG parser.
//
//   node --experimental-strip-types --import ./scripts/register-ts-ext.mjs scripts/mac-widget-body.mjs <file>
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { BODY_OUTLINE, BODY_SHAPES, BODY_VIEW_BOX } from "../src/calendar/bodyShapes.ts";
import { SLUG_MUSCLE } from "../src/calendar/bodyFigure.ts";

const ARGUMENTS = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

/** An SVG path's commands and their numbers, an arc's two flags read one digit each. */
export function parsePath(d) {
  const segments = [];
  let at = 0;
  let command;
  const skip = () => {
    while (at < d.length && /[\s,]/.test(d[at])) at += 1;
  };
  const number = () => {
    skip();
    const match = /^[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?/.exec(d.slice(at));
    if (!match) throw new Error(`not a number at ${at} in ${d.slice(at, at + 20)}`);
    at += match[0].length;
    return Number(match[0]);
  };
  const flag = () => {
    skip();
    const digit = d[at];
    if (digit !== "0" && digit !== "1") throw new Error(`not a flag at ${at}`);
    at += 1;
    return Number(digit);
  };
  for (skip(); at < d.length; skip()) {
    if (/[a-zA-Z]/.test(d[at])) command = d[at++];
    else if (!command) throw new Error("a path starts with a command");
    const upper = command.toUpperCase();
    if (!(upper in ARGUMENTS)) throw new Error(`unknown command ${command}`);
    const values = [];
    for (let index = 0; index < ARGUMENTS[upper]; index += 1) {
      values.push(upper === "A" && (index === 3 || index === 4) ? flag() : number());
    }
    segments.push([command, ...values]);
    // Numbers after a move are lines.
    if (command === "M") command = "L";
    else if (command === "m") command = "l";
  }
  return segments;
}

/** An arc as cubic curves of at most a quarter turn each (SVG's endpoint-to-centre conversion). */
function arcCurves(x1, y1, rx, ry, degrees, large, sweep, x2, y2) {
  if (x1 === x2 && y1 === y2) return [];
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (rx === 0 || ry === 0) return [[x1, y1, x2, y2, x2, y2]];
  const phi = (degrees * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const xp = cos * dx + sin * dy;
  const yp = -sin * dx + cos * dy;
  const reach = (xp * xp) / (rx * rx) + (yp * yp) / (ry * ry);
  if (reach > 1) {
    rx *= Math.sqrt(reach);
    ry *= Math.sqrt(reach);
  }
  const top = Math.max(0, rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp);
  let coefficient = Math.sqrt(top / (rx * rx * yp * yp + ry * ry * xp * xp));
  if (large === sweep) coefficient = -coefficient;
  const cxp = (coefficient * rx * yp) / ry;
  const cyp = (-coefficient * ry * xp) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const angle = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const start = angle(1, 0, (xp - cxp) / rx, (yp - cyp) / ry);
  let turn = angle((xp - cxp) / rx, (yp - cyp) / ry, (-xp - cxp) / rx, (-yp - cyp) / ry);
  if (!sweep && turn > 0) turn -= 2 * Math.PI;
  else if (sweep && turn < 0) turn += 2 * Math.PI;
  const parts = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 2) - 1e-9));
  const step = turn / parts;
  const k = (4 / 3) * Math.tan(step / 4);
  const place = (x, y) => [cx + rx * x * cos - ry * y * sin, cy + rx * x * sin + ry * y * cos];
  const curves = [];
  for (let part = 0, t = start; part < parts; part += 1, t += step) {
    const [c1, s1, c2, s2] = [Math.cos(t), Math.sin(t), Math.cos(t + step), Math.sin(t + step)];
    const end = part === parts - 1 ? [x2, y2] : place(c2, s2);
    curves.push([...place(c1 - k * s1, s1 + k * c1), ...place(c2 + k * s2, s2 - k * c2), ...end]);
  }
  return curves;
}

/** A path in absolute M, L, C, Q and Z, two decimals. */
export function plainPath(d) {
  const out = [];
  const write = (command, ...values) => out.push([command, ...values.map((value) => Math.round(value * 100) / 100)].join(" "));
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  let cubic; // the last cubic's second control point
  let quadratic; // the last quadratic's control point
  for (const [command, ...values] of parsePath(d)) {
    const upper = command.toUpperCase();
    const relative = command !== upper;
    const ox = relative ? x : 0;
    const oy = relative ? y : 0;
    let nextCubic;
    let nextQuadratic;
    switch (upper) {
      case "M":
        x = values[0] + ox;
        y = values[1] + oy;
        startX = x;
        startY = y;
        write("M", x, y);
        break;
      case "L":
        x = values[0] + ox;
        y = values[1] + oy;
        write("L", x, y);
        break;
      case "H":
        x = values[0] + ox;
        write("L", x, y);
        break;
      case "V":
        y = values[0] + oy;
        write("L", x, y);
        break;
      case "C": {
        const [x1, y1, x2, y2, ex, ey] = values;
        write("C", x1 + ox, y1 + oy, x2 + ox, y2 + oy, ex + ox, ey + oy);
        nextCubic = [x2 + ox, y2 + oy];
        x = ex + ox;
        y = ey + oy;
        break;
      }
      case "S": {
        const [x2, y2, ex, ey] = values;
        const [x1, y1] = cubic ? [2 * x - cubic[0], 2 * y - cubic[1]] : [x, y];
        write("C", x1, y1, x2 + ox, y2 + oy, ex + ox, ey + oy);
        nextCubic = [x2 + ox, y2 + oy];
        x = ex + ox;
        y = ey + oy;
        break;
      }
      case "Q": {
        const [x1, y1, ex, ey] = values;
        write("Q", x1 + ox, y1 + oy, ex + ox, ey + oy);
        nextQuadratic = [x1 + ox, y1 + oy];
        x = ex + ox;
        y = ey + oy;
        break;
      }
      case "T": {
        const [ex, ey] = values;
        const [x1, y1] = quadratic ? [2 * x - quadratic[0], 2 * y - quadratic[1]] : [x, y];
        write("Q", x1, y1, ex + ox, ey + oy);
        nextQuadratic = [x1, y1];
        x = ex + ox;
        y = ey + oy;
        break;
      }
      case "A": {
        const [rx, ry, degrees, large, sweep, ex, ey] = values;
        for (const curve of arcCurves(x, y, rx, ry, degrees, large, sweep, ex + ox, ey + oy)) write("C", ...curve);
        x = ex + ox;
        y = ey + oy;
        break;
      }
      case "Z":
        write("Z");
        x = startX;
        y = startY;
        break;
    }
    cubic = nextCubic;
    quadratic = nextQuadratic;
  }
  return out.join(" ");
}

export function bodyFigure() {
  const sides = {};
  for (const view of ["front", "back"]) {
    const muscles = {};
    for (const [slug, shapes] of Object.entries(BODY_SHAPES[view])) {
      const muscle = SLUG_MUSCLE[slug];
      if (muscle && shapes.length > 0) muscles[muscle] = shapes.map(plainPath);
    }
    sides[view] = { box: BODY_VIEW_BOX[view].split(/\s+/).map(Number), outline: plainPath(BODY_OUTLINE[view]), muscles };
  }
  return sides;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = process.argv[2];
  if (!out) {
    console.error("usage: mac-widget-body.mjs <file>");
    process.exit(2);
  }
  fs.writeFileSync(out, JSON.stringify(bodyFigure()));
}
