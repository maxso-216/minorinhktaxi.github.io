// HK Taxi Simulator · Lands Department model layer for the native Island map.
// Executed inside an isolated browser session by tools/play_island.py.
// The host still owns its road network, ground, physics, vehicle and traffic.
(() => {
  'use strict';
  if (location.hostname !== 'minorinhktaxi.github.io' || location.pathname !== '/full.html') return;
  if (document.getElementById('landmark-source')) return;

  const badge = document.createElement('div');
  badge.id='landmark-source';
  badge.style.cssText='position:fixed;z-index:2147483645;bottom:3px;left:50%;transform:translateX(-50%);background:#08111cdf;color:#f6f7fa;padding:4px 7px;border-radius:6px;display:flex;align-items:center;gap:7px;max-width:48vw;font:10px/1.25 system-ui;pointer-events:none';
  const text=document.createElement('div');
  const button=document.createElement('button');
  button.textContent='Choose Island packs';button.style.cssText='pointer-events:auto;cursor:pointer;padding:5px';
  const input=document.createElement('input');
  input.type='file';input.multiple=true;input.accept='.hki,.hkl';input.hidden=true;
  button.onclick=()=>input.click();
  badge.append(text,input,button);document.body.appendChild(badge);
  const note=msg=>{text.textContent=msg};
  const credit='Map from Lands Department · CSDI Portal · © HKSAR Government';
  note(credit);
  badge.title='3D Visualisation Map · Individualised Models. The Government of the Hong Kong Special Administrative Region, Lands Department and relevant organisations own the intellectual property rights in these data and copies.';
  const fail=e=>{
    badge.dataset.error=String(e.message||e);
    badge.style.background='#751b1b';
    note('Building layer · '+badge.dataset.error);
    console.error('Island building layer',e);
  };

  // A local approximation of EPSG:2326 -> WGS84, then the native metric
  // scale around 114.18 E, 22.26 N. Coefficients are metres per power of km.
  // tools/check_offset.py checks the model against PROJ and public landmarks.
  const grid=[
    [-0.170706871,0.377356441],[-0.804569984,0.021061628],
    [-0.0210576552,0.0187918674],[-0.000027930895,0.0320454994],
    [-0.0640298405,-0.0000483173689],[0.0000279492182,0.000553301126]
  ];
  const reference=[836590,813466];
  // Labels refer only to our local buildings. The host owns the rest of its
  // graphics settings. A material outside the detail budget keeps its atlas.
  const profiles={
    low:     {sky:520, near:115, large:42, mid:90,  maxLarge:4,  maxMid:20,  maxParts:96},
    standard:{sky:970, near:195, large:64, mid:147, maxLarge:13, maxMid:60,  maxParts:320},
    high:    {sky:970, near:240, large:95, mid:185, maxLarge:28, maxMid:110, maxParts:540}
  };
  const project=(east,south)=>{
    const x=east*.001,z=south*.001;
    const delta=i=>grid[0][i]+x*(grid[1][i]+x*grid[3][i]+z*grid[4][i])+z*(grid[2][i]+z*grid[5][i]);
    return [east+delta(0),south+delta(1)];
  };
  function worldBounds(b){
    const pts=[project(b[0],b[2]),project(b[0],b[5]),project(b[3],b[2]),project(b[3],b[5])];
    const xs=pts.map(p=>p[0]),zs=pts.map(p=>p[1]);
    return [Math.min(...xs),b[1],Math.min(...zs),Math.max(...xs),b[4],Math.max(...zs)];
  }
  const edge=96;
  const cell=(i,j)=>i*4096+j;
  const distance=(x,z,b)=>Math.hypot(Math.max(0,b[0]-x,x-b[3]),Math.max(0,b[2]-z,z-b[5]));
  const eachCell=(x0,z0,x1,z1,callback)=>{
    for(let i=Math.floor(x0/edge);i<=Math.floor(x1/edge);i++)
      for(let j=Math.floor(z0/edge);j<=Math.floor(z1/edge);j++)callback(cell(i,j));
  };

  // Bucket survey boundary segments by northing so the containment test
  // only visits segments crossing a building's row. Holes use even/odd fill.
  function coastlineTest(area){
    const rows=new Map();
    for(const ring of area.rings){
      let prev=null;
      for(let i=0;i<ring.length;i+=2){
        const point=project(ring[i]/area.scale,ring[i+1]/area.scale);
        if(prev&&prev[1]!==point[1]){
          const [x0,z0]=prev,[x1,z1]=point;
          const segment=[x0,z0,z1,(x1-x0)/(z1-z0)];
          const last=Math.floor(Math.max(z0,z1)/edge);
          for(let row=Math.floor(Math.min(z0,z1)/edge);row<=last;row++){
            if(!rows.has(row))rows.set(row,[]);
            rows.get(row).push(segment);
          }
        }
        prev=point;
      }
    }
    return (x,z)=>{
      let inside=false;
      for(const [x0,z0,z1,slope] of rows.get(Math.floor(z/edge))||[]){
        if((z0>z)!==(z1>z)&&x<x0+(z-z0)*slope)inside=!inside;
      }
      return inside;
    };
  }

  class DistrictIndex {
    constructor(){
      this.cells=new Map();this.ids=new Map();this.sheets=new Map();
      this.distant=new Map();this.groups=0;this.batched=0;
      this.matches=new WeakMap();
    }
    async add(file){
      const pre=new DataView(await file.slice(0,8).arrayBuffer());
      const len=pre.getUint32(4,true);
      if(pre.getUint32(0,false)!==0x484b4932||len>32*1024*1024)throw Error('Invalid Island pack '+file.name);
      const head=JSON.parse(await file.slice(8,len+8).text());
      if(head.reference[0]!==reference[0]||head.reference[1]!==reference[1])throw Error('Unsupported grid origin');
      if(this.sheets.has(head.sheet))throw Error('Duplicate sheet '+head.sheet);
      this.sheets.set(head.sheet,{bytes:file.size,revision:head.revision,count:head.models.length});
      let end=len+8;
      for(const [id,source,draws] of head.models){
        if(this.ids.has(id))throw Error('Duplicate model '+id);
        if(source.length!==6||!source.every(Number.isFinite)||source[3]<source[0]||source[5]<source[2]||
           source[3]-source[0]>4000||source[5]-source[2]>4000||source.some(v=>Math.abs(v)>15000))
          throw Error('Bad extents '+id);
        const b=worldBounds(source);
        const model={b,id,parts:[],dist:Infinity,sheet:head.sheet};
        this.ids.set(id,model);
        for(const [offset,n,flags,large,mid,low] of draws){
          const addr=8+len+offset;
          if(end!==addr||![n,large,mid,low].every(v=>Number.isSafeInteger(v)&&v>0)||n%3||![0,1,2,3].includes(flags))
            throw Error('Invalid mesh '+id);
          const uv=flags&1,mime=flags&2?'image/png':'image/jpeg';
          const geom=n*(uv?20:16);
          end=addr+geom+large+mid+low;
          model.parts.push({model,file,n,uv,mime,addr,geom,sizes:[low,mid,large],start:[end-low,end-low-mid,addr+geom],level:-1});
        }
        eachCell(b[0],b[2],b[3],b[5],k=>{
          if(!this.cells.has(k))this.cells.set(k,[]);
          this.cells.get(k).push(model);
        });
      }
      if(end!==file.size)throw Error('Incomplete sheet '+file.name);
    }
    async addSkyline(file){
      const pre=new DataView(await file.slice(0,8).arrayBuffer());
      const len=pre.getUint32(4,true);
      if(pre.getUint32(0,false)!==0x484b4c31||len>32*1024*1024)throw Error('Invalid skyline '+file.name);
      const head=JSON.parse(await file.slice(8,len+8).text());
      const sheet=this.sheets.get(head.sheet);
      // Old skyline files can coexist with a newer pack during conversion.
      if(!sheet||head.revision!==sheet.revision||head.bytes!==sheet.bytes)return;
      if(sheet.batched)throw Error('Duplicate skyline '+head.sheet);
      let end=len+8;
      const members=new Set();
      for(const [bounds,offset,jpeg,slots,rows,alpha] of head.batches){
        const addr=8+len+offset;
        if(addr!==end||!Number.isSafeInteger(jpeg)||jpeg<1||slots<1||slots>256||
           bounds.length!==6||!bounds.every(Number.isFinite)||bounds.some(v=>Math.abs(v)>15000))
          throw Error('Invalid group in '+file.name);
        const b=worldBounds(bounds);
        const block={b,id:head.sheet+'-'+offset,dist:Infinity,models:[],parts:[],
          base:bounds.slice(0,3),size:bounds.slice(3).map((v,i)=>Math.max(.001,v-bounds[i]))};
        let n=0,tileCount=0;
        for(const [id,vertices] of rows){
          const m=this.ids.get(id);
          if(!m||m.sheet!==head.sheet||!Number.isSafeInteger(vertices)||vertices<=0)
            throw Error('Mismatched skyline '+id);
          const start=m.indexed||0,stop=n+vertices;
          let cursor=start;
          while(n<stop&&cursor<m.parts.length){
            const part=m.parts[cursor++];
            part.first=n;n+=part.n;tileCount++;
          }
          if(n!==stop)throw Error('Split material in skyline '+id);
          m.indexed=cursor;members.add(m);
          block.models.push({m,start,end:cursor});
        }
        if(tileCount!==slots)throw Error('Invalid material count in '+file.name);
        const geom=n*12;
        end=addr+geom+jpeg;
        const mime=alpha?'image/webp':'image/jpeg';
        block.parts.push({model:block,file,n,addr,geom,atlas:true,mime,sizes:[jpeg],start:[addr+geom],level:-1});
        eachCell(b[0],b[2],b[3],b[5],k=>{
          if(!this.distant.has(k))this.distant.set(k,[]);
          this.distant.get(k).push(block);
        });
        this.groups++;
      }
      if(end!==file.size||members.size!==sheet.count)throw Error('Incomplete skyline '+file.name);
      for(const m of members){
        if(m.indexed!==m.parts.length)throw Error('Incomplete building '+m.id);
        m.batched=true;
        // Keep all surfaces of large multi-material models in their atlas.
        // Upgrade the largest photographs first, avoiding hundreds of extra
        // texture bindings for a single building at street level.
        if(m.parts.length>32)
          m.upgrades=[...m.parts].sort((a,b)=>b.sizes[2]-a.sizes[2]).slice(0,24);
      }
      sheet.batched=true;this.batched+=members.size;
    }
    near(x,z,r,cells=this.cells){
      const ids=new Set();
      eachCell(x-r,z-r,x+r,z+r,k=>{
        for(const m of cells.get(k)||[])ids.add(m);
      });
      return Array.from(ids).filter(m=>(m.dist=distance(x,z,m.b))<r).sort((a,b)=>a.dist-b.dist);
    }
    replacement(record){
      if(this.matches.has(record))return this.matches.get(record);
      const p=record.ring;
      if(!p?.length)return 0;
      const xs=p.map(a=>a[0]),zs=p.map(a=>a[1]);
      const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...zs),b=Math.max(...zs);
      const x=(l+r)/2,z=(t+b)/2;
      let found=false;
      eachCell(l-1,t-1,r+1,b+1,k=>{
        if(found)return;
        for(const model of this.cells.get(k)||[]){
          const q=model.b;
          const w=Math.min(q[3],r)-Math.max(q[0],l),h=Math.min(q[5],b)-Math.max(q[2],t);
          if(w<=0||h<=0)continue;
          const fraction=w*h/Math.max(.1,(r-l)*(b-t));
          // Keep unrelated buildings, retaining walls and uncovered plots intact.
          if(fraction>.38 || (fraction>.15&&distance(x,z,q)<1.6)){found=true;break}
        }
      });
      // The complete survey is authoritative inside its boundary. Partial
      // installs and --keep-unmatched replace only overlapping native scenery.
      const result=found?1:this.inside?.(x,z)?2:0;
      this.matches.set(record,result);
      return result;
    }
  }

  const vert=`#version 300 es
    layout(location=0) in vec3 vertex;
    layout(location=1) in vec2 uv;
    #ifdef ATLAS
      layout(location=2) in float slot;
      uniform vec3 base;
      uniform vec3 size;
      flat out vec2 origin;
    #endif
    uniform mat4 vp;
    uniform vec3 eye;
    uniform vec2 grid[6];
    out vec2 tex;
    out vec3 local;
    void main(){
      #ifdef ATLAS
        vec3 position=vertex*size+base;
        origin=96.*vec2(mod(slot,16.),floor(slot/16.))+4.;
      #else
        vec3 position=vertex;
      #endif
      float x=position.x*.001,z=position.z*.001;
      vec2 offset=grid[0]+x*(grid[1]+x*grid[3]+z*grid[4])+z*(grid[2]+z*grid[5]);
      local=(position-eye)+vec3(offset.x,0.,offset.y);
      gl_Position=vp*vec4(local,1.);
      tex=uv;
    }`;
  const frag=`#version 300 es
    precision highp float;
    in vec2 tex;
    in vec3 local;
    uniform sampler2D image;
    uniform float horizon;
    #ifdef ATLAS
      flat in vec2 origin;
    #endif
    out vec4 result;
    void main(){
      #ifdef ATLAS
        // Preserve repeated UVs within each photograph. Explicit derivatives
        // prevent a mip-level discontinuity at the tile's wrapping seam.
        vec2 scale=1./vec2(textureSize(image,0));
        vec4 photo=textureGrad(image,(origin+88.*fract(tex))*scale,
                              dFdx(tex)*88.*scale,dFdy(tex)*88.*scale);
      #else
        vec4 photo=texture(image,tex);
      #endif
      if(photo.a<.38)discard;
      vec3 normal=normalize(cross(dFdx(local),dFdy(local)));
      float sunlight=dot(normal,normalize(vec3(-.645,.727,.236)));
      float light=.936+.13*max(0.,sunlight)+.05*normal.y;
      float range=length(local);
      float fog=smoothstep(35.,horizon,range);
      result=vec4(mix(photo.rgb*light,vec3(.823,.876,.913),fog*.92),1.);
    }`;
  function makePipeline(gl,atlas=false){
    const p=gl.createProgram();
    for(const [kind,source] of [[gl.VERTEX_SHADER,vert],[gl.FRAGMENT_SHADER,frag]]){
      const sh=gl.createShader(kind);
      const code=atlas?source.replace('#version 300 es','#version 300 es\n#define ATLAS'):source;
      gl.shaderSource(sh,code);gl.compileShader(sh);
      if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
      gl.attachShader(p,sh);gl.deleteShader(sh);
    }
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    const previous=gl.getParameter(gl.CURRENT_PROGRAM);
    gl.useProgram(p);gl.uniform2fv(gl.getUniformLocation(p,'grid[0]'),grid.flat());
    const profile=profiles[badge.dataset.quality]||profiles.standard;
    gl.uniform1f(gl.getUniformLocation(p,'horizon'),profile.sky+50);
    gl.useProgram(previous);
    return {p,vp:gl.getUniformLocation(p,'vp'),eye:gl.getUniformLocation(p,'eye'),
      base:gl.getUniformLocation(p,'base'),size:gl.getUniformLocation(p,'size')};
  }
  function inView(box,m,eye){
    // AABB rejection using the renderer's eye-relative world-to-clip matrix.
    for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){
      let d=m[15]+sign*m[12+axis];
      for(let i=0;i<3;i++){
        const normal=m[4*i+3]+sign*m[4*i+axis];
        d+=normal*(box[i+(normal>0?3:0)]-eye[i]);
      }
      if(d<-.15)return false;
    }
    return true;
  }

  class Buildings {
    constructor(index,gl){
      this.gl=gl;this.index=index;this.pipe=makePipeline(gl);this.far=makePipeline(gl,true);
      this.profile=profiles[badge.dataset.quality]||profiles.standard;
      this.active=new Set();this.ready=[];this.queue=[];this.loading=0;
      this.candidates=[];this.blocks=[];this.lastUpdate=-1e9;
      this.anisotropy=gl.getExtension('EXT_texture_filter_anisotropic');
      this.walls=new LandsFoundations.Walls(gl,this.profile.sky+50);
      this.query=null;
      this.stats={bytes:0,drawn:0,models:0,reads:0,errors:0};
    }
    drop(c){
      const gl=this.gl;
      gl.deleteVertexArray(c.vao);gl.deleteBuffer(c.buffer);gl.deleteTexture(c.texture);
      this.walls.free(c);c.edges=null;
      this.active.delete(c);
      this.stats.bytes-=c.bytes;c.bytes=0;
      c.vao=null;c.texture=null;c.buffer=null;c.level=-1;
    }
    async decode(c,level){
      const start=c.start[level],end=start+c.sizes[level];
      const [geometry,bitmap]=await Promise.all([
        c.vao?null:c.file.slice(c.addr,c.addr+c.geom).arrayBuffer(),
        createImageBitmap(c.file.slice(start,end,c.mime),{premultiplyAlpha:'none',colorSpaceConversion:'none'})
      ]);
      this.stats.reads++;
      if(c.want<0){bitmap.close();c.busy=false;return}
      this.ready.push({geometry,bitmap,c,level});
    }
    pump(){
      while(this.queue.length&&this.loading<8&&this.ready.length<16){
        const c=this.queue.shift();
        if(c.busy||c.want===c.level||c.want<0)continue;
        c.busy=true;this.loading++;
        this.decode(c,c.want).catch(err=>{
          c.busy=false;c.failed=true;this.stats.errors++;
          fail(Error(c.model.id+' · '+err.message));
        }).finally(()=>{this.loading--;this.pump()});
      }
    }
    update(x,z,matrix,eye){
      for(const m of this.candidates)for(const c of m.parts)c.want=-1;
      for(const block of this.blocks)block.parts[0].want=-1;
      const complete=this.index.batched===this.index.ids.size;
      const cfg=this.profile;
      this.candidates=this.index.near(x,z,complete?cfg.near:450).filter(m=>!m.batched||m.dist<cfg.near);
      this.blocks=this.index.near(x,z,cfg.sky,this.index.distant);
      this.queue=[];
      for(const block of this.blocks){
        const c=block.parts[0];
        c.want=0;
        if(!c.vao&&!c.busy&&!c.failed){
          c.priority=block.dist*.22+(inView(block.b,matrix,eye)?0:82);
          this.queue.push(c);
        }
      }
      // Prioritise buildings the driver can see. Keep nearby side views warm
      // so that all the detail textures do not reload on every turn.
      for(const m of this.candidates)m.rank=m.dist+(inView(m.b,matrix,eye)?0:35);
      this.candidates.sort((a,b)=>a.rank-b.rank);
      let high=0,medium=0,detail=0;
      for(const m of this.candidates){
        for(const c of m.upgrades||m.parts){
          if(m.batched&&detail++>=cfg.maxParts)continue;
          c.want=m.dist<cfg.large&&high++<cfg.maxLarge?2:m.dist<cfg.mid&&medium++<cfg.maxMid?1:0;
          if(c.want!==c.level&&!c.busy&&!c.failed){
            c.priority=m.rank+(c.vao?26:0);
            this.queue.push(c);
          }
        }
      }
      this.queue.sort((a,b)=>a.priority-b.priority);
      for(const c of this.active)if(c.want<0&&!c.busy)this.drop(c);
      this.pump();
    }
    upload({geometry,bitmap,c,level}){
      const gl=this.gl;
      if(c.want>=0){
        if(!c.vao){
          c.vao=gl.createVertexArray();gl.bindVertexArray(c.vao);
          c.buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,c.buffer);
          gl.bufferData(gl.ARRAY_BUFFER,geometry,gl.STATIC_DRAW);
          gl.enableVertexAttribArray(0);gl.enableVertexAttribArray(1);
          if(c.atlas){
            const slots=[];
            for(const {m,start,end} of c.model.models)
              for(let i=start;i<end;i++)slots.push(m);
            c.edges=LandsFoundations.perimeter(new Uint16Array(geometry),null,slots,project,c.model.base,c.model.size);
            gl.enableVertexAttribArray(2);
            gl.vertexAttribPointer(0,3,gl.UNSIGNED_SHORT,true,12,0);
            gl.vertexAttribPointer(1,2,gl.HALF_FLOAT,false,12,8);
            gl.vertexAttribPointer(2,1,gl.UNSIGNED_SHORT,false,12,6);
          }else{
            if(!c.model.batched)
              c.edges=LandsFoundations.perimeter(new Float32Array(geometry,0,c.n*3),null,[c.model],project);
            gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
            gl.vertexAttribPointer(1,2,c.uv?gl.FLOAT:gl.UNSIGNED_SHORT,!c.uv,0,c.n*12);
          }
          c.texture=gl.createTexture();this.active.add(c);
        }
        gl.bindTexture(gl.TEXTURE_2D,c.texture);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,bitmap);
        // Count allocated RGBA texels including each mip level. This omits
        // driver overhead and resources owned by the host game.
        this.stats.bytes-=c.bytes||0;
        c.bytes=c.geom;
        let w=bitmap.width,h=bitmap.height;
        for(let lod=0;lod<=(c.atlas?3:16);lod++){
          c.bytes+=w*h*4;
          if(w===1&&h===1)break;
          w=Math.max(1,w>>1);h=Math.max(1,h>>1);
        }
        this.stats.bytes+=c.bytes;
        if(c.atlas)gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAX_LEVEL,3);
        gl.generateMipmap(gl.TEXTURE_2D);
        if(this.anisotropy)gl.texParameterf(gl.TEXTURE_2D,this.anisotropy.TEXTURE_MAX_ANISOTROPY_EXT,level===2?4:1);
        c.level=level;
      }
      bitmap.close();c.busy=false;
    }
    draw(renderer,data){
      const gl=this.gl, pipe=this.pipe;
      if(gl.getParameter(gl.CURRENT_PROGRAM)!==renderer.program)return;
      const eye=gl.getUniform(renderer.program,renderer.u.uEye);
      const matrix=gl.getUniform(renderer.program,renderer.u.uVP);
      if(!eye||!matrix)throw Error('Unrecognised host camera');
      const now=performance.now();
      if(now-this.lastUpdate>240){
        const focus=renderer.islandCamera?.eye||eye;
        this.update(focus[0],focus[2],matrix,eye);this.lastUpdate=now;
      }
      const oldUnit=gl.getParameter(gl.ACTIVE_TEXTURE);
      const oldVAO=gl.getParameter(gl.VERTEX_ARRAY_BINDING);
      const oldBuffer=gl.getParameter(gl.ARRAY_BUFFER_BINDING);
      const oldCull=gl.isEnabled(gl.CULL_FACE);
      gl.activeTexture(gl.TEXTURE0);
      const oldTexture=gl.getParameter(gl.TEXTURE_BINDING_2D);
      let drawn=0,batches=0,detailed=0,check=false;
      const submitted=new Set();
      try{
        gl.useProgram(pipe.p);gl.disable(gl.CULL_FACE);
        gl.uniformMatrix4fv(pipe.vp,false,matrix);
        gl.uniform3fv(pipe.eye,eye);
        for(let i=0;i<8&&this.ready.length;i++)this.upload(this.ready.shift());
        this.pump();
        if(badge.dataset.testing==='yes'){
          if(this.query&&gl.getQueryParameter(this.query,gl.QUERY_RESULT_AVAILABLE)){
            if(gl.getQueryParameter(this.query,gl.QUERY_RESULT))badge.dataset.pixels='yes';
            gl.deleteQuery(this.query);this.query=null;
          }
          if(!this.query&&this.active.size>0&&!gl.getQuery(gl.ANY_SAMPLES_PASSED,gl.CURRENT_QUERY)){
            this.query=gl.createQuery();gl.beginQuery(gl.ANY_SAMPLES_PASSED,this.query);check=true;
          }
        }
        if(this.blocks.length){
          const far=this.far;
          gl.useProgram(far.p);gl.uniformMatrix4fv(far.vp,false,matrix);gl.uniform3fv(far.eye,eye);
          for(const block of this.blocks){
            const c=block.parts[0];
            if(!c.vao||!inView(block.b,matrix,eye))continue;
            gl.bindVertexArray(c.vao);gl.bindTexture(gl.TEXTURE_2D,c.texture);
            gl.uniform3fv(far.base,block.base);gl.uniform3fv(far.size,block.size);
            // Omit a primitive from the atlas as soon as the corresponding
            // full-resolution material arrives. Draw contiguous spans once.
            let begin=0;
            for(const {m,start,end} of block.models){
              let coarse=block.dist>=this.profile.near;
              if(!coarse)for(let i=start;i<end;i++){
                const part=m.parts[i];
                if(!part.vao||!(part.want>=0)){coarse=true;continue}
                if(part.first>begin){
                  gl.drawArrays(gl.TRIANGLES,begin,part.first-begin);
                  batches++;
                }
                begin=part.first+part.n;
              }
              if(coarse&&inView(m.b,matrix,eye))submitted.add(m);
            }
            if(c.n>begin){
              gl.drawArrays(gl.TRIANGLES,begin,c.n-begin);
              batches++;
            }
          }
          gl.useProgram(pipe.p);
        }
        for(const m of this.candidates){
          if(!inView(m.b,matrix,eye))continue;
          let shown=false;
          for(const c of m.upgrades||m.parts)if(c.vao&&c.want>=0){
            gl.bindVertexArray(c.vao);gl.bindTexture(gl.TEXTURE_2D,c.texture);
            gl.drawArrays(gl.TRIANGLES,0,c.n);
            drawn++;shown=true;
          }
          if(shown){submitted.add(m);detailed++}
        }
        this.walls.draw(this.active,data,matrix,eye,inView,badge.dataset);
      }finally{
        if(check)gl.endQuery(gl.ANY_SAMPLES_PASSED);
        gl.bindVertexArray(oldVAO);gl.bindBuffer(gl.ARRAY_BUFFER,oldBuffer);
        gl.bindTexture(gl.TEXTURE_2D,oldTexture);gl.activeTexture(oldUnit);
        if(oldCull)gl.enable(gl.CULL_FACE);
        gl.useProgram(renderer.program);
      }
      this.stats.drawn=drawn+batches;this.stats.models=submitted.size;
      badge.dataset.drawn=String(drawn+batches);
      badge.dataset.skyline=String(batches);
      badge.dataset.detailed=String(detailed);
      badge.dataset.visible=String(submitted.size);
      badge.dataset.resident=String(this.active.size);
      badge.dataset.mib=((this.stats.bytes+this.walls.bytes)/1048576).toFixed(1);
      badge.dataset.pending=String(this.queue.length+this.ready.length+this.loading);
      badge.dataset.reads=String(this.stats.reads);
    }
  }

  function connect(index){
    if(typeof window.buildDistrictTile!=='function'||typeof DistrictWorld!=='function'||
       typeof Renderer!=='function')throw Error('Unsupported simulator build');
    const nativeBuild=window.buildDistrictTile;
    const update=DistrictWorld.prototype.update;
    const draw=Renderer.prototype.draw;
    const worlds=new WeakMap();
    let layer=null,removed=0,unmatched=0,enabled=true;
    const records=new WeakSet();
    function refresh(world){
      // Use the game's cache lifetime and disposal logic, including fixtures.
      for(const entry of world.cache.values())entry.detail=-1;
      world.anchor=null;
    }
    window.buildDistrictTile=function(tile,data,...args){
      if(!enabled||!tile.buildings?.length)return nativeBuild.call(this,tile,data,...args);
      const recordsInTile=tile.buildings;
      tile.buildings=recordsInTile.filter(record=>{
        const plot=data.foundationPlot?.get(record.id)??record.id;
        // Preserve the game's specialised interactive structures.
        if(data.facades?.byPlot?.has(plot)||record.hall)return true;
        const reason=index.replacement(record);
        if(!reason)return true;
        if(!records.has(record)){
          records.add(record);removed++;
          if(reason===2)unmatched++;
        }
        return false;
      });
      badge.dataset.replaced=String(removed);
      badge.dataset.unmatched=String(unmatched);
      try{return nativeBuild.call(this,tile,data,...args)}
      finally{tile.buildings=recordsInTile}
    };
    DistrictWorld.prototype.update=function(renderer,position,force,...rest){
      if(!worlds.has(this)||worlds.get(this)!==enabled){
        worlds.set(this,enabled);
        refresh(this);force=true;
      }
      const out=update.call(this,renderer,position,force,...rest);
      if(badge.dataset.applied!==String(enabled))badge.dataset.applied=String(enabled);
      return out;
    };
    Renderer.prototype.draw=function(mesh,model,depth,...rest){
      const out=draw.call(this,mesh,model,depth,...rest);
      if(enabled&&mesh?.district&&!depth&&!this.orthoHeight){
        try{
          if(!layer||layer.gl!==this.gl)layer=new Buildings(index,this.gl);
          layer.draw(this,mesh.district.data);
        }catch(e){enabled=false;label();fail(e)}
      }
      return out;
    };
    const toggle=document.createElement('button');
    toggle.type='button';
    toggle.style.cssText='pointer-events:auto;cursor:pointer;min-height:26px;min-width:48px;padding:3px 6px;border-radius:5px;border:1px solid #ffffff36;font:600 11px/1.2 system-ui;white-space:nowrap';
    toggle.title='Toggle government buildings (F8) · 切換政府建築模型';
    toggle.setAttribute('aria-label',toggle.title);
    toggle.setAttribute('aria-keyshortcuts','F8');
    badge.insertBefore(toggle,text);
    const label=()=>{
      badge.dataset.enabled=String(enabled);
      toggle.textContent=enabled?'HK 3D':'Original';
      toggle.style.background=enabled?'#fbd965':'#344152';
      toggle.style.color=enabled?'#111':'white';
      toggle.setAttribute('aria-pressed',String(enabled));
      note(credit);
    };
    toggle.onclick=()=>{
      enabled=!enabled;label();
      toggle.blur();
    };
    label();
    window.addEventListener('keydown',ev=>{
      if((ev.code==='F8'||ev.key==='F8'||ev.keyCode===119)&&!ev.repeat){
        toggle.click();
        ev.preventDefault();
      }
    },true);
  }

  input.onchange=async()=>{
    try{
      const files=Array.from(input.files).filter(f=>f.name.endsWith('.hki'));
      const skyline=Array.from(input.files).filter(f=>f.name.endsWith('.hkl'));
      if(!files.length)throw Error('Choose at least one .hki sheet');
      const index=new DistrictIndex();
      button.disabled=true;
      for(let i=0;i<files.length;i+=8){
        await Promise.all(files.slice(i,i+8).map(file=>index.add(file)));
        note('Indexing '+index.sheets.size+' / '+files.length+' map sheets');
      }
      for(let i=0;i<skyline.length;i+=8){
        await Promise.all(skyline.slice(i,i+8).map(file=>index.addSkyline(file)));
        note('Indexing skyline · '+index.batched.toLocaleString()+' buildings');
      }
      const boundary=badge.surveyArea;
      if(boundary&&boundary.expected===index.ids.size)index.inside=coastlineTest(boundary);
      delete badge.surveyArea;
      badge.dataset.scenery=index.inside?'survey':'matched';
      connect(index);
      badge.dataset.count=String(index.ids.size);
      badge.dataset.sheets=String(index.sheets.size);
      badge.dataset.groups=String(index.groups);
      badge.dataset.batched=String(index.batched);
      button.remove();input.remove();
      document.getElementById('scene')?.focus();
    }catch(e){fail(e)}
  };
})();
