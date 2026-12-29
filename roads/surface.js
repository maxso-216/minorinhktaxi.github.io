/* Road materials for the local Island WebGL renderer. Keep the original
 * lighting, terrain, mirrors, water, headlamps and shadow passes intact.
 */
(() => {
  'use strict';
  const programs = new WeakMap();

  // Sample a clean band of the existing aggregate texture. Mirroring at
  // its limits keeps seams and the two baked-in cracks out of the road.
  // Two rotated scales break up the grain, even on long straight sections.
  const material = `
 if(vMat==53||vMat==23||vMat==45){
  vec2 p=vWorld.xz;
  vec2 q=mat2(.8,.6,-.6,.8)*p;
  float closeUp=1.-smoothstep(18.,78.,dist);
  vec2 a=q*vec2(.41,.26);
  vec2 b=mat2(.96,-.28,.28,.96)*p*vec2(.72,.47);
  a.x=.194+.67*abs(fract(a.x)-.5);
  b.x=.203+.68*abs(fract(b.x)-.5);
  float grain=texture(uAsphalt,a).r-.355;
  float fine=texture(uAsphalt,b).r-.355;
  float coarse=noise2(q*.065);
  float fleck=noise2(p*.77)-.5;
  float age=smoothstep(.19,.85,noise2(q*.021));
  vec3 tar=mix(vec3(.232,.240,.251),vec3(.307,.304,.292),age);
  tar+=.035*(coarse-.5)+.021*(noise2(p*.22)-.5);
  tar+=closeUp*(.19*grain+.145*fine+.019*fleck);
  if(vMat==53 && vUV.y < -20000.){
   // Perpendicular distances to the local kerbs, interpolated in metres.
   float d=min(vColor.r,min(vColor.g,vColor.b));
   float dirt=1.-smoothstep(.0,.64,d+.048*fleck);
   float seam=1.-smoothstep(.012,.034+min(.13,fwidth(d)),abs(d-.165-.01*fleck));
   float track=min(abs(d-.97),abs(d-2.51));
   float polish=1.-smoothstep(.02,.47,track+.091*fleck);
   tar*=1.-.245*dirt-.13*seam*closeUp-(.038+.055*coarse)*polish;
   tar+=vec3(.034,.028,.019)*(1.-smoothstep(.09,.18,d))*closeUp;
  }
  if(vMat==23){
   float paint=.995+closeUp*(.34*grain+.22*fine+.037*fleck);
   vec3 ink=vColor;
   if(ink.r>.8 && ink.g>.78 && ink.b>.7) ink=vec3(.945,.942,.899);
   if(ink.r>.84 && ink.g>.54 && ink.g<.76 && ink.b<.3) ink=vec3(1.,.75,.112);
   float coverPaint=1.;
   if(vUV.y < -1. && vUV.y > -1.5){
    float radius=-1.-vUV.y;
    float pixel=clamp(fwidth(vUV.x),.001,.32);
    coverPaint=clamp((radius-abs(vUV.x))/pixel+.5,0.,min(1.,2.*radius/pixel));
    if(coverPaint<.01)discard;
   }
   base=mix(tar,ink*paint,coverPaint);
  }else base=tar;
 }else `;

  function fragment(source) {
    const start = 'if(vMat==3||vMat==53||vMat==23||vMat==45){';
    const begin = source.indexOf(start);
    if (begin < 0) throw Error('Unknown Island shader');
    // Leave the non-district material and every later lighting stage alone.
    return source.slice(0,begin) + material + 'if(vMat==3){' + source.slice(begin+start.length);
  }

  function select(renderer, enabled, stats) {
    if (!renderer?.gl || typeof renderer.link !== 'function' || typeof FRAG !== 'string') return false;
    let pair = programs.get(renderer);
    if (!pair && enabled) {
      pair = {native:{program:renderer.program, u:renderer.u}};
      programs.set(renderer,pair);
      try {
        const program = renderer.link(VERT,fragment(FRAG));
        const u = {};
        for (const name of Object.keys(renderer.u)) u[name] = renderer.gl.getUniformLocation(program,name);
        pair.roads = {program,u};
      } catch (err) {
        stats.failures++;
        console.warn('Using original asphalt shader',err);
      }
    }
    if (!pair) return false;
    const next = enabled && pair.roads || pair.native;
    if (renderer.program !== next.program) Object.assign(renderer,next);
    return next === pair.roads;
  }

  // The road mesh stores interleaved position, normal, RGB, UV and material.
  // Use the spare asphalt attributes for the three nearest edge planes. A
  // single distance per corner would darken the whole of a triangle that
  // spans the road from kerb to kerb. Compare height to reject other decks.
  function shade(v, start, data) {
    const cache = new Map();
    function closest(i) {
      const x = v[i], y = v[i+1], z = v[i+2], key = x+'/'+y+'/'+z;
      if (cache.has(key)) return cache.get(key);
      let best = 16, found = null;
      for (const e of data.cell(x,z)?.edge || []) {
        if (e.medianInternal || e.lowerRamp) continue;
        const {a,b} = e;
        const dx = b[0]-a[0], dz = b[2]-a[2], len2 = dx*dx+dz*dz;
        if (len2 < .0064) continue;
        const t = Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[2])*dz)/len2));
        if (Math.abs(a[1]+(b[1]-a[1])*t-y) > .39) continue;
        const px = a[0]+t*dx, pz = a[2]+t*dz;
        const ex = px-x, ez = pz-z, d2 = ex*ex+ez*ez;
        if (d2 >= best) continue;
        const len = Math.sqrt(len2);
        best = d2;
        found = {px,pz,nx:dz/len,nz:-dx/len,d:Math.sqrt(d2)};
      }
      cache.set(key,found);
      return found;
    }
    const planes = [null,null,null];
    for (let i = start; i+35 < v.length; i+=36) {
      if (v[i+11] !== 53) continue;
      for (let k=0; k<3; ++k) planes[k] = closest(i+12*k);
      if (!planes[0] && !planes[1] && !planes[2]) continue;
      for (let k=0; k<3; ++k) {
        const j = i+12*k;
        for (let m=0; m<3; ++m) {
          const e = planes[m], near = planes[k];
          let d = 6;
          if (e && near) {
            const parallel = near.nx*e.nx+near.nz*e.nz > .72;
            d = parallel ? near.d : Math.max(near.d,Math.abs((v[j]-e.px)*e.nx+(v[j+2]-e.pz)*e.nz));
          }
          v[j+6+m] = d;
        }
        v[j+10] = -32768;
      }
    }
  }

  // The native stroke builder emits two triangles per strip before the
  // road clipper interpolates UVs onto the slope. Add a small transparent
  // margin for subpixel coverage, keeping the centre and exact ink width.
  function soften(v, start, width) {
    if (width < .075 || width > .3 || (v.length-start)%72) return;
    const pad = Math.min(.049, width*.48), half = width/2;
    const expand = pad/width;
    for (let i=start; i<v.length; i+=72) {
      if (v[i+11] !== 23 || v[i] !== v[i+36] || v[i+24] !== v[i+48]) continue;
      for (const k of [0,2]) {
        const a = v[i+k], b = v[i+12+k], c = v[i+24+k], d = v[i+60+k];
        v[i+k] = v[i+36+k] = a+(a-b)*expand;
        v[i+12+k] = b+(b-a)*expand;
        v[i+24+k] = v[i+48+k] = c+(c-d)*expand;
        v[i+60+k] = d+(d-c)*expand;
      }
      for (let k=0; k<6; ++k) {
        v[i+12*k+9] = (k===0 || k===3 || k===5 ? -1 : 1)*(half+pad);
        v[i+12*k+10] = -1-half;
      }
    }
  }

  globalThis.HKRoadSurface = {select, shade, soften};
})();
