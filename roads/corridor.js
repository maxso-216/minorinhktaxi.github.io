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

  // Between the viaduct and Connaught Road West, both edge walls were
  // culled while the decks were within 35 cm of one another. Carry one
  // rail in the joint, leaving the opening before the joint unobstructed.
  barrier([
    [-3431.2,-3159.12,10.61],[-3435,-3159.47,10.8],[-3440,-3159.94,11.06],
    [-3445,-3160.39,11.35],[-3450,-3160.8,11.63],[-3455,-3161.21,11.96],
    [-3460,-3161.61,12.3],[-3465,-3162.02,12.48],[-3470,-3162.43,12.71],
    [-3473.46,-3162.7,12.91]
  ],{kind:1,base:.37});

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

  // Lamps on the lower streets were projected through the viaduct.
  // Use the short bracket for the underpass, including distant views.
  const underpass=new Set(['42790','23396','30395','30397','51573','51574','43839','39390']);
  function prepare(tile,cells,ground,lamps) {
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
  function paint(tile) {
    const extra=tiles.get(tile.key)?.paint;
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

  globalThis.HKCorridor={prepare,build,paint,lane,stats};
})();
