'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),zlib=require('node:zlib');
require('../addon/island/terrain.js');
const sample=(x,z)=>({kind:'terrain',height:10,lev:0});
const data={
  grid:{has:()=>true},cell:()=>null,sample,ground:{build(){}}
};
const native=data.ground.build;
const vertex=(x,z,type=46,d=12)=>[x,10,z,0,1,0,.3,.4,.2,d,3.5,type];
const triangle=(type,d)=>[...vertex(8,8,type,d),...vertex(8,18,type,d),...vertex(18,8,type,d)];
const heights=v=>v.filter((_,i)=>i%12===1);
const build=(tile,data)=>{
  const mesh={v:tile.slice()};
  data.ground.build(mesh);
  // Just as in the host, roads and other scenery are appended later.
  mesh.v.push(...triangle(53));
  return mesh.v;
};
let enabled=true;
const stats={},run=LandsTerrain.wrap(build,()=>enabled,stats);
function render(input,extra={}) {
  const result=run(input,{...data,...extra});
  assert.equal(data.ground.build,native);
  assert.deepEqual(result.splice(-36),triangle(53));
  return result;
}

(async()=>{
  const bytes=Buffer.alloc(8200);
  bytes.write('HKT1');
  for(let i=8;i<bytes.length;i+=2)bytes.writeUInt16LE(0xf000+5*13,i);
  await LandsTerrain.load(new Blob([zlib.gzipSync(bytes)]));
  const flat=triangle();
  assert.ok(heights(render(flat)).every(y=>y===13));
  assert.ok(Number(stats.terrainVertices)>0);
  for(const type of [47,53,69,-107])assert.deepEqual(render(triangle(type)),triangle(type));
  assert.deepEqual(render(triangle(52,3.8)),triangle(52,3.8));
  for(const kind of ['road','pavement','water','shoulder'])
    assert.deepEqual(render(flat,{sample:()=>({...sample(),kind})}),flat);
  assert.deepEqual(render(flat,{sample:()=>({...sample(),lev:1})}),flat);
  assert.deepEqual(render(flat,{grid:{has:()=>false}}),flat);
  assert.deepEqual(render(flat,{cell:()=>({building:[{raised:true}]})}),flat);
  const path={points:[[0,10,8],[30,10,8]]};
  const trail=render(flat,{crowd:{cells:new Map([[0,{routes:[path]}]])}});
  for(let i=0;i<trail.length;i+=12)if(trail[i+2]<=11)assert.equal(trail[i+1],10);
  assert.ok(heights(trail).some(y=>y>10));
  enabled=false;
  assert.deepEqual(render(flat),flat);
  enabled=true;
  const broken=LandsTerrain.wrap(()=>{throw Error('host')},()=>true,stats);
  assert.throws(()=>broken(flat,data),/host/);
  assert.equal(data.ground.build,native);
  const pack=fs.readFileSync(__dirname+'/../addon/island/hills.bin');
  await LandsTerrain.load(new Blob([pack]));
  const raw=zlib.gunzipSync(pack);
  const seen=new Set();
  let count=0;
  for(let i=4;i<raw.length;i+=8196) {
    const k=raw.readInt32LE(i);
    assert.ok(!seen.has(k));seen.add(k);
    for(let j=i+4;j<i+8196;j+=2)if(raw.readUInt16LE(j))count++;
  }
  assert.equal(seen.size,2462);
  assert.equal(count,3317665);
  console.log('Terrain tests passed.',count,'samples,',seen.size,'districts.');
})().catch(err=>{console.error(err);process.exitCode=1});
