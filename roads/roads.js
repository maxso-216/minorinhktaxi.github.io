/* Island road rendering hooks. Load after the simulator and before the
 * optional building layers. F7 compares with the original during a drive.
 */
(() => {
  'use strict';
  if (window.HKRoads || !window.HKRoadMarkings ||
      typeof addDistrictPaint !== 'function' || typeof DistrictWorld !== 'function') return;

  let enabled = new URLSearchParams(location.search).get('roads') !== '0';
  const stats = {tiles:0, barriers:0, failures:0, surface:false};
  const worlds = new WeakMap();
  const update = DistrictWorld.prototype.update;
  const paint = window.addDistrictPaint;
  const build = window.districtRoads;
  const surface = window.HKRoadSurface;
  const repairs = window.HKRoadRepairs;
  const bypass = window.HKBypass;
  const corridor = window.HKCorridor;
  const patched = new WeakSet();
  // Geometry and graph fixes stay active across F7 visual comparisons.
  // Start with ?roads=0 for an entirely original map.
  const fixMap = enabled && repairs;
  if (fixMap && bypass) {
    stats.bypass = bypass.stats;
    const lane = window.routeLane;
    window.routeLane = function(road,dir=1,s=road.total/2) {
      const offset = lane.call(this,road,dir,s);
      if (dir!==1) return offset;
      if (road.lev===-1) return bypass.lane(road,s,offset);
      return corridor ? corridor.lane(road,s,offset) : offset;
    };
  }
  if (fixMap) {
    const read = window.readGrid, upload = window.islandUpload;
    stats.repairs = repairs.stats;
    stats.corridor = corridor?.stats;
    window.readGrid = function(bytes, objects, core) {
      const result = read.call(this,bytes,objects,core);
      if (core) corridor?.profile(result);
      if (!core && result[0]?.i === -13 && result[0]?.j === 9)
        repairs.loop(result[0],result[1],result[2]);
      if (!core && result[0]?.i === 9 && result[0]?.j === -27)
        bypass?.portal(result[0],result[1],result[2]);
      if (!core && result[0]) {
        window.HKFlyovers?.deck?.(result[0],result[1]);
        corridor?.prepare(result[0],result[1],result[2],result[5],result[3]);
      }
      return result;
    };
    window.islandUpload = function(gl, buffer, layout, model, ...args) {
      // Fleming Road needs a wider coordinate range for its east rail.
      // Keep the source layout intact across tile reloads.
      if(model.id==='I360021552207063A0') layout=layout.map(row=>row.slice());
      return upload.call(this,gl,repairs.trim(buffer,layout,model),layout,model,...args);
    };
  }
  let filtering = false;

  const stroke = window.districtStroke;
  window.districtStroke = function(mesh, points, width, ...args) {
    const start = mesh.v.length;
    const result = stroke.call(this, mesh, points, width, ...args);
    if (filtering) surface.soften(mesh.v, start, width);
    return result;
  };

  window.districtRoads = function(mesh, tile, data, detail, solid, ...args) {
    let bridge;
    if (enabled) {
      try { bridge = window.HKFlyovers?.smooth(tile, data); }
      catch (err) {
        if (!stats.failures++) console.warn('Using original bridge', err);
      }
    }
    const start = mesh.v.length;
    const render = (view, local, walls) => {
      const result = build.call(this, mesh, view, local, detail, walls, ...args);
      if (enabled && stats.surface && detail) surface.shade(mesh.v, start, data);
      if (fixMap) {
        corridor?.build(mesh,tile,solid);
        bypass?.build(mesh,tile,data,solid,detail);
      }
      return result;
    };
    if (!bridge) return render(tile, data, solid);

    // The simulator tests tile identity when placing bridge supports.
    // Present a consistent visual view without editing shared tile records.
    const view = {...tile, edges:bridge.edges, triangles:bridge.triangles};
    const local = Object.create(data);
    local.tile = (...params) => {
      const t = data.tile(...params);
      return t === tile ? view : t;
    };
    // Supply the original survey endpoints to the collision/camera builder.
    const walls = Object.create(solid);
    const surveyed = p => bridge.original.get(p[0] + '/' + p[1]) || p;
    walls.wall = (a,b,...params) => solid.wall(surveyed(a),surveyed(b),...params);
    stats.barriers += bridge.count;
    return render(view, local, walls);
  };

  window.addDistrictPaint = function(mesh, tile, data) {
    let view = tile;
    if (enabled && (tile.lines.length || tile.symbols.length || tile.liners)) {
      try {
        const survey = fixMap && bypass ? bypass.paint(tile, data) : tile;
        view = HKRoadMarkings.fitTile(fixMap && corridor ? corridor.paint(survey) : survey, data);
        stats.tiles++;
      } catch (err) {
        if (!stats.failures++) console.warn('Using original road markings', err);
      }
    }
    filtering = enabled && stats.surface;
    try { return paint.call(this, mesh, view, data); }
    finally { filtering = false; }
  };

  DistrictWorld.prototype.update = function(renderer, position, force, ...args) {
    if (fixMap && !patched.has(this.data)) {
      patched.add(this.data);
      repairs.connect(this.data);
      bypass?.plan(this.data);
    }
    stats.surface = surface?.select(renderer, enabled, stats) || false;
    if (worlds.get(this) !== enabled) {
      worlds.set(this, enabled);
      for (const entry of this.cache.values()) entry.detail = -1;
      this.anchor = null;
      force = true;
    }
    return update.call(this, renderer, position, force, ...args);
  };

  window.HKRoads = {stats, get enabled() { return enabled; }};
  addEventListener('keydown', event => {
    if (event.code !== 'F7' || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    enabled = !enabled;
  }, true);
})();
