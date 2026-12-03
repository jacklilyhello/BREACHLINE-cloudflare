(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const FOV = 68 * Math.PI / 180;
  const SCOPE_ZOOM = 3;
  const sun = [0.38, 0.83, 0.44];
  const palette = new Map();
  function rgb(hex) {
    if (!palette.has(hex)) {
      const n = parseInt(hex.slice(1), 16);
      palette.set(hex, [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]);
    }
    return palette.get(hex);
  }
  function tint(hex, scale) {
    return '#' + rgb(hex).map(c => Math.min(255, Math.round(c * 255 * scale)).toString(16).padStart(2, '0')).join('');
  }
  function sub(a, b) {return [a[0]-b[0], a[1]-b[1], a[2]-b[2]];}
  function cross(a, b) {return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];}
  function unit(a) {
    const len = Math.hypot(...a) || 1;
    return [a[0]/len, a[1]/len, a[2]/len];
  }
  function dot(a,b) {return a[0]*b[0] + a[1]*b[1] + a[2]*b[2];}

  const cubeFaces = [[4,5,6,7],[1,0,3,2],[0,4,7,3],[5,1,2,6],[7,6,2,3],[0,1,5,4]];
  function createMesh(software = false) {
    const data = [], faces = [];
    const mesh = {
      data, faces, material: 0, capture: null,
      face(points, color, material = mesh.material) {
        const a = points[0], n = unit(cross(sub(points[1],a), sub(points[2],a)));
        const c = rgb(color);
        if (software || mesh.capture) {
          const surface = {points,n,c,material};
          if (software) faces.push(surface);
          if (mesh.capture) mesh.capture.push(surface);
        }
        if (!software) {
          const push = v => data.push(v[0],v[1],v[2],n[0],n[1],n[2],c[0],c[1],c[2],material);
          for(let i=1;i<points.length-1;i++) {push(a);push(points[i]);push(points[i+1]);}
        }
      },
      solid(corners,color) {
        for(const ids of cubeFaces) mesh.face(ids.map(i => corners[i]),color);
      },
      box(x,y,z,w,h,d,color) {mesh.rotBox(x,y,z,w,h,d,0,0,0,color);},
      rotBox(x,y,z,w,h,d,ay,az,ax,color) {
        const sinY = Math.sin(ay), cosY = Math.cos(ay), sinZ = Math.sin(az), cosZ = Math.cos(az), sinX = Math.sin(ax), cosX = Math.cos(ax);
        const corners = [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]].map(([i,j,k]) => {
          const lx = i*w/2, ly = j*h/2, lz = k*d/2;
          const rx = lx, ry = ly*cosX - lz*sinX, rz = ly*sinX + lz*cosX;
          const sx = rx*cosZ - ry*sinZ, sy = rx*sinZ + ry*cosZ;
          return [x+sx*cosY+rz*sinY,y+sy,z-sx*sinY+rz*cosY];
        });
        mesh.solid(corners,color);
      },
      beam(a,b,w,d,color) {
        const v = unit(sub(b,a));
        const side = unit(cross(v, Math.abs(v[1]) < .94 ? [0,1,0] : [0,0,1]));
        const top = unit(cross(side,v));
        const corners = [a,b].map(pos => [[-1,-1],[-1,1],[1,1],[1,-1]].map(([i,j]) =>
          pos.map((p,k) => p + i*w*.5*side[k]+j*d*.5*top[k])));
        const center = a.map((p,k)=>(p+b[k])/2);
        for (const f of [corners[0],corners[1],...[0,1,2,3].map(i=>[corners[0][i],corners[0][(i+1)%4],corners[1][(i+1)%4],corners[1][i]])]) {
          if(dot(cross(sub(f[1],f[0]),sub(f[2],f[0])),sub(f[0],center))<0) f.reverse();
          mesh.face(f,color);
        }
      },
      tube(x,y,z,r,length,axis,color,sides=12) {
        const ring = sign => Array.from({length:sides},(_,i) => {
          const a = TAU*i/sides, u = r*Math.cos(a), v = r*Math.sin(a), s = sign*length/2;
          return axis==='x' ? [x+s,y+u,z+v] : axis==='z' ? [x+u,y+v,z+s] : [x+u,y+s,z+v];
        });
        const t = ring(1), b = ring(-1), center=[x,y,z];
        const polygons = [t.slice(),b.slice(),...t.map((p,i)=>[p,b[i],b[(i+1)%sides],t[(i+1)%sides]])];
        for(const f of polygons) {
          if(dot(cross(sub(f[1],f[0]),sub(f[2],f[0])),sub(f[0],center))<0) f.reverse();
          mesh.face(f,color);
        }
      }
    };
    return mesh;
  }

  const glyphs = {
    '0':['111','101','101','101','111'], '7':['1111','0001','0010','0100','0100'],
    'A':['0110','1001','1111','1001','1001'], 'B':['1110','1001','1110','1001','1110'],
    'R':['1110','1001','1110','1010','1001'], 'Y':['10001','01010','00100','00100','00100'],
    'D':['1110','1001','1001','1001','1110'], '2':['1110','0001','0110','1000','1111'],
    '1':['010','110','010','010','111'], '3':['1110','0001','0110','0001','1110']
  };
  function stencil(m, str, x,y,z, cell, axis, color) {
    const size = [...str].reduce((n,key)=>n+(glyphs[key]?.[0].length||2)+1, -1);
    let pos = -size*cell/2;
    const point = (u,v)=>axis==='x'?[x,y+v,z-u]:[x+u,y+v,z];
    for(const char of str) {
      const rows=glyphs[char];
      if(!rows) {pos+=3*cell;continue;}
      rows.forEach((row,j) => {
        let i=0;
        while(i<row.length) {
          if(row[i]==='0') {i++;continue;}
          let end=i+1;
          while(row[end]==='1') end++;
          const l=pos+i*cell, r=pos+end*cell, b=(4-j)*cell, t=b+cell*.98;
          m.face([point(l,b),point(r,b),point(r,t),point(l,t)],color,4);
          i=end;
        }
      });
      pos+=(rows[0].length+1)*cell;
    }
  }
  function floorQuad(mesh,x,z,w,d,y,color,material=4) {
    mesh.face([[x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],[x-w/2,y,z-d/2]],color,material);
  }
  function addFloor(m,W,D,low) {
    floorQuad(m,W/2,D/2,W+80,D+80,-.025,'#b2aa97',1);
    for(let i=0;i<W;i+=4.8) floorQuad(m,i,D/2,.023,D,.003,'#857f71');
    for(let i=0;i<D;i+=5.8) floorQuad(m,W/2,i,W,.022,.003,'#8e897b');
    for(let i=2;i<D;i+=5) for(const x of [W*.22,W*.75]) {
      floorQuad(m,x,i,.11,2.4,.011,'#ded8be');
    }
    const railX=W*.49;
    for(const x of [railX-.64,railX+.64]) {
      floorQuad(m,x,D/2,.135,D,.012,'#525855');
      floorQuad(m,x-.025,D/2,.035,D,.014,'#b2ada0');
    }
    for(let i=1;i<D;i+=.84) {
      floorQuad(m,railX,i,1.7,.16,.005,'#938a75');
    }
    for(const [x,z] of [[W*.32,D*.40],[W*.73,D*.69]]) {
      for(const s of [-1,1]) {
        floorQuad(m,x+s*2.05,z,.10,4.2,.013,'#d4ae4a');
        floorQuad(m,x,z+s*2.05,4.2,.10,.013,'#d4ae4a');
      }
    }
    if(!low) {
      let random=52;
      const rng=()=>{random=(random*1664525+1013904223)>>>0;return random/4294967296;};
      for(let i=0;i<155;i++) {
        const x=rng()*W,z=rng()*D,len=.05+rng()*.48;
        m.face([[x,.006,z],[x+.018,.006,z+.024],[x+len,.006,z-.18],[x+len*.7,.006,z-.16]],'#918d7f',4);
      }
    }
  }
  function addShadow(m,b) {
    const {x,z,w,d,h}=b, dx=-h*.46,dz=-h*.53;
    const left=x-w/2, right=x+w/2, back=z-d/2, front=z+d/2;
    const p=(a,c)=>[a,.026,c];
    const corners=[p(left+dx,back+dz),p(right+dx,back+dz),p(right,back),p(right,front),p(left,front),p(left+dx,front+dz)];
    m.face(corners.reverse(),'#707d79',6);
  }
  function addContainer(m,b,id,low) {
    const {x,z,w,d,h,color:c}=b, xLong=w>=d, L=xLong?w:d, S=xLong?d:w;
    const at=(u,v,l,a,k,f,col)=>xLong?m.box(x+u,v,z+l,a,k,f,col):m.box(x+l,v,z+u,f,k,a,col);
    const dark=tint(c,.63),rim=tint(c,.85), face=tint(c,1.07);
    m.material=2;m.box(x,h/2,z,w,h,d,c);
    for(const s of [-1,1]) {
      const side=s*(S/2+.012);
      for(const yy of [.12,h-.13]) at(0,yy,side,L,.16,.1,rim);
      const step=low?.78:.46;
      for(let u=-L/2+.30;u<L/2-.17;u+=step) {
        at(u,h/2,side,.072,h-.36,.065,face);
      }
      for(const end of [-1,1]) {
        const u=end*(L/2-.085);at(u,h/2,side,.16,h,.102,dark);
        for(const yy of [.13,h-.13]) at(u,yy,side,.23,.21,.14,'#5d6360');
      }
    }
    for(const end of [-1,1]) {
      const u=end*(L/2+.016);
      at(u,h/2,0,.066,h-.25,.065,dark);
      for(const y of [.12,h-.16]) at(u,y,0,.085,.14,S,rim);
      for(const side of [-1,1]) {
        at(u,h/2,S*.27*side,.085,h-.30,.06,'#9aa29a');
        at(u,h*.46,S*.21*side,.11,.065,S*.17,'#69726d');
      }
    }
    m.material=0;
    if(xLong) {
      const cell=Math.min(.16,h*.055,L*.05);
      m.box(x-L*.28,h*.6,z+d/2+.094,cell*8.8,cell*6.5,.02,dark);
      stencil(m,id%3===0?'07':(id%3===1?'R2':'D1'),x-L*.28,h*.6-cell*2.5,z+d/2+.106,cell,'z','#e5e4cb');
    } else {
      const cell=Math.min(.16,h*.055,L*.05);
      m.box(x+w/2+.094,h*.6,z-L*.23,.02,cell*6.5,cell*8.8,dark);
      stencil(m,'07',x+w/2+.106,h*.6-cell*2.5,z-L*.23,cell,'x','#e5e4cb');
    }
  }
  function addCrate(m,b) {
    const{x,z,w,d,h,color}=b;
    m.material=1;m.box(x,h/2,z,w,h,d,color);m.material=0;
    const frame=tint(color,.68), board=tint(color,.81);
    for(const s of [-1,1]) {
      for(const y of [.13,h-.14]) {
        m.box(x,y,z+s*d/2,w,.17,.06,frame);
        m.box(x+s*w/2,y,z,.06,.17,d,frame);
      }
      for(let i=1;i<Math.ceil(w/.58);i++) m.box(x-w/2+i*w/Math.ceil(w/.58),h/2,z+s*(d/2+.02),.018,h-.27,.02,board);
      for(let i=1;i<Math.ceil(d/.58);i++) m.box(x+s*(w/2+.02),h/2,z-d/2+i*d/Math.ceil(d/.58),.02,h-.27,.018,board);
      for(const k of [-1,1]) m.box(x+k*(w/2-.065),h/2,z+s*d/2,.14,h,.082,frame);
      m.beam([x-w/2+.14,.23,z+s*(d/2+.065)],[x+w/2-.14,h-.22,z+s*(d/2+.065)],.13,.10,frame);
    }
  }
  function addBuilding(m,b,id,low) {
    const{x,z,w,d,h,color}=b;
    m.material=1;m.box(x,h/2,z,w,h,d,color);m.material=0;
    const near=z+d/2;
    m.box(x,h+.10,z,w+.28,.20,d+.28,'#616967');
    m.box(x,h*.74,near+.055,w,.15,.12,'#839086');
    const doorW=Math.min(w*.44,3.2),doorH=Math.min(h*.81,3.2),doorX=x+w*.19;
    m.box(doorX,doorH/2,near+.055,doorW,doorH,.12,'#414e4d');
    m.box(doorX,doorH*.46,near+.13,doorW*.92,doorH*.92,.055,'#6a756f');
    for(let y=.23;y<doorH*.89;y+=.23) m.box(doorX,y,near+.168,doorW*.91,.025,.024,'#596461');
    const cell=Math.min(.23,w*.035,h*.06);
    stencil(m,id%2?'A':'B',x-w*.28,h*.36,near+.095,cell,'z','#a36c2f');
    const side=x+w/2+.018;
    for(let k=-d/2+.8;k<d/2-.4;k+=1.55) {
      m.box(side,h*.71,z+k,.06,h*.26,1.17,'#536768');
      m.box(side+.04,h*.71,z+k,.06,.069,1.16,'#c5c3af');
      m.box(side+.04,h*.71,z+k,.06,h*.26,.05,'#b2b4a4');
    }
    if(!low && w>3.5) {
      m.box(x-w*.20,h+.37,z,w*.32,.54,1.0,'#91a19a');
      for(let k=0;k<5;k++) m.box(x-w*.29+k*.16,h+.38,z+.51,.068,.34,.03,'#505d5a');
    }
  }
  function addWall(m,b) {
    const {x,z,w,d,h,color}=b;
    m.material=1;m.box(x,h/2,z,w,h,d,color);m.material=0;
    m.box(x,h-.065,z,w+.08,.15,d+.08,'#777e77');
    const longX=w>d,L=longX?w:d;
    for(let p=-L/2+.2;p<L/2;p+=3.2) {
      if(longX) m.box(x+p,h/2,z,.12,h,.12+d,'#888e82');
      else m.box(x,h/2,z+p,.12+w,h,.12,'#888e82');
    }
  }
  function addConcrete(m,b) {
    const{x,z,w,d,h,color}=b;
    m.material=1;m.box(x,h/2,z,w,h,d,color);m.material=0;
    m.box(x,h*.12,z,w+.075,h*.23,d+.075,tint(color,.83));
    m.box(x,h-.035,z,w+.04,.07,d+.04,tint(color,1.10));
    for(const side of [-1,1]) {
      const longX=w>=d;
      const span=Math.min(longX?w*.62:d*.62,2.1), y=h*.64, bandH=Math.min(h*.23,.32);
      if(longX) m.box(x,y,z+side*(d/2+.019),span,bandH,.036,'#dea945');
      else m.box(x+side*(w/2+.019),y,z,.036,bandH,span,'#dea945');
      for(let u=-span*.43;u<span*.42;u+=.32) {
        const p=[[u-.065,-bandH/2],[u+.075,-bandH/2],[u+.21,bandH/2],[u+.072,bandH/2]];
        if(longX) m.face(p.map(([i,j])=>[x+i,y+j,z+side*(d/2+.041)]),'#4c514e',4);
        else m.face(p.map(([i,j])=>[x+side*(w/2+.041),y+j,z+i]),'#4c514e',4);
      }
    }
  }
  function addGantry(m, x,z, length,height) {
    const amber='#c18b42', pale='#d8af61', brown='#8b7656';
    for(const s of [-1,1]) {
      const px=x+s*length/2;
      for(const t of [-1,1]) {
        m.box(px,.62,z+t*1.55,.89,1.15,.87,'#697778');
        m.beam([px+s*.52,1.07,z+t*1.55],[px,height,z+t*.45],.34,.37,amber);
      }
      m.beam([px,height*.40,z-1.17],[px,height*.71,z+1.0],.19,.17,brown);
      m.beam([px,height*.40,z+1.17],[px,height*.71,z-1.0],.19,.17,brown);
    }
    for(const side of [-1,1]) {
      const zz=z+side*.57;
      m.box(x,height+.1,zz,length+1.85,.24,.30,amber);
      m.box(x,height+1.47,zz,length+1.85,.28,.34,pale);
      const n=Math.ceil(length/2.3), step=length/n;
      for(let j=0;j<n;j++) {
        const u=x-length/2+j*step;
        m.beam([u,height+.22,zz],[u+step,height+1.35,zz],.105,.13,amber);
        m.beam([u,height+.22,zz],[u,height+1.35,zz],.095,.12,amber);
      }
    }
    const trolley=x+length*.25;
    m.box(trolley,height+.14,z,2.3,.45,2.05,brown);
    m.box(trolley-.63,height-.68,z+.58,1.0,1.25,.9,'#a49c72');
    m.box(trolley-.63,height-.47,z+1.045,.72,.49,.03,'#667c7b');
    for(const side of [-1,1]) m.box(trolley+side*.47,height-1.75,z,.033,3.4,.033,'#687476');
    m.box(trolley,height-3.48,z,1.42,.18,.34,'#a9915c');
  }
  function addWarehouse(m,x,z,w,d,h,low) {
    const line='#9ba59a', steel='#83918d';
    m.material=1;m.box(x,h/2,z,w,h,d,'#acb6ab');m.material=0;
    m.box(x,h+.14,z,w+.45,.28,d+.45,steel);
    for(const s of [-1,1]) {
      const zz=z+s*(d/2+.035);
      m.box(x,h*.71,zz,w*.98,h*.20,.09,'#667f80');
      m.box(x,h*.71,zz+s*.06,w*.99,.08,.08,line);
      for(let u=-w/2+.4;u<w/2;u+=1.35) m.box(x+u,h*.71,zz+s*.06,.09,h*.21,.08,line);
      for(let u=-w/2+.28;u<w/2;u+=low?4.5:2.2) m.box(x+u,h*.30,zz+s*.03,.075,h*.59,.06,'#98a399');
    }
    for(let i=-w*.36;i<w*.40;i+=w*.31) {
      const  top=h+1.55;
      const x1=x+i-w*.11,x2=x+i+w*.11;
      m.face([[x1,h+.22,z+d*.47],[x2,top,z+d*.47],[x2,h+.22,z+d*.47]],'#99a59b');
      m.face([[x1,h+.22,z-d*.47],[x1,h+.22,z+d*.47],[x2,top,z+d*.47],[x2,top,z-d*.47]],'#8f9e93');
      m.face([[x2,top,z+d*.47],[x2,h+.22,z+d*.47],[x2,h+.22,z-d*.47],[x2,top,z-d*.47]],'#78918d');
    }
  }
  function addBackdrop(m,w,d,low) {
    addWarehouse(m,w*.30,-7.5,w*.56,7,8.75,low);
    addWarehouse(m,w*.77,-10,w*.44,12,6.5,low);
    addWarehouse(m,-8,d*.61,11,d*.64,7.7,low);
    addWarehouse(m,w+7,d*.36,8,d*.51,8.2,low);
    addWarehouse(m,w*.64,d+8,w*.59,9,7.15,low);
    addGantry(m,w*.50,-3.20,w*.77,10.1);
    addGantry(m,w*.19,d+6.6,14.7,8.0);
    for(const [x,z,H] of [[w*.14,-15,15.2],[w*.20,-15.5,12.8],[w+10,d*.85,14.4]]) {
      m.tube(x,H/2,z,.63,H,'y','#a9b5a9',10);
      m.tube(x,H-.97,z,.64,1.40,'y','#b4876d',10);
      m.tube(x,H+.04,z,.69,.16,'y','#808e86',10);
    }
    for(const [x,z,h] of [[2,-1.4,7.5],[w-4,-1.7,8.2],[-1.4,d*.47,7],[w+1.4,d*.78,7]]) {
      m.tube(x,h/2,z,.072,h,'y','#7a8580',6);
      m.box(x,h,z,1.95,.10,.13,'#737e78');
      for(const s of [-1,1]) {
        m.rotBox(x+s*.64,h-.05,z,.56,.31,.32,0,0,-.28,'#67746d');
        m.box(x+s*.64,h-.044,z+.15,.46,.21,.06,'#dcd9bb');
      }
    }
  }
  const climates = {
    depot:      {ground:'#b2aa97', patch:'#a99f8c', sky:'#5c9cb8', horizon:'#dbe0d1', fog:'#ccd9d1'},
    rainforest: {ground:'#53694d', patch:'#66734b', sky:'#5c9791', horizon:'#ccdab9', fog:'#a3bda6'},
    desert:     {ground:'#d9af72', patch:'#c99b60', sky:'#79a9b6', horizon:'#f5dbb4', fog:'#e4c6a0'},
    island:     {ground:'#e2c994', patch:'#d7b879', sky:'#4bade3', horizon:'#d2f2e4', fog:'#a9dfd6'},
    snow:       {ground:'#dbe9e8', patch:'#c6dbe0', sky:'#758fb6', horizon:'#e2eff8', fog:'#cadde7'}
  };
  function seeded(value) {
    let seed=value>>>0;
    return ()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;};
  }
  // Ring profiles keep the rock and tree silhouettes legible in both renderers.
  function profile(m,x,y,z,w,h,d,rings,color,sides=8,phase=0) {
    const loops=rings.map(([level,r,shift=0])=>Array.from({length:sides},(_,j)=>{
      const a=phase+TAU*j/sides;
      return [x+w*(shift+r*Math.cos(a)*.5), y+h*level, z+d*r*Math.sin(a)*.5];
    }));
    for(let k=1;k<loops.length;k++) {
      const bottom=loops[k-1],top=loops[k];
      for(let j=0;j<sides;j++) {
        const n=(j+1)%sides;
        m.face([bottom[n],bottom[j],top[j],top[n]],tint(color,1+Math.sin(j*3.7)*.045));
      }
    }
    m.face(loops.at(-1).slice().reverse(),tint(color,1.08));
  }
  function rock(m,b,ice=false) {
    const {x,z,w,d,h,color}=b;
    m.material=ice?3:1;
    profile(m,x,0,z,w*1.06,h,d*1.06,[[0,.91],[.17,1.06],[.73,.94,.02],[1,.63,-.05]],color,8,.18);
    if(ice) profile(m,x-.07*w,.84*h,z,w*.78,.17*h,d*.75,[[0,1],[.8,.91],[1,.70]],'#ddf5f4',7);
    m.material=0;
  }
  function leaf(m,x,y,z,angle,len,width,drop,color) {
    const c=Math.cos(angle),s=Math.sin(angle);
    const p=(along,across,dy)=>[x+c*along-s*across,y+dy,z+s*along+c*across];
    const base=p(0,0,0), spine=p(len*.54,0,len*.16), tip=p(len,0,-drop);
    for(const dir of [-1,1]) {
      const edge=p(len*.48,width*dir,len*.08);
      const col=dir>0?color:tint(color,.83);
      m.face([base,spine,edge],col,4);m.face([edge,spine,tip],col,4);
    }
  }
  function tree(m,b,type,seed) {
    const {x,z,w,d,h}=b, rng=seeded(seed+31), radius=Math.min(w,d)*.5;
    const wood=type==='pine'?'#675846':type==='palm'?'#91734d':'#645b42';
    const trunkH=type==='tree'?h*.80:h*.89, trunkW=Math.max(.40,radius*(type==='tree'?1.5:1.10));
    profile(m,x,0,z,trunkW,trunkH,trunkW,[[0,1.28],[.16,.93],[.72,.75,.07],[1,.59,.09]],wood,7);
    if(type==='pine') {
      for(let n=0;n<3;n++) {
        const spread=Math.max(radius*1.3,h*.28)*(1-n*.20), y=h*(.22+n*.19), height=h*(.45-n*.05);
        profile(m,x,y,z,spread*2,height,spread*2,[[0,1],[.15,.94],[1,.035]],['#35564d','#46645b','#65847b'][n],8,n*.43);
        profile(m,x,y+height*.26,z,spread*1.62,height*.75,spread*1.62,[[0,1],[.11,.99],[1,.03]],'#d8e8e7',8,n*.43);
      }
    } else if(type==='palm') {
      for(let k=0;k<7;k++) {
        const f=.22+k*.085;
        m.tube(x+trunkW*.055*f,trunkH*f,z,trunkW*(.50-.16*f),.065,'y','#b69a6a',7);
      }
      for(let j=0;j<10;j++) leaf(m,x,trunkH,z,TAU*j/10+rng()*.4,h*(.36+rng()*.21),h*.076,h*(.09+rng()*.075),j%2?'#458456':'#69985a');
      for(let j=0;j<4;j++) leaf(m,x,trunkH+.08,z,j*1.6+.1,h*.37,h*.051,-h*.09,'#82a651');
    } else {
      const spread=Math.max(radius*1.52,h*.24);
      for(let j=0;j<3;j++) {
        const a=j*TAU/3+rng()*.45,dx=Math.cos(a)*spread*.57,dz=Math.sin(a)*spread*.57;
        m.beam([x,h*.50,z],[x+dx,h*.79,z+dz],trunkW*.25,trunkW*.22,wood);
        profile(m,x+dx,h*(.63+.025*j),z+dz,spread*1.85,h*.28,spread*1.85,[[0,.57],[.28,1],[.60,1.04],[1,.53]],['#426d45','#547c4b','#456f42'][j],7,a);
      }
      profile(m,x,h*.74,z,spread*2.05,h*.26,spread*2.05,[[0,.74],[.46,1],[1,.38]],'#68874b',7);
      for(let j=0;j<4;j++) {
        const a=j*Math.PI/2+.43;
        m.beam([x,h*.14,z],[x+Math.cos(a)*radius,.045,z+Math.sin(a)*radius],.25,.33,wood);
      }
    }
  }
  function hut(m,b,theme) {
    const {x,z,w,d,h,color}=b;
    const pine=theme==='snow', coast=theme==='island', roofBase=.73*h, eaves=.17;
    const roof=pine?'#dce8e8':coast?'#af9466':'#627055', wall=pine?'#9a5847':color;
    m.material=1;m.box(x,roofBase/2,z,w,roofBase,d,wall);m.material=0;
    const left=x-w/2-eaves,right=x+w/2+eaves;
    const front=z+d/2+eaves, back=z-d/2-eaves, ridge=h+.04;
    m.face([[left,roofBase,front],[x,ridge,front],[x,ridge,back],[left,roofBase,back]],roof,4);
    m.face([[x,ridge,front],[right,roofBase,front],[right,roofBase,back],[x,ridge,back]],tint(roof,.88),4);
    for(const s of [-1,1]) {
      const end=z+s*(d*.5+.01), edge=x+s*(w/2+.012);
      m.face([[x-w/2,roofBase,end],[x+w/2,roofBase,end],[x,ridge-.04,end]],tint(wall,.80),4);
      for(let y=.25;y<roofBase;y+=pine?.40:.57) {
        m.box(x,y,end,w,.035,.034,tint(wall,.82));
        m.box(edge,y,z,.032,.035,d,tint(wall,.83));
      }
      const pane=pine?'#7dafc6':'#395852';
      const dw=Math.min(w*.25,1.08), dh=Math.min(roofBase*.87,2.25);
      m.box(x+w*.16,dh*.5,end+s*.025,dw,dh,.04,tint(wall,.55));
      m.box(x-w*.23,roofBase*.60,end+s*.035,w*.18,roofBase*.27,.05,pane);
      m.box(x-w*.23,roofBase*.60,end+s*.072,.055,roofBase*.29,.04,'#c0b9a1');
      m.box(edge+s*.025,roofBase*.61,z,.052,roofBase*.30,d*.39,pane);
      for(const j of [-1,0,1]) m.box(edge+s*.050,roofBase*.62,z+j*d*.19,.034,roofBase*.32,.08,tint(wall,.72));
    }
    for(const i of [-1,1]) for(const j of [-1,1]) m.box(x+i*(w/2-.05),roofBase/2,z+j*(d/2-.05),.18,roofBase,.18,tint(wall,.64));
    if(pine) m.box(x+w*.23,h*.92,z-d*.22,.35,h*.31,.38,'#6b7980');
  }
  function ruins(m,b,pillar) {
    const {x,z,w,d,h,color}=b;
    m.material=1;m.box(x,h*.49,z,w,.98*h,d,color);m.material=0;
    for(const [f,over,thick] of [[.08,.08,.16],[.78,.06,.055],[.92,.14,.12]]) {
      m.box(x,h*f,z,w+over,h*thick,d+over,tint(color,f<.1?.84:1.1));
    }
    for(let y=.58;y<h*.77;y+=.53) {
      const shade=tint(color,.88);
      m.box(x,y,z,w+.014,.027,d+.014,shade);
    }
    for(const side of [-1,1]) {
      const longX=w>=d, span=Math.max(w,d), step=pillar?.42:1.22;
      for(let p=-span*.45;p<span*.45;p+=step) {
        const yy=(pillar?.48:.42)*h;
        if(longX) m.box(x+p,yy,z+side*(d/2+.014),pillar?.04:.075,h*(pillar?.51:.7),.029,tint(color,.82));
        else m.box(x+side*(w/2+.014),yy,z+p,.029,h*(pillar?.51:.7),pillar?.04:.075,tint(color,.82));
      }
    }
  }
  function naturalBarrier(m,b,theme) {
    const {x,z,w,d,h,color}=b, longX=w>=d, span=Math.max(w,d);
    const lip=theme==='snow'?'#e2eeee':theme==='island'?'#cab892':theme==='desert'?'#d8b482':'#7e8a64';
    m.material=1;m.box(x,h*.5,z,w,h,d,color);m.material=0;
    const steps=Math.ceil(span/3.1);
    for(let i=0;i<steps;i++) {
      const pos=(i+.5)*span/steps-span*.5, top=h*(1+.025*Math.sin(i*1.9));
      m.box(x+(longX?pos:0),top,z+(longX?0:pos),longX?span/steps-.035:w+.07,.10,longX?d+.07:span/steps-.035,lip);
    }
  }
  function addLandscape(m,world,theme,low) {
    const W=world.width,D=world.depth,colors=climates[theme],rng=seeded(W*137+D*32);
    if(theme==='island') floorQuad(m,W/2,D/2,W+130,D+130,-.035,'#459b9a',3);
    const border=theme==='island'?4:80;
    floorQuad(m,W/2,D/2,W+border,D+border,-.021,colors.ground,1);
    for(let i=0;i<(low?70:240);i++) {
      const x=rng()*W,z=rng()*D,sz=.06+rng()*.47;
      m.face([[x,.003,z],[x+sz*.6,.003,z+sz*.12],[x+sz*.88,.003,z-sz*.07],[x+sz*.19,.003,z-sz*.13]],colors.patch,4);
      if(theme==='rainforest' && i%5===0) {
        for(let j=0;j<3;j++) leaf(m,x,.06,z,j*2.6+rng(),.30+rng()*.2,.07,-.09,'#829257');
      }
    }
    if(theme==='island') {
      // Shallow tidal fans give the shore a visible edge inside the stone boundary.
      for(const [cx,cz,sw,sd] of [[W*.53,D*.92,10.5,3.5],[W*.93,D*.37,3.9,9],[W*.11,D*.08,7,5]]) {
        for(let band=3;band>0;band--) {
          const outline=[];
          for(let j=0;j<18;j++) {
            const a=-TAU*j/18, ripple=1+.07*Math.sin(a*3+.7);
            outline.push([cx+Math.cos(a)*sw*(.64+band*.11)*ripple,.012+(3-band)*.004,cz+Math.sin(a)*sd*(.64+band*.11)*ripple]);
          }
          m.face(outline,['#8dc3b4','#a6cabc','#c6c8a9'][band-1],4);
        }
        for(let j=0;j<8;j++) {
          const xx=cx+(rng()-.5)*sw,zz=cz+(rng()-.5)*sd,len=.3+rng()*.8;
          floorQuad(m,xx,zz,len,.035,.024,'#c8e2d4');
        }
      }
    }
    for(let i=0;i<20;i++) {
      const a=i*TAU/20,rad=theme==='island'?42:37;
      const x=W*.5+Math.cos(a)*(W*.5+rad),z=D*.5+Math.sin(a)*(D*.5+rad),height=5+rng()*13;
      const col=theme==='desert'?'#b58b74':theme==='snow'?'#899da9':theme==='rainforest'?'#628375':'#6b9992';
      const width=15+rng()*16;
      profile(m,x,-.5,z,width,height,width*.8,[[0,1.5],[.28,1.12],[.68,.74],[1,theme==='desert'?.61:.08]],col,7,rng());
      if(theme==='snow') profile(m,x,height*.55-.5,z,width*.90,height*.46,width*.70,[[0,1],[.26,.78],[1,.055]],'#eaf2ee',7);
    }
    if(theme==='desert') {
      // Wind-carved mesas give the desert an open, stepped horizon.
      for(let i=0;i<8;i++) {
        const a=i*TAU/8+.35, x=W/2+Math.cos(a)*(W/2+9),z=D/2+Math.sin(a)*(D/2+9), h=3.7+rng()*4,w=5+rng()*7;
        profile(m,x,0,z,w,h,w*.7,[[0,1.4],[.36,.91],[.8,.87],[1,.67]],'#ba8665',6);
      }
    } else {
      const n=theme==='rainforest'?42:theme==='snow'?32:16, family=theme==='rainforest'?'tree':theme==='snow'?'pine':'palm';
      for(let i=0;i<n;i++) {
        const a=TAU*(i+rng()*.55)/n, dx=Math.cos(a),dz=Math.sin(a);
        const t=Math.min(W*.5/(Math.abs(dx)||.001),D*.5/(Math.abs(dz)||.001))+3+rng()*9;
        const h=(family==='tree'?7.8:6.2)+rng()*4;
        tree(m,{x:W*.5+dx*t,z:D*.5+dz*t,w:1.45,d:1.45,h},family,i*37);
      }
    }
  }
  function makeStage(world,software) {
    const m=createMesh(software);
    const theme=world.theme||world.id||'depot';
    if(theme==='depot' || !climates[theme]) {
      addFloor(m,world.width,world.depth,software);
      addBackdrop(m,world.width,world.depth,software);
    } else addLandscape(m,world,theme,software);
    m.coverFaces = [];
    for(const [id,b] of world.boxes.entries()) {
      if (b.kind!=='wall') addShadow(m,b);
      m.capture = [];
      m.coverFaces[id] = m.capture;
      switch(b.kind) {
        case 'container':addContainer(m,b,id,software);break;
        case 'crate':addCrate(m,b);break;
        case 'wall':if(theme==='depot') addWall(m,b); else naturalBarrier(m,b,theme);break;
        case 'ice':case 'rock':rock(m,b,b.kind==='ice');break;
        case 'tree':case 'pine':case 'palm':tree(m,b,b.kind,id*29);break;
        case 'hut':case 'cabin':hut(m,b,theme);break;
        case 'ruin':case 'pillar':ruins(m,b,b.kind==='pillar');break;
        case 'log':{
          const alongX=b.w>b.d,rad=Math.min(b.h,alongX?b.d:b.w)*.5;
          m.tube(b.x,rad,b.z,rad,alongX?b.w:b.d,alongX?'x':'z',b.color,9);
          for(const k of [-1,1]) m.tube(b.x+(alongX?k*b.w*.5:0),rad,b.z+(alongX?0:k*b.d*.5),rad*.78,.045,alongX?'x':'z','#b89d6b',9);
          break;
        }
        case 'building':addBuilding(m,b,id,software);break;
        default:addConcrete(m,b);
      }
      m.capture = null;
    }
    return m;
  }
  function addTagger(mesh, kick) {
    const angle=.245, c=Math.cos(angle), s=Math.sin(angle);
    const ox=.361, oy=-.239, oz=-.54;
    function at(x, y, z) {
      return [ox + c*x + s*z, oy+y, oz - s*x + c*z];
    }
    function part(x,y,z,w,h,d,color,tilt=0,pitch=0) {
      const p = at(x,y,z);
      mesh.rotBox(p[0],p[1],p[2],w,h,d,angle,tilt,pitch,color);
    }
    function strut(a,b,w,d,color) {
      mesh.beam(at(...a),at(...b),w,d,color);
    }
    const black = '#202b30', rubber = '#303e40', armor = '#3f4e50', steel = '#6c7a78';
    const white = '#d8d9cb', shade = '#b0b7ac', amber = '#e99d25', light = '#81fbed';

    // Rear housing and exposed, luminous power cell.
    part(0,-.004,.119,.197,.154,.41,black);
    part(.002,.033,.14,.184,.112,.305,white);
    part(-.097,.01,.108,.018,.093,.295,shade);
    part(-.106,.015,.12,.007,.039,.142,amber);
    part(0,-.104,.017,.124,.127,.126,armor,0,-.13);
    part(0,.025,-.225,.164,.136,.38,armor);
    part(0,.099,-.205,.134,.022,.369,white);
    part(-.09,.014,-.224,.028,.073,.284,black);
    part(-.107,.017,-.224,.008,.035,.239,'#32acac');
    part(-.112,.018,-.223,.007,.015,.201,light);
    for(let i=0;i<4;i++) part(-.114,.019,-.32+i*.061,.013,.066,.014,steel,0,-.2);
    part(-.093,.062,-.218,.026,.014,.33,white);
    part(-.09,-.059,-.206,.032,.030,.345,shade);

    // Insulated focusing fins and split ceramic nose.
    part(0,.024,-.523,.126,.104,.34,black);
    for(let i=0;i<3;i++) {
      part(0,.025,-.407-i*.077,.157,.13,.031,i===1?amber:steel);
    }
    part(-.064,.04,-.523,.034,.065,.206,white);
    part(.064,.04,-.523,.034,.065,.206,white);
    part(0,.022,-.675,.133,.107,.09,armor);
    part(-.056,.055,-.694,.037,.081,.112,amber);
    part(.056,.055,-.694,.037,.081,.112,amber);
    part(0,.021,-.718,.075,.061,.077,black);
    part(0,.022,-.759,.047,.031,.009,light);
    part(0,.095,-.577,.082,.025,.105,black);
    part(0,.114,-.583,.027,.03,.022,light);

    // Compact open sight frame with an amber witness mark.
    part(0,.107,.006,.115,.026,.093,armor);
    part(-.052,.139,.006,.014,.051,.084,black,-.11);
    part(.052,.139,.006,.014,.051,.084,black,.11);
    part(0,.165,.006,.101,.013,.077,black);
    part(0,.175,.031,.029,.006,.023,amber);
    if(kick>.14) {
      part(0,.022,-.773-kick*.054,.031+kick*.013,.032,.045+kick*.12,'#d6fff1');
      part(0,.022,-.827-kick*.075,.014,.015,.04+kick*.065,'#68eeeb');
    }
  }

  const robotFinishes = {
    classic:['#ed8243','#ffc06f'], cyan:['#32b9bb','#9cece0'], violet:['#a285d9','#d4bbff'],
    gold:['#dca53e','#ffe493'], blue:['#619acf','#a9d8fd'], coral:['#dd7483','#ffc4be'],
    green:['#79ab69','#c4e5a4'], white:['#bdc7c1','#f4f1d9'], hit:['#fff2d4','#fff4d8']
  };
  const squadFinishes = ['classic','cyan','violet','gold','blue','coral','green','white'];
  function finishFor(bot, state) {
    if (bot.alive && bot.hit>.1) return robotFinishes.hit;
    const name=state.botColor==='squad' ? squadFinishes[(bot.id||0)%squadFinishes.length] : state.botColor;
    return robotFinishes[name]||robotFinishes.classic;
  }
  function addDrone(mesh, phase, fold=0, handling=0) {
    const gait=Math.sin(phase)*(1-fold), bob=.016*Math.cos(phase)*(1-fold);
    const shell=robotFinishes.classic[0], crown=robotFinishes.classic[1];
    const dark='#303d40', joints='#55615f', light='#9ef9e6';
    // Shell and crown material IDs let both pipelines reuse poses for every finish.
    const material=color=>color===shell?8:color===crown?9:0;
    function part(x,y,z,w,h,d,color,tilt=0,pitch=0) {
      mesh.material=material(color);
      mesh.rotBox(x,y,z,w,h,d,0,tilt,pitch,color);
    }
    function limb(a,b,w,d,color) {
      mesh.material=material(color);
      mesh.beam(a,b,w,d,color);
    }
    const hips=.79+bob-.21*fold;
    for(const side of [-1,1]) {
      const x=side*.14, ankle=side*gait*.12+(.08+side*.09)*fold;
      const knee=side*gait*.083-.028-(.23+side*.035)*fold;
      part(x,.083,ankle-.035,.172,.15,.25,dark,0,.20*fold);
      limb([x,.14,ankle],[x,.438-.08*fold,knee],.127,.14,joints);
      limb([x,.20,ankle-.025],[x,.39-.08*fold,knee-.025],.15,.145,shell);
      part(x,.443-.08*fold,knee-.018,.141,.116,.15,dark);
      limb([x,.48-.08*fold,knee],[side*.12,hips,0],.163,.173,shell);
    }
    const y=bob-.21*fold;
    part(0,.816+y,.013,.387,.162,.24,dark);
    part(0,.963+y,.011,.29,.19,.206,joints);
    part(0,1.205+y,0,.425,.35,.243,shell);
    part(0,1.29+y,-.111,.316,.161,.067,crown);
    part(0,1.283+y,-.149,.104,.070,.019,dark);
    part(0,1.285+y,-.162,.061,.027,.014,light);
    for(const side of [-1,1]) {
      const shoulder=[side*.28,1.225+y,.005];
      const elbow=[side*(.333+.094*fold),1.05+y-.08*fold,side*gait*.046+.01-.05*fold];
      const wrist=[side*(.29+.22*fold),.99+y-.25*fold,elbow[2]-.18+.22*fold];
      if (handling) {
        const lift=Math.max(0,handling),lower=Math.max(0,-handling);
        wrist[0]-=side*(lift*.22+lower*.03);
        wrist[1]+=lift*.19-lower*.22;
        wrist[2]+=lift*.06+lower*.14;
        elbow[0]+=side*(lift*.025+lower*.04);
        elbow[1]+=lift*.07-lower*.10;
      }
      part(side*.274,1.307+y,.013,.168,.185,.205,shell,side*(.15+.27*fold));
      limb(shoulder,elbow,.109,.116,dark);
      limb(elbow,wrist,.131,.126,shell);
      part(...wrist,.104,.116,.116,dark,side*.22*fold);
    }
    const nod=fold*.21;
    part(0,1.434+y,0,.15,.104,.145,dark);
    part(0,1.603+y,-.003-.024*fold,.309,.267,.254,shell,0,nod);
    part(0,1.735+y,.003-.014*fold,.261,.051,.223,crown,0,nod);
    part(0,1.602+y,-.133-.018*fold,.275,.12,.047,dark,0,nod);
    part(0,1.609+y,-.159-.018*fold,.2,.031,.012,light,0,nod);
    part(-.165,1.612+y,.015-.022*fold,.046,.139,.118,joints,0,nod);
    part(.165,1.612+y,.015-.022*fold,.046,.139,.118,joints,0,nod);
    mesh.material=0;
  }
  function handItem(m,slot,firstPerson,active=false) {
    const size=firstPerson?1:.77,angle=firstPerson?(slot===5?-.22:.19):0;
    const center=firstPerson?[.29,-.21,-.61]:[.284,1.02,-.23];
    const c=Math.cos(angle),s=Math.sin(angle);
    const p=(x,y,z)=>[center[0]+size*(x*c+z*s),center[1]+size*y,center[2]+size*(z*c-x*s)];
    const box=(x,y,z,w,h,d,col,tilt=0,pitch=0)=>m.rotBox(...p(x,y,z),w*size,h*size,d*size,angle,tilt,pitch,col);
    const beam=(a,b,w,h,col)=>m.beam(p(...a),p(...b),w*size,h*size,col);
    const metal='#334347', graphite='#233033', ivory='#d6d8cb', aqua='#79e9dd', gold='#df9d3a';
    if(slot===2) {
      // Slate armour, a copper power rail, and the violet glass of the long optic.
      const slate='#485865', shell='#677984', copper='#da9c65', trim='#202a35', lens='#b5a8ff';
      box(0,-.061,.055,.103,.19,.11,trim,0,-.22);
      box(0,.014,-.075,.136,.097,.50,slate);
      box(0,.041,.195,.152,.116,.21,shell);
      box(0,.038,.302,.160,.127,.036,trim);
      if (!firstPerson) box(0,-.052,-.129,.105,.128,.12,trim,0,-.11);
      box(0,.033,-.486,.080,.077,.41,trim);
      for(const side of [-1,1]) {
        box(side*.051,.042,-.436,.023,.069,.28,shell);
        box(side*.047,.056,-.637,.014,.023,.19,copper);
      }
      box(0,.042,-.769,.057,.051,.231,slate);
      box(0,.045,-.91,.089,.086,.091,trim);
      box(0,.045,-.96,.057,.048,.012,lens);
      // A faceted lens hood reads in silhouette from both first and third person.
      for(const mount of [-.181,.004]) box(0,.105,mount,.065,.089,.053,trim);
      box(0,.165,-.09,.089,.088,.32,slate);
      box(0,.168,.084,.112,.115,.094,trim);
      box(0,.168,.134,.089,.089,.013,'#7878b9');
      box(-.012,.183,.143,.036,.035,.006,lens);
      box(0,.165,-.280,.125,.123,.123,trim);
      box(0,.165,-.346,.103,.100,.012,lens);
      box(0,.225,-.095,.057,.039,.056,copper);
      if(active) beam([0,.045,-.96],[0,.045,-1.22],.042,.039,'#d5c4ff');
    } else if(slot===1 || slot===3) {
      const long=slot===1;
      box(0,-.074,.06,.098,.19,.096,graphite,0,-.20);
      box(0,.018,long?-.20:-.078,.12,.105,long?.56:.325,metal);
      if (!firstPerson || long) box(0,.069,long?-.20:-.084,.127,.065,long?.51:.331,ivory);
      box(-.069,.05,-.069,.012,.030,.175,long?aqua:gold);
      for(let j=0;j<3;j++) box(-.068,.075,.035-j*.022,.008,.053,.009,graphite,0,-.22);
      box(0,.102,-.21,.033,.023,.02,aqua);
      box(0,.099,.068,.062,.021,.023,graphite);
      if(long) {
        box(0,.04,-.54,.088,.084,.23,metal);
        box(0,.027,.177,.128,.131,.19,graphite);
        box(0,.044,-.61,.10,.089,.047,gold);
      } else {
        box(0,.049,-.238,.099,.079,.038,graphite);
        box(0,-.055,-.035,.070,.022,.118,metal);
        box(0,-.029,-.088,.070,.069,.020,metal);
      }
      if(active) {
        const z=long?-.69:-.32;
        beam([0,.045,z+.06],[0,.045,z-.11],.046,.040,'#a1eee2');
        beam([0,.045,z+.01],[0,.045,z-.17],.019,.017,'#f5f8cb');
      }
    } else if(slot===4) {
      const pos=p(0,.006,-.052);
      profile(m,...pos,.164*size,.195*size,.164*size,[[0,.71],[.16,1],[.68,1],[1,.72]],'#e49b37',8);
      for(const [y,r,h,col] of [[.03,.088,.025,graphite],[.119,.086,.03,graphite],[.117,.088,.009,aqua],[.192,.061,.032,metal]]) {
        m.tube(...p(0,y,-.052),r*size,h*size,'y',col,8);
      }
      box(.04,.218,-.045,.075,.035,.125,ivory,0,-.07);
      box(.075,.165,-.009,.027,.111,.04,metal,0,-.28);
      box(-.071,.075,-.016,.019,.044,.053,'#fff3aa');
    } else if(slot===5) {
      box(0,-.04,.06,.068,.17,.072,graphite,-.15,-.36);
      for(let j=0;j<3;j++) box(0,-.078+j*.032,.083-j*.012,.078,.012,.073,'#61716a',-.15,-.36);
      box(-.006,.061,.012,.146,.027,.071,gold,-.16);
      const base=[-.014,.060,.004], heel=[.057,.083,.004],tip=[-.062,.36,-.23], edge=[-.083,.265,-.118], ridge=[-.011,.235,-.108];
      const draw=(arr,col)=>m.face(arr.map(v=>p(...v)),col,4);
      draw([base,heel,ridge],'#9fb6b5');draw([heel,tip,ridge],'#bdd4cd');draw([base,ridge,edge],'#60787c');draw([ridge,tip,edge],'#e5eee3');
      draw([edge,tip,[-.045,.289,-.159]],'#93d9cb');
    } else {
      box(0,-.003,-.059,.284,.188,.150,'#286b61',-.08);
      box(0,.007,.021,.258,.153,.017,'#439381',-.08);
      box(-.005,.007,.034,.033,.096,.012,'#f0f0d5',-.08);
      box(-.005,.007,.035,.107,.031,.013,'#f0f0d5',-.08);
      box(-.121,-.012,-.059,.032,.166,.174,'#28433f',-.08);
      box(.117,.004,-.059,.034,.166,.174,'#28433f',-.08);
      box(-.026,.104,-.069,.112,.035,.042,ivory,-.08);
      box(.101,.077,.024,.025,.024,.024,gold);
    }
  }

  function firstPersonGlove(software) {
    const m=createMesh(software);
    m.rotBox(0,.019,-.028,.115,.084,.123,0,-.08,-.15,'#394c48');
    m.box(.008,.063,-.043,.088,.023,.091,'#596e66');
    m.rotBox(-.053,.012,-.074,.043,.042,.070,0,-.24,-.12,'#34443e');
    for(let j=0;j<3;j++) m.rotBox(-.018+j*.031,.018,-.098,.027,.056,.039,0,0,-.16,'#475b54');
    return m;
  }

  // Separate meshes keep the power cell attached to the off hand during an exchange.
  function gunHardware(software,slot) {
    const cell=createMesh(software), action=createMesh(software);
    const width=slot===3?.066:.099, depth=slot===3?.073:.114, height=slot===2?.121:slot===1?.159:.097;
    const accent=['#7bded0','#c0a9fa','#e9b15d'][slot-1];
    cell.box(0,-height*.48,0,width,height,depth,'#344147');
    cell.box(0,-height,0,width+.015,.029,depth+.014,'#202c30');
    cell.box(-width*.5,-height*.55,.003,.008,height*.52,depth*.50,accent);
    cell.box(0,-height*.66,depth*.51,width*.65,.022,.008,accent);
    cell.box(0,-.016,0,width+.006,.026,depth+.004,'#82938d');
    if(slot===3) {
      action.box(0,0,0,.128,.064,.33,'#d8d9cb');
      for(let i=0;i<3;i++) action.box(-.065,0,.075+i*.021,.007,.046,.008,'#6e7c76');
    } else {
      action.box(0,0,0,.024,.040,slot===2?.118:.099,'#829089');
      action.box(-.021,-.002,.033,.043,.025,.030,'#283633');
      action.box(-.046,-.003,.033,.029,.031,.036,accent);
    }
    return {cell,action};
  }
  function zoneMesh(low) {
    const m=createMesh(low), count=low?32:64, wall=7.2;
    const point=(i,y,r=1)=>[Math.cos(i*TAU/count)*r,y,Math.sin(i*TAU/count)*r];
    function band(i,bottom,top,col,material) {
      m.face([point(i,bottom),point(i+1,bottom),point(i+1,top),point(i,top)],col,material);
    }
    for(let i=0;i<count;i++) {
      band(i,.028,wall,'#5bc8e7',7);
      band(i,.05,.16,'#70e7ff',5);
      band(i,wall-.055,wall,'#a1f0f4',5);
      if(i%2===0) band(i,1.45,1.50,'#66bcca',5);
      if(i%4===0) {
        m.face([point(i,.16),point(i+.04,.16),point(i+.04,wall),point(i,wall)],'#79ccdb',5);
      }
    }
    return m;
  }
  function pulseMeshes(low) {
    const orb=createMesh(low),burst=createMesh(low);
    orb.material=5;
    profile(orb,0,-.115,0,.24,.23,.24,[[0,.44],[.28,.91],[.56,1],[.92,.72],[1,.52]],'#ffd169',8);
    orb.tube(0,.015,0,.128,.052,'y','#7ce9d9',8);
    const ringPoints=low?16:28;
    for(let n=0;n<ringPoints;n++) {
      const point=(i,ang,r)=>[Math.cos(i*TAU/ringPoints)*r,Math.sin(ang)*Math.sin(i*TAU/ringPoints)*r,Math.cos(ang)*Math.sin(i*TAU/ringPoints)*r];
      for(const ang of [0,.91,2.13]) {
        burst.face([point(n,ang,1),point(n+1,ang,1),point(n+1,ang,.953),point(n,ang,.953)],ang===0?'#fff0a0':'#ffbc6e',5);
      }
      if(n%3===0) {
        const a=n*TAU/ringPoints, v=[Math.cos(a),.15+.65*Math.abs(Math.sin(n*4.1)),Math.sin(a)];
        burst.beam(v.map(t=>t*.60),v.map(t=>t*.86),.022,.022,'#fff5c1');
      }
    }
    return {orb,burst,zone:zoneMesh(low)};
  }
  function makeModels(software) {
    const drones=[],fallen=[],handling=[],taggers=[],botGear=[];
    for(let k=0;k<8;k++) {
      const m=createMesh(software);
      m.face(Array.from({length:12},(_,n)=>[.38*Math.cos(-TAU*n/12),.032,.23*Math.sin(-TAU*n/12)]),'#414c45',6);
      addDrone(m,k*TAU/8);
      drones.push(m);
      const body=createMesh(software);
      addDrone(body,0,k/7);
      fallen.push(body);
    }
    for(let k=-3;k<=3;k++) {
      const body=createMesh(software);
      addDrone(body,0,0,k/3);
      handling.push(body);
    }
    const upper=createMesh(software), lower=createMesh(software);
    // Unit-length sleeve sections; the joint frames stretch only along the limb.
    upper.box(0,.52,0,.127,.98,.125,'#344c49');
    upper.rotBox(0,.72,0,.142,.30,.139,0,0,-.011,'#425c55');
    lower.box(0,.46,0,.116,.98,.113,'#405b55');
    lower.box(0,.18,0,.134,.32,.129,'#516761');
    lower.box(0,.80,0,.120,.18,.119,'#60746c');
    lower.box(0,.935,0,.118,.13,.116,'#324743');
    for(let slot=1;slot<=6;slot++) {
      const poses=[];
      for(const kick of [0,1]) {
        const m=createMesh(software);
        if(slot===1) addTagger(m,kick*.72);
        else handItem(m,slot,true,Boolean(kick));
        poses.push(m);
      }
      taggers.push(poses);
      const gear=createMesh(software);
      handItem(gear,slot,false);
      botGear.push(gear);
    }
    return {drones,fallen,handling,taggers,botGear,upper,lower,glove:firstPersonGlove(software),
      hardware:[1,2,3].map(slot=>gunHardware(software,slot)),...pulseMeshes(software)};
  }
  const skyVS = `
    attribute vec2 aCorner;
    varying vec2 vCorner;
    void main(){vCorner=aCorner;gl_Position=vec4(aCorner,0.99999,1.);}
  `;
  const skyFS = `
    precision mediump float;
    uniform vec4 uAngle;
    uniform vec2 uScale;
    uniform vec3 uSkyTop,uSkyBottom;
    varying vec2 vCorner;
    float hash(vec2 p){return fract(sin(dot(p,vec2(58.3,15.7)))*3942.31);}
    float noise(vec2 p){vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);}
    void main(){
      vec3 v=normalize(vec3(vCorner/uScale,1.));
      float plane=v.z*uAngle.w-v.y*uAngle.z;
      vec3 d=vec3(v.x*uAngle.y+plane*uAngle.x,v.y*uAngle.w+v.z*uAngle.z,v.x*uAngle.x-plane*uAngle.y);
      vec3 sky=mix(uSkyBottom,uSkyTop,smoothstep(-.07,.85,d.y));
      vec2 q=d.xz/max(.14,d.y+.15)*1.15;
      float cloud=noise(q)*.64+noise(q*2.12+1.8)*.24+noise(q*4.35)*.12;
      sky=mix(sky,vec3(.95,.94,.85),smoothstep(.51,.73,cloud)*.65*smoothstep(-.06,.18,d.y));
      float s=max(0.,dot(d,normalize(vec3(.38,.83,.44))));
      sky+=vec3(.1,.074,.035)*pow(s,14.)+vec3(.3,.27,.18)*smoothstep(.9993,.99985,s);
      gl_FragColor=vec4(sky,1.);
    }
  `;
  const modelVS = `
    attribute vec3 aPoint,aNormal,aColor;
    attribute float aMaterial;
    uniform vec3 uEye,uOffset,uStretch;
    uniform vec4 uAngle;
    uniform vec2 uScale;
    uniform mat3 uBasis;
    uniform vec3 uShell,uCrown;
    uniform float uModel;
    varying vec3 vPos,vColor,vNormal;
    varying float vDepth,vMaterial;
    void main(){
      vec3 p=uBasis*(aPoint*uStretch)+uOffset;
      vec3 n=uBasis*aNormal;
      vec3 d=p-uEye;
      float planedepth=d.x*uAngle.x-d.z*uAngle.y;
      vec3 view=vec3(d.x*uAngle.y+d.z*uAngle.x,d.y*uAngle.w-planedepth*uAngle.z,planedepth*uAngle.w+d.y*uAngle.z);
      vDepth=view.z*(1.-uModel);
      // The world and the held model use separate depth ranges. A farther
      // world near plane retains detail on devices with 16-bit depth.
      float nearPlane=mix(.22,.045,uModel);
      float range=90.-nearPlane;
      float depth=view.z*(90.+nearPlane)/range-(180.*nearPlane)/range;
      // Painted marks sit on top of their painted surface.
      if(aMaterial>3.5 && aMaterial<4.5) depth-=view.z*.000045;
      gl_Position=vec4(view.xy*uScale,depth,view.z);
      vPos=p;vNormal=n;
      vColor=aMaterial>8.5?uCrown:aMaterial>7.5?uShell:aColor;
      vMaterial=aMaterial>7.5?0.:aMaterial;
    }
  `;
  const modelFS = `
    precision mediump float;
    varying vec3 vPos,vColor,vNormal;
    varying float vDepth,vMaterial;
    uniform vec3 uFog;
    uniform float uOpacity;
    float hash(vec2 p){return fract(sin(dot(p,vec2(32.17,53.21)))*3982.74);}
    float noise(vec2 p){vec2 i=floor(p), f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);}
    void main(){
      vec3 n=normalize(vNormal);
      float sun=max(0.,dot(n,normalize(vec3(.38,.83,.44))));
      vec3 light=vec3(.70,.745,.76)+sun*vec3(.385,.324,.266);
      vec3 color=vColor*light;
      if(vMaterial>.5 && vMaterial<3.5) {
        vec2 p=abs(n.y)>.70?vPos.xz:(abs(n.x)>.70?vPos.zy:vPos.xy);
        float grain=noise(p*1.82)*.07+noise(p*.28)*.11+hash(floor(p*17.4))*.034;
        color*=.885+grain;
        if(vMaterial<1.5 && abs(n.y)<.8) color*=.83+.17*smoothstep(-.05,.82,vPos.y+noise(p*1.2)*.30);
      }
      if(vMaterial>3.5 && vMaterial<5.5) color=mix(color,vColor,.48);
      float opacity=1.;
      if(vMaterial>5.5 && vMaterial<6.5){color=vColor*.70;opacity=.39;}
      if(vMaterial>6.5){color=vColor;opacity=.14+.035*sin(vPos.y*3.15);}
      color=mix(color,uFog,min(.61,max(0.,vDepth-7.)*.0083));
      gl_FragColor=vec4(color,opacity*uOpacity);
    }
  `;
  function gpu(canvas,gl,stage,models,climate) {
    const resources={buffers:[],programs:[]};
    function program(vs,fs) {
      const p=gl.createProgram(), shaders=[];
      for(const [type,source] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]) {
        const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);
        if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(p,s);shaders.push(s);
      }
      gl.linkProgram(p);for(const s of shaders) gl.deleteShader(s);
      if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      resources.programs.push(p);
      return p;
    }
    function buffer(array,mode=gl.STATIC_DRAW) {
      const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(array),mode);resources.buffers.push(b);
      return b;
    }
    const sky=program(skyVS,skyFS),world=program(modelVS,modelFS);
    const loc=(p,keys)=>Object.fromEntries(keys.map(k=>[k,k.startsWith('a')?gl.getAttribLocation(p,k):gl.getUniformLocation(p,k)]));
    const s=loc(sky,['aCorner','uAngle','uScale','uSkyTop','uSkyBottom']);
    const w=loc(world,['aPoint','aNormal','aColor','aMaterial','uEye','uAngle','uScale','uOffset','uBasis','uModel','uStretch','uFog','uShell','uCrown','uOpacity']);
    const fullScreen=buffer([-1,-1,3,-1,-1,3]);
    const upload=m=>{const out={buf:buffer(m.data),count:m.data.length/10};m.data.length=0;return out;};
    const scene=upload(stage),zone=upload(models.zone),orb=upload(models.orb),burst=upload(models.burst);
    const actors={drones:models.drones.map(upload),fallen:models.fallen.map(upload),handling:models.handling.map(upload),botGear:models.botGear.map(upload),
      glove:upload(models.glove),hardware:models.hardware.map(({cell,action})=>({cell:upload(cell),action:upload(action)})),
      taggers:models.taggers.map(poses=>poses.map(upload)),upper:upload(models.upper),lower:upload(models.lower)};
    const lines={buf:buffer([],gl.DYNAMIC_DRAW),count:0};
    const marks={buf:buffer([],gl.DYNAMIC_DRAW),count:0};
    let uploadedMarks;
    function draw(obj,xyz,rotation=identity,stretch=unitSize,skin=null,opacity=1) {
      gl.bindBuffer(gl.ARRAY_BUFFER,obj.buf);
      for(const [attrib,size,offset] of [[w.aPoint,3,0],[w.aNormal,3,12],[w.aColor,3,24],[w.aMaterial,1,36]]) {
        gl.enableVertexAttribArray(attrib);gl.vertexAttribPointer(attrib,size,gl.FLOAT,false,40,offset);
      }
      gl.uniform3fv(w.uStretch,stretch);gl.uniform3fv(w.uOffset,xyz);
      gl.uniformMatrix3fv(w.uBasis,false,rotation);gl.uniform1f(w.uOpacity,opacity);
      if (skin) {
        gl.uniform3fv(w.uShell,rgb(skin[0]));gl.uniform3fv(w.uCrown,rgb(skin[1]));
      }
      gl.drawArrays(gl.TRIANGLES,0,obj.count);
    }
    return {
      render(state,frame) {
        const {angle,eye,scale}=frame;
        gl.viewport(0,0,canvas.width,canvas.height);
        gl.clearColor(.70,.80,.80,1);gl.clear(gl.DEPTH_BUFFER_BIT|gl.COLOR_BUFFER_BIT);
        gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);
        gl.useProgram(sky);gl.bindBuffer(gl.ARRAY_BUFFER,fullScreen);
        gl.enableVertexAttribArray(s.aCorner);gl.vertexAttribPointer(s.aCorner,2,gl.FLOAT,false,0,0);
        gl.uniform3fv(s.uSkyTop,rgb(climate.sky));gl.uniform3fv(s.uSkyBottom,rgb(climate.horizon));
        gl.uniform4fv(s.uAngle,angle);gl.uniform2fv(s.uScale,scale);gl.drawArrays(gl.TRIANGLES,0,3);
        gl.disableVertexAttribArray(s.aCorner);
        gl.enable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(world);gl.uniform2fv(w.uScale,scale);gl.uniform3fv(w.uEye,eye);gl.uniform4fv(w.uAngle,angle);gl.uniform1f(w.uModel,0);
        gl.uniform3fv(w.uFog,rgb(climate.fog));
        draw(scene,[0,0,0]);
        if (uploadedMarks!==frame.marks) {
          uploadedMarks=frame.marks;
          marks.count=uploadedMarks.data.length/10;
          gl.bindBuffer(gl.ARRAY_BUFFER,marks.buf);
          gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(uploadedMarks.data),gl.DYNAMIC_DRAW);
        }
        if (marks.count) {
          gl.enable(gl.CULL_FACE);
          draw(marks,[0,0,0]);
          gl.disable(gl.CULL_FACE);
        }
        drawRobots(state,actors,draw);
        if(state.tracers?.length) {
          const m=makeTracers(state.tracers,false);
          lines.count=m.data.length/10;
          gl.bindBuffer(gl.ARRAY_BUFFER,lines.buf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(m.data),gl.DYNAMIC_DRAW);
          draw(lines,[0,0,0]);
        }
        for(const o of state.projectiles||[]) draw(orb,[o.x,o.y,o.z],basis(state.time*3));
        for(const e of state.bursts||[]) {
          const r=burstScale(e);
          draw(burst,[e.x,e.y,e.z],identity,[r,r*.68,r]);
        }
        if(state.zone?.radius>0) {
          const z=state.zone;
          gl.depthMask(false);draw(zone,[z.x,0,z.z],identity,[z.radius,1,z.radius]);gl.depthMask(true);
        }
        if (!(state.scoped && state.slot===2)) {
          gl.clear(gl.DEPTH_BUFFER_BIT);
          gl.uniform3f(w.uEye,0,0,0);gl.uniform4f(w.uAngle,0,1,0,1);gl.uniform1f(w.uModel,1);
          drawHeld(state,canvas,actors,draw);
        }
        for(const a of [w.aPoint,w.aNormal,w.aColor,w.aMaterial]) gl.disableVertexAttribArray(a);
      },
      dispose(){for(const b of resources.buffers) gl.deleteBuffer(b);for(const p of resources.programs) gl.deleteProgram(p);}
    };
  }
  function burstScale(e) {return .25+Math.max(0,1-e.life)*(e.radius||3.6);}
  const identity=[1,0,0,0,1,0,0,0,1], unitSize=[1,1,1];
  const saturate=value=>Math.max(0,Math.min(1,value));
  function basis(yaw=0,pitch=0,roll=0) {
    if (!yaw && !pitch && !roll) return identity;
    const y=Math.sin(yaw),Y=Math.cos(yaw),p=Math.sin(pitch),P=Math.cos(pitch),r=Math.sin(roll),R=Math.cos(roll);
    // Local roll, then pitch, then yaw; columns are the model's local axes.
    return [Y*R+y*p*r,P*r,-y*R+Y*p*r, -Y*r+y*p*R,P*R,y*r+Y*p*R, y*P,-p,Y*P];
  }
  function transform(m,x,y,z) {
    return [m[0]*x+m[3]*y+m[6]*z,m[1]*x+m[4]*y+m[7]*z,m[2]*x+m[5]*y+m[8]*z];
  }
  function place(offset,rotation,point) {
    const p=transform(rotation,...point);
    return [p[0]+offset[0],p[1]+offset[1],p[2]+offset[2]];
  }
  function smooth(start,end,value) {
    const t=saturate((value-start)/(end-start));
    return t*t*(3-2*t);
  }
  function mixPoint(a,b,t) {
    return a.map((n,i)=>n+(b[i]-n)*t);
  }
  function equipmentPose(actor) {
    const target=actor.slot||1, progress=actor.equipProgress??1;
    if (progress>=1 || !actor.equipFrom || actor.equipFrom===target) return {slot:target,lower:0};
    if (progress<.45) return {slot:actor.equipFrom,lower:smooth(0,.45,progress)};
    return {slot:target,lower:1-smooth(.45,1,progress)};
  }
  function drawRobots(state,models,draw) {
    for(const bot of state.bots||[]) {
      const yaw=Number.isFinite(bot.yaw)?-bot.yaw:Math.atan2(bot.x-state.player.x,bot.z-state.player.z);
      const equip=equipmentPose(bot), skin=finishFor(bot,state), gear=models.botGear[equip.slot-1];
      if (bot.alive) {
        const phase=(state.time*5+(bot.phase||0))%TAU;
        const pose=Math.floor((phase+TAU)*8/TAU)%8;
        const rotation=basis(yaw), origin=[bot.x,0,bot.z];
        const healing=bot.slot===6 && bot.healProgress>0 ? .73+.24*Math.sin(Math.PI*bot.healProgress) : 0;
        const working=healing || (bot.reloadIn>0?.67:0), hand=working-equip.lower;
        const posture=hand ? models.handling[Math.round(saturate((hand+1)/2)*6)] : models.drones[pose];
        draw(posture,origin,rotation,unitSize,skin,1);
        const lift=Math.max(0,hand),lower=Math.max(0,-hand), recoil=bot.flash||0;
        const grip=[.284,1.02,-.23];
        const target=place(origin,rotation,[grip[0]-.22*lift-.03*lower,
          grip[1]+.19*lift-.22*lower+.017*recoil,grip[2]+.06*lift+.14*lower+.035*recoil]);
        const turn=basis(yaw,.26*lift-.68*lower+.11*recoil,.33*lift-.17*lower);
        draw(gear,sub(target,transform(turn,...grip)),turn,unitSize,null,1);
        continue;
      }
      if (!Number.isFinite(bot.deathAge)) continue;
      const life=state.mode==='precision'?.60:1.16, age=bot.deathAge;
      if (age>=life) continue;
      const t=saturate(age/(state.mode==='precision'?.36:.47));
      const fall=t*t*(3-2*t), side=(bot.id||0)%2?-1:1;
      const fade=saturate((life-age)/(state.mode==='precision'?.16:.31));
      const settle=.055*Math.sin((age-.47)*24)*Math.exp(-13*Math.max(0,age-.47));
      const angle=1.49*fall+(age>.47?settle:0);
      const origin=[bot.x,.18*fall,bot.z];
      draw(models.fallen[Math.round(fall*7)],origin,basis(yaw,angle,side*(.58+.10*((bot.id||0)%3))*fall),unitSize,skin,fade);
      // Release the item at its grip. Its short separate drop starts at the live hand.
      const loose=saturate(age/.40), grip=[.284,1.02,-.23], bodyYaw=basis(yaw);
      const position=place([bot.x,0,bot.z],bodyYaw,[grip[0]+.10*loose,grip[1]-.89*loose*loose,grip[2]+.15*loose]);
      const turn=basis(yaw+.26*loose,.06*loose,side*1.46*loose), pin=transform(turn,...grip);
      draw(gear,sub(position,pin),turn,unitSize,null,fade);
    }
  }
  function itemPoint(slot,point) {
    const rifle=slot===1, yaw=rifle?.245:slot===5?-.22:.19;
    return place(rifle?[.361,-.239,-.54]:[.29,-.21,-.61],basis(yaw),point);
  }
  const gripPoints=[
    [[.074,-.16,.065],[-.108,-.142,-.284]],  // Rifle
    [[.036,-.139,.115],[-.059,-.068,-.29]], // Sniper
    [[.036,-.139,.115],[-.059,-.068,-.29]], // Pistol
    [[.052,.042,.022],[-.10,.035,-.05]],    // Grenade
    [[.030,-.107,.117],[-.08,-.06,-.04]],   // Knife
    [[.083,-.097,.062],[-.12,-.011,-.031]]   // Medkit
  ];
  const wrists=gripPoints.map((points,i)=>points.map(p=>itemPoint(i+1,p)));
  const gunMounts=[
    {cell:[-.011,-.073,-.123],action:[-.108,.070,-.041]},
    {cell:[0,-.053,-.126],action:[-.083,.059,-.032]},
    {cell:[.002,-.145,.065],action:[0,.069,-.084]}
  ].map(({cell,action},i)=>({cell:itemPoint(i+1,cell),action:itemPoint(i+1,action)}));

  function drawHeld(state,canvas,models,draw) {
    if (state.scoped && state.slot===2) return;
    const death=Number.isFinite(state.deathAge)?saturate(state.deathAge/.54):0;
    if (death>=1) return;
    const {slot,lower}=equipmentPose(state);
    const gun=slot<=3, t=state.time||0, kick=state.firing||0, stride=state.walking||0;
    const age=Number.isFinite(state.lastUseTime) ? Math.max(0,t-state.lastUseTime) : kick>0?(1-kick)*.10:Infinity;
    const phase=state.stridePhase??t*8, sway=Math.sin(phase)*stride, rise=-Math.cos(2*phase)*stride;
    const reload=(gun && slot===state.slot) ? state.reloading||0 : 0;
    const work=smooth(0,.22,reload)*(1-smooth(.79,1,reload));
    const reach=smooth(.035,.235,reload)*(1-smooth(.75,.96,reload));
    const recoil=gun ? Math.max(kick,1-smooth(0,slot===2?.19:.12,age)) : 0;
    const rebound=gun ? smooth(.055,.13,age)*(1-smooth(.13,slot===2?.33:.19,age)) : 0;
    const kickSize=slot===2?.24:slot===3?.18:.115;
    const alternate=(state.shotSequence||0)%2===0 ? 1 : -1;
    const throwMotion=slot===4 ? 1-smooth(0,.34,age) : 0;
    const cut=slot===5 ? (1-smooth(.04,.30,age)) : 0;
    const bandage=slot===6 ? (1-smooth(.20,.51,age)) : 0;
    const narrow=Math.min(0,(canvas.width/canvas.height-1)*.23);
    const pose=basis(.39*work+sway*.030+.77*cut+throwMotion*.12+recoil*.024*alternate,
      rise*.021+recoil*kickSize-rebound*.035+.04*work-death*.75-.83*lower+throwMotion*.31-.21*cut,
      sway*.052+recoil*.047*alternate+.63*work-death*.65-.28*lower-.49*cut-.18*bandage);
    const pivot=slot===1?[.38,-.32,-.51]:[.30,-.31,-.55], rotated=transform(pose,...pivot);
    const offset=[pivot[0]-rotated[0]+narrow+sway*.025-.143*work-.20*cut+death*.13+lower*.07-.07*bandage,
      pivot[1]-rotated[1]+Math.sin(t*2.3)*.002+rise*.013+recoil*.030+.16*work+.060*cut-death*.50-.57*lower+.07*bandage,
      pivot[2]-rotated[2]+recoil*(slot===2?.105:.077)-rebound*.015-.10*work-.13*cut-.19*throwMotion+death*.045+.06*lower];
    const position=local=>place(offset,pose,local);
    // Multiply by the fixed yaw of the equipment baked into the hand meshes.
    const yaw=slot===1?.245:slot===5?-.22:.19;
    const localAxes=basis(yaw);
    const itemRotation=[...transform(pose,...localAxes.slice(0,3)),...transform(pose,...localAxes.slice(3,6)),...transform(pose,...localAxes.slice(6,9))];
    let leftGrip=position(wrists[slot-1][1]);
    if (gun) {
      const mounts=gunMounts[slot-1],hardware=models.hardware[slot-1];
      const seat=position(mounts.cell);
      // The spent cell leaves below frame. The replacement comes in from the left,
      // follows the palm into the socket, then stays with the weapon.
      const drop=reload<.46 ? smooth(.23,.46,reload) : 1-smooth(.46,.74,reload);
      const travel=reload<.46 ? [-.20,-.58,.13] : [-.31,-.58,.17];
      const cell=seat.map((v,i)=>v+drop*travel[i]);
      draw(hardware.cell,cell,itemRotation,unitSize);
      const slide=slot===2 ? smooth(.085,.23,age)*(1-smooth(.30,.48,age)) : recoil;
      const cycle=smooth(.74,.83,reload)*(1-smooth(.83,.93,reload));
      const action=position(mounts.action);
      draw(hardware.action,place(action,itemRotation,[0,0,(slide+cycle)*(slot===2?.116:.057)]),itemRotation,unitSize);
      if(slot===3) leftGrip=[-.19+narrow,-.63,-.47];
      leftGrip=mixPoint(leftGrip,place(cell,itemRotation,[-.048,-.064,.026]),reach);
    }
    function arm(left,grip) {
      const sign=left?-1:1;
      const shoulder=[(left?-.17:.39)+narrow,-.40-death*.36,-.065];
      const elbow=[(left?-.055:.403)+narrow+sign*recoil*.038+sway*(left?-.020:.013)-reach*(left?.115:.021),
        (left?-.338:-.35)+rise*.016+recoil*.027+work*.051-lower*.30-death*.42+throwMotion*.07,
        (left?-.34:-.28)+Math.cos(phase)*stride*.028+recoil*.045-throwMotion*.10];
      function link(mesh,from,to) {
        const diff=sub(to,from),axis=unit(diff),side=unit(cross([0,0,1],axis)),front=cross(side,axis);
        draw(mesh,from,[...side,...axis,...front],[1,Math.hypot(...diff),1]);
      }
      link(models.upper,shoulder,elbow);
      link(models.lower,elbow,grip);
      draw(models.glove,grip,itemRotation,unitSize);
    }
    arm(false,position(wrists[slot-1][0]));
    if (slot<=2 || (slot===3 && reach>0)) arm(true,leftGrip);
    if (slot===6 && bandage>0) {
      const assist=position(wrists[slot-1][1]);
      arm(true,mixPoint([-.15+narrow,-.65,-.43],assist,bandage));
    }
    // The grenade leaves the palm on release; an empty slot keeps only the glove.
    const emptyPack=slot===6 && state.inventory?.[6]?.ammo===0 && !bandage;
    if (!emptyPack && (slot!==4 || ((state.inventory?.[4]?.ammo??1)>0 && age>.19))) {
      draw(models.taggers[slot-1][gun && kick>.23?1:0],offset,pose,unitSize);
    }
  }
  function makeTracers(tracers,software) {
    const m=createMesh(software);m.material=5;
    for(const t of tracers) {
      if(![t.x,t.y,t.z,t.tx,t.ty,t.tz].every(Number.isFinite)) continue;
      const a=[t.x,t.y,t.z],b=[t.tx,t.ty,t.tz];
      const start=a.map((p,k)=>p+(b[k]-p)*.08);
      m.beam(start,b,.024,.024,t.enemy?'#ffad59':'#a8fff3');
    }
    return m;
  }
  function edgeDistance(point, a, b, normal) {
    return dot(cross(sub(b,a),sub(point,a)),normal);
  }

  // Locate the actual painted face underneath the physics hit. Corrugations,
  // cabin cladding and faceted boulders all differ from their collision bounds.
  function impactSurface(hit, faces) {
    const point=[hit.x,hit.y,hit.z], axis=[hit.nx,hit.ny,hit.nz];
    let front=-Infinity, chosen;
    for (const face of faces || []) {
      const alignment=dot(face.n,axis);
      if (alignment < .07) continue;
      const distance=dot(face.n,sub(face.points[0],point))/alignment;
      if (distance <= front) continue;
      const center=point.map((v,i)=>v+axis[i]*distance);
      const polygon=face.points;
      if (!polygon.every((a,i)=>edgeDistance(center,a,polygon[(i+1)%polygon.length],face.n)>=-.000001)) continue;
      front=distance;
      chosen={face, center};
    }
    return chosen;
  }

  function clipMark(polygon, host) {
    for (let i=0;i<host.points.length && polygon.length;i++) {
      const a=host.points[i], b=host.points[(i+1)%host.points.length], next=[];
      let from=polygon[polygon.length-1], start=edgeDistance(from,a,b,host.n);
      for (const to of polygon) {
        const end=edgeDistance(to,a,b,host.n);
        if ((start>=0)!==(end>=0)) {
          const t=start/(start-end);
          next.push(from.map((v,j)=>v+(to[j]-v)*t));
        }
        if (end>=0) next.push(to);
        from=to;start=end;
      }
      polygon=next;
    }
    return polygon;
  }

  function makeImpactLayer(coverFaces, softwareMode) {
    const cache=new WeakMap();
    let last, count=-1, layer;
    function surfaceMark(hit) {
      const surface=impactSurface(hit,coverFaces[hit.boxIndex]);
      if (!surface) return null;
      const {face,center}=surface;
      const n=face.n, u=unit(cross(Math.abs(n[1])<.9?[0,1,0]:[0,0,1],n)), v=cross(n,u);
      const rng=seeded((hit.id||0)*397+127);
      const spin=rng()*TAU, radius=.102+rng()*.031;
      const outer=[], inner=[];
      for (let i=0;i<8;i++) {
        const angle=i*TAU/8+spin, extent=radius*(.80+.38*rng()), innerScale=.56+.13*rng();
        const dx=Math.cos(angle)*extent, dy=Math.sin(angle)*extent;
        const pos=scale=>center.map((p,j)=>p+(u[j]*dx+v[j]*dy)*scale);
        outer.push(pos(1));inner.push(pos(innerScale));
      }
      const mesh=createMesh(softwareMode);
      function chip(points,color) {
        const clipped=clipMark(points,face);
        if (clipped.length>=3) mesh.face(clipped.map(p=>p.map((k,j)=>k+n[j]*.003)),color,4);
      }
      for (let i=0;i<8;i++) {
        const j=(i+1)%8;
        chip([outer[i],outer[j],inner[j],inner[i]],i%3===0?'#a69e83':'#766e5e');
      }
      chip(inner,'#282a29');
      return {host:face,mesh};
    }
    return impacts=>{
      const length=impacts?.length||0, newest=length ? impacts[length-1] : null;
      if (length===count && newest===last) return layer;
      count=length;last=newest;
      layer={data:[],byFace:new Map()};
      for (const hit of impacts||[]) {
        if (!cache.has(hit)) cache.set(hit,surfaceMark(hit));
        const mark=cache.get(hit);
        if (!mark) continue;
        if (softwareMode) {
          const attached=layer.byFace.get(mark.host) || [];
          attached.push(...mark.mesh.faces);
          layer.byFace.set(mark.host,attached);
        } else layer.data.push(...mark.mesh.data);
      }
      return layer;
    };
  }
  function software(canvas,stage,models,climate) {
    const ctx=canvas.getContext('2d',{alpha:false});
    if(!ctx) throw new Error('Canvas unavailable');
    const near=.052;
    function convert(mesh,frame,offset,rotation,out,viewModel=false,stretch=unitSize,surfaceMarks=null,skin=null,opacity=1) {
      const [sy,cy,sp,cp]=frame.angle,[ex,ey,ez]=frame.eye;
      const width=canvas.width,height=canvas.height, fx=width*frame.scale[0]/2,fy=height*frame.scale[1]/2;
      const [ox,oy,oz]=offset;
      const simple=rotation===identity && stretch===unitSize;
      function worldPoint(p) {
        if (simple) return [p[0]+ox,p[1]+oy,p[2]+oz];
        const [x,y,z]=transform(rotation,p[0]*stretch[0],p[1]*stretch[1],p[2]*stretch[2]);
        return [x+ox,y+oy,z+oz];
      }
      function project(dx,dy,dz) {
        const flat=dx*sy-dz*cy;
        return [dx*cy+dz*sy,dy*cp-flat*sp,flat*cp+dy*sp];
      }
      const toView=simple
        ? p=>project(p[0]+ox-ex,p[1]+oy-ey,p[2]+oz-ez)
        : p=>{const v=worldPoint(p);return project(v[0]-ex,v[1]-ey,v[2]-ez);};
      for(const f of mesh.faces) {
        const mat=f.material>7.5?0:f.material, p0=f.points[0];
        const [nx,ny,nz]=simple?f.n:transform(rotation,...f.n), first=worldPoint(p0);
        if((nx*(first[0]-ex)+ny*(first[1]-ey)+nz*(first[2]-ez))>.001 && mat<4) continue;
        let p=f.points.map(toView);
        if(p.every(q=>q[2]<near)) continue;
        if(p.some(q=>q[2]<near)) {
          const clipped=[];
          for(let i=0;i<p.length;i++) {
            const a=p[i],b=p[(i+1)%p.length];
            if(a[2]>=near) clipped.push(a);
            if((a[2]>=near)!==(b[2]>=near)) {
              const t=(near-a[2])/(b[2]-a[2]);clipped.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),near]);
            }
          }
          p=clipped;
        }
        if(p.length<3) continue;
        const depth=p.reduce((sum,q)=>sum+q[2],0)/p.length;
        let left=width,top=height,right=0,bottom=0;
        const xy=p.map(q=>{
          const x=width/2+fx*q[0]/q[2],y=height/2-fy*q[1]/q[2];
          left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
          return [x,y];
        });
        if(right<=0||left>=width||bottom<=0||top>=height||(right-left)*(bottom-top)<.5) continue;
        const light=.74+.36*Math.max(0,nx*sun[0]+ny*sun[1]+nz*sun[2]);
        const fog=viewModel?0:Math.min(.61,Math.max(0,depth-7)*.0083);
        const source=skin&&f.material>7.5?rgb(skin[f.material>8.5?1:0]):f.c;
        const c=source.map((v,i)=>Math.max(0,Math.min(255,Math.round(255*(v*(mat>3.5?1:light)*(1-fog)+rgb(climate.fog)[i]*fog)))));
        const color=mat>6.5?'rgba(91,202,230,.17)':mat>5.5?'rgba(54,66,61,.36)':'rgb('+c.join(',')+')';
        const ground=ny>.99 && Math.abs(first[1])<.04 && !viewModel;
        const projected={xy,color,sort:ground?1e5-first[1]*1e3:depth,stroke:mat<4,opacity};
        out.push(projected);
        if (surfaceMarks?.has(f) && dot(f.n,sub(frame.eye,p0))>0) {
          projected.marks=[];
          convert({faces:surfaceMarks.get(f)},frame,offset,rotation,projected.marks);
        }
      }
    }
    function paintFace(f) {
      ctx.globalAlpha=f.opacity;
      ctx.beginPath();ctx.moveTo(f.xy[0][0],f.xy[0][1]);
      for(let j=1;j<f.xy.length;j++) ctx.lineTo(f.xy[j][0],f.xy[j][1]);
      ctx.closePath();ctx.fillStyle=f.color;ctx.fill();
      if(f.stroke){ctx.strokeStyle=f.color;ctx.stroke();}
    }
    function paint(faces) {
      faces.sort((a,b)=>b.sort-a.sort);
      ctx.lineWidth=.38;
      for (const face of faces) {
        paintFace(face);
        if (face.marks) for (const chip of face.marks) paintFace(chip);
      }
      ctx.globalAlpha=1;
    }
    return {
      render(state,frame) {
        const sky=ctx.createLinearGradient(0,0,0,canvas.height);
        sky.addColorStop(0,climate.sky);sky.addColorStop(.62,climate.horizon);sky.addColorStop(1,climate.horizon);
        ctx.fillStyle=sky;ctx.fillRect(0,0,canvas.width,canvas.height);
        const faces=[];
        convert(stage,frame,[0,0,0],identity,faces,false,unitSize,frame.marks.byFace);
        drawRobots(state,models,(mesh,offset,rotation,stretch,skin,opacity)=>
          convert(mesh,frame,offset,rotation,faces,false,stretch,null,skin,opacity));
        if(state.tracers?.length) convert(makeTracers(state.tracers,true),frame,[0,0,0],identity,faces);
        for(const o of state.projectiles||[]) convert(models.orb,frame,[o.x,o.y,o.z],basis(state.time*3),faces);
        for(const e of state.bursts||[]) {
          const r=burstScale(e);
          convert(models.burst,frame,[e.x,e.y,e.z],identity,faces,false,[r,r*.68,r]);
        }
        if(state.zone?.radius>0) {
          const z=state.zone;
          convert(models.zone,frame,[z.x,0,z.z],identity,faces,false,[z.radius,1,z.radius]);
        }
        paint(faces);
        if (state.scoped && state.slot===2) return;
        const overlay=[],eyeFrame={angle:[0,1,0,1],eye:[0,0,0],scale:frame.scale};
        drawHeld(state,canvas,models,(mesh,offset,rotation,stretch)=>
          convert(mesh,eyeFrame,offset,rotation,overlay,true,stretch));
        paint(overlay);
      },
      dispose() {}
    };
  }
  window.ArenaRenderer = function ArenaRenderer(canvas,world) {
    let gl=null;
    try {gl=canvas.getContext('webgl',{alpha:false,antialias:true,depth:true,stencil:false,powerPreference:'high-performance'});} catch {}
    const stage=makeStage(world,!gl),models=makeModels(!gl);
    const climate=climates[world.theme||world.id]||climates.depot;
    const impactLayer=makeImpactLayer(stage.coverFaces,!gl);
    const engine=gl?gpu(canvas,gl,stage,models,climate):software(canvas,stage,models,climate);
    let w=0,h=0;
    return {
      render(state) {
        const dpr=Math.min(window.devicePixelRatio||1,gl?1.65:1);
        const rect=canvas.getBoundingClientRect();
        const nextW=Math.max(1,Math.round(rect.width*dpr)),nextH=Math.max(1,Math.round(rect.height*dpr));
        if(nextW!==w||nextH!==h) {w=canvas.width=nextW;h=canvas.height=nextH;}
        const p=state.player, f=(state.scoped && state.slot===2 ? SCOPE_ZOOM : 1)/Math.tan(FOV/2);
        engine.render(state,{marks:impactLayer(state.impacts),eye:[p.x,p.eyeY||1.57,p.z],angle:[Math.sin(p.yaw),Math.cos(p.yaw),Math.sin(p.pitch||0),Math.cos(p.pitch||0)],scale:[f*h/w,f]});
      },
      dispose(){engine.dispose();}
    };
  };
})();
