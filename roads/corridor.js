/* Hand-surveyed gaps in the Island viaducts. The two travel directions
 * share a deck, so an exposed deck edge is not a reliable median guide.
 * Coordinates below are east, south, deck height in the game's metre grid.
 */
(() => {
  'use strict';

  const tiles = new Map();
  const stats = {spans:0, retired:0};
  const key = (x,z) => Math.floor(x/128)*4096 + Math.floor(z/128);
  const distance = (a,b) => Math.hypot(b[0]-a[0],b[1]-a[1]);
  const lerp = (a,b,t) => a + (b-a)*t;

  // Sample one continuous curve before assigning segments to streamed
  // tiles. Adjacent pieces share both their position and their normal.
  function curve(points) {
    const out=[points[0]];
    for(let i=1;i<points.length;i++) {
      const a=points[i-1],b=points[i],p=points[i-2]||a,q=points[i+1]||b;
      const length=distance(a,b),count=Math.ceil(length/3.6);
      const l=length/(distance(p,a)+length),r=length/(distance(b,q)+length);
      for(let j=1;j<count;j++) {
        const t=j/count, s=1-t;
        out.push(a.map((v,k)=>lerp(v,b[k],t*t*(3-2*t))+
          t*s*(s*l*(b[k]-p[k])-t*r*(q[k]-v))));
      }
      out.push(b);
    }
    return out;
  }

  // Use the game's concrete and steel sections, including the corresponding
  // solid faces, end caps, reflector spacing and lower-detail versions.
  function barrier(points, {kind=2,level=1,base=0,replace=false,paint=0,solidOnly=false}={}) {
    const path=curve(points);
    const rail=path.map(([x,z,y],i)=>{
      const a=path[i-1]||path[i], b=path[i+1]||path[i];
      const len=distance(a,b);
      return [x,y,z,(a[1]-b[1])/len,(b[0]-a[0])/len];
    });
    let s=0;
    for(let i=1;i<rail.length;i++) {
      const a=rail[i-1],b=rail[i],length=distance(path[i-1],path[i]);
      const k=key((a[0]+b[0])*.5,(a[2]+b[2])*.5);
      if(!tiles.has(k)) tiles.set(k,{rails:[],paint:[],bases:[],retire:[],walls:[]});
      const tile=tiles.get(k),start=i===1,end=i===rail.length-1;
      const e={a,b,length,k:kind,lev:level,s,start,end,first:start,last:end,spacing:2.6};
      if(solidOnly) tile.walls.push(e);
      else tile.rails.push(e);
      if(base) tile.bases.push({a,b,base,start,end});
      if(replace) tile.retire.push(e);
      if(paint) {
        for(const side of [-paint,paint]) {
          const pts=[a,b].map(p=>[p[0]+p[3]*side,p[2]+p[4]*side]);
          tile.paint.push({lev:level,code:'1109',offset:s,pts,paintPts:pts});
        }
      }
      s+=length;
    }
  }

  // Shing Sai Road. Carry the parapet all the way down the single-lane
  // approach. The short steel rail belongs at the foot of the retaining
  // wall, several metres below the high side of the ramp.
  barrier([
    [-4930.81,-3022.86,5.61],[-4922.09,-3031.36,6.17],[-4913.18,-3039.73,6.72],
    [-4908.26,-3043.84,7.1],[-4903.18,-3047.68,7.46],[-4897.93,-3051.29,7.81],
    [-4892.53,-3054.66,8.15],[-4886.99,-3057.78,8.48],[-4880.82,-3060.77,8.84],
    [-4874.5,-3063.42,9.19],[-4871.65,-3064.5,9.35],[-4869.14,-3065.36,9.48]
  ],{kind:1,level:0,base:.49});
  barrier([
    [-4865,-3059.93,4.66],[-4873,-3057.18,4.69],[-4881,-3054.19,4.8],
    [-4888.5,-3050.85,4.97],[-4893.5,-3048.23,5.19],[-4898.13,-3045.67,5.48]
  ],{kind:0,level:0});

  // The high edge of the ramp was four metres beyond its white line,
  // over a near-vertical 45 cm strip of terrain. Pull the shoulder back
  // under the rail, leaving the lower kerb and both running lanes fixed.
  const rim=[[-4915.01,-3036.11],[-4914.11,-3037.01],[-4912,-3039.34],
    [-4910,-3041.38],[-4908,-3043.12],[-4903,-3046.88],[-4898,-3050.38],
    [-4892,-3054.16],[-4887,-3056.89],[-4881,-3059.78],[-4875,-3062.34],
    [-4872,-3063.45],[-4869,-3064.53],[-4867,-3064.88],[-4865.89,-3064],
    [-4864.75,-3063.1]];

  function reshape(tile,cells,ground) {
    if(tile.edges.length!==730 || tile.triangles.length!==1986 ||
        tile.edges[103].a[0]!==-4864.75 || tile.edges[134].a[0]!==-4915.01 ||
        ground?.v.length!==5950 || ground.indices.length!==4641) return;
    const old=tile.edges.slice(103,135).reverse().map(e=>e.a.slice());
    const height=(table,x,k)=>{
      let i=1;
      while(i<table.length-1&&x>table[i][0]) ++i;
      const a=table[i-1],b=table[i];
      return lerp(a[k],b[k],(x-a[0])/(b[0]-a[0]));
    };
    function shift([x,y,z]) {
      if(x<=rim[0][0] || x>=rim.at(-1)[0]) return;
      const edge=height(old,x,2),inset=edge-z;
      if(inset<-.001 || inset>3.8 || y<height(old,x,1)-.06) return;
      const dz=(height(rim,x,1)-edge)*(1-inset/3.8);
      return [x,y-.061*dz,z+dz];
    }
    const changed=new Map();
    for(const t of tile.triangles) {
      if(t.lev!==0) continue;
      const a=shift(t.a)||t.a,b=shift(t.b)||t.b,c=shift(t.c)||t.c;
      if(a===t.a&&b===t.b&&c===t.c) continue;
      const den=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);
      if(den<=1e-6) return;
      changed.set(t,{a,b,c,den});
    }
    for(const [t,face] of changed) Object.assign(t,face);
    const edges=tile.edges.slice(100,134);
    for(const p of new Set(edges.flatMap(e=>[e.a,e.b]))) {
      const q=shift(p);
      if(q) { p[1]=q[1]; p[2]=q[2]; }
    }
    for(let i=0;i<edges.length;i++) {
      const a=edges[Math.max(0,i-1)].a,b=edges[i].b;
      const d=Math.hypot(b[0]-a[0],b[2]-a[2]);
      edges[i].a[3]=(b[2]-a[2])/d;
      edges[i].a[4]=(a[0]-b[0])/d;
      if(i) {
        edges[i-1].b[3]=edges[i].a[3];
        edges[i-1].b[4]=edges[i].a[4];
      }
    }
    const {v,indices}=ground,moved=new Set();
    const point=i=>v.slice(5*i,5*i+3);
    for(let i=0;i<v.length/5;i++) {
      const q=shift(point(i));
      if(q) { v[5*i+1]=q[1]; v[5*i+2]=q[2]; moved.add(i); }
    }
    const faces=new Map();
    for(const j of tile.ground) {
      const ids=indices.slice(j,j+3);
      if(ids.some(i=>moved.has(i))) faces.set(j,ids.map(point));
    }
    // Re-index the affected faces, including those crossing 16 m cells.
    for(const [k,cell] of cells) {
      const i=Math.round(k/4096),x=i*16,z=(k-i*4096)*16;
      if(x < -4944 || x > -4864 || z < -3088 || z > -3024) continue;
      const inCell=(points,m=0)=>points.some(p=>p[0]>=x-m)&&points.some(p=>p[0]<=x+16+m)&&
        points.some(p=>p[2]>=z-m)&&points.some(p=>p[2]<=z+16+m);
      cell.tri=cell.tri.filter(t=>!changed.has(t));
      cell.edge=cell.edge.filter(e=>!edges.includes(e));
      if(cell.ground) cell.ground=cell.ground.filter(j=>!faces.has(j));
      for(const t of changed.keys()) if(inCell([t.a,t.b,t.c])) cell.tri.push(t);
      for(const e of edges) if(inCell([e.a,e.b],8)) cell.edge.push(e);
      for(const [j,pts] of faces) if(inCell(pts)) (cell.ground??=[]).push(j);
      delete cell.inkTri;
    }
  }

  // The traffic profile splits this single ramp into two imaginary lanes.
  // Follow the midpoint between the white edge lines through the change
  // of level, then release the offset before the merge on the viaduct.
  const ramp=[[12,-1.2],[34,.31],[54,.24],[72,.38],[83,.5],
    [91,.12],[103,-.26],[115,-.28],[126,-.13],[138.47,.13]];
  function lane(road,s,offset) {
    if(road.id===1042 && !road.lev && s<90) {
      const t=smooth(Math.min(s/17,(90-s)/11));
      return lerp(offset,.63-2.84*smooth((s-58)/25),t);
    }
    // Follow the widened left lane of the Rumsey exit.
    if(road.id===5287 && road.lev===1 && s>66 && s<145) {
      const t=Math.min(1,(s-66)/12,(145-s)/14);
      return lerp(offset,-3.62+.022*(s-78),t*t*(3-2*t));
    }
    // Keep traffic inside the moving left lane past Western Market.
    if (road.id===1061 && road.lev===1 && s>91 && s<251) {
      const t=Math.min(1,(s-91)/51,(251-s)/38);
      const u=Math.min(1,Math.max(0,(s-161)/46));
      return lerp(offset,lerp(-.46,-1.24,u*u*(3-2*u)),t*t*(3-2*t));
    }
    // The Sai Wan Ho survey detours around the old notch in the parapet.
    // Keep to the left through lane after restoring the missing shoulder.
    if(road.id===4624 && road.lev===1 && s>119 && s<186) {
      const blend=Math.min(1,(s-119)/15,(186-s)/12);
      const centre=-1.8-.35*Math.max(0,(s-171)/15);
      return lerp(offset,centre,blend*blend*(3-2*blend));
    }
    if(road.id===4971 && road.lev===0 && s>12) {
      let i=1;
      while(i<ramp.length-1&&s>ramp[i][0]) i++;
      const [a,v]=ramp[i-1],[b,w]=ramp[i];
      return lerp(i===1?offset:v,w,(s-a)/(b-a));
    }
    if(road.id===5209 && road.lev===1 && s<152) {
      const t=Math.max(0,(s-120)/32);
      return lerp(.13,offset,t*t*(3-2*t));
    }
    return offset;
  }

  // Connaught Road Central. Join the centre wall at the east portal
  // to the existing concrete divider by Edinburgh Place. Roads 2193
  // and 4280 carry opposite traffic through this bend.
  barrier([[-2096.8915,-2468.4965,4.054],[-2093,-2466.71,4.052],
    [-2087,-2464.19,4.096],[-2080,-2461.52,4.115],[-2074,-2459.25,4.092],
    [-2068,-2457,4.052],[-2062,-2454.76,4.017],[-2056,-2452.55,3.993],
    [-2050,-2450.38,3.974],[-2044,-2448.28,3.956],[-2038,-2446.27,3.937],
    [-2032,-2444.32,3.924],[-2026,-2442.45,3.918],[-2020,-2440.67,3.91],
    [-2014,-2438.93,3.897],[-2008,-2437.21,3.892],[-2002,-2435.53,3.896],
    [-1997.1,-2433.99,3.91]],{kind:1,level:0,paint:.62});

  // Queen Victoria Street. Protect the footbridge pier and follow
  // the gap between the two one-way carriageways to the next island.
  barrier([[-2414.14,-2748.54,3.751],[-2411.98,-2745.16,3.759],
    [-2410.36,-2742.62,3.752],[-2408.57,-2740.21,3.751],[-2405.66,-2736.15,3.761],
    [-2402.71,-2732.11,3.771],[-2398.5,-2726.52,3.773],[-2393.58,-2720.21,3.76],
    [-2389.28,-2714.69,3.746],[-2383.17,-2706.78,3.726],[-2376.48,-2698.05,3.711],
    [-2369.22,-2688.5,3.711],[-2365.03,-2682.9,3.729],[-2360.74,-2677.11,3.758]],
    {kind:1,level:0,base:.73,paint:.95});

  // Harcourt Road, outside edge of the eastbound flyover.
  barrier([[-1732.23,-2354.58,5.55],[-1728.85,-2352.42,5.62],[-1725.42,-2350.32,5.72],
    [-1722.08,-2348.11,5.89],[-1719.6,-2346.41,6.08],[-1717.11,-2344.73,6.25],
    [-1714.63,-2343.03,6.44],[-1712.29,-2341.14,6.62],[-1709.97,-2339.23,6.83],
    [-1707.62,-2337.37,7.02],[-1704.46,-2334.91,7.41]],{kind:1,level:0,base:.59});

  // Harcourt Road in Admiralty. The holes in the deck only describe
  // three short pieces of the island. Trace one median over the crest
  // and meet the ground-level dividers beyond both ends of the bridge.
  barrier([
    [-1723.63,-2337.85,6.47],[-1720.04,-2335.93,6.71],[-1712.69,-2330.74,7.32],
    [-1703.05,-2323.6,8.69],[-1695.07,-2317.56,10.11],[-1687.9,-2312.12,11.38],
    [-1680.72,-2306.69,12.41],[-1675.06,-2302.56,12.97],[-1670.05,-2298.87,13.34],
    [-1663.47,-2294.34,13.62],[-1658.51,-2290.96,13.68],[-1652.79,-2286.91,13.57],
    [-1647.95,-2283.36,13.34],[-1642.47,-2279.3,12.94],[-1636.88,-2275.09,12.42],
    [-1630.48,-2270.29,11.59],[-1624.92,-2266.04,10.74],[-1619.3,-2261.86,9.79],
    [-1614.4,-2258.4,9],[-1608.7,-2254.33,8.17],[-1602.2,-2249.67,7.46],
    [-1596.51,-2245.59,7.07],[-1588.44,-2239.68,6.75],[-1581.21,-2234.33,6.43],
    [-1573.17,-2228.38,5.85],[-1565.95,-2223,5.46],[-1558.78,-2217.56,5.32],
    [-1553.23,-2213.3,5.23]
  ],{base:.96,replace:true});

  // Rumsey Street Flyover by Western Market. The two modelled lengths
  // of concrete stop either side of this span, but the stripes continue.
  barrier([
    [-3008.36,-3073.94,15.37],[-3013.15,-3075.37,15.41],[-3018.53,-3077.35,15.47],
    [-3026.24,-3080.43,15.53],[-3037.66,-3084.11,15.63],[-3051.06,-3088.16,15.73],
    [-3062.77,-3091.54,15.81],[-3073.55,-3094.39,15.88]
  ],{base:.48});

  // Follow both sides of the widening reserve to the point where
  // the opposing decks physically split. Stay inside the solid lines.
  barrier([
    [-3280.86,-3148.36,14.17],[-3291.78,-3150.4,13.8],[-3307.6,-3153.61,13.17],
    [-3323.49,-3156.34,12.55],[-3339.32,-3158.75,11.9],[-3348.65,-3160.01,11.6]
  ],{base:.51});
  barrier([
    [-3276.66,-3149.76,14.28],[-3281.03,-3150.9,14.15],[-3291.28,-3153.26,13.8],
    [-3307.12,-3156.65,13.17],[-3322.98,-3159.93,12.49],[-3333.81,-3162.06,11.98],
    [-3338.74,-3162.88,11.77],[-3343.58,-3163.05,11.61],[-3346.14,-3162.16,11.57],
    [-3348.66,-3160.29,11.57]
  ],{base:.51});

  // Downhill Shing Sai Road. Follow the high kerb between the off-ramp
  // and the parallel carriageway, ending at the original rounded nose.
  barrier([
    [-4875.78,-3036.34,7.4],[-4879.44,-3034.11,7.25],[-4885.44,-3030.8,6.95],
    [-4888.76,-3029.03,6.75],[-4890.93,-3027.7,6.6],[-4894.33,-3025.22,6.29],
    [-4897.66,-3023.15,5.9],[-4901.11,-3020.56,5.48],[-4904.38,-3018.45,5.19]
  ],{kind:1,level:0,base:.43});

  // Connaught Road West. Tie the two deck openings under the footbridge
  // together. The next wall follows the through lanes, then goes between
  // the inbound and outbound Western Harbour Crossing ramps.
  barrier([
    [-4616.85,-3028.22,11],[-4611.5,-3028.38,10.94],[-4600,-3029.28,10.85],
    [-4587,-3029.52,10.84],[-4575.8,-3029.41,10.9]
  ],{base:1.25});
  barrier([
    [-4537.13,-3035.73,11.48],[-4525,-3038.1,11.78],[-4510,-3041.91,12.23],
    [-4495,-3046.48,12.68],[-4475,-3052.58,13.22],[-4460,-3057.12,13.49],
    [-4440,-3063.26,13.65],[-4420,-3069.38,13.64],[-4400,-3075.85,13.5],
    [-4360,-3088.88,13.09],[-4337,-3097.68,12.86],[-4323,-3104.24,12.63],
    [-4310.58,-3109.5,12.46],[-4295.76,-3115.13,12.29],[-4270,-3125.05,12.04],
    [-4250,-3132.91,11.71],[-4237,-3138.83,11.13],[-4225,-3144.31,10.56],
    [-4209,-3151.69,9.67],[-4201,-3155.46,9.29]
  ],{base:1.05});
  barrier([
    [-3918,-3215.83,14.21],[-3901,-3215.38,13.96],
    [-3878,-3214.43,13.67],[-3846.42,-3212.69,13.45]
  ],{base:1.1});
  barrier([
    [-3629.32,-3191.59,16.89],[-3612,-3190.89,16.96],[-3593.91,-3190.1,16.96]
  ],{base:1});

  // Sai Wan Ho. The original concrete is part of the imported span
  // models. Four missing lengths share a deck with opposing traffic, so
  // there is no edge for the simulator to turn into a divider. Tie these
  // sections to the ends of the models and stay between the two edge lines.
  barrier([
    [5639.22,-2382.99,12.49],[5636.29,-2387.15,12.28],[5633.63,-2391.4,12.11],
    [5625.36,-2403.03,11.78],[5616.77,-2414.22,11.65],[5607.67,-2424.86,11.66],
    [5597.79,-2435.36,11.77],[5588.14,-2445.49,11.92],[5577.95,-2455.57,12.09],
    [5567.75,-2465.23,12.26],[5557.05,-2474.26,12.42],[5545.47,-2483.24,12.61],
    [5534.41,-2490.91,12.77]
  ],{base:.61});
  barrier([
    [5323.51,-2515.38,15.51],[5313.45,-2511.57,15.56],[5300.28,-2505.39,15.52],
    [5287.66,-2499.19,15.44],[5274.88,-2492.07,15.32],[5263.26,-2484.27,15.21],
    [5251.59,-2475.47,15.11],[5240.66,-2466.67,15.02],[5233.1,-2460.12,14.96]
  ],{base:.72});
  barrier([[5189.93,-2404.79,14.52],[5187.27,-2400.11,14.5]],{base:.69});
  barrier([
    [5146.13,-2255.09,13.55],[5142.1,-2243.69,13.5],[5137.36,-2231.05,13.48],
    [5131.41,-2218.39,13.45],[5124.9,-2207.37,13.37],[5116.91,-2196.17,13.29],
    [5108.06,-2185.9,13.15],[5098.35,-2176.33,12.95],[5088.08,-2166.91,12.81],
    [5077.94,-2158.57,12.73],[5066.63,-2150.31,12.71],[5055.8,-2143.3,12.7],
    [5043.5,-2136.62,12.65],[5031.54,-2130.9,12.59],[5018.42,-2126.23,12.52],
    [5005.75,-2122.68,12.45],[4992.6,-2120,12.38],[4979.05,-2118.22,12.31],
    [4965.59,-2117.41,12.25],[4951.75,-2117.73,12.18],[4938.26,-2118.51,12.12],
    [4929.32,-2119.55,12.07],[4920.86,-2121.12,12.03]
  ],{base:.77});

  // The adjoining original spans draw their own barrier. Give the
  // concrete a collision face on each side, matching the existing curve.
  barrier([
    [5534.48,-2490.83,12.78],[5522.68,-2497.81,12.99],[5510.6,-2504.05,13.17],
    [5498.27,-2509.62,13.32],[5485.04,-2514.72,13.49],[5472.19,-2518.85,13.66],
    [5458.6,-2522.31,13.83],[5445.08,-2525.08,14],[5431.54,-2526.98,14.15],
    [5418.51,-2528.2,14.3],[5404.88,-2528.62,14.44],[5390.92,-2528.29,14.6],
    [5377.13,-2527.22,14.81],[5363.38,-2525.38,15.03],[5349.98,-2522.75,15.21],
    [5336.63,-2519.39,15.37],[5323.37,-2515.33,15.51]
  ],{solidOnly:true});
  barrier([
    [5233.21,-2460.22,14.96],[5223.37,-2450.22,14.84],[5214.01,-2439.57,14.69],
    [5205.16,-2428.27,14.6],[5197.21,-2416.75,14.57],[5189.83,-2404.61,14.52]
  ],{solidOnly:true});
  barrier([
    [5187.36,-2400.27,14.5],[5180.99,-2387.83,14.43],[5175.25,-2374.61,14.36],
    [5170.51,-2361.98,14.29],[5166.24,-2348.17,14.18],[5162.85,-2334.6,14.05],
    [5160.14,-2321.33,13.94],[5157.56,-2307.48,13.86],[5155.06,-2294.21,13.78],
    [5152.39,-2280.98,13.7],[5149.37,-2267.31,13.62],[5146.06,-2254.87,13.55]
  ],{solidOnly:true});
  barrier([
    [4835.04,-2163.21,12.33],[4824.95,-2172.21,12.42],[4816.19,-2180.85,12.48],
    [4806.94,-2190.68,12.55],[4798.02,-2200.82,12.61],[4789.24,-2211.09,12.66],
    [4780.24,-2221.82,12.66],[4753.61,-2252.51,13.01],[4744.06,-2262.18,13.21],
    [4731.17,-2273.77,13.32],[4719.54,-2283.61,13.41],[4707.75,-2292.3,13.52],
    [4695.58,-2300.41,13.62],[4683.5,-2307.64,13.7],[4671.2,-2314.66,13.78],
    [4658.74,-2321.09,13.85],[4645.97,-2327.44,13.93],[4633.22,-2333.66,14],
    [4620.6,-2339.72,14.07],[4607.96,-2345.73,14.15],[4595.42,-2351.95,14.24],
    [4582.96,-2358.36,14.31],[4571.01,-2364.81,14.37],[4559.11,-2371.5,14.44]
  ],{solidOnly:true});

  // Quarry Bay. The pairs of short barriers are either side of the same
  // narrow reserve. Join each row to its own end faces across the gaps.
  barrier([
    [3206.07,-3474.6,6.41],[3196.04,-3481.91,6.98],[3176.29,-3496.66,8.02],
    [3157.46,-3511.17,8.93],[3139.7,-3525.26,9.8],[3120.63,-3540.37,10.78],
    [3102.66,-3554.42,11.73]
  ],{base:.89,paint:1.08});
  barrier([[3092.42,-3561.71,12.28],[3089.01,-3564.38,12.48]]);
  barrier([[3048.27,-3595.21,14.72],[3031.41,-3606.31,15.4],
    [3017.92,-3614.45,15.78],[3002.51,-3622.86,16.01]]);
  barrier([[3048.33,-3596.62,14.78],[3032.05,-3607.34,15.44],
    [3018.55,-3615.54,15.82],[3003.53,-3623.76,16.04]]);
  barrier([[2995.25,-3626.64,16.11],[2979.22,-3634.38,16.23],
    [2963.51,-3641.2,16.21],[2947.91,-3647.3,16.03],[2932.4,-3652.69,15.79]]);
  barrier([[2996.08,-3627.66,16.14],[2979.76,-3635.54,16.27],
    [2963.99,-3642.38,16.24],[2948.34,-3648.51,16.07],[2933.68,-3653.59,15.83]]);
  barrier([[2920.02,-3656.74,15.59],[2904.16,-3661.48,15.34],[2886.92,-3666.27,15.06]]);
  barrier([[2921.64,-3657.54,15.62],[2904.53,-3662.7,15.34],[2885.2,-3668.03,15.03]]);
  barrier([[2853.37,-3675.58,14.72],[2840.31,-3679.19,14.6],[2827.86,-3682.78,14.47]]);
  barrier([[2855.61,-3676.21,14.73],[2840.65,-3680.36,14.6],[2828.25,-3683.96,14.47]]);

  // Connect the narrow island at the split to the continuous barrier.
  barrier([
    [2547.26,-3772.54,18.12],[2539.26,-3774.9,18.22],[2534.12,-3776.21,18.24],
    [2528.93,-3777.43,18.25],[2523.33,-3779.23,18.26],[2515.34,-3781.72,18.25]
  ],{base:.57,replace:true});

  // North Point. The surveyed reserve is a string of tiny disconnected
  // holes, each of which otherwise gets two parapets and two end walls.
  barrier([
    [2351.61,-3782.8,16.79],[2331.93,-3779.15,16.66],[2314.37,-3775.19,16.46],
    [2300.78,-3771.72,16.28],[2273.27,-3765.87,15.97],[2244,-3759.34,15.73],
    [2214.7,-3752.9,15.49],[2193.22,-3748.14,15.32],[2168.82,-3742.66,15.14],
    [2140.53,-3736.31,14.95],[2113.21,-3730.16,14.8],[2089.76,-3725.06,14.68],
    [2066.28,-3720.05,14.56],[2046.17,-3716.3,14.45],[2026.35,-3713.59,14.31],
    [2007.74,-3711.97,14.18],[1988.74,-3711.25,14.04],[1974.28,-3711.11,13.97],
    [1963.27,-3711.12,13.91],[1958.28,-3711.2,13.89]
  ],{base:.83,replace:true});

  // North Point interchange. Join the two short deck openings under
  // the sign gantry, and close the gap at the next span boundary.
  barrier([
    [1721.48,-3673.91,12.74],[1725.5,-3674.8,12.71],
    [1729.5,-3675.68,12.69],[1733.62,-3676.42,12.66]
  ],{base:.6,replace:true});
  barrier([
    [1439.86,-3567.59,14.71],[1431.91,-3561.47,14.68],
    [1423.61,-3555.09,14.63],[1419.25,-3551.73,14.6]
  ],{base:.53});

  // At the eastbound bypass merge the upper edge follows each individual
  // chevron, leaving holes through the separator. The approach from the
  // tunnel is 80 cm lower and climbs to meet the main carriageway. Use
  // the two surveyed rims for a tapered concrete island between them.
  const merge=[
    [[1303.77,-3468.19,11.30],[1306.01,-3466.98,10.43]],
    [[1306.31,-3471.14,11.40],[1308.51,-3469.02,10.62]],
    [[1310.58,-3475.21,11.59],[1312.94,-3473.32,10.93]],
    [[1316.62,-3480.48,11.84],[1318.56,-3478.78,11.31]],
    [[1322.64,-3485.74,12.08],[1324.35,-3484.4,11.69]],
    [[1328.74,-3491.06,12.34],[1330.16,-3490.03,12.08]],
    [[1334.91,-3496.39,12.61],[1336.08,-3495.78,12.45]],
    [[1339.42,-3500.26,12.82],[1340.39,-3499.78,12.72]],
    [[1344.95,-3505.01,13.1],[1345.88,-3504.83,13.07]],
    [[1349.84,-3509.19,13.36],[1350.35,-3508.91,13.34]]
  ];
  barrier([
    [1306.99,-3470.81,11.4],[1311.07,-3474.8,11.59],[1317.01,-3480.06,11.84],
    [1323.04,-3485.34,12.08],[1329.12,-3490.68,12.34],[1335.23,-3496.06,12.61],
    [1339.71,-3499.99,12.82],[1345.23,-3504.83,13.1],[1350.12,-3509.03,13.36]
  ]);

  function mergeEdge(e) {
    const x=(e.a[0]+e.b[0])*.5-1306.31,z=(e.a[2]+e.b[2])*.5+3471.14;
    const s=.754*x-.657*z,u=.657*x+.754*z;
    return s>-3.95 && s<58 && u>-.43 && u<3.55-.039*s &&
      (e.lev===1 || e.lev===0) && Math.abs(e.a[1]-11.39-s*.033)<1.1;
  }

  function mergeBase(mesh,solid) {
    const row=([a,b])=>[a,b].map(([x,z,y],i)=>{
      // Lap the lip over the pavement by 12 cm to cover the saw cuts.
      const side=i ? .12 : -.12;
      x+=.657*side;
      z+=.754*side;
      return [[x,y-.81,z],[x,a[2]+.15,z]];
    });
    const top=[.48,.49,.48],side=[.55,.55,.53];
    for(let i=1;i<merge.length;i++) {
      const [[a,b],[c,d]]=row(merge[i-1]),[[e,f],[g,h]]=row(merge[i]);
      mesh.quad(b,f,h,d,top);
      mesh.quad(a,e,f,b,side);
      mesh.quad(c,d,h,g,side);
      if(i===1) mesh.quad(a,b,d,c,side);
      if(i===merge.length-1) mesh.quad(e,g,h,f,side);
      solid.wall([c[0],c[2]],[g[0],g[2]],Math.min(c[1],g[1]),Math.max(d[1],h[1])+.5);
    }
  }

  // Causeway Bay. Use the unpainted strip alongside the long diagonal
  // hatching, leaving its full width and the adjoining slip lane intact.
  barrier([
    [985.71,-3043.1,13.94],[981.28,-3035.42,13.77],[975.4,-3021.88,13.44],
    [970.26,-3008.82,13.29],[965.2,-2992.59,13.13],[961.7,-2975.74,13.02],
    [959.49,-2959.96,13.06],[957.92,-2941.47,13.18],[957.1,-2921.48,13.11],
    [956.42,-2900.07,13.95],[955.82,-2886.09,14.47],[954.28,-2865.86,14.92],
    [952.49,-2851.86,15.17],[948.82,-2832.2,15.55],[944.54,-2815.94,15.9],
    [937.42,-2797,16.29],[928.69,-2779.83,16.51],[918.54,-2764.05,16.55],
    [906.43,-2749.08,16.47],[892.81,-2735.54,16.14],[878.86,-2724.3,15.63],
    [862.91,-2713.9,14.91],[845.79,-2704.75,13.96],[828.27,-2696.97,12.81],
    [810.02,-2690.08,11.57],[791.38,-2684.09,10.32],[772.07,-2678.9,9.03],
    [752.96,-2673.53,7.77],[733.48,-2668.11,6.59],[727.88,-2666.71,6.26]
  ],{base:.49});

  // Suppress only the short island edges beneath the replacement kerb.
  function covered(e,segments) {
    const x=(e.a[0]+e.b[0])/2, z=(e.a[2]+e.b[2])/2;
    for(const {a,b,length} of segments) {
      const dx=b[0]-a[0],dz=b[2]-a[2];
      const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[2])*dz)/(length*length)));
      if(Math.hypot(x-a[0]-t*dx,z-a[2]-t*dz)<1.05) return true;
    }
    return false;
  }

  // These isolated holes fall outside the reserve. Retire their end
  // walls and fill the asphalt on both the mesh and the tyre grid.
  function patchDeck(tile,cells,c,count,contains) {
    const hole=tile.edges.filter(e=>e.lev===1 && contains(e.a[0],e.a[2]));
    if(hole.length!==count) return;
    const fill=hole.map(e=>{
      let a=e.a.slice(0,3),b=e.b.slice(0,3);
      const den=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);
      if(den<0) [a,b]=[b,a];
      return {a,b,c,den:Math.abs(den),lev:1,cover:e.cover};
    });
    tile.triangles.push(...fill);
    tile.edges=tile.edges.filter(e=>!hole.includes(e));
    for(const [k,cell] of cells) {
      cell.edge=cell.edge.filter(e=>!hole.includes(e));
      if(k===Math.floor(c[0]/16)*4096+Math.floor(c[2]/16)) {
        cell.tri.push(...fill);
        delete cell.inkTri;
      }
    }
  }

  const parapets = new WeakMap();
  const concreteProfile=[[0,-.055],[0,.145],[.061,.14],[.219,.397],[.262,.89],[.49,.89],[.49,-.76]];

  // 262781 rises beside 261642. The automatic bridge wall started in
  // the chevrons as soon as the decks were 35 cm apart in height. Keep
  // the retaining face under the kerb, and raise its top only alongside
  // the physical island. Stop at the original full-height cross section.
  function westboundSplit(tile) {
    const start=tile.edges.findIndex(e=>e.lev===1 && e.a[0]===-2304.46 && e.a[2]===-2965.23);
    if(start<0) return;
    const old=tile.edges.slice(start,start+8),last=old.at(-1);
    if(last.b[0]!==-2333.36 || last.b[2]!==-2976.01 || last.a[0]!==-2328.97) return;
    const nose=last.a.map((v,k)=>lerp(v,last.b[k],.45));
    const path=[...old.map(e=>e.a),nose,last.b];
    const rows=path.map(([x,y,z,nx,nz],i)=>concreteProfile.map(([u,h],j)=>{
      if(i<path.length-1) {
        if(j>=5) u=.34;
        if(j>1 && j<6) h=.145;
        // Run down flush to the deck and the lower footway at the join.
        if(i===0 && j>0 && j<6) h=-.15*u/.34;
      }
      return [x+nx*u,y+h,z+nz*u];
    }));
    // Only the last section carries a barrier. Leave the kerb locations
    // in the road cells for surface and paint queries.
    old.forEach((e,i)=>{ tile.edges[start+i]={...e,medianInternal:true}; });
    stats.retired+=old.length;
    parapets.set(tile,rows);
  }

  // Western Harbour Crossing. The flat coping ends in a short hook.
  // Blend its profile into the sloped parapet past the surveyed jogs.
  function harbourParapet(tile) {
    const hook=tile.portCopings?.find(([[,a],[,b]])=>
      a[0]===-4255.242676 && a[2]===-3147.939697 && b[0]===-4255.07 && b[2]===-3147.9);
    const start=tile.edges.findIndex(e=>e.lev===1 && e.a[0]===-4255.07 && e.a[2]===-3147.9);
    if(!hook || start<0) return;
    const old=tile.edges.slice(start,start+13),end=old.at(-1).b;
    if(old.length!==13 || old.some(e=>e.lev!==1 || e.cover!=='I323341660607063A0') ||
        end[0]!==-4234.46 || end[2]!==-3159.01) return;

    const [[back,front]]=hook;
    const path=curve([
      [front[0],front[2],old[0].a[1]],[-4252.3,-3149.61,11.584],
      [-4247.3,-3152.43,11.554],[-4242.4,-3154.93,11.489],
      [-4237.3,-3157.56,11.343],[end[0],end[2],end[1]]
    ]);
    // Each row runs from the road-side foot, over the top, to the back.
    const coping=[front[1]-1.44,front[1]-.81,front[1]-.81,front[1]-.73,
      front[1],back[1],back[1]-1.93];
    const rows=path.map(([x,z,y],i)=>{
      const a=path[Math.max(0,i-1)],b=path[Math.min(i+1,path.length-1)];
      const len=distance(a,b);
      const [nx,nz]=i===path.length-1 ? [end[3],end[4]] : [(b[1]-a[1])/len,(a[0]-b[0])/len];
      const t=Math.min(1,distance(path[0],path[i])/6),blend=t*t*(3-2*t);
      return concreteProfile.map(([u,h],j)=>{
        const dx=j<5 ? 0 : back[0]-front[0],dz=j<5 ? 0 : back[2]-front[2];
        return [x+lerp(dx,u*nx,blend),lerp(coping[j],y+h,blend),z+lerp(dz,u*nz,blend)];
      });
    });
    tile.portCopings=tile.portCopings.filter(run=>run!==hook);
    for(const e of old) e.medianInternal=true;
    stats.retired+=old.length;
    parapets.set(tile,rows);
  }

  function drawParapet(mesh,solid,rows) {
    const colors=[[.582,.573,.542],[.675,.669,.643],[.558,.549,.526],
      [.646,.635,.601],[.731,.726,.69],[.547,.54,.508]];
    for(let i=1;i<rows.length;i++) {
      const a=rows[i-1],b=rows[i];
      for(let j=0;j<colors.length;j++) mesh.quad(a[j],b[j],b[j+1],a[j+1],colors[j]);
      if(a[4][1]<=a[1][1] && b[4][1]<=b[1][1]) continue;
      const face=p=>[p[0][0],p[0][2]];
      solid.wall(face(a),face(b),Math.min(a[0][1],b[0][1]),Math.max(a[4][1],b[4][1]));
    }
  }

  // The Route 4 flyover (5230) and Connaught Road West (5302) pass
  // above the same surface junction. The imported decks copied its
  // outlines, leaving a blind third lane and a triangular side platform.
  // Rejoin the existing cross sections. Each row runs north to south,
  // in mesh coordinates [X, height, Z], retaining the bank on the curve.
  function connaughtDecks(tile,cells) {
    const main=[
      [[-4166.42,11.882,-3191.33],[-4163.92,12.218,-3185.74]],
      [[-4163.043,12.090,-3192.834],[-4160.566,12.419,-3187.227]],
      [[-4159.422,12.295,-3194.592],[-4156.921,12.622,-3188.821]],
      [[-4155.862,12.494,-3196.501],[-4153.251,12.824,-3190.353]],
      [[-4152.330,12.681,-3198.495],[-4149.531,13.029,-3191.764]],
      [[-4148.788,12.858,-3200.400],[-4145.735,13.228,-3193.049]],
      [[-4145.171,13.047,-3202.128],[-4141.908,13.429,-3194.258]],
      [[-4141.437,13.233,-3203.750],[-4138.148,13.625,-3195.469]],
      [[-4137.630,13.419,-3205.262],[-4134.446,13.804,-3196.737]],
      [[-4133.777,13.599,-3206.655],[-4130.748,13.977,-3198.011]],
      [[-4129.978,13.769,-3207.996],[-4126.985,14.153,-3199.286]],
      [[-4126.198,13.938,-3209.305],[-4123.186,14.332,-3200.538]],
      [[-4122.409,14.117,-3210.585],[-4119.389,14.500,-3201.800]],
      [[-4118.601,14.307,-3211.810],[-4115.600,14.678,-3203.082]],
      [[-4114.765,14.505,-3212.959],[-4111.812,14.834,-3204.402]],
      [[-4110.931,14.700,-3214.107],[-4108.028,14.989,-3205.751]],
      [[-4107.017,14.887,-3215.300],[-4104.331,15.144,-3207.018]],
      [[-4103.66,15.042,-3216.39],[-4099.83,15.302,-3208.38]]
    ];
    // Just the inside shoulder of 5302, tied to its untouched lane mesh.
    const neighbour=[
      [[-4176.459,9.512,-3201.142],[-4177.43,9.49,-3197]],
      [[-4172.351,9.753,-3202.244],[-4172.32,9.745,-3199.31]],
      [[-4167.158,10.103,-3202.985],[-4168.44,10.002,-3201.00]],
      [[-4164.261,10.351,-3207.053],[-4164.23,10.309,-3202.89]],
      [[-4159.572,10.704,-3208.773],[-4159.8,10.649,-3205.02]],
      [[-4155.376,11.03,-3210.284],[-4155.54,10.987,-3207.09]],
      [[-4151.555,11.345,-3212.586],[-4151.3,11.337,-3209.10]],
      [[-4146.449,11.777,-3214.984],[-4147.18,11.694,-3211.03]],
      [[-4139.75,12.363,-3217.781],[-4142.5,12.114,-3213.09]],
      [[-4135.614,12.719,-3218.322],[-4138.08,12.511,-3214.99]],
      [[-4132.972,12.91,-3221.549],[-4133.98,12.87,-3216.71]],
      [[-4129.298,13.16,-3223.638],[-4129.82,13.196,-3218.39]],
      [[-4124.252,13.51,-3222.986],[-4125.24,13.499,-3220.19]],
      [[-4121.391,13.687,-3222.938],[-4121.18,13.725,-3221.81]]
    ];
    // Select only the interior survey vertices. Stop at both east
    // abutments and at the oblique interior seam of the northern road.
    const inside=([east,,south])=>{
      const x=east+4140,z=south+3200;
      return x>-34 && x<41 && z>-22.1 && z<(x< -22.5?5:16) &&
        z+.44*x> -14.6 && z+.44*x<16 && (x<35 || z>-10) &&
        east!==neighbour.at(-1)[1][0] && east!==main.at(-1)[1][0];
    };
    const hit=e=>e.lev===1 && (inside(e.a)||inside(e.b)||(e.c && inside(e.c)));
    const north=tile.j===-26;
    // Match the local faces and edges before changing the decoded survey.
    const retired=tile.edges.filter(hit).length;
    if(tile.i===-33 && (tile.triangles.filter(hit).length!==(north?200:66) ||
        retired!==(north?81:31))) return;

    const faces=[],edges=[],joins=[];
    function face(a,b,c) {
      const den=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);
      // MeshBuilder.tri needs XYZ only. Rim normals belong to edges.
      faces.push({a:a.slice(0,3),b:b.slice(0,3),c:c.slice(0,3),den,lev:1});
    }
    // A single rim drives the visible parapet, collision faces and paint.
    function rim(rows,side) {
      const sign=side?1:-1;
      for(let i=0;i<rows.length;i++) {
        const a=rows[Math.max(0,i-1)][side],b=rows[Math.min(i+1,rows.length-1)][side];
        const len=Math.hypot(b[0]-a[0],b[2]-a[2]);
        const p=rows[i][side];
        p.push(sign*(a[2]-b[2])/len,sign*(b[0]-a[0])/len,.145);
        if(!i || i===rows.length-1) joins.push(p);
        if(i) {
          const prev=rows[i-1][side];
          edges.push({a:side?p:prev,b:side?prev:p,lev:1});
        }
      }
    }
    rim(main,0);
    rim(main,1);
    rim(neighbour,1);
    for(const rows of [main,neighbour]) for(let i=1;i<rows.length;i++) {
      const [a,b]=rows[i-1],[c,d]=rows[i];
      if(rows===main && i===rows.length-1) {
        // The next section already has this vertex midway across the deck.
        const mid=[-4103.775,15.113,-3211.633];
        face(a,c,mid);
        face(a,mid,b);
        face(mid,d,b);
      } else {
        face(a,c,d);
        face(a,d,b);
      }
    }

    // Geometry streams once per tile. Tyres and paint query separate
    // 16 m cells, including copies across the Z = -3200 boundary.
    function attach(list) {
      for(const e of list) if(e.lev===1) {
        for(const p of joins) {
          if(e.a[0]===p[0] && e.a[2]===p[2]) e.a=p;
          if(e.b[0]===p[0] && e.b[2]===p[2]) e.b=p;
        }
      }
      return list;
    }
    if(tile.i===-32) {
      attach(tile.edges);
      for(const c of cells.values()) attach(c.edge);
      return;
    }
    const belongs=e=>(e.c?(e.a[2]+e.b[2]+e.c[2])/3:(e.a[2]+e.b[2])/2)<-3200;
    const keep=e=>!hit(e);
    stats.retired+=retired;
    tile.edges=attach(tile.edges.filter(keep)).concat(edges.filter(e=>belongs(e)===north));
    tile.triangles=tile.triangles.filter(keep).concat(faces.filter(e=>belongs(e)===north));
    for(const cell of cells.values()) {
      cell.tri=cell.tri.filter(keep);
      cell.edge=attach(cell.edge.filter(keep));
      delete cell.inkTri;
    }
    function index(e,field,margin) {
      const pts=e.c?[e.a,e.b,e.c]:[e.a,e.b],x=pts.map(p=>p[0]),z=pts.map(p=>p[2]);
      for(let i=Math.floor((Math.min(...x)-margin)/16);i<=Math.floor((Math.max(...x)+margin)/16);i++)
        for(let j=Math.floor((Math.min(...z)-margin)/16);j<=Math.floor((Math.max(...z)+margin)/16);j++)
          cells.get(i*4096+j)?.[field].push(e);
    }
    for(const e of edges) index(e,'edge',8);
    for(const f of faces) index(f,'tri',0);

    // Continue the original solid white lines across the tile seam.
    const inset=(side,i)=>{
      const [x,,z,nx,nz]=main[i][side];
      const gap=side
        ? lerp(.25,.78,Math.min(1,Math.max(0,(i-3)/5)))-.07*Math.max(0,i-13)
        : lerp(.25,.42,Math.min(1,i/5));
      return [x-nx*gap,z-nz*gap];
    };
    const left=main.map((_,i)=>inset(0,i)),right=main.map((_,i)=>inset(1,i));
    for(const l of tile.lines) {
      if(l.lev!==1 || l.code!=='1109') continue;
      const [x,z]=l.pts[0];
      if(x===-4202.46 && z===-3174.8) {
        l.pts=l.pts.slice(0,7).concat(left.slice(0,12));
        l.next=left[12];
      }
      if(x===-4126.66 && z===-3208.59) {
        l.pts=left.slice(11).concat([l.pts.at(-1)]);
        l.before=left[10];
      }
      if(x===-4153.18 && z===-3190.71) {
        l.pts=[[-4171.33,-3182.73],...right.slice(0,11)];
        l.next=right[11];
      }
      if(x===-4126.97 && z===-3200.24) {
        l.pts=right.slice(10).concat([l.pts.at(-1)]);
        l.before=right[9];
      }
      if(x===-4104.3 && z===-3228.7) {
        l.pts=[...l.pts.slice(0,-1),[-4172.32,-3199.69],[-4175.24,-3198.34]];
        l.next=[-4177.66,-3197.14];
      }
      if(x===-4175.24 && z===-3197.69) {
        l.pts=[[-4175.24,-3198.34],[-4177.66,-3197.14]];
        l.before=[-4172.32,-3199.69];
      }
    }
  }

  barrier([[-3494.8,-3179.8,4.17],[-3493,-3179.79,4.19],[-3488.92,-3179.43,4.23],
    [-3484.83,-3179.07,4.36],[-3479.87,-3178.69,4.56]],{kind:0,level:0});

  // At the foot of 4292 the road survey contains an isolated pavement
  // triangle on the approach and a second, stepped island across the
  // right lane. Reuse the first one's triangulation at road height, then
  // join the ground and ramp rims around the step. Keep the narrow kerb
  // separating the ramp from Connaught Road West (813).
  function connaughtApproach(tile,cells,ground,lamps) {
    const {v,indices}=ground;
    const point=i=>[v[5*i],v[5*i+1]-.145,v[5*i+2]];
    const inIsland=([x,y,z])=>x>=-3540.2 && x<=-3518.6 && z>=-3183.6 && z<=-3180.6 && y<4;
    // The opposite footway also has a rectangular projection through
    // the yellow lines. Join its two corners along the original verge.
    const inCorner=([x,y,z])=>x>=-3544.11 && x<=-3538.3 && z>=-3193.47 && z<=-3189.07 && y<4;
    const paving=new Set(),faces=[];
    function road(a,b,c,lev=1) {
      const den=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);
      faces.push({a,b,c,den,lev});
    }
    for(const i of tile.ground) {
      const a=point(indices[i]),b=point(indices[i+1]),c=point(indices[i+2]);
      if(![a,b,c].every(inIsland) && ![a,b,c].every(inCorner)) continue;
      paving.add(i);
      road(a,b,c,0);
    }
    // The clipped pavement around the step uses the shared apron
    // vertex table. Check its join and the local survey before editing.
    if(paving.size!==26 || point(indices[750])[0]!==-3496.61 ||
        point(indices[753])[0]!==-3493 || tile.apron?.[0]!==427 ||
        tile.apron[12]!==17335 || tile.apron[54]!==448) return;
    paving.add(750);
    paving.add(753);
    const apron=[];
    for(let i=0;i<tile.apron.length;i+=3) {
      const tri=tile.apron.slice(i,i+3);
      if(!tri.some(k=>k>=427 && k<=437 || k===441 || k===442 || k===447 ||
          k>=17335 && k<=17343)) apron.push(...tri);
    }
    const seam=[-3495.642768,4.052567,-3183.977135],bend=[-3496.44,4.043,-3182];
    const step=[-3493,4.081,-3182.62],end=[-3493,4.115,-3179.99];
    const toe=[-3496.61,4.032,-3179.84],start=[-3497.61,4.025,-3180.14];
    const corner=[-3492,4.099,-3183.67],back=[-3492,4.107,-3182.54];
    road(seam,corner,step);
    road(step,corner,back);
    road(seam,step,bend);
    road(bend,step,end);
    road(bend,end,toe);
    road(bend,toe,start);
    const west=[-3544.11,3.647,-3191.67,-.29,-.96,.145];
    const mid=[-3540.81,3.655,-3192.63,-.36,-.94,.145];
    const east=[-3539.32,3.663,-3193.39,-.42,-.91,.145];
    const verge=[{a:west,b:mid,lev:0},{a:mid,b:east,lev:0}];
    const keep=e=>{
      const [x,y,z]=e.a;
      // The buried round end of the deck and the edge of the road
      // underneath it are internal seams, not kerbs in the traffic lanes.
      if(y<5 && x>=-3511 && x<=-3481.9 && z>=-3191.1 && z<=-3184.1 &&
          (e.lev===1 || e.lev===0)) return false;
      if(e.lev===0) return !inIsland(e.a) && !(inCorner(e.a) && inCorner(e.b) && x!==east[0]) &&
        !(x>=-3497.61 && x<=-3495.19 && z>=-3185.1 && z<=-3180.14);
      return e.lev!==1 || x<-3493 || x>-3492 || z<-3183.67 || z>-3179.99;
    };
    tile.ground=tile.ground.filter(i=>!paving.has(i));
    tile.apron=apron;
    // The vertical faces of that apron are stored separately from its top.
    tile.retaining=tile.retaining.filter(([[x,y,z]])=>
      !(y<5 && x>=-3494 && x<=-3492 && z>=-3184 && z<=-3179.99));
    tile.edges=tile.edges.filter(keep).concat(verge);
    tile.triangles.push(...faces);
    (tile.medianSides??=[]).push([[-3496.61,4.177,-3179.84],[-3493,4.19,-3179.99]]);
    for(const cell of cells.values()) {
      if(cell.ground) cell.ground=cell.ground.filter(i=>!paving.has(i));
      cell.edge=cell.edge.filter(keep);
    }
    for(const f of [...faces,...verge]) {
      const {a,b,c=b}=f,m=f.c?0:8;
      for(let i=Math.floor((Math.min(a[0],b[0],c[0])-m)/16);i<=Math.floor((Math.max(a[0],b[0],c[0])+m)/16);i++)
        for(let j=Math.floor((Math.min(a[2],b[2],c[2])-m)/16);j<=Math.floor((Math.max(a[2],b[2],c[2])+m)/16);j++) {
          const cell=cells.get(i*4096+j);
          if(cell) { cell[f.c?'tri':'edge'].push(f); delete cell.inkTri; }
        }
    }
    for(const [id,p] of lamps||[]) {
      if(id==='39350' && p?.[7]===0) {
        p[0]=-3529; p[1]=3.866; p[2]=-3195.4;
        p[3]=.024; p[4]=.9997;
      }
    }
  }

  // Add the same triangles to the rendered tile and to the cells used
  // for tyre contact and paint clipping. A seam can straddle two tiles.
  function pave(tile,cells,a,b,c,lev=0,shared=false) {
    const den=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);
    if(Math.abs(den)<1e-6) return;
    const f={a,b:den>0?b:c,c:den>0?c:b,den:Math.abs(den),lev,shared};
    if(key((a[0]+b[0]+c[0])/3,(a[2]+b[2]+c[2])/3)===tile.key) tile.triangles.push(f);
    for(let i=Math.floor(Math.min(a[0],b[0],c[0])/16);i<=Math.floor(Math.max(a[0],b[0],c[0])/16);i++)
      for(let j=Math.floor(Math.min(a[2],b[2],c[2])/16);j<=Math.floor(Math.max(a[2],b[2],c[2])/16);j++) {
        const cell=cells.get(i*4096+j);
        if(cell) { cell.tri.push(f); delete cell.inkTri; }
      }
  }

  // Zip two surveyed rims together without simplifying either boundary.
  function stitch(tile,cells,left,right,shared=true,lev=0) {
    let i=0,j=0;
    const gap=(a,b)=>(a[0]-b[0])**2+(a[2]-b[2])**2;
    while(i+1<left.length || j+1<right.length) {
      const a=left[i],b=right[j];
      const advance=j+1===right.length || (i+1<left.length && gap(left[i+1],b)<gap(a,right[j+1]));
      pave(tile,cells,a,b,advance?left[++i]:right[++j],lev,shared);
    }
  }

  // Carry the median from the last bridge pier to the existing wall
  // beside the underpass. Both painted shoulders remain outside it.
  barrier([[-2294.18,-2998.43,6.37],[-2290.51,-2996.84,6.15],[-2286.84,-2995.25,5.93],
    [-2283.17,-2993.65,5.72],[-2279.3,-2991.55,5.47],[-2275.82,-2989.58,5.25],
    [-2272.33,-2987.6,5.03],[-2268.85,-2985.63,4.75],[-2265.37,-2983.65,4.53],
    [-2261.9,-2981.67,4.29]],{base:.59});

  // Eastbound, 261640 meets 261635. The deck and street overlap at
  // the middle of the hatch, but leave two open slots on either side.
  // Stop the physical island at the signs and bridge only those slots.
  function rumseyMerge(tile,cells) {
    const rim=(x,z,n)=>{
      const i=tile.edges.findIndex(e=>e.a[0]===x && e.a[2]===z);
      return i<0?[]:tile.edges.slice(i,i+n);
    };
    const street=rim(-2285.25,-2985.69,24),bridge=rim(-2244.09,-2963.02,28);
    if(street[23]?.a[0]!==-2245.06 || bridge[27]?.a[0]!==-2284.88 ||
        tile.apron?.[354]!==16029 || tile.apron[486]!==1290) return;
    for(const e of [...street,...bridge]) e.medianInternal=true;
    tile.retaining=tile.retaining.filter(([[x,y,z]])=>
      !(x>=-2278.68 && x<=-2274.4 && y<5 && z>=-2983.34 && z<=-2980.93));
    const point=e=>e.a.slice(0,3);
    const low=street.map(point),high=bridge.reverse().map(point);
    // Spread the crossfall across the painted island. Otherwise the
    // 30 cm height difference is concentrated in a kerb-width strip.
    const heights=new Map();
    for(const p of [...low.slice(0,7),...high.slice(0,11)]) {
      const dx=p[0]+2284.45,dz=p[2]+2986.09;
      const s=.87*dx+.493*dz,k=.87*dz-.493*dx;
      const y=lerp(5.30-.062*s,4.902-.037*s,(k+1.13)/2.45);
      p[1]=lerp(y,p[1],Math.max(0,Math.min(1,(s-7)/3.4)));
      heights.set(p[0]+'/'+p[2],p[1]);
    }
    for(const f of tile.triangles) {
      if(f.lev!==0 && f.lev!==1) continue;
      for(const p of [f.a,f.b,f.c]) {
        const y=heights.get(p[0]+'/'+p[2]);
        if(y!==undefined && Math.abs(p[1]-y)<.3) p[1]=y;
      }
    }
    // Use the original kerb corners, including the two re-entrant
    // corners of the deck. End both ribbons at their intersections.
    const corner=[...low.slice(0,7),[-2274.413644,4.570766,-2980.93286],...high.slice(0,11)];
    for(const [a,b,c] of [
      [0,1,8],[1,2,8],[2,3,8],[8,3,9],[9,10,11],[9,11,12],[9,12,3],
      [12,3,13],[13,3,4],[13,4,14],[14,4,5],[14,5,15],[15,5,16],
      [16,5,17],[17,5,18],[18,5,6],[18,6,7]
    ]) pave(tile,cells,corner[a],corner[b],corner[c],0,true);
    stitch(tile,cells,[[-2263.783158,3.921316,-2975.353158],...low.slice(13,16),
      [-2253.189335,3.261139,-2970.234267]],high.slice(15,19));
  }

  // Westbound portal. The supplementary tunnel floor rises through
  // three rumble strips, the lane divider and the left edge stripe.
  function westboundMouth(tile,cells) {
    if(tile.j===-23) {
      // Between the bore and the open road a separate, visible floor
      // hid a 10–20 cm gap in the tyre surface along the dashed line.
      const start=[-2228.73997,.952,-2927.43275],end=[-2244.57167,1.791,-2936.76957];
      const bore=[[-2231.04,1.073,-2928.84],[-2234.08,1.241,-2930.69],
        [-2238.37,1.47,-2933.18],[-2242.66,1.693,-2935.66]];
      const deck=[[-2229.62,.998,-2928.06],[-2234.25,1.243,-2930.9],
        [-2238.88,1.493,-2933.74],[-2241.49,1.63,-2935.14],[-2244.1,1.767,-2936.55]];
      stitch(tile,cells,[start,...bore,end],deck,false,1);
    }
    const under=([x,y,z])=>x>=-2282 && x<=-2255 && y>2 && y<4 &&
      Math.abs(z+2946-.48*(x+2269))<5.4;
    for(const f of tile.infills||[]) {
      if(f.kind!==3) continue;
      for(const k of ['a','c','d']) if(under(f[k])) {
        const [x,y,z]=f[k];
        f[k]=[x,y-.16,z];
      }
    }
    // The two edges still form a dashed lane boundary here. Finish
    // the flush strip just as it widens into the chevron island.
    const rims=[[],[]],seen=new Set();
    for(const cell of cells.values()) for(const e of cell.edge) {
      const [x,y,z]=e.a;
      if(seen.has(e) || y<1.7 || y>4.5 || Math.abs(z+2949.8-.46*(x+2269.4))>2.6) continue;
      if(e.lev===0 && x>=-2297.06 && x<=-2248.67 ||
          e.lev===1 && x>=-2292.36 && x<=-2244.68) {
        seen.add(e);
        e.medianInternal=true;
        rims[e.lev].push(e);
      }
    }
    if(!rims[0].length || !rims[1].length) return;
    const [left,right]=rims.map((edges,i)=>{
      edges.sort((a,b)=>b.a[0]-a.a[0]);
      const points=i?[edges[0].a,...edges.map(e=>e.b)]:[edges[0].b,...edges.map(e=>e.a)];
      return points.map(p=>p.slice(0,3));
    });
    stitch(tile,cells,left,right);
    if(tile.j!==-24) return;
    // Both merges use the same clipped pavement table. Remove their
    // obsolete kerb tops together so the original indices stay valid.
    if(tile.apron?.[243]===1241 && tile.apron[354]===16029 && tile.apron[486]===1290 &&
        tile.apron[711]===14622) {
      tile.apron=tile.apron.filter((v,i)=>!(i>=243 && i<255 || i>=264 && i<267 ||
        i>=297 && i<321 || i>=327 && i<336 || i>=354 && i<366 || i>=435 && i<459 ||
        i>=468 && i<489 || i>=672 && i<687 || i>=708 && i<714));
    }
    tile.retaining=tile.retaining.filter(([[x,y,z]])=>
      !(x>=-2284.1 && x<=-2277.3 && y<4 && Math.abs(z+2953.58-.43*(x+2277.33))<.1));
  }

  // Connaught Road Central, 1868/4338. The survey continues the flat
  // street up a second, narrow shelf between the two carriageways.
  // Rebuild the shoulder from the actual uphill deck to the retaining
  // wall. Keep the street, the ramp lanes and the bus bay at grade.
  function connaughtRise(tile,cells,ground) {
    const start=tile.edges.findIndex(e=>e.a[0]===-2565.23 && e.a[2]===-2879.8);
    if(start<0) return;
    const rim=tile.edges.slice(start,start+80).map(e=>e.a.slice(0,3));
    if(rim[5]?.[0]!==-2580.96 || rim[51]?.[0]!==-2583.65 || rim[79]?.[0]!==-2623.71) return;
    const id=p=>p[0]+'/'+p[2],shelf=new Set(rim.slice(6,51).map(id));
    const keep=f=>f.lev!==0 || ![f.a,f.b,f.c].some(p=>shelf.has(id(p)));
    const divider=new Set(rim.slice(21).map(id)),paving=new Set();
    const {v,indices}=ground;
    for(const i of tile.ground) {
      if([i,i+1,i+2].every(j=>divider.has(v[5*indices[j]]+'/'+v[5*indices[j]+2]))) paving.add(i);
    }
    if(paving.size!==57) return;
    tile.triangles=tile.triangles.filter(keep);
    tile.ground=tile.ground.filter(i=>!paving.has(i));
    for(const e of tile.edges.slice(start,start+79)) e.medianInternal=true;
    // The first length of steel rail is entirely in the left lane.
    // Seat the remaining run against the base of the wall.
    const rail=e=>e.a[0]!==-2566.95 || e.a[2]!==-2880.06 || e.k!==0;
    tile.fences=tile.fences.filter(rail);
    for(const cell of cells.values()) {
      cell.tri=cell.tri.filter(keep);
      if(cell.fence) cell.fence=cell.fence.filter(rail);
      if(cell.ground) cell.ground=cell.ground.filter(i=>!paving.has(i));
      delete cell.inkTri;
    }
    const seated=p=>{
      const d=Math.max(0,Math.min(.35,.35+.011*(p[0]+2583.04)));
      return [p[0]+.518*d,p[1],p[2]-.855*d,p[3],p[4]];
    };
    for(const e of tile.fences) if(e.k===0 && e.a[0]<=-2583.04 && e.a[0]>=-2616.67 &&
        Math.abs(e.a[2]+2889.52-.619*(e.a[0]+2583.04))<.05) {
      e.a=seated(e.a);
      e.b=seated(e.b);
    }
    const station=([x,,z])=>-.855*(x+2565.23)-.518*(z+2879.8);
    const deck=rim.slice(51);
    const path=rim.slice(0,22).map((p,i)=>{
      if(i<=5) return p;
      const s=station(p);
      const j=deck.findIndex(q=>station(q)>=s);
      const a=deck[j-1],b=deck[j];
      const y=j<1?deck.at(-1)[1]:lerp(a[1],b[1],(s-station(a))/(station(b)-station(a)));
      return [p[0],y,p[2]];
    });
    stitch(tile,cells,path.slice(5,19),deck,false);
    for(let i=18;i<20;i++) pave(tile,cells,path[i],path[i+1],deck.at(-1));
    // The coping joins the next viaduct at its real end, with a low,
    // tapered nose inside the hatch and a continuous face down to 1565.
    path.length=18;
    path.push([-2624.65,10.217,-2916.48]);
    const rows=path.map(([x,y,z],i)=>concreteProfile.map(([u,h],j)=>{
      const width=i<2?.34:.42;
      const v=u*width/.49;
      if(i<2) h=Math.min(h,.145);
      return [x-.518*v,j===6?3.55:y+h,z+.855*v];
    }));
    parapets.set(tile,rows);
  }

  // Connaught Road West. Carry the parapet at the level of ramp 5134
  // from the end of 5229 to the nose of the island beside 1661. The
  // short steel rail below this ramp protects a different carriageway.
  barrier([[-3794.64,-3188.63,10.00],[-3797.07,-3188.58,9.86],
    [-3801.16,-3188.55,9.56],[-3805.25,-3188.64,9.17],[-3809.34,-3188.82,8.70],
    [-3812.08,-3188.97,8.34],[-3814.83,-3189.12,7.96],[-3817.53,-3189.25,7.60],
    [-3820.06,-3189.35,7.29],[-3822.80,-3189.44,6.99],[-3825.55,-3189.53,6.72],
    [-3828.30,-3189.61,6.50],[-3831.04,-3189.69,6.35],[-3833.80,-3189.77,6.24],
    [-3836.55,-3189.85,6.15],[-3839.30,-3189.93,6.08],[-3842.05,-3190.01,6.01],
    [-3844.80,-3190.09,5.95],[-3847.55,-3190.17,5.89],[-3850.30,-3190.25,5.81],
    [-3853.05,-3190.33,5.70],[-3855.80,-3190.41,5.58],[-3858.55,-3190.49,5.45],
    [-3860.67,-3190.55,5.37]],{level:0,base:.46});

  // Flatten the sawtooth along the retaining wall between 5134 and
  // 1661. Match both rims independently. The shifts are solely along Z
  // and stay within the same 16 m cell, including the padded edge grid.
  function connaughtBank(tile,cells,ground) {
    const zAt=x=>x>-3817.53 ? -3188.52+.052*(x+3809.34) :
      x>-3828.30 ? -3188.94588+.032*(x+3817.53) : -3189.29052+.0299*(x+3828.30);
    const dz=([x,,z])=>{
      if(x<=-3861.18 || x>=-3809.34) return;
      const a=zAt(x),d=z-a;
      if(Math.abs(d)<.13) return a;
      if(Math.abs(d-.45)<.13) return a+.45;
    };
    const faces=new Set(tile.triangles),edges=new Set(tile.edges);
    for(const cell of cells.values()) {
      for(const e of cell.edge) edges.add(e);
      for(const f of cell.tri) faces.add(f);
    }
    for(const f of faces) if(f.lev===0) {
      let changed=false;
      for(const p of [f.a,f.b,f.c]) {
        const z=dz(p);
        if(z===undefined) continue;
        p[2]=z;
        changed=true;
      }
      if(changed) {
        const {a,b,c}=f;
        f.den=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);
      }
    }
    for(const e of edges) if(e.lev===0) for(const p of [e.a,e.b]){
      const z=dz(p);
      if(z===undefined) continue;
      p[2]=z;
      const slope=zAt(p[0]+.5)-zAt(p[0]-.5);
      p[4]=Math.sign(p[4])/Math.hypot(1,slope);
      p[3]=-slope*p[4];
    }
    const {v}=ground;
    for(let i=0;i<v.length;i+=5) {
      const z=dz([v[i],v[i+1],v[i+2]]);
      if(z!==undefined) v[i+2]=z;
    }
  }

  // Rumsey Street exit (5287). The surveyed rim turns 2.3 m into
  // the left lane, then has two small hooks before the descent.
  function rumseyShoulder(tile,cells) {
    const normal=p=>{p[3]=-.097; p[4]=.9953; return p;};
    if(tile.i===-26) {
      // The preceding panel's end normal belongs to the adjacent tile.
      for(const e of tile.edges)
        if(e.lev===1 && e.b[0]===-3332.55 && e.b[2]===-3133.69) normal(e.b);
      return;
    }
    const edge=tile.edges;
    if(edge[600]?.a[0]!==-3332.55 || edge[618]?.a[0]!==-3382.39) return;
    const old=edge.slice(600,619).map(e=>e.a);
    for(const e of edge.slice(600,618)) e.medianInternal=true;
    const rim=[normal(old[0])];
    for(let i=3;i<=11;i++) {
      const [x,y]=old[i],z=lerp(old[0][2],old[14][2],(x-old[0][0])/(old[14][0]-old[0][0]));
      rim.push(normal([x,y,z,0,0,.145]));
    }
    rim.push(normal(old[14]),normal(old[15]),normal(old[18]));
    // Add just the missing asphalt to the upper deck and the tyre grid.
    // Edge vertices also store their normals and kerb height. The
    // renderer accepts just the three position components per corner.
    const xyz=p=>p.slice(0,3);
    stitch(tile,cells,old.slice(0,12).map(xyz),rim.slice(0,-2).map(xyz),false,1);
    for(const [a,b,c] of [[11,12,13],[11,13,14],[15,16,18],[16,17,18]])
      pave(tile,cells,xyz(old[a]),xyz(old[b]),xyz(old[c]),1);
    for(let i=1;i<rim.length;i++) {
      const a=rim[i-1],b=rim[i],e={a,b,lev:1};
      edge.push(e);
      for(let x=Math.floor((b[0]-8)/16);x<=Math.floor((a[0]+8)/16);x++)
        for(let z=Math.floor((b[2]-8)/16);z<=Math.floor((a[2]+8)/16);z++)
          cells.get(x*4096+z)?.edge.push(e);
    }
  }

  // Queen Street. Keep the narrow kerb between the Rumsey exit and
  // the through street, easing both edges into the existing pointed end.
  function queenMedian(tile,cells,ground) {
    const section=[[-3496.8,4.378,4.378],[-3495.25,4.29,4.524],[-3493,4.252,4.588],
      [-3490,4.25,4.7],[-3485,4.29,4.75],[-3474,4.4,4.86],[-3469,4.45,4.91],
      [-3462,4.54,5],[-3455,4.62,5.08],[-3448,4.69,5.15],[-3441.37,4.667,5.12]];
    const rim=(x,side)=>{
      let j=1;
      while(j<section.length-1 && x>section[j][0]) j++;
      const a=section[j-1],b=section[j];
      return lerp(a[side],b[side],(x-a[0])/(b[0]-a[0]));
    };
    // The road, its kerb and the ground carry separate copies of each
    // point, including both 16 m cell lists across the streaming seam.
    const edges=new Set(tile.edges),faces=new Set(tile.triangles),moved=new Map();
    for(const c of cells.values()) {
      for(const e of c.edge) edges.add(e);
      for(const f of c.tri) faces.add(f);
    }
    const key=(x,z)=>Math.round(x*1000)+'/'+Math.round(z*1000);
    for(const e of edges) if(!e.lev) for(const [x,,z,,nz] of [e.a,e.b]) {
      if(x<=-3496.8 || x>=-3441.37 || Math.abs(westU(x,z)-4.6)>.66) continue;
      const side=nz<0?1:2,u=rim(x,side),s=.09-rim(x+.5,side)+rim(x-.5,side);
      const n=Math.sign(nz)/Math.hypot(1,s);
      moved.set(key(x,z),[side===1?exitHeight(x,u):street(u),westU(x,0)-u,-s*n,n]);
    }
    const updated=new Set();
    const update=p=>{
      if(updated.has(p)) return true;
      const q=moved.get(key(p[0],p[2]));
      if(!q) return false;
      updated.add(p);
      p[1]=q[0]; p[2]=q[1];
      if(p.length>=6) { p[3]=q[2]; p[4]=q[3]; }
      return true;
    };
    for(const f of faces) if(!f.lev) {
      const {a,b,c}=f;
      const aa=update(a),bb=update(b),cc=update(c);
      if(aa||bb||cc) f.den=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);
    }
    for(const e of edges) if(!e.lev) { update(e.a); update(e.b); }
    const {v}=ground;
    for(let i=0;i<v.length;i+=5) {
      const q=moved.get(key(v[i],v[i+2]));
      if(q) { v[i+1]=q[0]+.145; v[i+2]=q[1]; }
    }
    if(tile.i===-27) {
      // Lower the last panel onto the kerb without an exposed end face.
      const end=exitWalls.get(tile)?.[1]?.at(-1);
      if(end && end[0][0]===-3474)
        for(const p of end) p[1]=Math.min(p[1],end[1][1]);
      return;
    }
    // Each white stripe runs on its own side of the kerb until the
    // original double white resumes. Keep the hatch on the ramp asphalt.
    const xy=(x,u)=>[x,westU(x,0)-u];
    const mark=(code,pts)=>({code,lev:0,pts,paintPts:pts,offset:0});
    const double=tile.lines.find(l=>!l.lev && l.code==='1001' && l.pts[0][0]===-3480.8);
    if(!double) return;
    const [join,tail]=double.pts.slice(-2);
    const q=(tail[1]-join[1])/(tail[0]-join[0]),w=.125/Math.hypot(1,q);
    const tip=(side)=>[join[0]-side*q*w,join[1]+side*w];
    const ramp=[[-3457.2,-3152.91],xy(-3469,3.54),xy(-3473,3.54),xy(-3477,3.72),xy(-3481,4.02)];
    const add=[mark('1109',ramp),mark('1109',[xy(-3473,4.24),xy(-3481,4.02)]),
      mark('1004',[ramp.at(-1),xy(-3485,4.07),xy(-3490,4.05),xy(-3493,4.06),xy(-3496.8,4.20),tip(1)]),
      mark('1004',[xy(-3473,5.12),xy(-3481,5.03),xy(-3485,4.97),xy(-3490,4.92),
        xy(-3493,4.81),xy(-3496.8,4.62),tip(-1)]),mark('1001',[join,tail]),
      mark('1040',[xy(-3471.86,5.34),xy(-3465,5.42),[-3455.83,-3154.62]]),
      mark('1041',[xy(-3471.89,5.10),xy(-3471.84,5.58)])];
    for(let i=0;i<7;i++) {
      const x=-3473.48-i,top=4.24+.0275*(x+3473);
      const a=xy(x,x>=-3477?3.54-.045*(x+3473):3.72-.075*(x+3477));
      const b=x+.46*(top-westU(...a));
      add.push(mark('1109',[a,xy(b,4.24+.0275*(b+3473))]));
    }
    tile.lines=tile.lines.filter(l=>{
      const [x,z]=l.pts[0];
      if(l.lev || Math.abs(westU(x,z)-4.6)>1.2) return true;
      return !(l===double || l.code==='1109' && (x===-3457.2 || x>=-3479.55 && x<=-3473.7) ||
        l.code==='1040' && x===-3471.86 || l.code==='1041' && x===-3471.89);
    }).concat(add);
  }

  // A pavement triangle needs both a render owner and a copy in each
  // intersected contact cell. The loader computes the normals afterwards.
  function footway(tile,cells,ground,a,b,c) {
    const den=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);
    if(Math.abs(den)<1e-6) return;
    const j=ground.indices.length;
    for(const p of den>0?[a,b,c]:[a,c,b]) {
      ground.indices.push(ground.v.length/5);
      ground.v.push(...p,0,3.5);
    }
    if(key((a[0]+b[0]+c[0])/3,(a[2]+b[2]+c[2])/3)===tile.key) tile.ground.push(j);
    for(let i=Math.floor(Math.min(a[0],b[0],c[0])/16);i<=Math.floor(Math.max(a[0],b[0],c[0])/16);i++)
      for(let k=Math.floor(Math.min(a[2],b[2],c[2])/16);k<=Math.floor(Math.max(a[2],b[2],c[2])/16);k++) {
        const cell=cells.get(i*4096+k);
        if(cell) (cell.ground??=[]).push(j);
      }
  }

  // Wilmer Street. The service road (42198750) and the single-lane
  // connection (89141580) meet at grade. Avoid a raised wall at the
  // give-way line and carry a slight crossfall into the main street.
  const wilmerU=(x,z)=>-3161+.07*(x+3564)-z;
  function wilmerHeight(x,y,z,lip) {
    const u=wilmerU(x,z);
    const t=smooth(Math.min((-3497-x)/23,(x+3607)/17,(u+12.5)/2.2,(9-u)/3));
    const local=3.17+.65*smooth((-3553-x)/53);
    const height=local+.62*smooth((u+8.65)/13)*(1-smooth((-3560-x)/42));
    return lerp(y,Math.min(y,height+lip),t);
  }

  // End the physical island at the concrete barrier. The rest of the
  // Wilmer Street merge is a painted divider on continuous asphalt.
  function wilmerIsland(tile,cells,ground) {
    const rail=e=>{
      if(e.lev || e.k!==0) return true;
      const [x,,z]=e.a;
      return x<-3569.22 || x>-3550.84 || Math.abs(wilmerU(x,z)+9.4)>.5;
    };
    const strip=([x,,z])=>x>=-3596.43 && x<=-3548.55 && Math.abs(wilmerU(x,z)+9.4)<.9;
    const keep=e=>e.lev!==0 || !strip(e.a) || !strip(e.b);
    const faces=new Set(tile.triangles),walk=new Set(tile.ground);
    tile.fences=tile.fences.filter(rail);
    tile.edges=tile.edges.filter(keep);
    for(const c of cells.values()) {
      for(const f of c.tri) faces.add(f);
      for(const j of c.ground||[]) walk.add(j);
      c.edge=c.edge.filter(keep);
      if(c.fence) c.fence=c.fence.filter(rail);
    }
    // Carry the through road's grade across both former kerb lines.
    const grade=p=>{
      const [x,y,z]=p;
      if(x>=-3588 && x<=-3568 && Math.abs(wilmerU(x,z)+9.65)<1.1)
        p[1]=Math.max(y,3.17+.65*smooth((-3553-x)/53));
      return p;
    };
    for(const f of faces) if(!f.lev) { grade(f.a); grade(f.b); grade(f.c); }
    // Reuse the original triangulation, including contact copies either
    // side of x=-3584. The last two faces are split around the round end.
    const {v,indices}=ground,removed=new Set();
    let n,s;
    const point=j=>{
      const i=5*indices[j];
      return [v[i],v[i+1]-.145,v[i+2]];
    };
    for(const j of walk) {
      const a=point(j);
      if(!strip(a)) continue;
      const b=point(j+1),c=point(j+2);
      if(!strip(b) || !strip(c)) continue;
      removed.add(j);
      if(Math.max(a[0],b[0],c[0])<-3551) pave(tile,cells,grade(a),grade(b),grade(c));
      else for(const p of [a,b,c]) {
        if(p[0]===-3553.09) n=p;
        if(p[0]===-3555.14) s=p;
      }
    }
    tile.ground=tile.ground.filter(j=>!removed.has(j));
    for(const c of cells.values()) if(c.ground) c.ground=c.ground.filter(j=>!removed.has(j));

    if(!n || !s) return;
    const cap=[[-3548.55,-3151.06],[-3550.14,-3151.08],
      [-3550.39,-3150.86],[-3550.5,-3150.56],[-3550.44,-3150.25],
      [-3550.21,-3149.99],[-3549.91,-3149.86]].map(([x,z])=>[x,3.17,z]);
    cap.splice(1,0,cap[0].map((v,i)=>lerp(v,n[i],1.26/4.54)));
    const top=([x,y,z])=>[x,y+.145,z];
    const rim=cap.map(([x,y,z],i)=>{
      const p=cap[i-1]||cap[i],q=cap[i+1]||cap[i],r=Math.hypot(q[0]-p[0],q[2]-p[2]);
      return [x,y,z,(q[2]-p[2])/r,(p[0]-q[0])/r,.145];
    });
    for(let i=1;i<cap.length;i++) {
      const a=cap[i-1],b=cap[i],e={a:rim[i-1],b:rim[i],lev:0};
      tile.edges.push(e);
      for(let ix=Math.floor((Math.min(a[0],b[0])-8)/16);ix<=Math.floor((Math.max(a[0],b[0])+8)/16);ix++)
        for(let iz=Math.floor((Math.min(a[2],b[2])-8)/16);iz<=Math.floor((Math.max(a[2],b[2])+8)/16);iz++)
          cells.get(ix*4096+iz)?.edge.push(e);
      if(i===1) continue;
      footway(tile,cells,ground,top(cap[0]),top(a),top(b));
      pave(tile,cells,i<=4?n:s,a,b);
    }
    pave(tile,cells,n,s,cap[4]);
  }

  // Open the fourth lane gradually over the existing 21 m pull-in.
  // The old square corner ran straight across the new outer lane.
  function wilmerLane(tile,cells,ground) {
    const corner=new Set([-3594.57,-3591.85,-3589.13,-3583.7,-3580.98,-3578.41,-3578.42]);
    const inside=([x,,z])=>corner.has(x) && Math.abs(wilmerU(x,z)-8.87)<.14;
    const keep=f=>f.lev!==0 || ![f.a,f.b,f.c].some(inside);
    tile.triangles=tile.triangles.filter(keep);
    const old=e=>e.lev===0 && (inside(e.a)||inside(e.b));
    tile.edges=tile.edges.filter(e=>!old(e));
    for(const cell of cells.values()) {
      cell.tri=cell.tri.filter(keep);
      cell.edge=cell.edge.filter(e=>!old(e));
      delete cell.inkTri;
    }
    const rim=[[-3578.75,3.892,-3166.50],[-3580.98,3.877,-3167.18],[-3583.7,3.853,-3168.02],
      [-3589.13,3.804,-3170.14],[-3591.85,3.78,-3171],[-3594.57,3.754,-3171.66],
      [-3600,3.758,-3172.35]];
    const inner=[[-3582.586,3.844,-3167.489],[-3586.951,3.818,-3167.841],
      [-3593.479,3.793,-3167.849],[-3598.988,3.798,-3165.572]];
    const back=[rim[0],[-3580.98,3.773,-3171.11],[-3583.7,3.757,-3171.29],
      [-3589.13,3.752,-3171.64],[-3591.85,3.75,-3171.82],[-3594.57,3.754,-3172],rim[6]];
    for(const p of [...rim,...inner,...back]) p[1]=westHeight(p[0],p[1],p[2]);
    stitch(tile,cells,rim,inner,false);
    const top=([x,y,z])=>[x,y+.145,z];
    const lip=rim.map(([x,y,z],i)=>{
      const p=rim[i-1]||rim[i],q=rim[i+1]||rim[i],r=Math.hypot(q[0]-p[0],q[2]-p[2]);
      return [x,y,z,(p[2]-q[2])/r,(q[0]-p[0])/r,.145];
    });
    for(let i=1;i<rim.length;i++) {
      const a=lip[i-1],b=lip[i],e={a,b,lev:0};
      if(key((a[0]+b[0])/2,(a[2]+b[2])/2)===tile.key) tile.edges.push(e);
      for(let ix=Math.floor((b[0]-8)/16);ix<=Math.floor((a[0]+8)/16);ix++)
        for(let iz=Math.floor((b[2]-8)/16);iz<=Math.floor((a[2]+8)/16);iz++)
          cells.get(ix*4096+iz)?.edge.push(e);
      footway(tile,cells,ground,top(rim[i-1]),top(rim[i]),top(back[i]));
      footway(tile,cells,ground,top(rim[i-1]),top(back[i]),top(back[i-1]));
    }
    const p=[-3578.42,3.941,-3170.84],q=[-3578.41,3.939,-3170.94];
    footway(tile,cells,ground,top(back[0]),top(back[1]),p);
    footway(tile,cells,ground,top(back[1]),p,q);
  }

  // Two through lanes pass the Queen Street bus bay (766559899).
  // The original median had a 3 m square step, sawtooth kerbs and a
  // steel rail that ran along the opposite carriageway, off the kerb.
  function queenBay(tile,cells,ground) {
    const edge=tile.edges;
    const {v,indices}=ground;
    const island=x=>{
      const dx=x+3363;
      return dx>0?14.96-.007*dx-.00035*dx*dx:14.96+.007*dx;
    };
    const edges=new Set(edge),faces=new Set(tile.triangles),rails=new Set(tile.fences);
    for(const c of cells.values()) {
      for(const e of c.edge) edges.add(e);
      for(const f of c.tri) faces.add(f);
      for(const e of c.fence||[]) rails.add(e);
    }
    const key=(x,z)=>Math.round(x*1000)+'/'+Math.round(z*1000);
    const shifts=new Map();
    for(const e of edges) if(e.lev===0) for(const [x,,z,,nz] of [e.a,e.b]) {
      if(x<-3438 || x>-3304 || Math.abs(nz)<.9) continue;
      const side=nz>0?.45:0,offset=island(x)+side;
      if(Math.abs(westU(x,z)-offset)>.22 || (!side && x<-3386.45)) continue;
      const t=smooth(Math.min((-3304-x)/6,(x+3438)/8));
      const slope=.09-(island(x+.5)-island(x-.5)),n=Math.sign(nz)/Math.hypot(1,slope);
      shifts.set(key(x,z),[lerp(z,westU(x,0)-offset,t),-slope*n,n]);
    }
    const move=p=>{
      const q=shifts.get(key(p[0],p[2]));
      if(!q) return;
      p[2]=q[0];
      if(p.length>=6) { p[3]=q[1]; p[4]=q[2]; }
    };
    for(const f of faces) if(!f.lev) {
      const {a,b,c}=f;
      move(a); move(b); move(c);
      f.den=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);
    }
    for(const e of edges) if(!e.lev) { move(e.a); move(e.b); }
    for(let i=0;i<v.length;i+=5) {
      const q=shifts.get(key(v[i],v[i+2]));
      if(q) v[i+2]=q[0];
    }
    const onRail=e=>e.lev===0 && e.k===0 && e.a[0]>=-3373.1 && e.a[0]<=-3300 &&
      Math.abs(westU(e.a[0],e.a[2])-island(e.a[0])-1.57)<.65;
    for(const e of rails) if(onRail(e)) for(const p of [e.a,e.b]) {
      const x=p[0];
      if(x>-3301.7) continue;
      p[2]=westU(x,0)-island(x)-.225;
      p[1]=westHeight(x,p[1],p[2]);
    }
    const keep=e=>!(e.k===0 && !e.lev && (e.a[0]===-3304.25 || e.a[0]===-3300.01) &&
      e.a[2]<-3147 && e.a[2]>-3151);
    for(const e of rails) if(e.k===0 && !e.lev && e.a[0]===-3308.5 && e.a[2]<-3148)
      e.end=e.last=true;
    tile.fences=tile.fences.filter(keep);
    for(const cell of cells.values()) if(cell.fence) cell.fence=cell.fence.filter(keep);

    if(tile.i!==-27 || edge[170]?.a[0]!==-3391.52 || edge[199]?.a[0]!==-3366.94) return;
    const remove=new Set(edge.slice(171,185).map(e=>key(e.a[0],e.a[2])));
    const inside=([x,,z])=>remove.has(key(x,z));
    const road=f=>f.lev!==0 || ![f.a,f.b,f.c].some(inside);
    const kerb=j=>![j,j+1,j+2].some(i=>remove.has(key(v[5*indices[i]],v[5*indices[i]+2])));
    tile.triangles=tile.triangles.filter(road);
    tile.ground=tile.ground.filter(kerb);
    for(const cell of cells.values()) {
      cell.tri=cell.tri.filter(road);
      if(cell.ground) cell.ground=cell.ground.filter(kerb);
      delete cell.inkTri;
    }
    for(let i=170;i<199;i++) edge[i].medianInternal=true;
    const rim=i=>edge[i].a.slice(0,3);
    const path=[rim(170),...[-3387,-3382.5,-3378,-3373.5,-3370].map(x=>{
      const u=lerp(11.58,14.94,smooth((x+3391.52)/24.58));
      return [x,street(u),westU(x,0)-u];
    }),rim(199)];
    const inner=[[-3387.32,-3147.26],[-3382.29,-3146.8],[-3377.25,-3146.33],
      [-3372.22,-3145.86],[-3365.394,-3149.462],[-3366.64,-3154.276]];
    stitch(tile,cells,path,inner.map(([x,z])=>[x,street(westU(x,z)),z]),false);
    const wall=path.map(([x,y,z],i)=>{
      const a=path[i-1]||path[i],b=path[i+1]||path[i],d=Math.hypot(b[0]-a[0],b[2]-a[2]);
      return [x,y,z,(b[2]-a[2])/d,(a[0]-b[0])/d,.145];
    });
    for(let i=1;i<path.length;i++) {
      const a=wall[i-1],b=wall[i],e={a,b,lev:0};
      edge.push(e);
      for(let x=Math.floor((a[0]-8)/16);x<=Math.floor((b[0]+8)/16);x++)
        for(let z=Math.floor((Math.min(a[2],b[2])-8)/16);z<=Math.floor((Math.max(a[2],b[2])+8)/16);z++)
          cells.get(x*4096+z)?.edge.push(e);
    }
    const back=[rim(271),rim(270),...edge.slice(185,200).map(e=>e.a)];
    const top=([x,y,z])=>[x,y+.145,z];
    let i=0,j=0;
    while(i<path.length-1 || j<back.length-1) {
      const a=path[i],b=back[j];
      const advance=j===back.length-1 || i<path.length-1 && path[i+1][0]<back[j+1][0];
      footway(tile,cells,ground,top(a),top(b),top(advance?path[++i]:back[++j]));
    }
  }

  // Connaught Road West at Queen Street. The imported surface follows
  // the viaduct over both ground roads. OSM 89141553 and 1185485962
  // stay at grade. Only the two-lane Rumsey exit (1475325546/7)
  // descends between them. u is the transverse offset from that exit.
  const westU=(x,z)=>-3145.5+.09*(x+3416)-z;
  const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
  const street=u=>3.92+.018*Math.max(-15,Math.min(8,u));
  function exitHeight(x,u) {
    // 7.6% grade with a vertical curve at the foot of the ramp.
    const d=Math.max(0,x+3472);
    return street(u)+.076*(d<18?d*d/36:d-9);
  }
  function westHeight(x,y,z,lev=0,lip=0) {
    const u=westU(x,z);
    if(!lev && x<-3497 && x>-3607) y=wilmerHeight(x,y,z,lip);
    if(x<=-3556 || x>=-3303 || u<=-32 || u>=17 || lev<0) return y;
    if(lev>0) {
      if(x>=-3382 || x< -3428 || Math.abs(u)>5) return y;
      return lerp(y,exitHeight(x,u),smooth((-3382-x)/21));
    }
    if(x<-3424 && x>-3472 && u>Math.max(-5.49,-5.14+.012*(x+3440)) && u<4.84)
      return exitHeight(x,u)+lip;
    // The narrow island east of the bus stop had a different height
    // on each side of its zigzag. Match the eastbound street's grade
    // before tapering into the next junction.
    const grade=street(u)+.00074*Math.max(0,x+3337)**2;
    const blend=smooth(Math.min((-3303-x)/15,(x+3556)/48,(u+32)/12,(17-u)/1.3));
    return lerp(y,Math.min(y,grade+lip),blend);
  }

  // Connaught Road West, under Rumsey Street Flyover. The two tramways
  // (OSM 26599367 and 774636025) share the street. Only the viaducts
  // above them change level. Ease the common grade into both junctions.
  const tramU=(x,z)=>z+3122-.255*(x+3254);
  function tramHeight(x,y,z,lip=0) {
    if(x<=-3303 || x>=-3038) return y;
    const u=tramU(x,z);
    const south=18.5+6*smooth((-3273-x)/19);
    if(u<=-23 || u>=south) return y;
    const grade=3.5+1.19*smooth((-3259-x)/39)+.14*smooth((x+3233)/75)+.32*smooth((x+3098)/49);
    const blend=smooth(Math.min((x+3303)/5,(-3038-x)/11,(u+23)/19,(south-u)/7));
    return lerp(y,grade+lip,blend);
  }

  // The importer made a 45 cm wide raised island between the rails.
  // Follow its two rims through the curve, clear of the stop platforms.
  function tramStrip([x,,z]) {
    if(x<-3297.5 || x>-3048.49) return false;
    const centre=Math.max(4.5+.017*Math.max(0,x+3227),4.5+.115*(-3264-x),6.8+.73*(-3285-x));
    return Math.abs(tramU(x,z)-centre)<1.1;
  }
  function tramStreet(tile,cells,ground,lamps,crowd) {
    const seen=new Set(),walk=new Set(tile.ground);
    function adjust(p,lip=0) {
      if(seen.has(p)) return;
      seen.add(p);
      p[1]=tramHeight(p[0],p[1],p[2],lip);
    }
    function surface(faces,edges,rails,wires) {
      for(const f of faces) if(!f.lev) { adjust(f.a); adjust(f.b); adjust(f.c); }
      for(const e of edges) if(!e.lev) { adjust(e.a); adjust(e.b); }
      for(const e of rails||[]) if(!e.lev) { adjust(e.a); adjust(e.b); }
      for(const e of wires||[]) for(const p of [e.a,e.b]) if(!seen.has(p)) {
        seen.add(p);
        p.y=tramHeight(p.x,p.y,p.z,5.66-.045*Math.sin(p.s*.145));
      }
    }
    const keep=e=>e.lev || !tramStrip(e.a) || !tramStrip(e.b);
    tile.edges=tile.edges.filter(keep);
    surface(tile.triangles,tile.edges,tile.fences,tile.contactWire);
    for(const c of cells.values()) {
      c.edge=c.edge.filter(keep);
      surface(c.tri,c.edge,c.fence,c.tramLines);
      for(const j of c.ground||[]) walk.add(j);
      delete c.inkTri;
    }
    // Reuse the island's exact triangulation for asphalt and tyre contact,
    // including the extra cell copies along the streamed tile boundaries.
    const {v,indices}=ground,removed=new Set();
    for(let i=0;i<v.length;i+=5) v[i+1]=tramHeight(v[i],v[i+1],v[i+2],.145);
    const point=j=>{
      const i=5*indices[j];
      return [v[i],v[i+1]-.145,v[i+2]];
    };
    for(const j of walk) {
      const a=point(j);
      if(!tramStrip(a)) continue;
      const b=point(j+1),c=point(j+2);
      if(!tramStrip(b) || !tramStrip(c)) continue;
      removed.add(j);
      pave(tile,cells,a,b,c);
    }
    tile.ground=tile.ground.filter(j=>!removed.has(j));
    for(const c of cells.values()) if(c.ground) c.ground=c.ground.filter(j=>!removed.has(j));
    for(const [,p] of lamps||[]) if(p && !p[7]) adjust(p,.145);
    for(const list of [tile.signs,tile.guides,tile.busStops,tile.signals,tile.tramStops]) {
      for(const p of list||[]) {
        if(p.lev || p.y==null) continue;
        const y=tramHeight(p.x,p.y,p.z,p.road?0:.145);
        for(const e of p.ends||[]) e[1]+=y-p.y;
        if(p.postY!=null) p.postY+=y-p.y;
        p.y=y;
        for(const q of p.queue||[]) q.y=tramHeight(q.x,q.y,q.z,.145);
      }
    }
    for(const row of tile.tactile||[]) for(const s of row) for(const p of s.strip||[]) adjust(p,.145);
    for(const r of crowd?.routes||[]) if(!r.bridge) for(const p of r.points) adjust(p,.145);
    for(const {contact,ends} of tile.tramSpans||[]) {
      const before=contact[1];
      adjust(contact,5.66);
      for(const e of ends) {
        if(!e.fixed) adjust(e.foot,.145);
        e.cap[1]+=contact[1]-before;
      }
    }
  }

  // Replace a surveyed sliver of pavement with its exact asphalt footprint.
  // The last vertex either closes the ring or caps the remaining footway.
  function flushStrip(tile,cells,ground,start,end,count,grade) {
    const edges=tile.edges.slice(start,end),a=edges[0].a,b=edges.at(-1).b;
    const rim=new Map();
    for(const p of [...edges.map(e=>e.a),b]) rim.set(p[0]+'/'+p[2],p.slice(0,3));
    const {indices,v}=ground,fill=new Map();
    const point=j=>rim.get(v[5*indices[j]]+'/'+v[5*indices[j]+2]);
    for(const j of tile.ground) {
      const p=point(j),q=point(j+1),r=point(j+2);
      if(p && q && r) fill.set(j,[p,q,r]);
    }
    if(fill.size!==count) return;
    const remove=new Set(edges),keep=e=>!remove.has(e),walk=j=>!fill.has(j);
    const before=tile.edges[start-1],after=tile.edges[end];
    const joined=a[0]===b[0] && a[2]===b[2]?[]:[{a,b,lev:0}];
    tile.edges.splice(start,end-start,...joined);
    tile.ground=tile.ground.filter(walk);
    const points=new Set(rim.values());
    const collect=faces=>{
      for(const f of faces) if(!f.lev) { points.add(f.a); points.add(f.b); points.add(f.c); }
    };
    collect(tile.triangles);
    for(const c of cells.values()) {
      if(joined.length && (c.edge.includes(before) || c.edge.includes(after))) c.edge.push(...joined);
      c.edge=c.edge.filter(keep);
      if(c.ground) c.ground=c.ground.filter(walk);
      collect(c.tri);
      delete c.inkTri;
    }
    if(grade) for(const p of points) grade(p);
    for(const pts of fill.values()) pave(tile,cells,...pts);
  }

  // The imported bus lane on Connaught Road Central had a sawtooth
  // kerb running down the lane and a lamp stranded on that kerb.
  function connaughtBusLane(tile,cells,ground,lamps) {
    if(tile.edges[169]?.a[0]!==-2283.18 || tile.edges[242]?.a[0]!==-2282.74) return;
    for(const p of [tile.edges[169].a,tile.edges[242].a]) { p[3]=-.068; p[4]=-.998; }
    flushStrip(tile,cells,ground,169,242,72,p=>{
      const x=p[0]+2279.42,z=p[2]+2604.81;
      const s=.768*x+.64*z,u=.768*z-.64*x-2.25;
      if(s<=-3 || s>=34 || Math.abs(u)>=2.6) return;
      const w=smooth(Math.min((s+3)/7,(34-s)/6,(2.6-Math.abs(u))/1.85));
      p[1]=lerp(p[1],3.748-.004*s+.035*u,w);
    });
    for(const [id,p] of lamps||[]) if(id==='16249' && p)
      p.splice(0,7,-2264.41,3.642,-2594.73,-.645,.764,5.25,1.25);
  }

  // Level the closed strip beside the east portal bus stop without
  // disturbing the real platform or the wall along the underpass.
  function pedderBusStop(tile,cells,ground) {
    if(tile.edges[459]?.a[0]!==-2140.97 || tile.edges[476]?.a[0]!==-2153.38) return;
    flushStrip(tile,cells,ground,459,490,29,p=>{
      const x=p[0]+2152,z=p[2]+2511.96;
      const s=.8757*x+.48285*z,u=.8757*z-.48285*x+1.96;
      if(s<=-5 || s>=18 || Math.abs(u)>=2.1) return;
      const t=smooth(Math.min((s+5)/2.4,(18-s)/3.5,(2.1-Math.abs(u))/1.5));
      p[1]=lerp(p[1],3.658+.0045*s+.028*u,t);
    });
  }

  // The one-lane slip road (OSM 1112252965) and Connaught Road West
  // (1112252975) meet at grade. Finish descending before the hatch.
  function slipHeight(x,y,z,lip=0) {
    const s=.74*(x+4161)-.673*(z+3145),u=.673*(x+4161)+.74*(z+3145);
    if(s<=-30 || s>=43 || u<=-16 || u>=8) return y;
    const w=smooth(Math.min((s+30)/9,(43-s)/9,(u+16)/7,(8-u)/7));
    return lerp(y,Math.min(y,3.684+.004*Math.min(0,x+4170)+1.98*smooth(s/39)+lip),w);
  }
  function saiYingPunMerge(tile,cells,ground,lamps) {
    if(tile.edges[367]?.a[0]!==-4160.96 || tile.edges[410]?.a[0]!==-4160.8) return;
    const vertices=new Set();
    const collect=records=>{
      for(const e of records||[]) if(!e.lev) {
        vertices.add(e.a); vertices.add(e.b);
        if(e.c) vertices.add(e.c);
      }
    };
    collect(tile.edges); collect(tile.triangles); collect(tile.fences);
    for(const cell of cells.values()) {
      collect(cell.edge); collect(cell.tri); collect(cell.fence);
    }
    for(const p of vertices) p[1]=slipHeight(p[0],p[1],p[2]);
    const {v}=ground;
    for(let i=0;i<v.length;i+=5) v[i+1]=slipHeight(v[i],v[i+1],v[i+2],.145);
    for(const [,p] of lamps||[]) if(p && !p[7]) p[1]=slipHeight(p[0],p[1],p[2],.145);
    for(const p of [...tile.signs,...tile.guides]) if(!p.lev) {
      const y=slipHeight(p.x,p.y,p.z,.145);
      for(const e of p.ends||[]) e[1]+=y-p.y;
      p.y=y;
    }
    tile.exposedBases=tile.exposedBases.filter(e=>e.f.a[0]<-4161 || e.f.a[0]>-4149);
    flushStrip(tile,cells,ground,367,410,42);
  }

  // Correct the route elevations before the simulator constructs the
  // lane graph. No graph links or horizontal distances change.
  function profile(data) {
    const roads=new Set([28,591,862,1042,1913,1961,2086,2489,2863,2985,3328,3449,4128,4135,5287]);
    const tram=new Set([815,4263,1961,3089,5350,554,1143,2290,4903]);
    for(const r of data.roads) if(roads.has(r.id) || tram.has(r.id) || r.id===2484) {
      const [x,y,z]=r.points;
      for(let i=0;i<x.length;i++) {
        y[i]=westHeight(x[i],y[i],z[i],r.lev);
        if(!r.lev && tram.has(r.id)) y[i]=tramHeight(x[i],y[i],z[i]);
        if(r.id===2484) y[i]=slipHeight(x[i],y[i],z[i]);
      }
    }
  }

  const exitWalls=new WeakMap();
  function queenStreet(tile,cells,ground,lamps,crowd) {
    const faces=new Set(tile.triangles),edges=new Set(tile.edges),rails=new Set(tile.fences);
    for(const c of cells.values()) {
      for(const f of c.tri) faces.add(f);
      for(const e of c.edge) edges.add(e);
      for(const e of c.fence||[]) rails.add(e);
    }
    const seen=new Set();
    function lower(p,lev,lip=0) {
      if(seen.has(p)) return;
      seen.add(p);
      p[1]=westHeight(p[0],p[1],p[2],lev,lip);
    }
    for(const f of faces) for(const p of [f.a,f.b,f.c]) lower(p,f.lev);
    for(const e of [...edges,...rails]) {
      lower(e.a,e.lev);
      lower(e.b,e.lev);
    }
    const {v}=ground;
    for(let i=0;i<v.length;i+=5) {
      const x=v[i],z=v[i+2],u=westU(x,z);
      // Old kerb triangles under the new ramp must stay below the asphalt.
      const under=x<-3401 && x>-3441 && u>-5.7 && u<14.7;
      v[i+1]=under?street(u)-.1:westHeight(x,v[i+1],z,0,.145);
    }
    for(const [,p] of lamps||[]) if(p && !p[7]) lower(p,0,.145);
    for(const list of [tile.signs,tile.guides,tile.busStops]) for(const p of list||[]) {
      if(p.lev || p.y==null) continue;
      p.y=westHeight(p.x,p.y,p.z,0,p.road?0:.145);
      if(p.id===158 && p.road===2086) p.ends[0][1]=street(-5.6)+.145;
      for(const q of p.queue||[]) q.y=westHeight(q.x,q.y,q.z,0,.145);
    }
    for(const r of crowd?.routes||[]) if(!r.bridge) for(const p of r.points) lower(p,0,.145);

    // The broken street and ramp share several triangles, including a
    // second set of clipped render faces. Remove both representations
    // and the collision/paint copies. Keep the three intact outer rims.
    const edge=tile.edges;
    if(tile.i!==-27 || edge[416]?.a[0]!==-3401.93 || edge[719]?.a[0]!==-3428.49) return;
    const keep=f=>![f.a,f.b,f.c].some(([x,,z])=>{
      const u=westU(x,z);
      return x<=-3406 && x>=-3435 && (f.lev?u>-6 && u<12.25:u>=-5.45 && u<14.68);
    });
    const keepRail=e=>!(e.lev===0 && e.k===0 && e.a[0]<-3387 && e.a[0]>-3456 &&
      Math.abs(westU(e.a[0],e.a[2])+5)<.45);
    tile.triangles=tile.triangles.filter(keep);
    tile.fences=tile.fences.filter(keepRail);
    if(tile.apron?.length===198 && tile.apron[0]===453) tile.apron=[];
    tile.retaining=tile.retaining.filter(([[x,,z]])=>x<-3436 || x>-3392 || Math.abs(westU(x,z)-4)>10);
    for(const c of cells.values()) {
      c.tri=c.tri.filter(keep);
      if(c.fence) c.fence=c.fence.filter(keepRail);
      delete c.inkTri;
    }
    for(const [a,b] of [[140,167],[416,445],[546,555],[577,580],[618,666],[705,718]])
      for(let i=a;i<=b;i++) edge[i].medianInternal=true;
    const rim=i=>edge[i].a.slice(0,3);
    const point=(x,u,exit=false)=>[x,exit?exitHeight(x,u):street(u),westU(x,0)-u];
    const groundPoint=(x,z)=>[x,street(westU(x,z)),z];

    // Restore the missing top of the through street and the straight
    // left parapet of the upper viaduct. These used to meet in midair.
    const ab=edge[704];
    ab.b=edge[719].a;
    for(const p of [ab.a,ab.b,edge[703].b]) { p[3]=-.0975; p[4]=.9952; }
    for(const c of cells.values()) if(c.edge.includes(edge[719]) && !c.edge.includes(ab)) c.edge.push(ab);
    stitch(tile,cells,[rim(704),rim(719)],[[-3419.725,10.637,-3160.882],[-3424.325,10.656,-3161.015]],false,1);
    const divider=[rim(416),point(-3411,4.5),point(-3420,4.66),point(-3429,4.83),rim(556)];
    const right=[rim(168),point(-3411,11.95),point(-3420,12),point(-3429,12.04),rim(140)];
    stitch(tile,cells,divider,right,false);
    pave(tile,cells,divider.at(-1),right.at(-1),groundPoint(-3440.762,-3156.803));

    const shop=[rim(446),point(-3411,-4.35),point(-3420,-4.55),point(-3427,-4.83),rim(577)];
    const kerb=[[-3405.222,-3134.861],[-3409.84,-3135.03],[-3414.99,-3138.814],
      [-3418.419,-3139.19],[-3424.306,-3135.807],[-3429.439,-3136.447],
      [-3431.351,-3141.337],[-3433.218,-3140.093]].map(p=>groundPoint(...p));
    stitch(tile,cells,shop,kerb,false);

    // Close the two old cutouts in the pavement. Register the fill
    // with the same terrain cells used for contact and wheel height.
    function slab(a,b,c,d) {
      footway(tile,cells,ground,a,b,c);
      footway(tile,cells,ground,a,c,d);
    }
    const below=(x,u)=>[x,street(u)-.095,westU(x,0)-u];
    slab(below(-3391,-5.6),below(-3438,-5.6),below(-3438,5.4),below(-3391,5.4));
    const top=p=>[p[0],4.209,p[2]];
    const island=right.map(top);
    for(let i=1;i<island.length;i++) {
      const a=island[i-1],b=island[i];
      const opp=p=>[p[0],4.209,westU(p[0],0)-15.41-.007*(p[0]+3363)];
      slab(a,b,opp(b),opp(a));
      tile.retaining.push([right[i-1],right[i],b,a]);
    }

    const left=[rim(633)],outer=[rim(660)];
    for(const [x,a,b] of [[-3409,-3.87,4.12],[-3414,-3.96,4.18],[-3419,-4.08,4.24],
        [-3424.95,-4.28,4.31],[-3431,-4.51,4.42]]) {
      left.push(point(x,a,true));
      outer.push(point(x,b,true));
    }
    left.push(rim(581));
    outer.push(rim(546));
    for(let i=1;i<left.length-1;i++) {
      const lev=i<=4?1:0;
      pave(tile,cells,left[i-1],outer[i-1],left[i],lev,true);
      pave(tile,cells,left[i],outer[i-1],outer[i],lev,true);
    }
    const nose=point(-3435.659,westU(-3435.659,-3148.618),true);
    pave(tile,cells,left[5],outer[5],nose,0,true);
    pave(tile,cells,left[5],left[6],nose,0,true);
    pave(tile,cells,outer[5],outer[6],nose,0,true);

    // Both retaining walls follow the ramp down to their original
    // landings. Anchor their outer faces at the lower street level.
    left.push(rim(582),rim(583),point(-3450,-5.09,true),point(-3456,-5.11,true),point(-3460.3,-4.34,true));
    outer.push(rim(545),point(-3448,4.69,true),point(-3455,4.62,true),point(-3462,4.54,true),
      point(-3469,4.45,true),point(-3474,4.4,true));
    // End the open span behind the last pier. The automatic skirts
    // previously switched between ground and soffit at each corner,
    // leaving triangular fins on both sides of the 3328 pavement.
    left.unshift(rim(618),rim(619),rim(620),rim(621),rim(627),rim(630));
    outer.unshift(rim(667),rim(666),rim(665),rim(664),rim(663));
    const wall=(path,side)=>path.map(([x,y,z],i)=>concreteProfile.map(([u,h],j)=>{
      const w=side*u*(i===0?1:.86);
      return [x+.09*w,j===6?y-.76:y+h,z-w];
    }));
    const walls=[wall(left,-1),wall(outer,1)];
    const foot=p=>[p[0],street(westU(p[0],p[2]))-.32,p[2]];
    const a=walls[0][2][6],b=walls[1][2][6];
    tile.retaining.push([foot(a),foot(b),b,a]);
    for(const rows of walls) for(let i=3;i<rows.length;i++) {
      const p=rows[i-1][6],q=rows[i][6];
      if(q[1]<foot(q)[1] && p[1]<foot(p)[1]) continue;
      tile.retaining.push([foot(p),foot(q),q,p]);
    }
    exitWalls.set(tile,walls);
  }

  // At Cotton Tree Drive the kerb turned back underneath the flyover,
  // leaving a rectangular pocket of asphalt in the traffic island.
  // Extend the footway to the turn lane, following its original surface
  // triangles so the kerb foot, tyres and pavement all meet on the slope.
  const cottonTree=[
    [-1688.69,-2323.55],[-1685.22,-2321.08],[-1681.57,-2318.31],
    [-1679.55,-2316.63],[-1678.05,-2315.12],[-1676.86,-2313.58],
    [-1675.82,-2311.75],[-1675.03,-2309.62],[-1674.85,-2308.78],
    [-1674.98,-2308.16],[-1675.42,-2307.72],[-1676.16,-2307.38],
    [-1679.66,-2306.28]
  ];
  function cottonTreeIsland(tile,cells,ground) {
    if(tile.edges[56]?.a[0]!==-1688.69 || tile.edges[44]?.a[0]!==-1679.66) return;
    const top=([x,y,z])=>[x,y+.145,z];
    const old=new Set(tile.edges.slice(44,56));
    const removed=new Set(),surface=[],pavement=[];
    const rim=[...cottonTree,[-1694,-2306.28],[-1694,-2323.55]];
    const cuts=rim.map(([x,z],i)=>{
      const [a,b]=rim[(i+1)%rim.length];
      return p=>(a-x)*(p[2]-z)-(b-z)*(p[0]-x);
    });
    const fan=(list,poly)=>{
      for(let i=2;i<poly.length;i++) list.push([poly[0],poly[i-1],poly[i]]);
    };
    const faces=new Set(tile.triangles);
    for(const c of cells.values()) for(const f of c.tri) faces.add(f);
    for(const f of faces) {
      if(f.lev) continue;
      let poly=[f.a,f.b,f.c];
      if(poly.every(p=>p[0]<-1694) || poly.every(p=>p[0]>-1674) ||
          poly.every(p=>p[2]<-2323.55) || poly.every(p=>p[2]>-2306.28)) continue;
      const spare=[];
      for(const side of cuts) {
        const inside=[],outside=[];
        let a=poly.at(-1),u=side(a);
        for(const b of poly) {
          const v=side(b);
          if((u<0)!==(v<0)) {
            const p=a.map((n,i)=>lerp(n,b[i],u/(u-v)));
            inside.push(p); outside.push(p);
          }
          (v<0?outside:inside).push(b);
          a=b; u=v;
        }
        fan(spare,outside);
        poly=inside;
        if(poly.length<3) break;
      }
      if(poly.length<3) continue;
      removed.add(f);
      surface.push(...spare);
      fan(pavement,poly);
    }
    tile.triangles=tile.triangles.filter(f=>!removed.has(f));
    tile.edges=tile.edges.filter(e=>!old.has(e));
    for(const c of cells.values()) {
      c.tri=c.tri.filter(f=>!removed.has(f));
      c.edge=c.edge.filter(e=>!old.has(e));
      delete c.inkTri;
    }
    for(const pts of surface) pave(tile,cells,...pts);
    for(const pts of pavement) footway(tile,cells,ground,...pts.map(top));
    // Take the breakpoints from the clipped faces, including intermediate
    // changes in gradient where the kerb crosses a triangle edge.
    const vertices=new Set(pavement.flat());
    for(let j=1;j<cottonTree.length;j++) {
      const [x,z]=cottonTree[j-1],[a,b]=cottonTree[j];
      const d=distance(cottonTree[j-1],cottonTree[j]),dx=(a-x)/d,dz=(b-z)/d;
      const along=p=>(p[0]-x)*dx+(p[2]-z)*dz;
      const pts=[...vertices].filter(p=>Math.abs(cuts[j-1](p))<1e-5 && along(p)>-1e-5 && along(p)<d+1e-5)
        .sort((p,q)=>along(q)-along(p)).map(p=>[...p,-dz,dx,.145]);
      for(let i=1;i<pts.length;i++) {
        const a=pts[i-1],b=pts[i];
        if(along(a)-along(b)<1e-5) continue;
        const edge={a,b,lev:0};
        tile.edges.push(edge);
        for(let ix=Math.floor((Math.min(a[0],b[0])-8)/16);ix<=Math.floor((Math.max(a[0],b[0])+8)/16);ix++)
          for(let iz=Math.floor((Math.min(a[2],b[2])-8)/16);iz<=Math.floor((Math.max(a[2],b[2])+8)/16);iz++)
            cells.get(ix*4096+iz)?.edge.push(edge);
      }
    }
  }

  // The low island on Harcourt Road forks into two thin kerbs just
  // before the flyover. Retire the outer spur and carry the barrier
  // from the island up to the first complete section of parapet.
  function harcourtSplit(tile,cells,ground) {
    if(tile.edges[189]?.a[0]!==-1720.52 || tile.edges[206]?.a[0]!==-1721.38) return;
    flushStrip(tile,cells,ground,189,206,16);
    cottonTreeIsland(tile,cells,ground);
  }

  // The imported 15 m barrier was beside its kerb and left the bridge
  // pier unguarded. Replace it from island to island on Connaught Road.
  function queenVictoriaMedian(tile,cells,ground) {
    if(tile.edges[475]?.a[0]!==-2396.21 || tile.fences[14]?.a[0]!==-2392.76) return;
    const old=new Set(tile.fences.slice(14,18));
    const keep=e=>!old.has(e);
    tile.fences=tile.fences.filter(keep);
    for(const c of cells.values()) if(c.fence) c.fence=c.fence.filter(keep);
    flushStrip(tile,cells,ground,475,492,15);
  }

  // Lamps on the lower streets were projected through the viaduct.
  // Use the short bracket for the underpass, including distant views.
  const underpass=new Set(['42790','23396','30395','30397','51573','51574','43839','39390']);
  function prepare(tile,cells,ground,lamps,crowd) {
    if(tile.i===-14 && tile.j===-19) harcourtSplit(tile,cells,ground);
    if(tile.i===-19 && tile.j===-22) queenVictoriaMedian(tile,cells,ground);
    if(tile.i===-33 && tile.j===-25) saiYingPunMerge(tile,cells,ground,lamps);
    if(tile.i===-18 && tile.j===-21) connaughtBusLane(tile,cells,ground,lamps);
    if(tile.i===-17 && tile.j===-20) pedderBusStop(tile,cells,ground);
    if((tile.i===-31 || tile.i===-30) && tile.j===-25) connaughtBank(tile,cells,ground);
    if(tile.i>=-29 && tile.i<=-26 && tile.j===-25) queenStreet(tile,cells,ground,lamps,crowd);
    if(tile.i>=-26 && tile.i<=-24 && (tile.j===-25 || tile.j===-24)) tramStreet(tile,cells,ground,lamps,crowd);
    if((tile.i===-29 || tile.i===-28) && tile.j===-25) {
      wilmerIsland(tile,cells,ground);
      wilmerLane(tile,cells,ground);
    }
    if((tile.i===-26 || tile.i===-27) && tile.j===-25) rumseyShoulder(tile,cells);
    if((tile.i===-26 || tile.i===-27) && tile.j===-25) queenBay(tile,cells,ground);
    if((tile.i===-28 || tile.i===-27) && tile.j===-25) queenMedian(tile,cells,ground);
    if(tile.i===-18 && tile.j===-24) rumseyMerge(tile,cells);
    if(tile.i===-21 && tile.j===-23) connaughtRise(tile,cells,ground);
    if(tile.i===-18 && (tile.j===-24 || tile.j===-23)) westboundMouth(tile,cells);
    // Rumsey Street. The detailed bridge omits the first three parapet
    // sections beside the glass facade. Keep the surveyed wall visible
    // when the bridge loads, without duplicating its collision faces.
    if(tile.i===-24 && tile.j===-25) {
      for(const e of tile.edges)
        if(e.cover==='I331151634707063A0S3' && e.lev===1 && e.a[0]>=-2988.22 &&
            e.a[0]<=-2978.1 && e.a[2]>=-3079.95 && e.a[2]<=-3076.54) delete e.cover;
    }
    if(tile.i===-28 && tile.j===-25) connaughtApproach(tile,cells,ground,lamps);
    if(tile.i===-19 && tile.j===-24) westboundSplit(tile);
    if(tile.i===-34 && tile.j===-25) harbourParapet(tile);
    if((tile.i===-33 && (tile.j===-25 || tile.j===-26)) || (tile.i===-32 && tile.j===-26))
      connaughtDecks(tile,cells);
    for(const [id,p] of lamps||[]) {
      if(!p || p[7]!==0 || !underpass.has(id)) continue;
      p[5]=id==='43839'?2.85:5.32;
      p[6]=.526;
    }
    const layer=tiles.get(tile.key);
    if(!layer) return;
    if(tile.i===-36&&tile.j===-24)
      patchDeck(tile,cells,[-4599.25,10.82,-3031.54],5,(x,z)=>x>-4601&&x<-4598&&z>-3033&&z<-3029);
    if(tile.i===-13&&tile.j===-18)
      patchDeck(tile,cells,[-1616.36,8.09,-2246.82],7,(x,z)=>x>-1618&&x<-1614&&z>-2249&&z<-2245);
    if(tile.i===-39&&tile.j===-24) reshape(tile,cells,ground);
    const split=tile.i===-37&&tile.j===-24;
    for(const e of tile.edges) {
      if(tile.i===10 && tile.j===-28 && mergeEdge(e)) {
        e.medianInternal=true;
        stats.retired++;
        continue;
      }
      if(e.lev!==1) continue;
      const x=e.a[0],z=e.a[2];
      if(covered(e,layer.retire) || (split&&x>-4614&&x<-4609&&z>-3030&&z<-3027) ||
          (x>-4312&&x<-4309&&z>-3111&&z<-3108) ||
          (x>-4297&&x<-4294&&z>-3117&&z<-3114)) {
        e.medianInternal=true;
        stats.retired++;
      }
    }
    if(layer.retire.length&&tile.fences) {
      tile.fences=tile.fences.filter(e=>e.lev!==1||e.k!==2||!covered(e,layer.retire));
    }
    (tile.fences??=[]).push(...layer.rails);
    stats.spans+=layer.rails.length;
  }

  function build(mesh,tile,solid) {
    const walls=exitWalls.get(tile);
    if(walls) {
      const close=(a,b)=>solid.wall([a[0],a[2]],[b[0],b[2]],3.2,Math.max(a[1],b[1])+.76);
      for(const rows of walls) {
        drawParapet(mesh,solid,rows);
        for(let i=3;i<rows.length;i++) close(rows[i-1][6],rows[i][6]);
      }
      close(walls[0][2][6],walls[1][2][6]);
    }
    const parapet=parapets.get(tile);
    if(parapet) drawParapet(mesh,solid,parapet);
    const layer=tiles.get(tile.key);
    if(!layer) return;
    if(tile.i===10 && tile.j===-28) mergeBase(mesh,solid);
    for(const {a,b} of layer.walls) {
      for(const side of [-.35,.35]) {
        const face=p=>[p[0]+side*p[3],p[2]+side*p[4]];
        solid.wall(face(a),face(b),Math.min(a[1],b[1])-.12,Math.max(a[1],b[1])+.84);
      }
    }
    const shoulder=[.41,.42,.41],edge=[.53,.53,.5];
    for(const {a,b,base,start,end} of layer.bases) {
      const point=(p,side,h)=>[p[0]+side*p[3]*base,p[1]+h,p[2]+side*p[4]*base];
      const row=p=>[point(p,-1,-.2),point(p,-1,.105),point(p,1,.105),point(p,1,-.2)];
      const u=row(a),v=row(b);
      for(let i=0;i<3;i++) mesh.quad(u[i],v[i],v[i+1],u[i+1],i===1?shoulder:edge);
      if(start) mesh.quad(...u,edge);
      if(end) mesh.quad(...v.reverse(),edge);
    }
  }

  // The two outside strokes of the Western Harbour split meet 15 m
  // before the first imported chevron. Continue the pattern down to the
  // narrow end. Distances are along and across the incoming viaduct.
  function splitPaint() {
    const point=(s,u)=>[-4301.05+.94414946*s+.32951751*u,
      -3117.34-.32951751*s+.94414946*u];
    const outline=pts=>({lev:1,code:'1109',offset:0,pts,paintPts:pts});
    const marks=[];
    for(const s of [6.9,10.2,13.5]) {
      const left=.14-.12*s,right=.026-.04*s,w=right-left;
      const middle=(left+right)*.5;
      const a=point(s,left),b=point(s-w*.42,middle),c=point(s,right);
      const d=point(s+.42,left-.05),e=point(s-w*.42+.42,middle-.03),f=point(s+.42,right-.017);
      marks.push(a,b,e,a,e,d,b,c,f,b,f,e);
    }
    return [
      outline([[-4302.17,-3117],[-4299.52,-3117.92]]),
      outline([[-4337.48,-3100.12],[-4325,-3104.83],[-4312,-3110.18],
        [-4297,-3116.04],[-4282,-3122.32],[-4268,-3128.28],[-4250,-3135.15],
        [-4235,-3141.17],[-4220,-3147.72],[-4207,-3154.32],[-4201,-3157.3]]),
      {lev:1,code:'hatchWhite',pts:marks,offset:0}
    ];
  }
  const split=splitPaint();
  const guide=(lev,pts)=>({lev,code:'1109',pts,paintPts:pts,offset:0});

  // Pedder Street Underpass. Each bore carries two lanes (OSM 28275393
  // and 25608023). The eastbound bore has two overlapping route records,
  // so use the wall midpoints and the surveyed paint ends at the portals.
  // Columns are x, z and distance from the divider to each edge line.
  const pedderMarks=new Map();
  function pedderBore(anchors) {
    const path=curve(anchors);
    for(const side of [-1,0,1]) {
      const line=path.map(([x,z,w],i)=>{
        const a=path[i-1]||path[i],b=path[i+1]||path[i];
        const k=side*w/distance(a,b);
        return [x+k*(a[1]-b[1]),z+k*(b[0]-a[0])];
      });
      // Stop the edge paint inside the portals. Only the divider continues
      // to the surface survey, which changes level at a different station.
      let last;
      for(let i=side?2:1;i<line.length-(side?1:0);i++) {
        const a=line[i-1],b=line[i],k=key((a[0]+b[0])/2,(a[1]+b[1])/2);
        if(!pedderMarks.has(k)) pedderMarks.set(k,[]);
        const marks=pedderMarks.get(k);
        if(marks!==last) marks.push({...guide(-1,[a]),code:side?'1109':'1001'});
        marks.at(-1).pts.push(b);
        last=marks;
      }
    }
  }
  pedderBore([[-2269.72,-2574.93,4.65],[-2261.5,-2567.45,4.65],[-2253.3,-2560.25,4.6],
    [-2245.02,-2553.09,4.55],[-2236.65,-2546.21,4.5],[-2228.01,-2539.64,4.45],
    [-2219.17,-2533.46,4.35],[-2209.87,-2527.67,4.34],[-2200.54,-2522.05,4.38],
    [-2191.08,-2516.81,4.35],[-2181.29,-2512.05,4.3],[-2171.39,-2507.36,4.3],
    [-2161.67,-2503.02,4.3]]);
  pedderBore([[-2165.78,-2492.83,3.2],[-2175.6,-2497.7,3.35],[-2185.6,-2502.42,3.4],
    [-2195.59,-2507.19,3.4],[-2205.08,-2512.56,3.4],[-2223.8,-2524.13,3.4],
    [-2233.16,-2529.92,3.37],[-2242.52,-2536.03,3.3],[-2250.86,-2542.87,3.37],
    [-2259.18,-2550.07,3.4],[-2267.5,-2557.27,3.4],[-2277.5,-2566.4,3.4]]);

  // End each arm on the same surveyed point used by its outline. The
  // point of the V moves back in proportion to the width at that station.
  function chevrons(rows,dir) {
    const strokes=[guide(0,rows.map(r=>r[0])),guide(0,rows.map(r=>r[1]))];
    for(const [a,b] of rows.slice(1,-1)) {
      const tip=[(a[0]+b[0])/2+dir*.46*(b[1]-a[1]),(a[1]+b[1])/2+dir*.46*(a[0]-b[0])];
      strokes.push({lev:0,code:'1036',pts:[a,tip,b],offset:0});
    }
    return strokes;
  }
  const westMarks=chevrons([
    [[-2330.62,-2974.54],[-2331.7,-2972.08]],
    [[-2328.48,-2973.84],[-2329.32,-2971.38]],
    [[-2325.77,-2972.91],[-2326.56,-2970.57]],
    [[-2323.06,-2971.92],[-2323.79,-2969.76]],
    [[-2320.36,-2970.92],[-2321.04,-2968.96]],
    [[-2317.65,-2969.88],[-2318.28,-2968.15]],
    [[-2314.96,-2968.84],[-2315.53,-2967.34]],
    [[-2312.27,-2967.78],[-2312.78,-2966.52]],
    [[-2309.59,-2966.7],[-2310.03,-2965.68]],
    [[-2306.91,-2965.63],[-2307.27,-2964.84]],
    [[-2304.23,-2964.55],[-2304.51,-2963.96]],
    [[-2301.55,-2963.46],[-2301.74,-2963.04]],
    [[-2295.4,-2960.88],[-2295.4,-2960.88]]
  ],1);
  westMarks.push(guide(1,[[-2330.84,-2975.48],[-2328.91,-2974.87],[-2325.88,-2973.85],
    [-2320.61,-2971.89],[-2313.52,-2969.15],[-2308.94,-2967.31],[-2304.37,-2965.47],
    [-2299.79,-2963.62],[-2296.84,-2962.38],[-2292.27,-2960.3],[-2285.7,-2957.32]]));

  const approachMarks=chevrons(Array.from({length:18},(_,i)=>{
    const t=i/17,x=lerp(-3536.86,-3497.2,t);
    return [[x,lerp(-3182.25,-3180.94,t)],[x,lerp(-3182.25,-3178.97,t)]];
  }),-1);
  // Continue the right edge through the change of level. The clipper
  // cuts the two strokes against the ground and deck triangles.
  const join=[[-3497.2,-3180.94],[-3493,-3180.8]];
  approachMarks.push(guide(0,join),guide(1,[...join,[-3485,-3180.22],[-3474,-3179.54],
    [-3461,-3179.02],[-3450,-3178.74],[-3435.33,-3178.4]]),
    guide(0,[[-3497.2,-3178.97],[-3491.5,-3178.64],[-3481.27,-3177.84],
      [-3471.04,-3177.05],[-3455.69,-3175.85]]));

  // Distance along the retaining wall and lateral offset up the ramp.
  // Close the V's before the nose and carry only the inclined strokes
  // along the shoulder, through to the first elevated section.
  function risePaint() {
    const xy=(s,k)=>[-2565.23-.855*s+.518*k,-2879.8-.518*s-.855*k];
    const lane=s=>1.42+.023*s;
    const tip=[-2542.6,-2868.06];
    const rows=[[tip,tip]];
    for(let s=-20;s<=-2;s+=3.6) {
      const a=xy(s,1.42),b=xy(s,-.67-.09*s);
      rows.push([a,b]);
    }
    rows.push([xy(0,1.42),xy(0,-.67)]);
    const marks=chevrons(rows,1);
    marks.push(guide(0,[xy(0,1.42),xy(49,lane(49)),[-2623.19,-2918.39]]),
      guide(0,[xy(0,-.67),xy(5,-.7)]));
    for(let i=0;i<=20;i++) {
      const s=1.4+3.19*i,t=s+1.3+.019*s;
      marks.push(guide(0,[xy(s,.16),xy(t,lane(t))]));
    }
    return marks;
  }
  const riseMarks=risePaint();
  const mergeMarks=chevrons([
    [[-2284.17,-2986.92],[-2285.15,-2984.73]],
    [[-2281.45,-2985.51],[-2282.68,-2983.58]],
    [[-2278.81,-2984.13],[-2280.3,-2982.5]],
    [[-2276.42,-2982.86],[-2277.61,-2981.24]],
    [[-2274.12,-2981.59],[-2275.01,-2980.03]],
    [[-2271.79,-2980.3],[-2272.58,-2978.92]],
    [[-2269.3,-2978.89],[-2270.17,-2977.79]],
    [[-2266.96,-2977.59],[-2267.67,-2976.6]],
    [[-2264.62,-2976.28],[-2265.19,-2975.43]],
    [[-2262.26,-2974.97],[-2262.71,-2974.2]],
    [[-2259.85,-2973.6],[-2260.22,-2973]],
    [[-2257.52,-2972.2],[-2257.76,-2971.73]],
    [[-2251.91,-2968.78],[-2251.91,-2968.78]]
  ],-1).flatMap(l=>[l,{...l,lev:1}]);

  // Start the centre line at the split and keep both westbound lanes
  // to the right of the bus cage. Return to the existing dashes once
  // the raised median reaches full width.
  function queenPaint(tile) {
    const xy=(x,u)=>[x,westU(x,0)-u];
    const line=(l,pts)=>({...l,pts,paintPts:pts});
    const lines=[];
    for(const l of tile.lines) {
      const [x,z]=l.pts[0];
      if(!l.lev && x===-3327.3 && z===-3145.24 && (l.code==='1109' || l.code==='ULSTUD18')) continue;
      if(!l.lev && l.code==='1101') {
        if(x===-3298.54 && z===-3141.1) {
          lines.push(line(l,[l.pts[0],xy(-3313,6.53),xy(-3326,6.77),[-3337.4,-3145.35]]));
          continue;
        }
        if(x===-3362.89 && z===-3149.15) {
          lines.push(line(l,[xy(-3308,9.96),xy(-3324,10.35),xy(-3340,10.79),xy(-3354,11.09),
            xy(-3363,11.23),xy(-3367,11.21),xy(-3371,10.99),xy(-3375,10.45),
            xy(-3382,9.26),xy(-3388,8.71),...l.pts.slice(1)]));
          continue;
        }
      }
      lines.push(l);
    }
    return {...tile,lines};
  }

  // Keep the lane separators clear of the new outer kerb. The fourth
  // dash starts only after the carriageway is wide enough for a car.
  function wilmerPaint(tile) {
    const xy=(x,u)=>[x,wilmerU(x,0)-u];
    const line=(l,pts)=>({...l,pts,paintPts:pts});
    const lines=[];
    for(const l of tile.lines) {
      const [x,z]=l.pts[0];
      if(l.lev) { lines.push(l); continue; }
      if((l.code==='1109' && (x===-3582.79 || x===-3594.78)) ||
          l.code==='URSTUD9' && x===-3578.1 || l.code==='1104' && x===-3531.94) continue;
      if(l.code==='1109' && x===-3569.95) {
        lines.push(line(l,[[-3569.95,-3165.7],[-3561.92,-3165.3],[-3553.65,-3165.05],
          [-3539.3,-3164.92],[-3520,-3164.55],[-3507.44,-3163.85],
          [-3490,-3162.98],[-3474.2,-3162.06]]));
        lines.push(guide(0,[[-3569.95,-3165.7],[-3575.97,-3165.92],[-3578.75,-3166.16],
          [-3580.98,-3166.84],[-3583.7,-3167.68],[-3589.13,-3169.8],[-3591.85,-3170.66],
          [-3594.57,-3171.32],[-3600,-3172.01],[-3610.88,-3172.72]]));
        continue;
      }
      if(l.code==='1109' && x===-3457.62) {
        lines.push(line(l,[l.pts[0],l.pts[1],[-3519.5,-3149.72],[-3548.55,-3151.36],
          [-3552,-3151.5],[-3557,-3151.6],[-3562.96,-3151.73],[-3571,-3152.12],
          [-3583,-3153.14],[-3587.92,-3153.635]]));
        continue;
      }
      if(l.code==='1104' && x===-3537.13) {
        lines.push(line(l,[l.pts[0],xy(-3545,-4.35),xy(-3555,-5.13),xy(-3567,-5.56),
          xy(-3579,-5.62),xy(-3588,-5.44),xy(-3598,-4.73),xy(-3604,-4.06)]));
        continue;
      }
      if(l.code==='1104' && x===-3525.18) {
        lines.push(line(l,[l.pts[0],xy(-3535,-.19),xy(-3545,-1.18),xy(-3555,-1.84),
          xy(-3568,-2.08),xy(-3578,-2.11),xy(-3584.9,-1.98)]));
        continue;
      }
      if(l.code==='1101' && x===-3526.38) {
        lines.push(line(l,[l.pts[0],xy(-3538,2.43),xy(-3550,1.91),xy(-3561,1.56),
          xy(-3574,1.35),xy(-3584.83,1.51)]));
        continue;
      }
      if(l.code==='1101' && (x===-3584.83 || x===-3584.9)) {
        const u=x===-3584.83?1.51:-1.98;
        lines.push(line(l,[xy(x,u),xy(-3596,u+.54),xy(-3605,u+1.05),
          xy(-3615,u+1.04),...l.pts.slice(1)]));
        continue;
      }
      if(l.code==='1101' && x===-3584.76) {
        lines.push(line(l,[xy(-3594.6,5.49),xy(-3607,5.88),...l.pts.slice(1)]));
        continue;
      }
      lines.push(l);
    }
    return {...tile,lines};
  }

  function tramPaint(tile) {
    const lines=tile.lines.map(l=>{
      if(l.lev) return l;
      const x=l.pts[0][0];
      let pts;
      if(l.code==='1106' && x===-3292.05) {
        pts=[[-3291.05,-3121.81],...l.pts.slice(1)];
      } else if(l.code==='1001' && x===-3247.2) {
        pts=curve([[-3247.2,-3114.98],[-3254,-3116.79],[-3264,-3119.63],[-3270,-3121.36],
          [-3275,-3122.48],[-3280,-3123],[-3284,-3122.83],[-3288,-3122.17],[-3292.35,-3120.59]]);
      } else if(l.code==='1104' && x===-3245.48) {
        pts=[[-3245.48,-3114.52],[-3204,-3103.47],[-3174,-3095.34]];
      } else if(l.code==='1104' && Math.abs(x+3173.99)<.01) {
        pts=[[-3174,-3095.34],[-3134,-3084.55],[-3104,-3076.46],[-3069.53,-3067.14]];
      } else if(l.code==='1104' && Math.abs(x+3069.53)<.01) {
        pts=[[-3069.53,-3067.14],[-3054,-3062.97],l.pts.at(-1)];
      } else return l;
      return {...l,pts,paintPts:pts};
    });
    return {...tile,lines};
  }

  // The surface survey along Lung Wo Road also picked up the bypass
  // edge and its studs. The stripe cuts through the divider at the
  // underpass and leaves barely a metre in the westbound right lane.
  // Keep the two surface lanes parallel past the Expo Drive merge.
  const lungWoEdge=[
    [-834,-2446.84],[-846,-2446.70],[-857,-2446.54],[-872.4,-2446.48],
    [-879.3,-2446.50],[-890.9,-2446.87],[-911,-2447.62],[-936.06,-2448.55],
    [-947.9,-2448.88],[-961.1,-2449.06],[-985.3,-2449.20],[-1009.5,-2449.42],
    [-1024.54,-2449.78],[-1042,-2450.62],[-1060.9666666666667,-2451.7333333333336]
  ];
  function waterfrontPaint(tile) {
    const lines=tile.lines.filter(l=>{
      if(l.lev!==0 || !l.pts?.length) return true;
      const [x,z]=l.pts[0];
      // Expo Drive. The imported chevrons cross the double yellow
      // kerb line and extend onto the promenade. Include both tiles.
      if(z<-2472 && z>-2476 && x>=-1030.33 && x<=-983.47 &&
          (l.code==='1036' || l.code==='ULSTUD9')) return false;
      if(l.code==='1109' && [-897.92,-794.32,-655.15,-537.92].includes(x)) return false;
      if(l.code==='URSTUD18' && [-908.71,-782.48,-674.02,-533.1].includes(x)) return false;
      return true;
    });
    if(tile.i===-8) lines.push(guide(0,lungWoEdge.slice(6)));
    if(tile.i===-7) lines.push(guide(0,lungWoEdge.slice(0,7)));
    return {...tile,lines};
  }

  // Fleming Road. The one-way ramps meet at the crest. The shared
  // bridge is two-way until the second southbound lane opens on the
  // Lockhart Road approach (OSM 1253301688, 1253301689, 454449770).
  function flemingPaint(tile) {
    const north=tile.j===-18;
    const lines=tile.lines.filter(l=>{
      if(!l.pts?.length) return true;
      const [x,z]=l.pts[0];
      if(north) {
        // These small eight-sided survey outlines were being dashed
        // like traffic lanes along the foot of the ramp.
        if(!l.lev && l.code==='1104' && l.pts.length===9 &&
            x>-560 && x<-553 && z>-2239 && z<-2189) return false;
        return l.lev!==1 || ![-560.58,-554.39,-555.17].includes(x);
      }
      return l.lev!==1 || ![-566.54,-558.64,-558.96,-564.04,-555.75,-555.55,-542.34,
        -543.41,-542.04].includes(x);
    });
    const mark=(code,pts)=>lines.push({...guide(1,pts),code});
    const seam=[-554.85,-2176.3];
    if(north) {
      mark('1040',[[-561.12,-2237.47],[-560.14,-2229],[-557.77,-2208],
        [-555.59,-2189],[-554.96,-2183],[-554.79,-2180],seam]);
    } else {
      // Close the gap between the ramp stripes and the rounded nose
      // of the central island, then join the two-way centre lines.
      mark('1109',[[-558.69,-2176.3],[-558.64,-2172],[-558.78,-2166],
        [-559.11,-2160],[-559.46,-2154],[-559.70,-2149.56],
        [-559.81,-2149.11],[-560.03,-2148.73],[-560.26,-2148.34]]);
      mark('1109',[[-566.54,-2175.1],[-565.28,-2166.04],[-564.24,-2159.63],
        [-563.15,-2154.28],[-562.49,-2151.87],[-562.06,-2150.63],
        [-561.55,-2149.58],[-561.08,-2148.83],[-560.56,-2148.34]]);
      // Carry the yellow lines past the footbridges, following the
      // actual railing instead of the oversized imported deck.
      mark('1040',[seam,[-554.98,-2169],[-555.21,-2158],[-555.49,-2146],
        [-555.65,-2137],[-555.63,-2132],[-555.15,-2126],[-554.23,-2118],
        [-553.31,-2110],[-552.39,-2102],[-551.48,-2094],[-551.03,-2091],
        [-549.54,-2087.07],[-548.49,-2083.93],[-547.06,-2076.47],[-546.34,-2073.35],
        [-545.22,-2068.29],[-544.56,-2065.15],[-543.78,-2061.6],[-543.07,-2058.06],
        [-542.71,-2055.2],[-542.53,-2053.35]]);
      mark('1040',[[-564.75,-2142],[-563.83,-2138.2],[-562.91,-2133.71],[-562.09,-2128],[-560.98,-2119],
        [-559.88,-2110],[-558.68,-2101],[-557.56,-2092],[-556.31,-2083],
        [-555.22,-2074],[-554.03,-2065],[-552.93,-2056]]);
      mark('1001',[[-560.41,-2148.34],[-559.64,-2140],[-558.87,-2133],
        [-557.99,-2125],[-556.71,-2114],[-555.32,-2103],[-554.02,-2093],
        [-552.76,-2084],[-551.57,-2075],[-550.39,-2066],[-549.1,-2056.55]]);
      return {...tile,lines,symbols:tile.symbols.map(s=>{
        if(s.lev!==1) return s;
        if(s.code==='1027' && s.x===-545.39) return {...s,x:-545.60};
        if(s.code==='1017' && s.x===-548.89) return {...s,x:-548.16};
        return s;
      })};
    }
    return {...tile,lines};
  }

  function paint(tile) {
    if(tile.j===-20 && tile.i>=-9 && tile.i<=-5) tile=waterfrontPaint(tile);
    if(tile.i===-5 && (tile.j===-18 || tile.j===-17)) tile=flemingPaint(tile);
    if(tile.i===-14 && tile.j===-19) {
      // Keep the edge paint on each side of the split on its own
      // running surface. The ramp changes level partway along the line.
      const seam=[-1715.28,-2342.17];
      tile={...tile,lines:tile.lines.concat(
        guide(0,[[-1732.42,-2355.99],[-1728.93,-2353.97],[-1725.46,-2351.92],
          [-1722.01,-2349.83],[-1719.99,-2348.53],[-1718.74,-2347.53],
          [-1715.62,-2345.02],[-1713.3,-2343.12],[-1710.96,-2341.23],[-1707.9,-2338.65],
          [-1703.26,-2334.84],[-1698.51,-2331.17],[-1693.67,-2327.63],[-1689.63,-2324.67]]),
        guide(0,[[-1732.9,-2353.71],[-1729.53,-2351.53],[-1726.14,-2349.38],
          [-1722.77,-2347.2],[-1719.42,-2345],[-1716.12,-2342.73],seam]),
        guide(1,[seam,[-1713.66,-2341],[-1711.26,-2339.2],[-1708.08,-2336.77],
          [-1704.9,-2334.34],[-1698.49,-2329.55],[-1690.36,-2323.72],[-1685.51,-2320.18]])
      )};
    }
    // Connaught Road Central at the Pedder Street Underpass split.
    // Leave room to change lanes after the double white lines, then
    // outline the nose of the island up to the concrete wall.
    if(tile.i===-19 && tile.j===-21) {
      const fork=[-2323.47,-2643.73];
      const divider=guide(0,[[-2335.81,-2658.18],[-2334.07,-2655.86],
        [-2331.55,-2652.8],[-2327.57,-2648.3],fork]);
      tile={...tile,lines:tile.lines.concat(
        {...divider,code:'1101',offset:4.7},
        guide(0,[fork,[-2321.47,-2641.68],[-2319.52,-2639.81],[-2318.27,-2638.59],
          [-2314.9,-2634.4],[-2313.26,-2632.37]]),
        guide(0,[fork,[-2321.7,-2641.45],[-2320.14,-2639.21],[-2319.25,-2637.78],
          [-2315.86,-2633.61],[-2314.17,-2631.49]]))};
    }
    // Harcourt Road at Edinburgh Place. Complete the transverse stroke
    // up to the double white lines. Keep the separate through lane clear.
    if(tile.i===-15 && tile.j===-19) {
      const lines=tile.lines.map(l=>{
        if(l.lev || l.code!=='1011' || l.pts[0][0]!==-1801.84 || l.pts[0][1]!==-2395.21) return l;
        return {...l,paintPts:[l.pts[0],[-1805,-2383.63]]};
      });
      tile={...tile,lines};
    }
    // Pin the first surface stroke to the tunnel tangent. Automatic
    // fitting otherwise follows the change in width at the end of the wall.
    if(tile.i===-17 && tile.j===-20) {
      const lines=tile.lines.map(l=>!l.lev && l.code==='1001' && l.pts[0][0]===-2161.67
        ? {...l,paintPts:l.pts} : l);
      tile={...tile,lines};
    }
    if(tile.i===-18 && tile.j===-21) {
      const lines=tile.lines.map(l=>{
        if(l.lev || l.code!=='1001') return l;
        const x=l.pts[0][0];
        if(x!==-2276.9 && x!==-2269.75) return l;
        const pts=[x===-2276.9?[-2277.5,-2566.4]:[-2269.72,-2574.93],...l.pts.slice(1)];
        return {...l,pts,paintPts:pts};
      });
      tile={...tile,lines};
    }
    const underpassMarks=pedderMarks.get(tile.key);
    if(underpassMarks) tile={...tile,lines:tile.lines.concat(underpassMarks)};
    if(tile.i>=-26 && tile.i<=-24 && (tile.j===-25 || tile.j===-24)) tile=tramPaint(tile);
    if((tile.i===-26 || tile.i===-27) && tile.j===-25) tile=queenPaint(tile);
    if((tile.i===-28 || tile.i===-29) && tile.j===-25) tile=wilmerPaint(tile);
    const extra=tiles.get(tile.key)?.paint;
    if(tile.i===-27 && tile.j===-25) {
      // The edge surveys used different switch points for the ramp.
      // Join all three lines on the same cross section as the deck.
      const left=[-3424.95,-3142.84],right=[-3424.95,-3150.01];
      const lines=tile.lines.map(l=>{
        const [x,z]=l.pts[0];
        if(l.code!=='1109') return l;
        if(l.lev===1 && x===-3337.86 && z===-3141.92) return {...l,...guide(1,[...l.pts,right])};
        if(l.lev===1 && x===-3417.14 && z===-3142.1)
          return {...l,...guide(1,[left,l.pts[0],l.pts[1],[-3376.66,-3138.46],
            [-3332.55,-3134.07],[-3327.4,-3133.58]])};
        if(l.lev===0 && x===-3408.09 && z===-3149.06) return guide(0,[right,[-3457.2,-3152.91]]);
        if(l.lev===0 && x===-3417.22 && z===-3141.27) return guide(0,[left,[-3457.62,-3145.8]]);
        return l;
      });
      return {...tile,lines};
    }
    if((tile.i===-21 || tile.i===-20) && tile.j===-23) {
      const lines=tile.lines.filter(l=>{
        if(l.lev!==0) return true;
        const [x,z]=l.pts[0];
        if(l.code==='1035' && x>=-2562.7 && x<=-2550.25 && z>=-2878.21 && z<=-2872.38) return false;
        return l.code!=='1109' || !(x===-2623.19 && z===-2918.39 ||
          x===-2551.63 && z===-2873.18 || x>=-2620.66 && x<=-2566.33 &&
          Math.abs(z+2880.8-.61*(x+2566.33))<.6);
      });
      return {...tile,lines:tile.i===-21?lines.concat(riseMarks):lines};
    }
    if(tile.i===-18 && tile.j===-23) {
      // The right line followed the rounded end of the upper deck into
      // the tunnel lane. Join both surveys where their surfaces overlap.
      const seam=[-2206.5,-2919.82];
      const lines=tile.lines.map(l=>{
        const [x,z]=l.pts[0];
        if(l.lev===1 && l.code==='1109' && x===-2241.47 && z===-2942.09)
          return {...l,...guide(1,[...l.pts.slice(0,3),seam])};
        if(l.lev===-1 && l.code==='1109' && x===-2177.32 && z===-2900.74)
          return {...l,...guide(-1,[...l.pts,seam])};
        return l;
      });
      return {...tile,lines};
    }
    if((tile.i===-19 || tile.i===-18) && tile.j===-24) {
      const lines=tile.lines.filter(l=>{
        const [x,z]=l.pts[0];
        if(l.lev===0 && l.code==='1035' && x>=-2285.15 && x<=-2257.52 &&
            z>=-2985.51 && z<=-2971.73) return false;
        return !(l.lev===0 && l.code==='1036' && x>-2332 && x<-2286 && z>-2976 && z<-2957);
      });
      return {...tile,lines:lines.concat(tile.i===-19?westMarks:mergeMarks)};
    }
    if(tile.i===-28 && tile.j===-25) {
      const lines=tile.lines.filter(l=>{
        const [x,z]=l.pts[0];
        return !(l.lev===0 && l.code==='1036' && x>-3527 && x<-3507 && z>-3182 && z<-3179);
      }).map(l=>{
        if(l.lev!==0 || l.code!=='1040' || l.pts[0][0]!==-3570.9 || l.pts[0][1]!==-3191.62) return l;
        const pts=[...l.pts.slice(0,6),[-3541.82,-3191.88],[-3540.65,-3192.24],
          [-3539.15,-3193.01],[-3538.05,-3193.33],...l.pts.slice(12)];
        return {...l,pts};
      });
      return {...tile,lines:lines.concat(approachMarks)};
    }
    if(tile.i===10 && tile.j===-28) {
      const lines=tile.lines.filter(l=>!(l.lev===1 && l.code==='1035' &&
        l.pts[0][0]>=1309 && l.pts[0][0]<1350 && l.pts[0][1]<-3474));
      return {...tile,lines};
    }
    if(tile.i===-34 && tile.j===-25) return {...tile,lines:tile.lines.concat(split)};
    if(tile.i===-36 && tile.j===-24) {
      const lines=tile.lines.filter(l=>!(l.lev===1 && l.code==='1040' &&
        l.pts[0][0]===-4593.08 && l.pts[0][1]===-3018.16));
      return {...tile,lines};
    }
    return extra?.length?{...tile,lines:tile.lines.concat(extra)}:tile;
  }

  globalThis.HKCorridor={profile,prepare,build,paint,lane,stats};
})();
