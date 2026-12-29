// The URL hash records the spawn point. DistrictWorld.locate tracks the
// current road even in rear view. F6 toggles the readout during a drive.
(() => {
  'use strict';
  if (typeof DistrictWorld !== 'function' || document.getElementById('island-coordinates')) return;
  const badge = document.createElement('div');
  badge.id = 'island-coordinates';
  badge.style.cssText = [
    'position:fixed', 'top:4px', 'left:50%', 'transform:translateX(-50%)',
    'z-index:2147483644', 'pointer-events:none', 'white-space:nowrap',
    'padding:3px 9px', 'border-radius:5px', 'background:#08111ce6', 'color:#fff',
    'font:600 clamp(9px,2.3vw,13px)/1.25 monospace', 'text-shadow:0 1px 2px #000'
  ].join(';');
  badge.hidden = true;
  document.body.append(badge);
  let enabled = location.hostname === 'taxi.localhost' ||
    new URLSearchParams(location.search).get('coords') === '1';
  const locate = DistrictWorld.prototype.locate;
  DistrictWorld.prototype.locate = function (car, ...args) {
    const result = locate.call(this, car, ...args);
    const p = this.position;
    if (enabled && p?.r && Number.isFinite(p.s)) {
      const heading = (Math.round(-car.yaw * 180 / Math.PI) % 360 + 360) % 360;
      // Match the simulator's signed road links, including reverse starts.
      const id = !p.r.one && Math.cos(car.yaw - p.yaw) < 0 ? -p.r.id : p.r.id;
      const label = `#road=${id},${p.s.toFixed(2)}  X ${car.x.toFixed(1)}  Z ${car.z.toFixed(1)}  H ${car.y.toFixed(1)}  ${heading}°`;
      if (badge.textContent !== label) badge.textContent = label;
      if (badge.hidden) badge.hidden = false;
    }
    return result;
  };
  window.addEventListener('keydown', e => {
    if (e.code !== 'F6' || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (!e.repeat) {
      enabled = !enabled;
      badge.hidden = !enabled || !badge.textContent;
    }
  }, true);
})();
