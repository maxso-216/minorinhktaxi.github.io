// Rasterise Lands Department TERRAIN(TB) triangles to two-metre samples.
// Each non-empty 128 m district is independently addressable after inflate.
'use strict';
const fs=require('node:fs'), path=require('node:path'), zlib=require('node:zlib');
const root=path.resolve(__dirname,'../../..');
const source=process.argv[2];
if(!source) throw Error('Pass the directory containing the terrain .bin and .gltf pairs');
const target=process.argv[3]||path.join(root,'contrib/landsd-buildings/addon/island/hills.bin');
const index=JSON.parse(fs.readFileSync(path.join(root,'buildings/data/index.json')));
const stride=8192, rows=5376, x0=-6656,z0=-4096;
const land=new Uint16Array(stride*rows), near=new Uint8Array(land.length);

// Same map transform as the building renderer, expressed in raster units.
function project(e,s) {
  const x=e/1000,z=s/1000;
  return [(e-.170706871+x*(-.804569984-x*.000027930895-z*.0640298405)
              +z*(-.0210576552+z*.0000279492182)-x0)/2,
          (s+.377356441+x*(.021061628+x*.0320454994-z*.0000483173689)
              +z*(.0187918674+z*.000553301126)-z0)/2];
}
for(const tile of index.tiles)for(const [,box] of tile[6]) {
  const [l,t]=project(box[0],box[2]),[r,b]=project(box[3],box[5]);
  // Restrict the coverage to the neighbourhood of a building. Heights
  // come exclusively from the terrain survey, never from the building.
  for(let j=Math.floor(t)-7;j<=b+7;j++)for(let i=Math.floor(l)-7;i<=r+7;i++) {
    const dist=Math.max(l-i,t-j,i-r,j-b);
    const w=Math.min(15,Math.max(0,Math.round((7-dist)*3)));
    near[j*stride+i]=Math.max(near[j*stride+i],w);
  }
}

function raster(sheet) {
  const doc=JSON.parse(fs.readFileSync(path.join(source,sheet+'.gltf')));
  const bin=fs.readFileSync(path.join(source,sheet+'.bin'));
  const [mesh]=doc.meshes[0].primitives;
  const mat=doc.nodes[0].matrix;
  if(doc.meshes.length!==1 || doc.meshes[0].primitives.length!==1 || mesh.mode!==4 ||
     mat.slice(0,12).join()!=='1,0,0,0,0,0,-1,0,0,1,0,0')throw Error('Unexpected mesh '+sheet);
  function array(id,dim) {
    const a=doc.accessors[id], v=doc.bufferViews[a.bufferView];
    const Type={5126:Float32Array,5125:Uint32Array,5123:Uint16Array}[a.componentType];
    return new Type(bin.buffer,bin.byteOffset+(v.byteOffset||0)+(a.byteOffset||0),dim*a.count);
  }
  const p=array(mesh.attributes.POSITION,3), idx=array(mesh.indices,1);
  for(let i=0;i<p.length;i+=3){
    const [x,z]=project(mat[12]-836590+p[i],mat[14]+813466-p[i+1]);
    p[i]=x;p[i+1]=z;p[i+2]+=mat[13];
  }
  for(let i=0;i<idx.length;i+=3) {
    const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3;
    const x=p[a],z=p[a+1],h=p[a+2],u=p[b]-x,v=p[b+1]-z,s=p[c]-x,t=p[c+1]-z;
    const det=u*t-v*s;
    if(Math.abs(det)<1e-7)continue;
    const x1=Math.max(0,Math.ceil(x+Math.min(0,u,s))),x2=Math.min(stride-1,x+Math.max(0,u,s));
    const z1=Math.max(0,Math.ceil(z+Math.min(0,v,t))),z2=Math.min(rows-1,z+Math.max(0,v,t));
    for(let j=z1;j<=z2;j++)for(let k=x1;k<=x2;k++) {
      const f=((k-x)*t-(j-z)*s)/det,g=((j-z)*u-(k-x)*v)/det;
      if(f<-.00001 || g<-.00001 || f+g>1.00001)continue;
      const height=Math.round(5*(h+f*(p[b+2]-h)+g*(p[c+2]-h)));
      // Use the lowest surface wherever two triangles overlap.
      const at=j*stride+k;
      if(height>0 && height<4096 && (!land[at]||height<land[at])) land[at]=height;
    }
  }
}
const files=fs.readdirSync(source).filter(n=>n.endsWith('.gltf')).sort();
for(const name of files)raster(name.slice(0,-5));
const chunks=[Buffer.from('HKT1')];
let samples=0;
for(let z=0;z<rows;z+=64)for(let x=0;x<stride;x+=64) {
  const block=Buffer.alloc(4+8192);
  block.writeInt32LE((x0+2*x)/128*4096+(z0+2*z)/128);
  let used=false;
  for(let j=0;j<64;j++)for(let i=0;i<64;i++) {
    const at=(z+j)*stride+x+i,height=land[at];
    if(!near[at] || height<20)continue;
    let lo=height,hi=height;
    for(const dz of [-5,0,5])for(const dx of [-5,0,5]) {
      const v=land[at+dz*stride+dx];
      if(v){lo=Math.min(lo,v);hi=Math.max(hi,v)}
    }
    // Suppress level streets. Ramp weights smoothly over 2 to 5 m of relief.
    const weight=Math.min(near[at],Math.max(0,hi-lo-10));
    if(!weight)continue;
    block.writeUInt16LE(height | (weight<<12),4+2*(j*64+i));
    samples++;used=true;
  }
  if(used)chunks.push(block);
}
const bytes=zlib.gzipSync(Buffer.concat(chunks),{level:6});
fs.writeFileSync(target,bytes);
console.log(files.length,'sheets',chunks.length-1,'districts',samples,'samples',bytes.length,'bytes');
