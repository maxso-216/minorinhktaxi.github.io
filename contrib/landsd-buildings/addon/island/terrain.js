// Refine the visible hillside with Lands Department TERRAIN(TB) elevations.
// No building vertices, collision data or driving heights are modified.
(() => {
  'use strict';
  const blocks=new Map();
  const key=(x,z)=>Math.floor(x/128)*4096+Math.floor(z/128);
  const clamp=x=>Math.max(0,Math.min(1,x));
  const smooth=x=>x*x*(3-2*x);
  async function load(blob) {
    const stream=blob.stream().pipeThrough(new DecompressionStream('gzip'));
    const raw=await new Response(stream).arrayBuffer(),view=new DataView(raw);
    if(raw.byteLength<8200||raw.byteLength>40*1024*1024||
       (raw.byteLength-4)%8196||view.getUint32(0)!==0x484b5431)
      throw Error('Invalid Island elevation data');
    blocks.clear();
    for(let i=4;i<raw.byteLength;i+=8196)
      blocks.set(view.getInt32(i,true),new Uint16Array(raw,i+4,4096));
  }

  // The low 12 bits store heights in 20 cm units. The upper four bits
  // blend the survey out at level ground and at the edge of coverage.
  function read(i,j) {
    return blocks.get(key(i*2,j*2))?.[(j&63)*64+(i&63)]||0;
  }
  function lift(x,y,z) {
    const i=Math.floor(x/2),j=Math.floor(z/2),u=x/2-i,v=z/2-j;
    const a=read(i,j),b=read(i+1,j),c=read(i,j+1),d=read(i+1,j+1);
    const weight=(a>>12)*(1-u)*(1-v)+(b>>12)*u*(1-v)+(c>>12)*(1-u)*v+(d>>12)*u*v;
    if(!weight)return 0;
    const h=((a&4095)*(a>>12)*(1-u)*(1-v)+(b&4095)*(b>>12)*u*(1-v)+
             (c&4095)*(c>>12)*(1-u)*v+(d&4095)*(d>>12)*u*v)/weight*.2;
    // Leave existing high ground alone. Limit rises and reject severe
    // disagreements at tunnels, cliff faces and vertically stacked roads.
    const delta=h-y;
    return Math.min(3,Math.max(0,delta))*weight/15*smooth(clamp((16-delta)/6));
  }

  // The simulator draws some hillside footpaths independently of its
  // terrain. Taper the change to zero along those routes, including steps.
  function pathFade(data,x,z) {
    const cells=data.crowd?.cells;
    if(!cells)return 1;
    let distance=36;
    for(let i=Math.floor((x-6)/128);i<=Math.floor((x+6)/128);i++)
      for(let j=Math.floor((z-6)/128);j<=Math.floor((z+6)/128);j++)
        for(const {points} of cells.get(i*65536+j)?.routes||[]) {
          for(let k=1;k<points.length;k++) {
            const a=points[k-1],b=points[k];
            if(x<Math.min(a[0],b[0])-6||x>Math.max(a[0],b[0])+6||
               z<Math.min(a[2],b[2])-6||z>Math.max(a[2],b[2])+6)continue;
            const u=x-a[0],v=z-a[2],dx=b[0]-a[0],dz=b[2]-a[2];
            const t=clamp((u*dx+v*dz)/Math.max(.0001,dx*dx+dz*dz));
            distance=Math.min(distance,(u-dx*t)**2+(v-dz*t)**2);
            if(distance<=9)return 0;
          }
        }
    return smooth(clamp((Math.sqrt(distance)-3)/3));
  }

  const length2=(a,b)=>(a[0]-b[0])**2+(a[2]-b[2])**2;
  function refine(mesh,data,stats) {
    const src=mesh.v;
    if(!src?.length||src.length%36)return;
    const out=[];
    let adjusted=0;
    // Position, normal, colour, UV and material are packed in 12 floats.
    // 46 is natural land. 52 also covers the verge around the road, where
    // UV holds the distance from the road and the local pavement width.
    function adjust(p) {
      const x=p[0],z=p[2],y=p[1];
      const fade=p[11]===52?smooth(clamp((p[9]-p[10]-.5)/4)):1;
      if(fade===0||y<.1)return;
      let rise=lift(x,y,z)*fade;
      if(rise<.06||!data.grid.has(key(x,z)))return;
      rise*=pathFade(data,x,z);
      if(rise<.06)return;
      const sample=data.sample(x,z,0,null,true);
      if(sample?.kind!=='terrain'||sample.lev!==0||Math.abs(sample.height-y)>.2)return;
      if(data.cell(x,z)?.building?.some(b=>b.raised))return;
      p[1]+=rise;
      adjusted++;
    }
    function split(a,b,c,depth) {
      const ab=length2(a,b),bc=length2(b,c),ca=length2(c,a);
      if(depth<10 && Math.max(ab,bc,ca)>8) {
        if(bc>ab && bc>=ca)[a,b,c]=[b,c,a];
        else if(ca>ab && ca>bc)[a,b,c]=[c,a,b];
        const mid=a.map((v,i)=>(v+b[i])*.5);
        split(a,mid,c,depth+1);
        split(mid,b,c,depth+1);
        return;
      }
      // Each child shares vertices. Only adjust copies at the leaves so
      // later midpoint interpolation still uses the original surface.
      for(const p of [a,b,c]){
        if(!p.fitted) {
          p.fitted=p.slice();
          adjust(p.fitted);
        }
        out.push(...p.fitted);
      }
    }
    for(let i=0;i<src.length;i+=36) {
      const material=src[i+11];
      const start=out.length, prior=adjusted;
      if(material===46 || (material===52 && (src[i+9]>src[i+10]+.5 ||
         src[i+21]>src[i+22]+.5 || src[i+33]>src[i+34]+.5))) {
        const a=src.slice(i,i+12),b=src.slice(i+12,i+24),c=src.slice(i+24,i+36);
        if(blocks.has(key(a[0],a[2]))||blocks.has(key(b[0],b[2]))||blocks.has(key(c[0],c[2])))
          split(a,b,c,0);
      }
      if(adjusted===prior) {
        out.length=start;
        for(let j=i;j<i+36;j++)out.push(src[j]);
      }
    }
    if(adjusted) {
      mesh.v=out;
      stats.terrainVertices=String(Number(stats.terrainVertices||0)+adjusted);
    }
  }

  function wrap(build,enabled,stats) {
    return function(tile,data,...rest) {
      const ground=data.ground;
      if(!enabled()||!blocks.size||!ground?.build)return build.call(this,tile,data,...rest);
      const original=ground.build;
      // The host appends terrain first, then draws roads and buildings.
      // Scope the hook to one synchronous district build, including on error.
      ground.build=function(mesh,...args){
        const result=original.call(this,mesh,...args);
        refine(mesh,data,stats);
        return result;
      };
      try{return build.call(this,tile,data,...rest)}
      finally{ground.build=original}
    };
  }
  globalThis.LandsTerrain={load,wrap};
})();
