// Visual retaining walls for surveyed buildings. Positions in the host's
// coordinate system stay independent of the survey tile's uint16 bounds.
(() => {
  'use strict';
  // The web tile is indexed. Skyline batches and raw detail materials are
  // triangle lists. Weld by position across texture seams within each model.
  function perimeter(vertices, indices, slots, project, base, size) {
    const stride = base ? 6 : 3;
    const columns = new Map(), points = new Array(vertices.length / stride);
    // The ground floor of a wide podium can climb several storeys across
    // the lot. Limit the band by footprint width and exclude the roof.
    for(const model of slots) {
      if(!model || columns.has(model))continue;
      const b=model.b;
      const span=Math.max(b[3]-b[0],b[5]-b[2]);
      const band=Math.min(16,Math.max(6,span*.26),(b[4]-b[1])*.74);
      columns.set(model,{limit:b[1]+band,map:new Map()});
    }
    for (let i = 0; i < vertices.length; i += stride) {
      const model = slots[base ? vertices[i + 3] : 0];
      if (!model) continue;
      const y = base ? base[1] + vertices[i+1] * size[1] / 65535 : vertices[i+1];
      // Exclude upper storeys, balconies and rooftop equipment.
      const {limit,map}=columns.get(model);
      if (y > limit) continue;
      const x = base ? base[0] + vertices[i] * size[0] / 65535 : vertices[i];
      const z = base ? base[2] + vertices[i+2] * size[2] / 65535 : vertices[i+2];
      const key = Math.round(x*100) * 4000000 + Math.round(z*100);
      let col = map.get(key);
      if (!col) {
        const [east,south] = project(x,z);
        col = {x:east, z:south, bottom:y, id:i/stride};
        map.set(key,col);
      }
      col.bottom = Math.min(col.bottom,y);
      points[i/stride] = {col,y};
    }
    const edges = new Map();
    function lower(a,b,k) {
      const p = a.col, q = b.col;
      if (p === q || a.y > p.bottom+.02 || b.y > q.bottom+.02) return;
      const x = base ? base[0] + vertices[k] * size[0] / 65535 : vertices[k];
      const z = base ? base[2] + vertices[k+2] * size[2] / 65535 : vertices[k+2];
      const y = base ? base[1] + vertices[k+1] * size[1] / 65535 : vertices[k+1];
      const [east,south] = project(x,z);
      const dx = q.x-p.x, dz = q.z-p.z, len2 = dx*dx+dz*dz;
      if (len2 < .0025) return;
      // The third corner must be ABOVE the edge and the face nearly vertical.
      // This rejects floor triangles and the upper half of a wall quad.
      const t = ((east-p.x)*dx + (south-p.z)*dz) / len2;
      const rise = y - a.y - t*(b.y-a.y);
      if (Math.abs((east-p.x)*dz-(south-p.z)*dx) > .12*Math.abs(rise)*Math.sqrt(len2)) return;
      const key = Math.min(p.id,q.id)*points.length + Math.max(p.id,q.id);
      // A second wall triangle below this edge makes it an internal seam.
      if (rise < -.04) edges.set(key,null);
      else if (rise > .04 && !edges.has(key)) edges.set(key,[p.x,a.y,p.z,q.x,b.y,q.z]);
    }
    const count = indices ? indices.length : points.length;
    for (let i=0; i<count; i+=3) {
      const j = indices ? indices[i] : i, k = indices ? indices[i+1] : i+1;
      const l = indices ? indices[i+2] : i+2;
      const a=points[j], b=points[k], c=points[l];
      if (a && b) lower(a,b,l*stride);
      if (b && c) lower(b,c,j*stride);
      if (c && a) lower(c,a,k*stride);
    }
    const out = new Float32Array(edges.size*6);
    let cursor=0;
    for (const edge of edges.values()) if(edge) { out.set(edge,cursor); cursor+=6; }
    return out.subarray(0,cursor);
  }

  function contains(ring,x,z) {
    let inside=false;
    for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
      const [a,b]=ring[i], [c,d]=ring[j];
      if ((b>z)!==(d>z) && x<a+(c-a)*(z-b)/(d-b)) inside=!inside;
    }
    return inside;
  }

  function generate(edges, data, tiles) {
    const missing=new Set(), faces=[];
    const [x0,z0,nx,nz,step]=data.elevation;
    // Towers over pedestrian arcades or other podiums can be well above
    // level streets. Only bridge large gaps where the land actually rises.
    const relief=new Map();
    function hillside(x,z) {
      const i=Math.floor((x-x0)/step), j=Math.floor((z-z0)/step);
      const key=i+nx*j;
      if(relief.has(key))return relief.get(key);
      let low=Infinity,high=-Infinity;
      for(const dx of [-2,0,2]) for(const dz of [-2,0,2]) {
        const u=x0+(i+dx)*step, w=z0+(j+dz)*step;
        if(i+dx<0||j+dz<0||i+dx>=nx||j+dz>=nz)continue;
        const k=Math.floor(u/128)*4096+Math.floor(w/128);
        if(tiles && !tiles[k])continue;
        if(!data.grid.has(k)){missing.add(k);continue}
        const h=data.land(u,w);
        if(h>.02){low=Math.min(low,h);high=Math.max(high,h)}
      }
      const slope=high-low>=3;
      relief.set(key,slope);
      return slope;
    }
    const height=(x,y,z)=>{
      if(x<x0 || z<z0 || x>=x0+(nx-1)*step || z>=z0+(nz-1)*step) return NaN;
      const key=Math.floor(x/128)*4096+Math.floor(z/128);
      // grid.has also returns true for ocean tiles absent from the manifest.
      if(tiles && !tiles[key]) return NaN;
      if(!data.grid.has(key)){missing.add(key);return NaN}
      const ground=data.sample(x,z,0,null,true);
      if(!ground || ground.lev!==0 || ground.kind==='road' || ground.kind==='water' ||
          !Number.isFinite(ground.height) || ground.height<=.02) return NaN;
      // Leave clearance for elevated plots and the roads beneath them.
      for(const plot of data.cell?.(x,z)?.building||[]) {
        if(plot.raised && Math.abs(plot.bottom-y)<2 && contains(plot.ring,x,z)) return NaN;
      }
      return ground.height;
    };
    let maxGap=0;
    for(let i=0;i<edges.length;i+=6) {
      const x=edges[i],y=edges[i+1],z=edges[i+2];
      const dx=edges[i+3]-x,dy=edges[i+4]-y,dz=edges[i+5]-z;
      const count=Math.max(1,Math.ceil(Math.hypot(dx,dz)/1.25));
      let a=x,b=y,c=z,h=height(x,y,z);
      for(let j=1;j<=count;j++) {
        const t=j/count, u=x+t*dx,v=y+t*dy,w=z+t*dz;
        const g=height(u,v,w), gap=Math.max(b-h,v-g);
        // Reject large discontinuities (e.g. an elevated structure above a
        // valley). Sink the sill into the slope to cover grid diagonal bends.
        if(gap>-.35 && gap<=32 && (gap<=1.25 || hillside((a+u)/2,(c+w)/2))) {
          const low=Math.min(h,g)-.85;
          const left=Math.min(b,low),right=Math.min(v,low);
          faces.push(a,b,c, a,left,c, u,v,w, u,v,w, a,left,c, u,right,w);
          maxGap=Math.max(maxGap,gap);
        }
        a=u;b=v;c=w;h=g;
      }
    }
    return {vertices:new Float32Array(faces),missing,maxGap};
  }

  class Walls {
    constructor(gl,horizon) {
      this.gl=gl;
      const program=this.program=gl.createProgram();
      for(const [kind,source] of [
        [gl.VERTEX_SHADER,`#version 300 es
          layout(location=0) in vec3 position;
          uniform mat4 vp;
          uniform vec3 eye;
          out vec3 local;
          void main(){local=position-eye;gl_Position=vp*vec4(local,1.);}`],
        [gl.FRAGMENT_SHADER,`#version 300 es
          precision highp float;
          in vec3 local;
          uniform vec3 eye;
          uniform float horizon;
          out vec4 color;
          float noiseAt(vec2 p){
            vec3 a=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
            a+=dot(a,a.yzx+33.33);
            return fract((a.x+a.y)*a.z);
          }
          void main(){
            vec3 n=normalize(cross(dFdx(local),dFdy(local)));
            float light=.77+.27*max(0.,dot(n,normalize(vec3(-.645,.727,.236))));
            float fog=smoothstep(35.,horizon,length(local));
            // World-aligned formwork and seams fade out at a distance.
            vec3 p=local+eye;
            vec2 uv=vec2(abs(n.x)>abs(n.z)?p.z:p.x,p.y);
            vec2 panel=uv/vec2(2.4,1.2);
            vec2 edge=abs(fract(panel+.5)-.5);
            vec2 aa=max(fwidth(panel),vec2(.002));
            vec2 seam=1.-smoothstep(vec2(0.),aa+.009,edge);
            float joints=max(seam.x,seam.y)*(1.-smoothstep(.01,.06,max(aa.x,aa.y)));
            float shade=.96+.08*noiseAt(floor(panel))-.18*joints;
            shade+=(noiseAt(floor(uv*19.))-.5)*.09*(1.-smoothstep(8.,32.,length(local)));
            vec3 concrete=vec3(.515,.52,.502)*light*shade;
            color=vec4(mix(concrete,vec3(.823,.876,.913),fog*.92),1.);
          }`]
      ]) {
        const shader=gl.createShader(kind);
        gl.shaderSource(shader,source);gl.compileShader(shader);
        if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program,shader);gl.deleteShader(shader);
      }
      gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
      this.vp=gl.getUniformLocation(program,'vp');
      this.eye=gl.getUniformLocation(program,'eye');
      this.range=gl.getUniformLocation(program,'horizon');
      this.horizon=horizon;
      this.bytes=0;
    }
    free(part) {
      const wall=part.wall;
      if(wall?.vao){
        this.gl.deleteVertexArray(wall.vao);this.gl.deleteBuffer(wall.buffer);
        this.bytes-=wall.count*12;
      }
      part.wall=null;
    }
    draw(parts,data,matrix,eye,inView,stats) {
      if(!data?.grid || !data.elevation)return;
      const gl=this.gl;
      gl.useProgram(this.program);
      gl.uniformMatrix4fv(this.vp,false,matrix);gl.uniform3fv(this.eye,eye);
      gl.uniform1f(this.range,this.horizon);
      let triangles=0,maxGap=0;
      for(const part of parts) {
        if(!part.edges?.length || part.want<0)continue;
        const block=part.tile||part.model;
        if(block.dist>320)continue;
        let wall=part.wall;
        if(!wall || wall.data!==data || (wall.missing.size && [...wall.missing].some(k=>data.grid.has(k)))) {
          this.free(part);
          const result=generate(part.edges,data,globalThis.roadGrid?.tiles);
          const bounds=block.b.slice();
          bounds[1]-=result.maxGap+2;
          wall=part.wall={data,bounds,missing:result.missing,gap:result.maxGap,count:result.vertices.length/3};
          if(wall.count) {
            wall.vao=gl.createVertexArray();gl.bindVertexArray(wall.vao);
            wall.buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,wall.buffer);
            gl.bufferData(gl.ARRAY_BUFFER,result.vertices,gl.STATIC_DRAW);
            gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
            this.bytes+=result.vertices.byteLength;
          }
        }
        if(!wall.count || !inView(wall.bounds,matrix,eye))continue;
        gl.bindVertexArray(wall.vao);gl.drawArrays(gl.TRIANGLES,0,wall.count);
        triangles+=wall.count/3;maxGap=Math.max(maxGap,wall.gap);
      }
      stats.foundationTriangles=String(triangles);
      stats.maxGapMetres=maxGap.toFixed(2);
    }
  }
  globalThis.LandsFoundations={perimeter,generate,Walls};
})();
