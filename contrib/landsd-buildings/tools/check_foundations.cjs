// Run with Node. Uses no browser or external dependencies.
const assert = require('node:assert/strict');
require('../addon/island/foundations.js');
const {perimeter,generate} = globalThis.LandsFoundations;
const identity=(x,z)=>[x,z];
const model={b:[0,100,0,10,130,5]};
const positions=new Uint16Array([
  0,0,0,0,30,10, 65535,0,0,0,41,12, 0,65535,0,0,0,0,
  65535,0,0,1,42,11, 65535,65535,0,1,44,13, 0,65535,0,1,0,0,
  0,0,65535,0,30,12
]);
const original=positions.slice();
const index=new Uint16Array([0,1,2, 3,4,5, 0,1,6]);
const extract=(v,i)=>perimeter(v,i,[model,model],identity,[0,100,0],[10,30,5]);
const edges=extract(positions,index);
assert.deepEqual([...edges],[0,100,0,10,100,0]);
assert.deepEqual(positions,original);
assert.deepEqual(extract(positions.slice(0,36),null),edges);
const raw=new Float32Array([0,100,0,10,103,0,0,130,0]);
assert.deepEqual([...perimeter(raw,null,[model],identity)],[0,100,0,10,103,0]);
assert.equal(perimeter(raw.map((v,i)=>i%3===1?v+10:v),null,[model],identity).length,0);

// Wide hillside podium with a rising bottom edge, more than six metres
// above its minimum. Its internal diagonal must not become a second wall.
const podium={b:[0,100,0,45,116,24]};
const stepped=new Float32Array([0,106,0,10,110,0,0,115,0]);
assert.deepEqual([...perimeter(stepped,null,[podium],identity)],[0,106,0,10,110,0]);
const seam=new Float32Array([0,100,0, 10,104,0, 0,120,0, 0,100,0, 5,100,0, 10,104,0]);
const boundary=perimeter(seam,null,[model],identity);
assert.deepEqual([...boundary],[0,100,0,5,100,0,5,100,0,10,104,0]);

const data={
  elevation:[-100,-100,40,40,10],grid:{has:()=>true},
  land:x=>100+.4*x,
  sample:x=>({kind:'terrain',lev:0,height:100-Math.min(x,10-x)})
};
const dip=generate(edges,data);
assert.equal(dip.maxGap,5);
assert.ok(dip.vertices.length>18);
for(let i=0;i<dip.vertices.length;i+=18){
  const v=dip.vertices.subarray(i,i+18);
  assert.ok(v[6]-v[0]<=1.25);
  assert.ok(v[4]<data.sample(v[0]).height && v[16]<data.sample(v[6]).height);
  assert.equal(v[1],100);
}
const noWall=sample=>assert.equal(generate(edges,{...data,sample:()=>sample}).vertices.length,0);
noWall({kind:'terrain',height:0,lev:0});
noWall({kind:'terrain',height:108,lev:0});
noWall({kind:'water',height:95,lev:0});
noWall({kind:'road',height:99,lev:0});
noWall({kind:'pavement',height:96,lev:1});
noWall({kind:'terrain',height:10,lev:0});
const raised={raised:true,bottom:100,ring:[[-1,-1],[11,-1],[11,1],[-1,1]]};
assert.equal(generate(edges,{...data,cell:()=>({building:[raised]})}).vertices.length,0);
assert.equal(generate(edges,data,{}).vertices.length,0);
const pending=generate(edges,{...data,grid:{has:()=>false}});
assert.deepEqual([...pending.missing],[0]);
assert.equal(pending.vertices.length,0);
assert.equal(generate(edges,data,{0:true}).maxGap,5);
const arcade={...data,land:()=>4,sample:()=>({kind:'pavement',lev:0,height:94})};
assert.equal(generate(edges,arcade).vertices.length,0);
assert.ok(generate(edges,{...arcade,land:x=>94+x*.3}).vertices.length>0);
console.log('Foundation checks passed for indexed, skyline and raw survey meshes.');
