/* Central–Wan Chai Bypass. The tunnel lining, traffic paths and painted
 * survey follow different curves. Use the actual clear width between kerbs
 * for the running lanes and ease back into the survey at each junction. */
(() => {
  'use strict';

  const smooth = x => {
    const t = Math.max(0, Math.min(1, x));
    return t * t * (3 - 2 * t);
  };
  const lerp = (a,b,t) => a + (b-a)*t;
  const mix = (p,q,t) => [lerp(p[0],q[0],t),lerp(p[1],q[1],t)];
  const plans = new WeakMap(), routes = new WeakMap();
  const stats = {strokes:0, edges:0, portals:0};

  // [station in metres, middle of carriageway, lane width]. Offsets are
  // positive to the driver's right. The raised toes occupy 44 cm per side.
  function corridor(road, profile, fadeIn, fadeOut) {
    const start=profile[0][0], end=profile.at(-1)[0];
    function section(s) {
      let i=1;
      while (i<profile.length-1 && profile[i][0]<s) ++i;
      const [a,c,w]=profile[i-1], [b,d,v]=profile[i];
      const t=Math.min(1,Math.max(0,(s-a)/(b-a)));
      return {centre:lerp(c,d,t),width:lerp(w,v,t),
        weight:smooth((s-start)/fadeIn)*smooth((end-s)/fadeOut)};
    }
    // Use the same tangent and station at both ends of a tile boundary.
    function xy(s,lane) {
      const {centre,width}=section(s), offset=centre+width*lane;
      const p=atRoad(road,s), a=atRoad(road,s-3), b=atRoad(road,s+3);
      const dx=b.x-a.x, dz=b.z-a.z, k=offset/Math.hypot(dx,dz);
      return [(a.x+2*p.x+b.x)/4-dz*k,(a.z+2*p.z+b.z)/4+dx*k];
    }
    return {road,section,xy};
  }

  // Eastbound Convention Centre exit. The through lanes and ramp start on
  // different road references. Keep their common divider continuous around
  // the change of reference using local survey coordinates (Z + 2470 m).
  // X, outside edge, split/through edge, through divider, inside edge,
  // then ramp edge and ramp divider once the carriageways separate.
  const fork = [
    [-1280,-23.4,-19.7,-16,-12.3],[-1260,-21.4,-17.8,-14.2,-10.6],
    [-1240,-19.71,-16.13,-12.55,-8.97],[-1220,-18.57,-15.04,-11.51,-7.98],
    [-1200,-17.65,-14.15,-10.65,-7.15],[-1180,-16.83,-13.33,-9.83,-6.33],
    [-1150,-15.48,-11.98,-8.48,-4.98],[-1110,-13.81,-10.31,-6.81,-3.31],
    [-1080,-12.42,-8.95,-5.48,-2.01],[-1065,-11.94,-8.52,-5.10,-1.68],
    [-1055,-11.66,-8.21,-4.76,-1.31],[-1045,-11.37,-7.63,-4.10,-.57],
    [-1030.32,-11.26,-6.18,-2.53,1.12,-6.18,-8.72],
    [-1020,-11.68,-5.57,-1.75,2.07,-6.66,-9.17],
    [-1014.5,-12.08,-5.28,-1.38,2.52,-7.05,-9.56],
    [-1008,-12.72,-4.99,-1.01,2.97,-7.56,-10.14],
    [-998,-13.78,-4.57,-.55,3.47,-8.45,-11.11],
    [-983.2,-16.11,-4.17,-.17,3.83,-9.48,-12.80],
    [-970,-18.55,-3.74,.26,4.26,-11.69,-15.12],
    [-950,-22.80,-3.07,.93,4.93,-15.78,-19.29],
    [-925,-32.19,-2.24,1.76,5.76,-24.65,-28.42],
    [-900,-47.08,-1.41,2.59,6.59,-38.61,-42.84],
    [-875,-69,-.57,3.43,7.43,-59.3,-64.1],
    [-850,-69,.15,3.99,7.83],[-832,-69,.49,4.21,7.93],
    [-810,-69,.06,3.74,7.42],[-785,-69,-.62,3.04,6.7]
  ];
  function forkZ(x,k) {
    let i=1;
    while(i<fork.length-1 && fork[i][0]<x) i++;
    const a=fork[i-1],b=fork[i];
    return lerp(a[k]??b[k],b[k]??a[k],(x-a[0])/(b[0]-a[0]))-2470;
  }
  function forkWeight(x,exit) {
    return smooth((x+1280)/45)*smooth(((exit?-879:-786)-x)/40);
  }
  function exitPaint(tile,line) {
    if (line.lev!==-1 || !line.pts?.length || tile.i < -11 || tile.i > -7 ||
        tile.j < -21 || tile.j > -19) return;
    const [x,z]=line.pts[0];
    if(line.code==='1077' && x>-1081 && x<-1029 && z<-2474 && z>-2480) {
      const pts=[[x,forkZ(x,2)-.22],[x,forkZ(x,1)+.09]];
      return {...line,pts,paintPts:pts};
    }
    const k=forkRuns.get(key(line.code,x));
    if(!k) return;
    const exit=k===1||k>=5, pts=[];
    for(let i=1;i<line.pts.length;i++) {
      const a=line.pts[i-1],b=line.pts[i],count=Math.max(1,Math.ceil(Math.abs(b[0]-a[0])/3));
      for(let j=i===1?0:1;j<=count;j++) {
        const p=mix(a,b,j/count),u=p[0],weight=forkWeight(u,exit);
        pts.push(weight?[u,lerp(p[1],forkZ(u,k),weight)]:p);
      }
    }
    return {...line,pts,paintPts:pts};
  }

  function key(code,x) { return code+'/'+Math.round(x*100+1e-6); }
  const forkRuns=new Map();
  function forkLine(k,code,...xs) {
    for(const x of xs) forkRuns.set(key(code,x),k);
  }
  forkLine(1,'1109',-1213.38,-1184.97,-1069.8,-1069.79,-1020.47,-893.45);
  forkLine(1,'ULSTUD18',-1215.02,-1040.08,-900.21,-885.41);
  forkLine(2,'1001',-1157.27,-1030.32);
  forkLine(2,'1109',-899.73,-769.2);
  forkLine(2,'ULSTUD18',-797.33);
  forkLine(3,'1001',-1153.36,-1028.31,-896.56,-768.66);
  forkLine(4,'1109',-1160.02,-1031.34,-953.49,-904.58,-876.81,-777.31);
  forkLine(5,'1109',-896.57,-852.43);
  forkLine(5,'ULSTUD9',-984.65);
  forkLine(6,'1001',-899.74,-882.7);
  forkLine(6,'1101',-856.86);

  function island(tile,data) {
    if(tile.i!==-8 || tile.j!==-20 || !tile.bypassStripes?.some(l=>l.points[0][0]===-1030.32))
      return tile;
    const stripes=tile.bypassStripes.filter(l=>l.points[0][0]>-960);
    const posts=tile.bypassPosts.filter(p=>p[0]>-960);
    const bar=(points,width=.16)=>stripes.push({points,width,lev:-1,gold:false});
    for(const k of [2,5]) {
      const points=fork.filter(row=>row[0]>=-1030.32&&row[0]<=-983.2)
        .map(([x])=>[x,forkZ(x,k)]);
      points[0][1]+=k===2?.125:-.125;
      bar(points);
    }
    for(let x=-1022;x<-1010;x+=3.6) {
      const left=forkZ(x,5),right=forkZ(x,2),w=right-left;
      const tip=x-Math.min(2.25,w*.47);
      bar([[x,left+.12],[tip,(forkZ(tip,2)+forkZ(tip,5))/2],[x,right-.12]],Math.min(.36,w*.16));
      if(w>1.6 && x<-1011.5) {
        const z=(left+right)/2,hit=data.sample(x,z,-1);
        if(hit.kind==='road' && hit.lev===-1) posts.push([x,hit.height,z]);
      }
    }
    const symbols=tile.symbols.map(s=>{
      if(s.code!=='1031'||s.lev!==-1||s.x<-980||s.x>-974) return s;
      return {...s,z:(forkZ(s.x,6)+forkZ(s.x,s.x<-977?1:5))/2};
    });
    return {...tile,bypassStripes:stripes,bypassPosts:posts,symbols};
  }

  // The Expo off-ramp climbs while the through lane descends. Enclose
  // their steep join in a tapered island. Seat each face on its own deck.
  function build(mesh,tile,data,solid,detail) {
    if(tile.i!==-8 || tile.j!==-20 || !tile.bypassStripes) return;
    const stations=[-1010.6,-1010.25,-1009,-1007,-1005,-1003,-1001,-999,
      -997,-995,-993,-991,-989,-987,-985,-983,-982.65];
    const rows=stations.map((x,i)=>{
      const a=forkZ(x,5),b=forkZ(x,2),m=(a+b)*.5;
      const width=Math.min((b-a)*.5-.57,[.21,.39,.59][i]??Infinity);
      const l=m-width,r=m+width;
      const u=data.sample(x,l,-1).height,v=data.sample(x,r,-1).height;
      const top=Math.max(u,v)+([.4,.52,.68][i]??.72);
      return [[x,u-.19,l],[x,u+.1,l],[x,u+.32,l+.08],[x,top,l+.13],
        [x,top,r-.13],[x,v+.32,r-.08],[x,v+.1,r],[x,v-.19,r]];
    });
    const toe=[.39,.4,.41],wall=[.64,.65,.64],cap=[.78,.78,.73];
    const colors=[toe,cap,wall,cap,wall,cap,toe];
    for(let i=1;i<rows.length;i++) {
      const a=rows[i-1],b=rows[i];
      for(let j=0;j<colors.length;j++) mesh.quad(a[j],b[j],b[j+1],a[j+1],colors[j]);
      if(detail) for(const k of [0,7]) {
        const p=a[k],q=b[k];
        solid.wall([p[0],p[2]],[q[0],q[2]],Math.min(p[1],q[1]),Math.max(a[3][1],b[3][1]));
      }
    }
    for(const p of [rows[0],rows.at(-1)]) {
      for(let i=0;i<3;i++) mesh.quad(p[i],p[i+1],p[6-i],p[7-i],i===2?cap:toe);
      if(detail) solid.wall([p[0][0],p[0][2]],[p[7][0],p[7][2]],
        Math.min(p[0][1],p[7][1]),p[3][1]);
    }
  }

  function branchRoute(r,exit) {
    // The route offset is measured perpendicular to the road. Cache a
    // projection at each station so normal driving needs no mesh searches.
    const points=[];
    for(let s=0;s<=Math.ceil(r.total/3)*3;s+=3) {
      const p=atRoad(r,s),x=p.x,f=exit?-879:-786;
      let offset=0;
      if(x>=-1280&&x<=f) {
        const target=u=>exit?
          (forkZ(u,1)+(u<-1030.32?forkZ(u,2):lerp(forkZ(u,5),forkZ(u,6),smooth((u+1030.32)/27))))*.5:
          (forkZ(u,2)+forkZ(u,3))*.5;
        for(let j=0;j<3;j++) offset=(target(x+offset*p.rx)-p.z)/p.rz;
      }
      points.push([offset,forkWeight(x,exit)]);
    }
    routes.set(r,s=>{
      const u=Math.min(points.length-1,Math.max(0,s/3)),i=Math.min(points.length-2,Math.floor(u));
      const [centre,weight]=mix(points[i],points[i+1],u-i);
      return [{centre,weight,width:0},0];
    });
  }

  // North Point portal. The edge of the adjacent slip road was surveyed
  // through the outbound lane. Keep the tunnel deck and rebuild its missing
  // outer strip, the slip road taper and the pavement as separate surfaces.
  // Coordinates below use metres along and across the last tunnel tangent.
  function portal(tile,cells,ground) {
    if(tile?.i!==9 || tile.j!==-27 || tile.edges.length!==487 ||
        tile.triangles.length!==1177 || tile.edges[380].a[0]!==1199.35 ||
        tile.edges[50].a[2]!==-3389.85 || tile.lines[8]?.pts?.[0][0]!==1199.48 ||
        tile.apron?.length!==906 || ground?.indices?.length!==3744 || ground.v.length!==4030) return;
    const dx=.717034578463685,dz=-.697037598187792,x0=1206.199920833335,z0=-3361.76071985392;
    const xyz=(s,u,y)=>[x0+s*dx-u*dz,y,z0+s*dz+u*dx];
    function local([x,y,z]) {
      return [(x-x0)*dx+(z-z0)*dz,(z-z0)*dx-(x-x0)*dz,y];
    }
    const inside=({a,b,c,lev})=>{
      if(lev!==0 || Math.max(a[1],b[1],c[1])>=8) return false;
      const [s,u]=local([(a[0]+b[0]+c[0])/3,0,(a[2]+b[2]+c[2])/3]);
      return s>-4 && s<33.55 && u>-12 && u<2.1;
    };
    const old=new Set(tile.triangles.filter(inside));
    if(old.size!==94 || !old.has(tile.triangles[489])) return;
    const edge=i=>tile.edges[i].a.slice(0,3);
    const main=tile.edges.slice(380,404).map(e=>e.a.slice(0,3));
    main.push(...[27,23,19,15,12,9,6,3,0].map(s=>xyz(s,-5.7,2.185+s*.06)));
    const left=[edge(25),edge(26),xyz(3.5,-10.91,3.61),xyz(4.8,-10.27,3.48),
      xyz(6.3,-9.79,3.34),xyz(8.3,-9.52,3.19),xyz(10.2,-9.3,3.09),
      xyz(12.7,-8.9,3.035),xyz(15,-8.34,3.16),xyz(17.5,-7.77,3.31),
      xyz(20,-7.15,3.45),xyz(22.5,-6.57,3.58),xyz(25.5,-6.27,3.75),
      xyz(29.6,-5.98,3.98),xyz(31.7,-5.88,4.08),edge(50)];
    const right=[edge(116),xyz(0,-5.98,3.52),xyz(3,-5.94,3.285),
      xyz(6,-5.88,3.097),xyz(9,-5.79,2.943),...main.slice(23,29).reverse(),edge(404)];
    const {a,b,c}=tile.triangles[489], slip=[...left,...right.slice().reverse(),c,a,b];
    // Fixed triangulations retain every vertex on the adjoining deck.
    const fresh=[];
    function pave(points,faces,lev) {
      for(let i=0;i<faces.length;i+=3) {
        const a=points[faces[i]],b=points[faces[i+1]],c=points[faces[i+2]];
        const den=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);
        fresh.push({a,b,c,den,lev});
      }
    }
    pave(main,[2,1,0,29,7,30,8,7,9,25,13,26,17,16,19,18,17,19,20,19,16,
      24,23,22,0,32,2,6,30,7,10,9,29,20,15,21,15,20,16,24,22,14,2,32,3,
      10,28,11,14,21,15,21,14,22,31,3,32,28,10,29,24,14,25,13,25,14,3,31,4,
      27,11,28,12,26,13,30,4,31,26,12,27,11,27,12,4,30,5,7,29,9,5,30,6],-1);
    pave(slip,[28,29,30,26,27,28,21,22,8,16,17,14,14,15,16,7,8,22,6,7,22,
      30,0,1,26,28,30,22,23,6,14,17,13,5,6,23,30,1,2,25,26,30,23,24,5,18,13,17,
      9,21,8,30,2,25,4,24,3,13,18,12,4,5,24,3,25,2,10,20,9,19,12,18,21,9,20,
      25,3,24,12,19,11,11,20,10,20,11,19],0);
    if(fresh.some(t=>!(t.den>1e-6))) return;
    tile.triangles=tile.triangles.filter(t=>!old.has(t)).concat(fresh);

    const remove=new Set([...tile.edges.slice(25,50),...tile.edges.slice(95,116),
      ...tile.edges.slice(380,404)]);
    const kerbs=[];
    function kerb(points,lev) {
      const p=points.map(([x,y,z],i)=>{
        const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)];
        const u=b[0]-a[0],v=b[2]-a[2],h=Math.hypot(u,v);
        return [x,y,z,v/h,-u/h,.145];
      });
      for(let i=1;i<p.length;i++) kerbs.push({a:p[i-1],b:p[i],lev});
    }
    kerb(left,0);
    kerb(right.slice(0,6).reverse(),0);
    kerb([main[0],...main.slice(28).reverse()],-1);
    tile.edges=tile.edges.filter(e=>!remove.has(e)).concat(kerbs);
    tile.retaining=tile.retaining.filter((q,i)=>i<28 || i>50);
    // Aprons use their own core vertex pool, separate from the local
    // pavement mesh. Remove the caps of the old divider on both levels.
    const caps=new Set([54,57,60,63,66,69,72,78,84,87,300,303,306,309,312,315,
      318,321,324,327,330,333,336,339,342,345,357,360,363,366,396,402,405,408,411,441]);
    tile.apron=tile.apron.filter((_,i)=>!caps.has(i-i%3));
    const lower=[main[0],...main.slice(28).reverse()];
    for(let i=1;i<lower.length;i++) {
      const foot=p=>[p[0],p[1]-.09,p[2]];
      const lip=p=>[p[0],p[1]+.145,p[2]];
      const a=lower[i-1],b=lower[i],u=right[i-1],v=right[i];
      const cap=(p,q)=>[p[0],q[1]+.145,p[2]];
      tile.retaining.push([foot(a),foot(b),cap(b,v),cap(a,u)],
        [cap(a,u),cap(b,v),lip(v),lip(u)]);
    }

    const {v,indices}=ground;
    const cut=new Set([837,843,849,855,858,861,864,867,870,873,876,879,882,1023,
      1074,1092,1095,1098,1101,1104,1107,1113,1116,1119,1122,1125,1128,1131,1134,1242,1248]);
    const rim=[203,180,189,198,199,263,244,243,245,256,292,278,291];
    for(const [x,y,z] of left.slice(2,-1).reverse()) {
      rim.push(v.length/5);
      v.push(x,y+.145,z,0,3.5);
    }
    const faces=[24,25,1,22,23,2,17,18,7,16,17,8,14,11,13,12,13,11,8,9,15,
      6,7,18,3,4,21,0,1,25,23,24,2,11,14,10,16,8,15,5,6,18,1,2,24,21,22,3,
      15,10,14,20,4,19,2,3,22,10,15,9,20,21,4,8,17,7,5,19,4,19,5,18];
    const footway=[];
    for(let i=0;i<faces.length;i+=3) {
      const j=indices.length;
      indices.push(rim[faces[i]],rim[faces[i+1]],rim[faces[i+2]]);
      footway.push(j);
    }
    tile.ground=tile.ground.filter(j=>!cut.has(j)).concat(footway);
    for(const [key,cell] of cells) {
      const i=Math.round(key/4096),x=i*16,z=(key-i*4096)*16;
      const touches=(points,m=0)=>points.some(p=>p[0]>=x-m)&&points.some(p=>p[0]<=x+16+m)&&
        points.some(p=>p[2]>=z-m)&&points.some(p=>p[2]<=z+16+m);
      cell.tri=cell.tri.filter(t=>!old.has(t));
      cell.edge=cell.edge.filter(e=>!remove.has(e));
      if(cell.ground) cell.ground=cell.ground.filter(j=>!cut.has(j));
      if(x>1248||x<1168||z<-3424||z>-3328) continue;
      for(const t of fresh) if(touches([t.a,t.b,t.c])) cell.tri.push(t);
      for(const e of kerbs) if(touches([e.a,e.b],8)) cell.edge.push(e);
      for(const j of footway) {
        const points=indices.slice(j,j+3).map(k=>v.slice(k*5,k*5+3));
        if(touches(points)) (cell.ground??=[]).push(j);
      }
      delete cell.inkTri;
    }

    // Continue the outbound dashes over the true portal seam. Keep the
    // joining lane distinct until it reaches the same height as the tunnel.
    const pair=p=>[p[0],p[2]], at=(s,u)=>pair(xyz(s,u,0));
    const paint=(l,pts)=>({...l,pts,paintPts:pts});
    const lines=tile.lines;
    lines[7]=paint(lines[7],[...lines[7].pts.slice(0,-2),at(-4,-5.34),at(12,-5.33)]);
    lines[8]=paint(lines[8],[...left.map(p=>{
      const [s,u]=local(p);return at(s,u+.24);
    }),...lines[8].pts.slice(38)]);
    lines[22]=paint(lines[22],[at(7.6,-6.35),at(-2.6,-6.53),...lines[22].pts.slice(1)]);
    for(const [inId,outId,s,u] of [[91,92,49,-1.77],[93,94,49,1.84]]) {
      const low=lines[inId],high=lines[outId],p=at(s,u);
      const pts=[...low.pts.slice(0,-1),p];
      lines[inId]=paint(low,pts);
      let offset=low.offset;
      for(let i=1;i<pts.length;i++) offset+=Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]);
      lines[outId]=paint({...high,offset},[p,...high.pts.filter(([x,z])=>local([x,0,z])[0]>51)]);
    }
    lines.push({code:'1101',lev:-1,offset:0,pts:[at(12,-5.37),at(20,-5.36),at(25,-5.4)]});
    stats.portals++;
  }

  // Follow the raised slip lane down to the taper before entering the
  // left lane. The last graph node still connects to the surface road.
  function merge(road) {
    if(!road || road.points.length!==76 || Math.abs(road.total-376.179)>.01) return;
    const points=road.points.slice(0,67).map(p=>[p.x,p.y,p.z]);
    const end=road.points.at(-1);
    for(const [s,u,y] of [[1.4,-8.24,3.57],[4,-7.97,3.31],[7,-7.58,3.12],
      [10,-7.13,2.99],[13,-6.54,3.0],[17,-5.56,3.23],[21,-4.58,3.46],
      [25,-3.92,3.69],[29,-3.42,3.92],[34,-2.74,4.18],[40,-1.53,4.5]]) {
      points.push([1206.199921+.71703458*s+.6970376*u,y,-3361.76072-.6970376*s+.71703458*u]);
    }
    points.push([end.x,end.y,end.z]);
    const path=makeRoad(points);
    road.points=path.points;
    road.segments=path.segments;
    road.total=path.total;
    road.profile=road.profile.filter(p=>p[0]<325);
    const offsets=[-.28,-.08,0,0,0,0,0,0,0,-.21,-.9,-2.04];
    offsets.forEach((offset,i)=>road.profile.push([path.segments[66+i].s,2.1,2.1,0,offset]));
    road.profile.push([path.total,5.7,5.7,0,-3.55]);
    delete road.forwardJoin;
  }

  function plan(data) {
    if (plans.has(data)) return plans.get(data);
    const table = new Map(data.roads.map(r=>[r.id,r]));
    const west=table.get(261715), central=table.get(261657);
    if (!west || !central || Math.abs(west.total-727.94)>.01 ||
        Math.abs(central.total-1333.333)>.01) return null;
    const join=west.total;
    const slip=table.get(280703);
    merge(slip);
    // At the North Point merge the route remains tagged as a surface road
    // for a few metres after its wheels are on the tunnel pavement.
    if(slip && data.routeSample) {
      const sample=data.routeSample;
      data.routeSample=function(x,z,road) {
        if(road===slip && x>1196 && x<1239 && z<-3363 && z>-3397)
          return this.sample(x,z,0,nearestRoad(road,x,z).y);
        return sample.call(this,x,z,road);
      };
    }
    const main=makeRoad(west.points.concat(central.points.slice(1)).map(p=>[p.x,p.y,p.z]));
    const wb=corridor(main,[
      [121,1.35,3.61],[164,1.03,3.57],[196,.64,3.55],[245,.35,3.49],
      [350,.35,3.49],[431,.16,3.36],[564,.16,3.36],[610,.26,3.42],
      [join,.34,3.42],[join+52,.39,3.4],[join+210,.4,3.41],[join+350,.35,3.39],
      [join+403,.18,3.28],[join+461,0,3.16],[join+545,0,3.16],
      [join+625,0,3.54],[join+840,0,3.54],[join+922,.22,3.31],
      [join+1050,.28,3.33],[join+1127,0,3.16],[join+1227,0,3.16],
      [join+1263,.16,3.26],[join+1281,.36,3.52]
    ],50,17);
    const harbour=corridor(table.get(261722),[
      [1080,0,3.52],[1420,0,3.52],[1496,.17,3.46],[1575,2.5,3.63]
    ],45,57);
    const ramp=corridor(table.get(261721),[
      [114,0,3.35],[422,0,3.35],[446,-.13,3.29],[472,-1.41,3.35]
    ],42,25);
    const expo=corridor(table.get(261748),[[104,0,3.58],[238,0,3.58]],30,30);
    const approach=table.get(261751),east=table.get(261716),start=approach.total;
    const joined=makeRoad(approach.points.concat(east.points.slice(1)).map(p=>[p.x,p.y,p.z]));
    const eb=corridor(joined,[
      [278,0,3.32],[367,0,3.32],[411,0,3.15],[start,0,3.15],
      [start+24,0,3.51],[start+1672,0,3.51]
    ],78,32);
    const lines=new Map(), extra=new Map();

    // Match surveyed runs by paint code and first easting (centimetres).
    // This keeps the crossing tunnels, hatched areas and slip roads separate
    // even where their grid cells and nominal underground level coincide.
    function run(path,lane,code,xs) {
      for (const x of xs) lines.set(key(code,x),{path,lane});
    }
    run(wb,-.5,'1001',[-387.07,-515.15,-641.37,-769.59,-899.79,-1025.73,-1155.17,
      -1282.59,-1408.15,-1538.42,-1622.09,-1665.44,-1793.38,-1857.6,-1922.71]);
    run(wb,.5,'1001',[-385.38,-515.79,-642.09,-770.23,-899.92,-1026.59,-1156.02,
      -1283.37,-1412.37,-1537.11,-1610.85,-1664.21,-1793.95,-1852.16,-1921.11]);
    run(wb,-.5,'1105',[-1932.01,-2055.45,-2077.37]);
    run(wb,.5,'1105',[-1930.08,-2066.46]);
    run(wb,1.5,'1109',[-385.36,-514.28,-645.09,-771.16,-898.29,-1028.15,
      -1152.68,-1283.56,-1411.18,-1537.26,-1603.86,-1667.15,-1795.83,
      -1841.75,-1924.44,-2047.66,-2051.77]);
    run(wb,-1.5,'1109',[-2125.61]);
    run(wb,-1.5,'URSTUD18',[-2125.67]);

    run(harbour,-.5,'1001',[511.22,381.88,249.62,190.11,119.015]);
    run(harbour,.5,'1001',[507.78,382.29,252.27,173.53,124.75]);
    run(harbour,-1.5,'1109',[509.78,431,207.4,114.745]);
    run(harbour,-1.5,'URSTUD18',[432.58,206.99,116.55]);
    run(harbour,1.5,'1109',[504,377.97,245.29]);

    run(ramp,0,'1001',[-476.49,-525.54,-670]);
    run(ramp,0,'1105',[-379.22,-404.17]);
    run(ramp,0,'1101',[-703.13]);
    run(ramp,0,'1121',[-725.16]);
    run(ramp,-1,'1109',[-269.66,-403.29,-514.66,-662.2]);
    run(ramp,-1,'URSTUD18',[-261.22,-407.96,-514.66,-651.56]);
    run(ramp,1,'1109',[-458.04,-514.19,-640.36]);

    run(eb,-.5,'1001',[-266.7445,-131.8264,-41.8809,93.0373,246.55,373.36,467.97,
      506.52,635.19,671.16,767.05,816.09,890.4317,921.5733,1014.9983,1091.81]);
    run(eb,.5,'1001',[-386.18,-258.28,-130.57,-3.42,1.77,122.88,255.7,382.63,483.08,
      510.85,636.74,685.44,767.63,822.65,894.07,934.54,1023.03,1047.93,1094.45]);
    run(eb,-1.5,'1109',[-302.08,-281.52,-152.916,-67.18,-24.312,104.292,159.82,
      249.75,360.65,466.56,506.12,629.22,676.12,760.36,814.1,892.92,911.67]);
    run(eb,-1.5,'ULSTUD18',[-301.53,253.99,357.36,458.93,508.15,628.59,672.17,
      754.47,805.94,882.425,910.38]);
    run(eb,1.5,'1109',[-410.18,-268.665,-136.23,-3.795,84.495,249.99,258.56,376.69,
      484.69,499.5,632.725,683.06,713.85,765.16,810.28,837.38,905.44,947,1029.41,1056.88]);

    // The original left edge was clipped out wherever it fell behind the
    // wall. Recreate the missing lengths, including across streamed tiles.
    function gap(path,lane,from,to) {
      const station=p=>typeof p==='number'?p:nearestRoad(path.road,...p).s;
      const a=station(from), b=station(to), n=Math.ceil((b-a)/3);
      let chunk, last=path.xy(a,lane), key;
      for(let i=1;i<=n;i++) {
        const p=path.xy(lerp(a,b,i/n),lane);
        const k=Math.floor((p[0]+last[0])/256)*4096+Math.floor((p[1]+last[1])/256);
        if(k!==key) {
          key=k;
          if(!extra.has(k)) extra.set(k,[]);
          const pts=[last];
          extra.get(k).push({code:'1109',lev:-1,pts,paintPts:pts,offset:0});
          chunk=pts;
        }
        chunk.push(p);
        last=p;
      }
    }
    gap(wb,-1.5,199,[-2125.61,-2853.81]);
    gap(harbour,-1.5,[408.64,-2610.93],[207.4,-2557.35]);
    gap(harbour,1.5,[181.64,-2563.64],1494);
    gap(eb,-1.5,[911.67,-3053.41],[1089.2,-3255.65]);
    gap(eb,1.5,[258.56,-2600.36],[360.74,-2631.5]);

    // Stay in the left through lane after the Wan Chai fork. Rejoin the
    // original middle-lane route only once the double white line ends.
    routes.set(west,s=>[wb.section(s),-1]);
    routes.set(central,s=>[wb.section(join+s),smooth((s-1030)/135)-1]);
    routes.set(harbour.road,s=>[harbour.section(s),0]);
    routes.set(ramp.road,s=>[ramp.section(s),-.5]);
    routes.set(approach,s=>[eb.section(s),0]);
    routes.set(east,s=>[eb.section(start+s),0]);
    for(const id of [261654,261713,263306,261748])
      branchRoute(table.get(id),id===263306 || id===261748);
    const branch=routes.get(expo.road);
    // Follow the painted transition for the full 30 m where the exit
    // changes reference. A hard switch here moved traffic sideways.
    routes.set(expo.road,s=>{
      if(s<=104) return branch(s);
      const target=expo.section(s);
      if(s>=134) return [target,-.5];
      const [source]=branch(s), t=target.weight;
      const weight=lerp(source.weight,1,t);
      const centre=lerp(source.centre*source.weight,target.centre-target.width*.5,t)/weight;
      return [{centre,width:0,weight},0];
    });
    const result={lines,extra,expo};
    plans.set(data,result);
    return result;
  }

  function guide(line, spec) {
    const {path,lane}=spec, {pts}=line, points=[];
    if (nearestRoad(path.road,...pts[0]).distance>12) return line;
    for (let i=1;i<pts.length;i++) {
      const a=pts[i-1],b=pts[i],n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/3);
      for(let j=i===1?0:1;j<=n;j++) {
        const p=j===0?a:j===n?b:mix(a,b,j/n);
        const {s}=nearestRoad(path.road,...p), {weight}=path.section(s);
        points.push(weight?mix(p,path.xy(s,lane),weight):p);
      }
    }
    stats.strokes++;
    return {...line,pts:points,paintPts:points};
  }

  function paint(tile,data) {
    if(tile.i < -18 || tile.i>10 || tile.j < -28 || tile.j > -19) return tile;
    const layer=plan(data);
    if(!layer) return tile;
    tile=island(tile,data);
    const extra=layer.extra.get(tile.key);
    const lines=tile.lines.map(l=>{
      if(l.lev!==-1 || !l.pts?.length) return l;
      const branch=exitPaint(tile,l);
      if(branch) {
        const k=forkRuns.get(key(l.code,l.pts[0][0]));
        if(k===1 || k===5 || k===6)
          return guide(branch,{path:layer.expo,lane:k===1?-1:k===5?1:0});
        return branch;
      }
      const spec=layer.lines.get(key(l.code,l.pts[0][0]));
      return spec?guide(l,spec):l;
    });
    if(extra) { lines.push(...extra); stats.edges+=extra.length; }
    return {...tile,lines};
  }

  function lane(road,s,offset) {
    // Pedder Street eastbound has separate routing paths for the two
    // lanes. Keep 3916 to the right of the double white divider and
    // blend into the original approach paths at both portals.
    if(road.id===3916) {
      const centre=-.51+.32*smooth((s-31)/41)-.15*smooth((s-87)/38);
      return lerp(offset,centre,smooth(Math.min(s,road.total-s)/20));
    }
    const lookup=routes.get(road);
    if (!lookup) return offset;
    const [{centre,width,weight},index]=lookup(s);
    return lerp(offset,centre+width*index,weight);
  }

  globalThis.HKBypass={plan,paint,lane,portal,build,stats};
})();
