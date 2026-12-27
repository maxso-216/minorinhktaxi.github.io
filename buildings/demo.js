/* Optional Lands Department 3D layer for the public HK Taxi fork.
 * Roads, taxi physics, traffic, fares and controls remain simulator-owned.
 */
(() => {
  'use strict';
  if (window.__landsdDemo) return;
  window.__landsdDemo = true;
  const base = new URL('./buildings/data/', location.href);
  if (base.origin !== location.origin) return;
  const config = matchMedia('(pointer: coarse)').matches
    ? {sky:560,near:102}
    : {sky:900,near:186};
  const grid = [
    [-.170706871,.377356441],[-.804569984,.021061628],
    [-.0210576552,.0187918674],[-.000027930895,.0320454994],
    [-.0640298405,-.0000483173689],[.0000279492182,.000553301126]
  ];
  const project = (east,south) => {
    const x=east*.001,z=south*.001;
    const d=i=>grid[0][i]+x*(grid[1][i]+x*grid[3][i]+z*grid[4][i])
      +z*(grid[2][i]+z*grid[5][i]);
    return [east+d(0),south+d(1)];
  };
  const worldBounds = b => {
    const p=[project(b[0],b[2]),project(b[0],b[5]),
      project(b[3],b[2]),project(b[3],b[5])];
    const xs=p.map(q=>q[0]),zs=p.map(q=>q[1]);
    return [Math.min(...xs),b[1],Math.min(...zs),
      Math.max(...xs),b[4],Math.max(...zs)];
  };
  const edge=96,cell=(i,j)=>i*4096+j;
  const distance=(x,z,b)=>Math.hypot(Math.max(0,b[0]-x,x-b[3]),
    Math.max(0,b[2]-z,z-b[5]));
  const eachCell=(x0,z0,x1,z1,fn)=>{
    for(let i=Math.floor(x0/edge);i<=Math.floor(x1/edge);i++)
      for(let j=Math.floor(z0/edge);j<=Math.floor(z1/edge);j++)fn(cell(i,j));
  };
  const host=document.getElementById('mk'),toolbar=document.getElementById('driveTools');
  if(!host||!toolbar)return;
  const control=document.createElement('button');
  control.type='button';control.className='icon';control.id='landsdToggle';
  control.textContent='HK 3D';
  control.style.cssText='width:61px!important;min-width:61px;height:44px;min-height:44px;font:700 12px/1.15 system-ui;letter-spacing:0;white-space:nowrap;border-left:1px solid #ffffff26!important';
  control.setAttribute('aria-label','切換地政總署 3D 建築。按 F8');
  control.setAttribute('aria-keyshortcuts','F8');
  control.setAttribute('aria-pressed','true');
  control.title='Government 3D buildings · 地政總署實景建築 · F8';
  toolbar.prepend(control);
  const status=document.createElement('span');
  status.id='landsdStatus';status.setAttribute('role','status');
  status.setAttribute('aria-live','polite');
  status.style.cssText='position:fixed;z-index:2147483000;left:max(12px,env(safe-area-inset-left));top:calc(max(8px,env(safe-area-inset-top)) + 56px);max-width:min(52vw,410px);display:none;padding:5px 9px;border-radius:7px;background:#08111ddd;color:#f5f7f9;border:1px solid #ffffff30;font:10px/1.35 system-ui;pointer-events:auto';
  const sourceLink=document.createElement('a');
  sourceLink.href='https://portal.csdi.gov.hk/csdi-webpage/doc/TNC';
  sourceLink.target='_blank';sourceLink.rel='noopener noreferrer';
  sourceLink.textContent='CSDI 資料來源與條款';
  sourceLink.style.cssText='color:#ffe071';
  status.append(document.createTextNode('香港地政總署 3D 建築 · '),sourceLink);
  host.append(status);
  const message=t=>{status.dataset.message=t;sourceLink.previousSibling.textContent='香港地政總署 3D 建築 · '+t+' · '};
  let index=null,layer=null,failed=false,enabled=true,loadStart=false;
  const fail=err=>{
    if(failed)return;
    control.dataset.error=String(err?.message||err);
    failed=true;enabled=false;control.disabled=true;
    control.setAttribute('aria-pressed','false');
    control.style.background='#762b31';control.textContent='HK 3D!';
    message('暫時無法載入 · '+String(err?.message||err).slice(0,100));
    for(const world of index?.worlds||[])refresh(world);
    console.error('Lands Department web layer',err);
  };
  const refresh=world=>{
    if(!world?.cache)return;
    for(const entry of world.cache.values())entry.detail=-1;
    world.anchor=null;
  };
  class SurveyIndex{
    constructor(){this.cells=new Map();this.distant=new Map();this.ids=new Map();
      this.tiles=[];this.worlds=new Set();this.matches=new WeakMap();}
    near(x,z,r,map=this.cells){
      const found=new Set();
      eachCell(x-r,z-r,x+r,z+r,k=>{for(const m of map.get(k)||[])found.add(m)});
      return Array.from(found).filter(m=>(m.dist=distance(x,z,m.b))<r)
        .sort((a,b)=>a.dist-b.dist);
    }
    replacement(record){
      if(this.matches.has(record))return this.matches.get(record);
      const ring=record.ring;if(!ring?.length)return 0;
      const xs=ring.map(p=>p[0]),zs=ring.map(p=>p[1]);
      const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...zs),b=Math.max(...zs);
      const x=(l+r)/2,z=(t+b)/2,seen=new Set();let found=false;
      eachCell(l-1,t-1,r+1,b+1,k=>{
        if(found)return;
        for(const m of this.cells.get(k)||[]){
          const q=m.b;
          if(seen.has(m.id))continue;
          seen.add(m.id);
          const w=Math.min(q[3],r)-Math.max(q[0],l),h=Math.min(q[5],b)-Math.max(q[2],t);
          if(w<=0||h<=0)continue;
          const area=w*h/Math.max(.1,(r-l)*(b-t));
          // Keep the simulator building until the replacement mesh has made
          // it to WebGL. The layer invalidates native district meshes when a
          // survey tile becomes resident so the handoff happens automatically.
          if((area>.38||(area>.15&&distance(x,z,q)<1.6))&&m.tile.parts[0].vao){
            found=true;break;
          }
        }
      });
      const result=found?1:0;
      this.matches.set(record,result);
      return result;
    }
  }
  const vertexSource=[
    '#version 300 es',
    'layout(location=0) in vec3 vertex;layout(location=1) in vec2 uv;layout(location=2) in float slot;',
    'uniform mat4 vp;uniform vec3 eye;uniform vec3 base;uniform vec3 size;uniform vec2 grid[6];',
    'flat out vec2 origin;out vec2 tex;out vec3 local;',
    'void main(){vec3 pos=vertex*size+base;float x=pos.x*.001,z=pos.z*.001;',
    'vec2 off=grid[0]+x*(grid[1]+x*grid[3]+z*grid[4])+z*(grid[2]+z*grid[5]);',
    'local=(pos-eye)+vec3(off.x,0.,off.y);origin=vec2(slot,0.);tex=uv;',
    'gl_Position=vp*vec4(local,1.);}'
  ].join('\n');
  const fragmentSource=[
    '#version 300 es','precision highp float;',
    'in vec2 tex;in vec3 local;flat in vec2 origin;uniform sampler2D image;',
    'uniform float horizon;uniform vec3 atlasInfo;out vec4 result;',
    'void main(){vec2 size=vec2(textureSize(image,0));float pitch=atlasInfo.x,columns=atlasInfo.y,gutter=atlasInfo.z;',
    'vec2 start=vec2(mod(origin.x,columns),floor(origin.x/columns))*pitch+gutter;',
    'vec2 uv=(start+(pitch-2.*gutter)*fract(tex))/size;',
    'vec2 dx=(pitch-2.*gutter)*dFdx(tex)/size,dy=(pitch-2.*gutter)*dFdy(tex)/size;',
    'vec4 photo=textureGrad(image,uv,dx,dy);if(photo.a<.38)discard;',
    'vec3 n=normalize(cross(dFdx(local),dFdy(local)));',
    'float lit=.936+.13*max(0.,dot(n,normalize(vec3(-.645,.727,.236))))+.05*n.y;',
    'float fog=smoothstep(35.,horizon,length(local));',
    'result=vec4(mix(photo.rgb*lit,vec3(.823,.876,.913),fog*.92),1.);}'
  ].join('\n');
  function makePipeline(gl){
    const p=gl.createProgram();
    for(const [kind,src] of [[gl.VERTEX_SHADER,vertexSource],[gl.FRAGMENT_SHADER,fragmentSource]]){
      const sh=gl.createShader(kind);gl.shaderSource(sh,src);gl.compileShader(sh);
      if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
      gl.attachShader(p,sh);gl.deleteShader(sh);
    }
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    const old=gl.getParameter(gl.CURRENT_PROGRAM);
    gl.useProgram(p);gl.uniform2fv(gl.getUniformLocation(p,'grid[0]'),grid.flat());
    gl.uniform1f(gl.getUniformLocation(p,'horizon'),config.sky+60);gl.useProgram(old);
    return {p,vp:gl.getUniformLocation(p,'vp'),eye:gl.getUniformLocation(p,'eye'),
      base:gl.getUniformLocation(p,'base'),size:gl.getUniformLocation(p,'size'),
      atlas:gl.getUniformLocation(p,'atlasInfo')};
  }
  const inView=(box,m,eye)=>{
    for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){
      let d=m[15]+sign*m[12+axis];
      for(let i=0;i<3;i++){
        const n=m[4*i+3]+sign*m[4*i+axis];
        d+=n*(box[i+(n>0?3:0)]-eye[i]);
      }
      if(d<-.15)return false;
    }
    return true;
  };
  const readTile=async(tile,signal)=>{
    const url=new URL(tile.hash.slice(0,2)+'/'+tile.hash+'.bin',base);
    if(url.origin!==location.origin||!url.pathname.startsWith(base.pathname))
      throw Error('Cross-origin map request blocked');
    const response=await fetch(url,{method:'GET',credentials:'omit',redirect:'error',
      referrerPolicy:'no-referrer',cache:'force-cache',signal});
    if(!response.ok)throw Error('HTTP '+response.status+' for public map tile');
    const data=new Uint8Array(await response.arrayBuffer());
    if(data.byteLength!==tile.bytes||data.byteLength>16*1024*1024)
      throw Error('Public map tile size mismatch');
    return data;
  };
  async function inflateMesh(bytes,offset,len,nv,ni){
    if(!('DecompressionStream' in window))throw Error('請用新版 Chrome、Edge 或 Safari');
    const stream=new Blob([bytes.subarray(offset,offset+len)]).stream()
      .pipeThrough(new DecompressionStream('gzip'));
    const raw=new Uint8Array(await new Response(stream).arrayBuffer());
    const width=nv<65536?2:4,required=nv*12+ni*width;
    if(raw.byteLength!==required)throw Error('Invalid surveyed mesh size');
    const vertices=new Uint16Array(nv*6);
    let pos=0;
    for(let f=0;f<6;f++){
      let sum=0;const start=pos;pos+=nv*2;
      for(let i=0;i<nv;i++){
        const d=raw[start+i]|(raw[start+nv+i]<<8);
        sum=(sum+d)&65535;vertices[i*6+f]=sum;
      }
    }
    const indices=width===2?new Uint16Array(ni):new Uint32Array(ni);
    let sum=0;
    for(let i=0;i<ni;i++){
      let d=0;
      for(let b=0;b<width;b++)d|=raw[pos+b*ni+i]<<(8*b);
      sum=width===2?(sum+d)&65535:(sum+d)>>>0;indices[i]=sum;
    }
    return {vertices,indices,type:width===2?'UNSIGNED_SHORT':'UNSIGNED_INT'};
  }
  const makeImage=(bytes,type)=>createImageBitmap(new Blob([bytes],{type}),{
    premultiplyAlpha:'none',colorSpaceConversion:'none'});
  function addTo(map,obj){
    eachCell(obj.b[0],obj.b[2],obj.b[3],obj.b[5],key=>{
      if(!map.has(key))map.set(key,[]);
      map.get(key).push(obj);
    });
  }
  async function loadIndex(){
    const response=await fetch(new URL('index.json',base),{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
    if(!response.ok)throw Error('Survey index unavailable');
    const manifest=await response.json();
    if(manifest.format!=='HTX1'||manifest.reference[0]!==836590||manifest.reference[1]!==813466||
       manifest.models!==22048||manifest.triangles!==16193212||
       !Array.isArray(manifest.tiles)||manifest.tiles.length!==2927)
      throw Error('Survey build is incomplete or incompatible');
    const out=new SurveyIndex();
    for(const [hash,rawBox,count,triangles,bytes,photo,rows] of manifest.tiles){
      if(!/^[0-9a-f]{20}$/.test(hash)||!Number.isInteger(count)||count<0||
         !Number.isInteger(triangles)||triangles<1||bytes>16*1024*1024||
         photo>16*1024*1024||!Array.isArray(rows)||rows.length>256)
        throw Error('Invalid survey tile');
      const tile={hash,b:worldBounds(rawBox),rawBase:rawBox.slice(0,3),
        rawSize:rawBox.slice(3).map((v,i)=>Math.max(.001,v-rawBox[i])),
        models:[],parts:[],triangles,bytes,photo};
      const part={tile,want:-1,level:-1,busy:false,failed:[false,false],bytes:0};
      tile.parts.push(part);out.tiles.push(tile);addTo(out.distant,tile);
      let materialSlot=0;
      for(const [id,box,slot,materials] of rows){
        if(typeof id!=='string'||box.length!==6||slot!==materialSlot||
           !Number.isInteger(materials)||materials<1||slot+materials>256)
          throw Error('Invalid survey material order');
        const model={id,b:worldBounds(box),slot,materials,tile,dist:Infinity};
        tile.models.push(model);addTo(out.cells,model);materialSlot+=materials;
        if(!out.ids.has(id))out.ids.set(id,model);
      }
      if(materialSlot<1||count>rows.length)throw Error('Empty survey tile');
    }
    if(out.ids.size!==manifest.models)throw Error('Survey building count mismatch');
    return out;
  }
  class Buildings{
    constructor(idx,gl){
      this.idx=idx;this.gl=gl;this.pipe=makePipeline(gl);this.blocks=[];
      this.ready=[];this.queue=[];this.loading=0;this.active=new Set();
      this.last=0;this.reads=0;this.drawn=0;this.errors=0;
      this.dirty=new Set();this.refreshPending=false;
      this.ext=gl.getExtension('EXT_texture_filter_anisotropic');this.bytes=0;
    }
    refreshNative(tile){
      this.dirty.add(tile);
      if(this.refreshPending)return;
      this.refreshPending=true;
      setTimeout(()=>{
        this.refreshPending=false;
        for(const world of this.idx.worlds){
          for(const entry of world.cache.values()){
            // Rebuild only districts containing potentially changed plots.
            for(const block of this.dirty){
              const a=entry.bounds,b=block.b;
              if(a[0]>b[3]||a[3]<b[0]||a[2]>b[5]||a[5]<b[2])continue;
              entry.detail=-1;world.anchor=null;break;
            }
          }
        }
        this.dirty.clear();
      },300);
    }
    drop(c){
      const gl=this.gl;
      if(c.vao)gl.deleteVertexArray(c.vao);
      if(c.buffer)gl.deleteBuffer(c.buffer);
      if(c.ebo)gl.deleteBuffer(c.ebo);
      if(c.texture)gl.deleteTexture(c.texture);
      this.bytes-=c.bytes;
      this.refreshNative(c.tile);
      this.active.delete(c);c.vao=c.buffer=c.ebo=c.texture=null;c.level=-1;c.bytes=0;
      this.idx.matches=new WeakMap();
    }
    async decode(c,level){
      c.busy=true;let queued=false;
      try{
        if(level===0){
          const bytes=await readTile(c.tile);
          if(c.want<0)return;
          const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
          if(String.fromCharCode(...bytes.subarray(0,4))!=='HTX1')throw Error('Bad tile signature');
          const nv=v.getUint32(4,true),ni=v.getUint32(8,true),length=v.getUint32(12,true);
          const slots=v.getUint8(16)+1,alpha=v.getUint8(17);
          const detailSize=v.getUint8(18)*16,detailColumns=v.getUint8(19);
          if(!nv||ni!==c.tile.triangles*3||slots>256||alpha>1||
             detailSize<128||detailSize>352||detailColumns<1||detailColumns>16||
             20+length>=bytes.length)throw Error('Bad web mesh header');
          const mesh=await inflateMesh(bytes,20,length,nv,ni);
          if(c.want<0)return;
          const bitmap=await makeImage(bytes.subarray(20+length),alpha?'image/webp':'image/jpeg');
          if(c.want<0){bitmap.close();return}
          c.tile.cache={detailSide:detailSize,detailColumns};
          this.ready.push({c,mesh,bitmap,level:0,side:96,cols:Math.min(16,slots),gutter:4});
          queued=true;this.reads++;
        }else if(level===1&&c.level===0&&!c.failed[1]){
          const tile=c.tile,url=new URL(tile.hash.slice(0,2)+'/'+tile.hash+'.webp',base);
          if(url.origin!==location.origin||!url.pathname.startsWith(base.pathname))
            throw Error('Cross-origin photo request blocked');
          const response=await fetch(url,{credentials:'omit',redirect:'error',
            referrerPolicy:'no-referrer',cache:'force-cache'});
          if(!response.ok)throw Error('HTTP '+response.status+' for high-resolution photographs');
          const bytes=new Uint8Array(await response.arrayBuffer());
          if(bytes.byteLength!==tile.photo||bytes.byteLength>16*1024*1024)
            throw Error('High-resolution photograph size mismatch');
          if(c.want<1)return;
          const bitmap=await makeImage(bytes,'image/webp');
          if(c.want<1){bitmap.close();return}
          this.ready.push({c,bitmap,level:1,side:tile.cache.detailSide,
            cols:tile.cache.detailColumns,gutter:8});
          queued=true;this.reads++;
        }
      }catch(err){
        c.failed[level]=true;this.errors++;
        if(level===0)fail(err);
        else message('近距照片稍後再試 · 已保留低解像度模型');
      }finally{if(!queued)c.busy=false;this.loading--;this.pump()}
    }
    pump(){
      while(this.queue.length&&this.loading<3&&this.ready.length<8){
        const c=this.queue.shift(),level=c.level<0?0:c.want;
        if(c.busy||c.want<0||c.failed[level]||c.level>=level)continue;
        this.loading++;this.decode(c,level);
      }
    }
    update(x,z){
      for(const tile of this.blocks)tile.parts[0].want=-1;
      this.blocks=this.idx.near(x,z,config.sky+50,this.idx.distant);
      this.queue=[];
      for(const tile of this.blocks){
        const c=tile.parts[0];c.want=tile.dist<config.near?1:tile.dist<config.sky?0:-1;
        if(c.want>=0&&c.level<c.want&&!c.busy&&!c.failed[c.level<0?0:c.want]){
          c.priority=tile.dist+(c.vao?25:0);this.queue.push(c);
        }
      }
      for(const c of this.active)if(c.want<0&&!c.busy)this.drop(c);
      this.queue.sort((a,b)=>a.priority-b.priority);this.pump();
    }
    upload(item){
      const {c,bitmap,level,mesh}=item,gl=this.gl;
      c.busy=false;
      if(c.want<level){bitmap.close();return}
      if(!c.vao){
        c.geom=mesh.vertices.byteLength+mesh.indices.byteLength;
        c.vao=gl.createVertexArray();gl.bindVertexArray(c.vao);
        c.buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,c.buffer);
        gl.bufferData(gl.ARRAY_BUFFER,mesh.vertices,gl.STATIC_DRAW);
        c.ebo=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,c.ebo);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW);
        for(const a of [0,1,2])gl.enableVertexAttribArray(a);
        gl.vertexAttribPointer(0,3,gl.UNSIGNED_SHORT,true,12,0);
        gl.vertexAttribPointer(1,2,gl.HALF_FLOAT,false,12,8);
        gl.vertexAttribPointer(2,1,gl.UNSIGNED_SHORT,false,12,6);
        c.count=mesh.indices.length;c.type=mesh.type;
        c.texture=gl.createTexture();this.active.add(c);
        this.idx.matches=new WeakMap();
        this.refreshNative(c.tile);
      }
      gl.bindTexture(gl.TEXTURE_2D,c.texture);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,bitmap);
      gl.generateMipmap(gl.TEXTURE_2D);
      if(this.ext)gl.texParameterf(gl.TEXTURE_2D,this.ext.TEXTURE_MAX_ANISOTROPY_EXT,level?2:1);
      this.bytes-=c.bytes||0;
      c.bytes=c.geom+bitmap.width*bitmap.height*5.34;
      this.bytes+=c.bytes;
      c.atlas={side:item.side,cols:item.cols,gutter:item.gutter};c.level=level;
      bitmap.close();
    }
    draw(renderer){
      const gl=this.gl,pipe=this.pipe;
      if(gl.getParameter(gl.CURRENT_PROGRAM)!==renderer.program)return;
      const eye=gl.getUniform(renderer.program,renderer.u.uEye);
      const matrix=gl.getUniform(renderer.program,renderer.u.uVP);
      if(!eye||!matrix)throw Error('Simulator camera changed');
      if(performance.now()-this.last>220){
        const focus=renderer.islandCamera?.eye||eye;
        this.update(focus[0],focus[2]);this.last=performance.now();
      }
      const active=gl.getParameter(gl.ACTIVE_TEXTURE),vao=gl.getParameter(gl.VERTEX_ARRAY_BINDING);
      const buffer=gl.getParameter(gl.ARRAY_BUFFER_BINDING),cull=gl.isEnabled(gl.CULL_FACE);
      gl.activeTexture(gl.TEXTURE0);const texture=gl.getParameter(gl.TEXTURE_BINDING_2D);
      let drawn=0,models=0;
      try{
        gl.useProgram(pipe.p);gl.disable(gl.CULL_FACE);
        gl.uniformMatrix4fv(pipe.vp,false,matrix);gl.uniform3fv(pipe.eye,eye);
        for(let i=0;i<4&&this.ready.length;i++)this.upload(this.ready.shift());
        this.pump();
        for(const tile of this.blocks){
          const c=tile.parts[0];
          if(!c.vao||!inView(tile.b,matrix,eye))continue;
          gl.bindVertexArray(c.vao);gl.bindTexture(gl.TEXTURE_2D,c.texture);
          gl.uniform3fv(pipe.base,tile.rawBase);gl.uniform3fv(pipe.size,tile.rawSize);
          gl.uniform3f(pipe.atlas,c.atlas.side,c.atlas.cols,c.atlas.gutter);
          gl.drawElements(gl.TRIANGLES,c.count,gl[c.type],0);
          drawn++;models+=tile.models.length;
        }
      }finally{
        gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
        gl.bindTexture(gl.TEXTURE_2D,texture);gl.activeTexture(active);
        if(cull)gl.enable(gl.CULL_FACE);gl.useProgram(renderer.program);
      }
      control.dataset.drawn=String(drawn);control.dataset.visible=String(models);
      control.dataset.resident=String(this.active.size);
      control.dataset.pending=String(this.queue.length+this.ready.length+this.loading);
      control.dataset.mib=(this.bytes/1048576).toFixed(1);
      control.dataset.reads=String(this.reads);
      status.style.display='block';
      message((enabled?'HK 3D':'原遊戲建築')+' · '+
        index.ids.size.toLocaleString()+' 棟 · CSDI');
    }
  }
  async function initialise(){
    if(loadStart)return;loadStart=true;
    index=await loadIndex();
    const original=window.buildDistrictTile,update=DistrictWorld.prototype.update;
    const draw=Renderer.prototype.draw,worldState=new WeakMap(),seen=new WeakSet();
    if(typeof original!=='function'||typeof update!=='function'||typeof draw!=='function')
      throw Error('Simulator renderer is not ready');
    let replaced=0;
    let buildCalls=0,buildingTests=0,worldUpdates=0;
    const setButton=()=>{
      control.setAttribute('aria-pressed',String(enabled));
      control.style.background=enabled?'#fbd965':'#233543';
      control.style.color=enabled?'#12202b':'#f5f7f9';
      control.textContent=enabled?'HK 3D':'Original';
    };
    control.onclick=()=>{
      enabled=!enabled;setButton();
      if(!enabled)message('原遊戲建築');
      for(const w of index.worlds)refresh(w);
    };
    addEventListener('keydown',event=>{
      if(event.code==='F8'&&!event.repeat){control.click();event.preventDefault()}
    },true);
    window.buildDistrictTile=function(tile,data,...args){
      buildCalls++;
      control.dataset.buildCalls=String(buildCalls);
      if(!enabled||!tile.buildings?.length)return original.call(this,tile,data,...args);
      const originalBuildings=tile.buildings;
      tile.buildings=originalBuildings.filter(record=>{
        buildingTests++;
        const plot=data.foundationPlot?.get(record.id)??record.id;
        if(data.facades?.byPlot?.has(plot)||record.hall)return true;
        const why=index.replacement(record);
        if(!why)return true;
        if(!seen.has(record)){seen.add(record);replaced++}
        return false;
      });
      control.dataset.replaced=String(replaced);
      control.dataset.buildingTests=String(buildingTests);
      try{return original.call(this,tile,data,...args)}finally{tile.buildings=originalBuildings}
    };
    window.buildDistrictTile=LandsTerrain.wrap(window.buildDistrictTile,()=>enabled,control.dataset);
    fetch(new URL('./contrib/landsd-buildings/addon/island/hills.bin',location.href),
      {credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'})
      .then(r=>{if(!r.ok)throw Error('Terrain HTTP '+r.status);return r.blob()})
      .then(blob=>LandsTerrain.load(blob))
      .then(()=>{
        control.dataset.terrainReady='true';
        if(enabled)for(const world of index.worlds)refresh(world);
      }).catch(err=>console.warn('Using original Island terrain',err));
    DistrictWorld.prototype.update=function(renderer,position,force,...rest){
      worldUpdates++;control.dataset.worldUpdates=String(worldUpdates);
      index.worlds.add(this);
      if(!worldState.has(this)||worldState.get(this)!==enabled){
        worldState.set(this,enabled);refresh(this);force=true;
      }
      return update.call(this,renderer,position,force,...rest);
    };
    Renderer.prototype.draw=function(mesh,model,depth,...rest){
      const value=draw.call(this,mesh,model,depth,...rest);
      if(enabled&&mesh?.district&&!depth&&!this.orthoHeight){
        try{if(!layer||layer.gl!==this.gl)layer=new Buildings(index,this.gl);layer.draw(this)}
        catch(err){fail(err)}
      }
      return value;
    };
    setButton();
    control.dataset.models=String(index.ids.size);
    control.dataset.tiles=String(index.tiles.length);
  }
  initialise().catch(fail);
})();
