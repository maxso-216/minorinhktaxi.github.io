/* Visual adjustments for the Island road survey. The source data, including
 * stop bars used by signals, is also read by the driving simulator. Keep it
 * immutable and pass a private set of records to the paint builder only.
 */
(() => {
  'use strict';

  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const lane = /^(100[1-3]|110[1-5])$/;
  const edge = /^(104[01]|1109|ZIGZAG[LR])$/;
  const arrow = /^(101[7-9]|102\d|1030|111[5-9])$/;
  const legend = /^(113[89]|114[0-2])$/;

  // Use the same 16 m cells and deck test as the game's paint clipper.
  // A bridge, tunnel and surface road can share the same plan coordinates.
  function onRoad(data, x, z, level) {
    for (const t of data.cell(x, z)?.tri || []) {
      if (t.lev !== level && !(t.shared && (level === 0 || level === 1))) continue;
      const {a, b, c, den} = t;
      const dx = x - c[0], dz = z - c[2];
      const u = ((b[2] - c[2]) * dx - (b[0] - c[0]) * dz) / den;
      if (u < -1e-6 || u > 1.000001) continue;
      const v = ((a[0] - c[0]) * dz - (a[2] - c[2]) * dx) / den;
      if (v >= -1e-6 && u + v <= 1.000001) return true;
    }
    return false;
  }

  // Intersect a cross-section normal to the stroke with kerbs on this deck.
  // Side comes from the actual outward normal, even when a point has slipped
  // just beyond the kerb. Do not snap to an end cap or the next carriageway.
  function section(data, x, z, dx, dz, level, radius) {
    let left = Infinity, right = Infinity, ls = 0, rs = 0;
    const visit = cell => {
      for (const e of cell?.edge || []) {
        if (e.lev !== level || e.medianInternal || e.lowerRamp) continue;
        const {a, b} = e, ax = a[0] - x, az = a[2] - z;
        const ux = b[0] - a[0], uz = b[2] - a[2];
        const along = ux * dx + uz * dz;
        if (Math.abs(along) < .001) continue;
        const t = -(ax * dx + az * dz) / along;
        if (t < -1e-6 || t > 1.000001) continue;
        const slope = (uz * dx - ux * dz) / along;
        if (Math.abs(slope) > .65) continue;
        const across = (az + t * uz) * dx - (ax + t * ux) * dz;
        if (Math.abs(across) > radius) continue;
        const side = (a[4] + t * (b[4] - a[4])) * dx - (a[3] + t * (b[3] - a[3])) * dz;
        if (side > .68 && across > -1 && Math.abs(across) < Math.abs(right)) {
          right = across;
          rs = slope;
        } else if (side < -.68 && across < 1 && Math.abs(across) < Math.abs(left)) {
          left = -across;
          ls = slope;
        }
      }
    };
    const mid = data.cell(x, z);
    visit(mid);
    const a = data.cell(x - dz * radius, z + dx * radius);
    const b = data.cell(x + dz * radius, z - dx * radius);
    if (a !== mid) visit(a);
    if (b !== mid && b !== a) visit(b);
    return {left, right, ls, rs};
  }

  // The two imported yellow guides have different centre offsets. The
  // double guide straddles its centre by 133 mm. Zigzags swing by 199 mm.
  function edgeShift(code, s) {
    const direction = Math.abs(s.left) < Math.abs(s.right) ? -1 : 1;
    const d = direction < 0 ? s.left : s.right;
    const target = code === '1040' ? .41 : code === '1041' ? .29 :
      code === '1109' ? .25 : .42;
    if (code === '1109' && d > .18) return 0;  // Also outlines hatching.
    if (code.startsWith('ZIG') && d > target) return 0;  // Centre guide.
    if (Math.abs(d - target) < .055 || d > target + 1.15 || d < -.72) return 0;
    return direction * clamp(d - target, -.96, .96);
  }

  // Only regularise a divider in a parallel-sided corridor with a plausible
  // lane width. Tapers, wide junction aprons and unequal splits keep their fit.
  function dividerShift(s) {
    const {left, right, ls, rs} = s, width = left + right;
    if (Math.min(left, right) < 2.15 || width > 15.6 || width < 5.4 ||
        Math.abs(ls - rs) > .085 || Math.max(Math.abs(ls), Math.abs(rs)) > .18) return 0;
    const count = Math.round(width / 3.35);
    if (count < 2 || count > 4 || width / count < 2.75 || width / count > 4.05) return 0;
    const pitch = width / count;
    const shift = Math.round(left / pitch) * pitch - left;
    return Math.abs(shift) < .63 ? shift : 0;
  }

  // Check the entire swept width, including the outside of a double line
  // or zigzag. A brief gap in the survey must not create a new cut.
  function clearStrip(data, a, b, half, level) {
    const span = distance(a, b);
    if (span < .001) return false;
    const ox = (a[1] - b[1]) * half / span, oz = (b[0] - a[0]) * half / span;
    const steps = Math.ceil(span / .35);
    for (let i = 0; i <= steps; ++i) {
      const x = a[0] + (b[0] - a[0]) * i / steps;
      const z = a[1] + (b[1] - a[1]) * i / steps;
      if (!onRoad(data, x - ox, z - oz, level) || !onRoad(data, x + ox, z + oz, level)
          || !onRoad(data, x, z, level)) return false;
    }
    return true;
  }

  function fitLine(line, data) {
    const {code, pts, lev} = line;
    const divider = lane.test(code);
    if ((!divider && !edge.test(code)) || !pts || pts.length < 2 ||
        line.cut || line.facets || line.paintPts || line.medianStroke ||
        line.northSheet || line.westernLower || line.victoriaSeat) return line;

    // Keep original vertices. Extra samples let a long chord follow a bend
    // without restarting the dash pattern on each segment.
    const path = [pts[0]], station = [0];
    let length = 0;
    for (let j = 1; j < pts.length; ++j) {
      const a = pts[j - 1], b = pts[j], d = distance(a, b);
      if (d < .001) continue;
      const parts = Math.ceil(d / (divider ? 3 : 1.5));
      for (let i = 1; i < parts; ++i) {
        const t = i / parts;
        path.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
        station.push(length + t * d);
      }
      path.push(b);
      station.push(length += d);
    }
    if (length < (divider ? 9 : 1.2)) return line;
    const last = path.length - 1, shifts = [];
    for (let j = 0; j <= last; ++j) {
      const [x, z] = path[j];
      const a = path[j - 1] || line.before || path[j];
      const b = path[j + 1] || line.next || path[j];
      const span = distance(a, b);
      if (span < .01) return line;
      const dx = (b[0] - a[0]) / span, dz = (b[1] - a[1]) / span;
      const s = section(data, x, z, dx, dz, lev, divider ? 12 : 1.65);
      const shift = divider ? dividerShift(s) : edgeShift(code, s);
      shifts.push({dx, dz, shift});
    }

    const half = code === '1040' ? .183 : code.startsWith('100') ? .20 :
      code.startsWith('ZIG') ? .249 : .05;
    let changed = false;
    const result = path.map((p, j) => {
      const {dx, dz, shift} = shifts[j];
      const prev = shifts[j - 1]?.shift ?? shift;
      const next = shifts[j + 1]?.shift ?? shift;
      let amount = shift;
      if (divider) {
        // Ease to the original endpoints at splits and at tile joins.
        const fade = Math.min(1, station[j] / 7, (length - station[j]) / 7);
        // Use a broad filter for the lateral correction. This keeps the
        // original bends but avoids a kink as a bus bay ends.
        let total = 0, weight = 0;
        for (let k = Math.max(0, j - 5); k <= Math.min(last, j + 5); k++) {
          const w = Math.max(0, 1 - Math.abs(station[k] - station[j]) / 8);
          total += shifts[k].shift * w;
          weight += w;
        }
        amount = total / weight * fade;
      } else {
        if (!shift && Math.abs(prev - next) > .15) return p;
        if (Math.abs(prev - shift) < .22 && Math.abs(next - shift) < .22)
          amount = shift * .75 + (prev + next) * .125;
      }
      if (Math.abs(amount) < .025) return p;
      const x = p[0] - dz * amount, z = p[1] + dx * amount;
      if (!onRoad(data, x, z, lev)) return p;
      changed = true;
      return [x, z];
    });
    if (!changed) return line;
    // Never introduce a fold, a sharp kink, or a short disconnected end.
    for (let i = 1; i <= last; i++) {
      const a = path[i - 1], b = path[i], c = result[i - 1], d = result[i];
      if (a === c && b === d) continue;
      const dx = b[0] - a[0], dz = b[1] - a[1], len2 = dx * dx + dz * dz;
      if ((d[0] - c[0]) * dx + (d[1] - c[1]) * dz < .38 * len2 ||
          Math.abs((d[0] - c[0]) * dz - (d[1] - c[1]) * dx) > (divider ? .14 : .48) * len2 ||
          !clearStrip(data, c, d, half, lev)) return line;
    }
    // Leave untouched chords intact. Subdividing them unnecessarily also
    // changes the positions of the engine's clipping and dash samples.
    const original = new Set(pts);
    return {...line, pts:result.filter((p,i) => original.has(p) || p !== path[i] ||
      result[i-1] !== path[i-1] || result[i+1] !== path[i+1])};
  }

  // Use the painted boundaries on each side of a symbol. A road's routing
  // centreline can be well off-centre, particularly on multi-lane roads.
  function laneAt(data, boundaries, x, z, dx, dz, lev) {
    let {left, right} = section(data, x, z, dx, dz, lev, 4);
    for (const line of boundaries) {
      if (line.lev !== lev) continue;
      const pts = line.pts;
      for (let i = 1; i < pts.length; ++i) {
        const a = pts[i - 1], b = pts[i];
        const ax = a[0] - x, az = a[1] - z;
        const ux = b[0] - a[0], uz = b[1] - a[1];
        const along = ux * dx + uz * dz;
        if (Math.abs(along) < .01 || Math.abs(uz * dx - ux * dz) > Math.abs(along) * .33) continue;
        const t = -(ax * dx + az * dz) / along;
        if (t < 0 || t > 1) continue;
        const across = (az + t * uz) * dx - (ax + t * ux) * dz;
        if (across > 0) right = Math.min(right, across);
        else left = Math.min(left, -across);
      }
    }
    const width = left + right;
    if (width < 2.5 || width > 4.6 || Math.min(left, right) < .64) return null;
    return {width, shift:(right - left) / 2};
  }

  function fitSymbol(symbol, data, boundaries) {
    const {code, x, z, angle, lev} = symbol;
    if (!arrow.test(code) && !legend.test(code)) return symbol;
    const a = angle * Math.PI / 180, dx = Math.cos(a), dz = -Math.sin(a);
    const mid = laneAt(data, boundaries, x, z, dx, dz, lev);
    if (!mid || !onRoad(data, x, z, lev)) return symbol;
    const front = laneAt(data, boundaries, x + dx * 1.5, z + dz * 1.5, dx, dz, lev);
    const back = laneAt(data, boundaries, x - dx * 1.5, z - dz * 1.5, dx, dz, lev);
    if (!front || !back || Math.abs(front.width - back.width) > .52 ||
        Math.abs(front.shift + back.shift - 2 * mid.shift) > .3) return symbol;
    const shift = (front.shift + 2 * mid.shift + back.shift) * .25;
    const turn = Math.atan((front.shift - back.shift) / 3) * 180 / Math.PI;
    if (Math.abs(shift) > .75 || Math.abs(turn) > 10 ||
        (Math.abs(shift) < .05 && Math.abs(turn) < 1)) return symbol;
    const cx = x - dz * shift, cz = z + dx * shift;
    const heading = (angle - turn) * Math.PI / 180;
    const at = s => [cx + Math.cos(heading) * s, cz - Math.sin(heading) * s];
    const dimensions = typeof SYMBOL_INDEX === 'undefined' ? null : SYMBOL_INDEX['RM' + code];
    const length = dimensions ? dimensions[2] / dimensions[1] : Number(code) % 2 ? 4 : 6;
    const half = dimensions ? dimensions[2] / 2 : 1.02;
    if (!clearStrip(data, at(-length / 2), at(length / 2), half, lev)) return symbol;
    return {...symbol, x:cx, z:cz, angle:angle - turn};
  }

  // On some zebra approaches a dashed lane divider and the centre zigzag
  // occupy the same strip. Trim just the parallel overlap, retaining the
  // original station (dash phase) on the other side of a crossing.
  function avoidZigzags(line, guides) {
    if (!/^110[1-5]$/.test(line.code) || line.facets || line.cut || line.paintPts) return [line];
    const {pts} = line, gaps = [], stations = [0];
    for (let i = 1; i < pts.length; ++i) {
      const a = pts[i - 1], b = pts[i], len = distance(a, b);
      stations.push(stations[i - 1] + len);
      if (len < .01) continue;
      const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
      for (const g of guides) {
        if (g.lev !== line.lev) continue;
        for (let j = 1; j < g.pts.length; ++j) {
          const u = g.pts[j - 1], v = g.pts[j];
          const l = (u[0] - a[0]) * dx + (u[1] - a[1]) * dz;
          const r = (v[0] - a[0]) * dx + (v[1] - a[1]) * dz;
          const start = Math.max(0, Math.min(l, r)), end = Math.min(len, Math.max(l, r));
          if (start >= end) continue;
          const h = (u[1] - a[1]) * dx - (u[0] - a[0]) * dz;
          const slope = ((v[1] - u[1]) * dx - (v[0] - u[0]) * dz) / (r - l);
          if (Math.abs(slope) > .27 || Math.abs(h + slope * ((start + end) / 2 - l)) > .66) continue;
          gaps.push([stations[i - 1] + start, stations[i - 1] + end]);
        }
      }
    }
    if (!gaps.length) return [line];
    const parts = [], length = stations.at(-1);
    function retain(start, end) {
      if (end - start < .5) return;
      const points = [];
      for (let i = 1; i < pts.length; ++i) {
        const lo = stations[i - 1], hi = stations[i];
        if (hi <= start || lo >= end || hi === lo) continue;
        const at = s => pts[i - 1].map((p, k) => p + (pts[i][k] - p) * (s - lo) / (hi - lo));
        if (!points.length) points.push(at(start));
        points.push(end < hi ? at(end) : pts[i]);
      }
      parts.push({...line, pts:points, offset:(line.offset || 0) + start,
        before:start ? null : line.before, next:end < length ? null : line.next});
    }
    let cursor = 0;
    for (const [start, end] of gaps.sort((a, b) => a[0] - b[0])) {
      retain(cursor, start - .15);
      cursor = Math.max(cursor, end + .15);
    }
    retain(cursor, length);
    return parts;
  }

  function fitTile(tile, data) {
    const bridge = globalThis.HKFlyovers;
    const marked = bridge?.marked(tile);
    const lines = marked ?
      tile.lines.flatMap(line => bridge.strokes(line) ?? fitLine(line, data)) :
      tile.lines.map(line => fitLine(line, data));
    const boundaries = [], guides = [];
    for (let i = tile.i - 1; i <= tile.i + 1; ++i) {
      for (let j = tile.j - 1; j <= tile.j + 1; ++j) {
        const t = data.tiles?.get(i * 4096 + j);
        const nearby = i === tile.i && j === tile.j ? lines :
          marked && t && bridge.marked(t) ? t.lines.flatMap(l => bridge.strokes(l) ?? l) : t?.lines;
        for (const line of nearby || []) {
          if (lane.test(line.code) || line.code === '1109') boundaries.push(line);
          if (/^ZIGZAG[LR]$/.test(line.code)) guides.push(line);
        }
      }
    }
    const symbols = (marked && bridge.keepSymbol ? tile.symbols.filter(bridge.keepSymbol) : tile.symbols)
      .map(s => (marked && bridge.arrow(s)) || fitSymbol(s, data, boundaries));
    const paint = guides.length ? lines.flatMap(line => avoidZigzags(line, guides)) : lines;
    return {...tile, lines:paint, symbols};
  }

  globalThis.HKRoadMarkings = {fitLine, fitTile, onRoad, section};
})();
