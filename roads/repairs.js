/* Local Island map repairs. Apply at decode time so rendering, tyre
 * sampling, route joins and reloaded grid squares agree during a drive. */
(() => {
  'use strict';
  const stats = {loops:0, joins:0, panels:0};
  const id = (x,z) => Math.round(x*1000) + '/' + Math.round(z*1000);
  const fade = x => {
    const t = Math.max(0,Math.min(1,x));
    return t*t*(3-2*t);
  };

  // Yip Hing Street, Wong Chuk Hang. The two sides of the same turning
  // head were cut apart by a 45 cm pavement strip with a 1.3 m step.
  // Ease the grade into the untouched perimeter on all four sides.
  function grade(x,y,z) {
    const weight = fade((x+1628)/6)*fade((-1605-x)/6)*
      fade((z-1160)/6)*fade((1181-z)/6);
    const u=x+1625, v=z-1170;
    const level=29.84+u*(.054+.002*u)+v*(.053+.0015*u+.0009*v);
    return y+weight*(level-y);
  }

  function loop(tile,cells,ground) {
    if (tile?.i !== -13 || tile.j !== 9 || !ground?.indices) return;
    const start=tile.edges.findIndex(e=>e.lev===0 && e.a[0]===-1612.02 && e.a[2]===1171.11);
    if (start < 0) return;
    const gap=tile.edges.slice(start,start+16), a=gap[0].a, b=gap.at(-1).b;
    if (b[0]!==-1611.66 || b[2]!==1171.4 ||
        !Array.from(tile.roads).some(r=>r.id===566)) return;
    const ends=new Map();
    for (const e of gap) for (const p of [e.a,e.b])
      ends.set(id(p[0],p[2]),p.slice(0,3));
    const removed=new Set(), fill=[];
    const {v,indices}=ground;
    for (const i of tile.ground) {
      const get=j=>ends.get(id(v[5*indices[j]],v[5*indices[j]+2]));
      const a=get(i), b=get(i+1), c=get(i+2);
      if (!a || !b || !c) continue;
      const den=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);
      if (Math.abs(den)<1e-7) return;
      fill.push({a,b,c,den,lev:0});
      removed.add(i);
    }
    if (fill.length!==15) return;  // Refuse unrelated revisions of the survey.
    tile.ground=tile.ground.filter(i=>!removed.has(i));
    tile.triangles.push(...fill);
    const dx=b[0]-a[0], dz=b[2]-a[2], length=Math.hypot(dx,dz);
    for (const p of [a,b]) {
      p[3]=dz/length;
      p[4]=-dx/length;
    }
    const link={a,b,lev:0};
    tile.edges.splice(start,gap.length,link);
    const points=new Set();
    for (const t of tile.triangles) if (!t.lev) {
      points.add(t.a); points.add(t.b); points.add(t.c);
    }
    for (const e of tile.edges) if (!e.lev) { points.add(e.a); points.add(e.b); }
    const heights=new Map();
    for (const p of points) {
      if (p[0]<-1628 || p[0]>-1605 || p[2]<1160 || p[2]>1181) continue;
      p[1]=grade(p[0],p[1],p[2]);
      heights.set(id(p[0],p[2]),p[1]);
    }
    // The adjacent pavement has its own copy of the kerb vertices.
    for (let i=0; i<v.length; i+=5) {
      const y=heights.get(id(v[i],v[i+2]));
      if (y!==undefined) v[i+1]=y+.145;
    }
    for (const [key,cell] of cells) {
      const x=Math.round(key/4096), z=key-4096*x;
      const touches=(t,margin)=>{
        const vs=t.c?[t.a,t.b,t.c]:[t.a,t.b];
        return vs.some(p=>p[0]>=16*x-margin) && vs.some(p=>p[0]<=16*x+16+margin) &&
          vs.some(p=>p[2]>=16*z-margin) && vs.some(p=>p[2]<=16*z+16+margin);
      };
      if (cell.ground) cell.ground=cell.ground.filter(i=>!removed.has(i));
      cell.edge=cell.edge.filter(e=>!gap.includes(e));
      if (touches(link,8)) cell.edge.push(link);
      for (const t of fill) if (touches(t,0)) cell.tri.push(t);
      delete cell.inkTri;
    }
    // Paint a traversable central island and two clockwise direction arrows.
    const ring=Array.from({length:49},(_,i)=>{
      const heading=i*Math.PI/24;
      return [-1625.1+2.75*Math.cos(heading),1168.75+2.75*Math.sin(heading)];
    });
    tile.lines.push({code:'1004',lev:0,pts:ring,offset:0});
    for (const [x,z,angle] of [[-1623.9,1175.56,174],[-1625.4,1162.56,358]])
      tile.symbols.push({code:'1017',x,z,angle,lev:0});
    stats.loops++;
  }

  // Continue the one-way return arc to the outbound lane of road 115498.
  // The source route stopped before the kerb, leaving a dangling graph node.
  function connect(data) {
    const dead='-161610,116866', join='-161386,117587';
    const incoming=data.incoming?.get(dead);
    const entry=incoming?.find(e=>e.r.id===566 && e.dir===1);
    if (!entry || !data.nodes.get(join)?.some(e=>e.r.id===115498 && e.dir===-1)) return;
    const road=entry.r;
    if (Math.abs(road.total-47.999)>.01 || road.points.length!==25) return;
    const points=road.points.slice(0,21).map(p=>[p.x,grade(p.x,p.y,p.z),p.z]);
    for (const [x,z] of [[-1619.05,1164.54],[-1618.43,1166.33],[-1618.11,1168.29],
      [-1617.78,1170.58],[-1617.25,1172.49],[-1616.51,1173.99],[-1615.36,1175.18]])
      points.push([x,grade(x,29.6,z),z]);
    points.push(points[0].slice());
    const path=makeRoad(points);
    Object.assign(road,{points:path.points,segments:path.segments,total:path.total});
    road.profile=road.profile.filter(p=>p[0]<40);
    road.profile.push([43,2.8,2.85,0,-.35],[47,2.8,2.85,0,-.66],
      [51,3,2.85,0,-1.26],[path.total,3.6,3.6,0,-1.825]);
    delete road.forwardJoin;
    incoming.splice(incoming.indexOf(entry),1);
    if (!incoming.length) data.incoming.delete(dead);
    data.incoming.get(join).push(entry);
    stats.joins++;
  }

  function trim(buffer,layout,model) {
    // North Point eastbound. Three small pieces of the previous span's
    // nose stick up through the painted split, 10 m before the new nose.
    if(model.id==='I372851612407063A2S13' && buffer.byteLength===379824 &&
       layout[0][1]===17850 && layout[0][2]===23754) {
      const copy=buffer.slice(0), indices=new Uint16Array(copy,17850*14,23754);
      for(const i of [1371,1875,1876,1880,1881,1882,1887,1888,1889,
                      1891,1895,1903,1904,1905,4657,4658]) {
        indices.fill(0,3*i,3*i+3);
        stats.panels++;
      }
      return copy;
    }
    // Rumsey Street Flyover over Man Kat Street. Mask the transverse
    // end faces across both carriageways, keeping the piers and rails.
    if (model.id!=='I331151634707063A0S4' || buffer.byteLength!==149088 ||
        layout[0][1]!==5347 || layout[0][2]!==5589) return buffer;
    const copy=buffer.slice(0), indices=new Uint16Array(copy,5347*14,5589);
    const vertices=new Uint16Array(copy,0,5347*7);
    const [, , , x0,y0,z0,sx,sy,sz]=layout[0];
    for (let i=1602; i<=1723; i++) {
      let top=-Infinity, inside=true;
      for (let j=0; j<3; j++) {
        const base=indices[i*3+j]*7;
        const x=x0+vertices[base]*sx/65535, z=z0+vertices[base+2]*sz/65535;
        top=Math.max(top,y0+vertices[base+1]*sy/65535);
        if (x < -2676.1 || x > -2675.81 || z < -2995.8 || z > -2975.6) inside=false;
      }
      if (inside && top>16.3) {
        indices.fill(0,3*i,3*i+3);
        stats.panels++;
      }
    }
    return copy;
  }

  globalThis.HKRoadRepairs={loop,connect,trim,stats};
})();
