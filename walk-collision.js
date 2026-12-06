/* Pure first-person collision geometry. Distances are metres; y is vertical.
 * createWorld({floors:[{points:[{x,z}],ceilingHeight,y=0,slope:{x,z,origin:{x,z}}}],
 *              obstacles:[{points:[{x,z}],minY,maxY,voids:[{points,minY,maxY}]}],radius=.16,clearance=.08})
 *   An obstacle's voids are rooms hollowed out of it (a flat inside a solid building, issue #106): a person whose centre is in
 *   a void's outline, with the feet between its minY and maxY, is not stopped by that obstacle.
 *   A floor surface is flat at y, or a ramp (stairs): y + slope.x*(x-origin.x) + slope.z*(z-origin.z).
 *   Or a terrain: height(point) -> y. ceilingHeight is measured from that surface. Obstacle minY/maxY are absolute heights.
 * Every query takes the person's feet height y (default 0), so stacked storeys do not interfere.
 * supportAt(world, point, y) -> {floor, y} the walkable surface under the feet, or null
 * canStand(world, point, eyeHeight, y=0) -> boolean
 * hitsSolid(world, point, y0, y1, owner, staticOnly) -> boolean (a solid between y0 and y1; solids with o.owner === owner are skipped)
 * overlapDepth(world, point, y0, y1, n, owner) -> metres the circle round point is inside moving solids (vehicles); adds the push-out direction to n
 * move(world, point, delta, eyeHeight, y=0) -> {x,z,y} (swept/substepped, with sliding; y follows ramps)
 * findSafeSpawn(world, requested, eyeHeight, {maxDistance=20,step=.08,y=0,yAt}={}) -> {x,z,y}|null  (yAt(p): each place tried at its own height)
 * spawnOnGround(world, p, eyeHeight, yAt, maxDistance=6, wide=30) -> {x,z,y}|null  (findSafeSpawn at the ground, then a coarser search out to wide)
 * ceilingAt(world, point, y=0) -> lowest clearance above the feet touched by the person's footprint
 * roofAt(world, point, y=0) -> the height of the lowest floor or room ceiling above y at the point (Infinity in the open)
 * floorAt(world, point, y=0) -> the height of the highest floor at or below y at the point (-Infinity where there is none)
 * clampEyeHeight(world, point, requested, minimum=.30, y=0) -> safe height|null
 * setDynamic(world, list): moving solids (doors, vehicles, people); a long list is put in the same CELL m grid as the static ones.
 * parkedLayer(list) -> layer {add(o), remove(o)}; setParked(world, layer): solids that seldom change (thousands of parked
 *   vehicles, issue #113), hashed by the layer for every world's margin and changed one solid at a time.
 * addStatic(world, list) / removeStatic(world, list): static solids that come and go with the map tiles round you (issue #192).
 * setMoving(world, list): a short list of solids that move every frame (trams, buses, metro trains), set every frame, not hashed.
 * canStand(world, point, eyeHeight, y, staticOnly): staticOnly leaves out the dynamic and parked solids.
 * Worlds snapshot geometry; recreate after walls or room heights change.
 * worldBase(floors) -> base; createWorld({..., base, gridPad}): worlds of one base share the floors, their boundary and (by
 *   gridPad) one grid of the static solids (issue #272: the vehicle worlds).
 * The static solids are packed in typed arrays (issue #242): world.obstacles is a packed list, not an array of objects.
 *   packSolids(list, like) -> packed list (like, an earlier packed list, is given back when list holds the same solids);
 *   createWorld takes a packed list in place of obstacles and shares it (the vehicle worlds, case-game.js). A support on the
 *   top of a packed solid gives its number as solid (an added or moving solid gives the object).
 * Jumping (issue #144): supportAt also gives the top of a solid you are on ({solid, top: true, y}; only from above, walking never
 *   steps up onto a solid). Solids with noJump: true (or kind 'water') are never passed over or stood on.
 * groundBelow(world, p, y) -> the highest floor or solid top at or under y; headroom(world, p, y) -> room over the feet
 * canPass(world, p, eyeHeight, y, maxDrop=MAX_DROP) / airMove(world, p, delta, eyeHeight, y, maxDrop) -> moving in the air at feet y
 * climbAt(world, p, dir, eyeHeight, from, maxTop, maxVault, maxDrop, over) -> {x, z, y, over} a ledge to pull up onto, {vault: true} a fence, or null
 *   (over: only a vault is looked for, up to 1.3 m ahead)
 * startJump(s, scale) / stepAir(world, s, dt, {eye, held, wish, maxDrop}) -> events; walk(world, p, delta, eye, y) -> move + fall
 * Issue #331 (stepAir): a thing the jump's arc clears does not take your speed; climbing and vaulting also work at an angle;
 *   the height is the same at any frame rate. jumpNow(b, dt, pressed, where) -> jump now? (a press just before landing or just
 *   after walking off an edge still jumps: JUMP.BUFFER, JUMP.COYOTE)
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WalkCollision = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const EPS = 1e-8;
  // Largest height change followed in one substep (a stair ramp rises ~3 cm per 4 cm substep),
  // and the tolerance for treating two touching floors as one continuous walking surface.
  const STEP = .36, JOIN = .05, CELL = 16;
  // Jumping (issue #144): gravity; the farthest drop the air lets you go over an edge to (higher roofs and balconies stay closed).
  const G = 9.81, MAX_DROP = 6;
  const NONE = [];
  // One number per CELL m cell (the Maps of floors, added solids and moving solids; unique while |cell z| < 2^19).
  const ck = (i,j) => i*1048576+j;
  const keyAt = p => ck(Math.floor(p.x/CELL),Math.floor(p.z/CELL));
  // ---------- The static solids, packed (issue #242) ----------
  // A world's static solids (~65,000 in the game: buildings, trees, lamps, walls) are kept in typed arrays, not as one object
  // each: solid i has its corners xz[2*start[i] .. 2*start[i+1]), its box (minX, maxX, minZ, maxZ) at box[4*i], minY, maxY,
  // its width for jumping (w: 2 x area / perimeter) and flags (1: noJump or water, 2: it has voids, kept in the Map voids).
  // The packed list can be given to createWorld in place of a list of solids, so many worlds share one (the vehicle worlds).
  // The numbers are the same doubles as the solids', and every test below does the same sums, so the answers are the same.
  // packSolids(list, like): like (an earlier packed list) is given back when list holds exactly the same solids.
  function packSolids(list,like) {
    if (list && list.packed) return list;
    if (like && like.packed && samePacked(like,list)) return like;
    const n=list.length;let np=0;for (let i=0;i<n;i++) np+=list[i].points.length;
    const start=new Int32Array(n+1),xz=new Float64Array(np*2),box=new Float64Array(n*4),minY=new Float64Array(n),maxY=new Float64Array(n),w=new Float64Array(n),flag=new Uint8Array(n),voids=new Map();
    let k=0;
    for (let i=0;i<n;i++) {
      const o=list[i],pts=o.points;start[i]=k;
      let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;
      for (const p of pts) {xz[2*k]=p.x;xz[2*k+1]=p.z;k++;x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);z0=Math.min(z0,p.z);z1=Math.max(z1,p.z);}
      box[4*i]=x0;box[4*i+1]=x1;box[4*i+2]=z0;box[4*i+3]=z1;minY[i]=o.minY ?? -Infinity;maxY[i]=o.maxY ?? Infinity;w[i]=polyWidth(pts);
      flag[i]=(o.noJump || o.kind==='water' ? 1 : 0)|(o.voids && o.voids.length ? 2 : 0);
      if (flag[i]&2) voids.set(i,o.voids.map(v=>({points:v.points.map(p=>({x:p.x,z:p.z})),bounds:bounds(v.points),minY:v.minY ?? -Infinity,maxY:v.maxY ?? Infinity})));
    }
    start[n]=k;
    return {packed:true,length:n,start,xz,box,minY,maxY,w,flag,voids};
  }
  // Does packed list S hold exactly the solids of list (the same numbers, flags and voids)?
  function samePacked(S,list) {
    const n=list.length;if (S.length!==n) return false;
    const same=(a,b)=>a.length===b.length && a.every((v,k)=>Object.is(v.minY ?? -Infinity,b[k].minY) && Object.is(v.maxY ?? Infinity,b[k].maxY) && v.points.length===b[k].points.length && v.points.every((p,q)=>Object.is(p.x,b[k].points[q].x) && Object.is(p.z,b[k].points[q].z)));
    for (let i=0;i<n;i++) {
      const o=list[i],pts=o.points,s=S.start[i];
      if (S.start[i+1]-s!==pts.length || !Object.is(S.minY[i],o.minY ?? -Infinity) || !Object.is(S.maxY[i],o.maxY ?? Infinity)) return false;
      if (S.flag[i]!==((o.noJump || o.kind==='water' ? 1 : 0)|(o.voids && o.voids.length ? 2 : 0))) return false;
      for (let k=0;k<pts.length;k++) if (!Object.is(S.xz[2*(s+k)],pts[k].x) || !Object.is(S.xz[2*(s+k)+1],pts[k].z)) return false;
      if ((S.flag[i]&2) && !same(o.voids,S.voids.get(i))) return false;
    }
    return true;
  }
  // The grid of a world: for each CELL m cell the packed solids and the boundary pieces within pad of it, in their order, as
  // index lists in typed arrays (cell -> compact cell number cid -> sOff/sList, bOff/bList). A Map in place of cid when the
  // area is huge.
  function gridOf(S,pieces,pad) {
    const n=S.length,nb=pieces.length,box=S.box,R=new Int32Array((n+nb)*4),ok=new Uint8Array(n+nb);
    let i0=Infinity,i1=-Infinity,j0=Infinity,j1=-Infinity;
    const range=(k,minX,maxX,minZ,maxZ)=>{
      const a=Math.floor((minX-pad)/CELL),b=Math.floor((maxX+pad)/CELL),c=Math.floor((minZ-pad)/CELL),d=Math.floor((maxZ+pad)/CELL);
      if (!(a<=b && c<=d) || !Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c) || !Number.isFinite(d)) return;
      R[4*k]=a;R[4*k+1]=b;R[4*k+2]=c;R[4*k+3]=d;ok[k]=1;if (a<i0) i0=a;if (b>i1) i1=b;if (c<j0) j0=c;if (d>j1) j1=d;
    };
    for (let i=0;i<n;i++) range(i,box[4*i],box[4*i+1],box[4*i+2],box[4*i+3]);
    for (let t=0;t<nb;t++) {const p=pieces[t];range(n+t,Math.min(p.a.x,p.b.x),Math.max(p.a.x,p.b.x),Math.min(p.a.z,p.b.z),Math.max(p.a.z,p.b.z));}
    if (i0>i1) return {i0:0,j0:0,nx:0,nz:0,cid:null,map:null,sOff:new Int32Array(1),sList:new Int32Array(0),bOff:new Int32Array(1),bList:new Int32Array(0)};
    const nx=i1-i0+1,nz=j1-j0+1,dense=nx*nz<=(1<<23);
    const cid=dense ? new Int32Array(nx*nz).fill(-1) : null,map=dense ? null : new Map(),sc=[],bc=[];let m=0;
    const idOf=c=>{let id=dense ? cid[c] : (map.get(c) ?? -1);if (id<0) {id=m++;if (dense) cid[c]=id;else map.set(c,id);sc.push(0);bc.push(0);}return id;};
    for (let k=0;k<n+nb;k++) if (ok[k]) for (let i=R[4*k];i<=R[4*k+1];i++) for (let j=R[4*k+2];j<=R[4*k+3];j++) {const id=idOf((i-i0)*nz+(j-j0));if (k<n) sc[id]++;else bc[id]++;}
    const sOff=new Int32Array(m+1),bOff=new Int32Array(m+1);
    for (let c=0;c<m;c++) {sOff[c+1]=sOff[c]+sc[c];bOff[c+1]=bOff[c]+bc[c];}
    const sList=new Int32Array(sOff[m]),bList=new Int32Array(bOff[m]),fill=new Int32Array(m*2);
    for (let k=0;k<n+nb;k++) if (ok[k]) for (let i=R[4*k];i<=R[4*k+1];i++) for (let j=R[4*k+2];j<=R[4*k+3];j++) {
      const c=(i-i0)*nz+(j-j0),id=dense ? cid[c] : map.get(c);
      if (k<n) sList[sOff[id]+fill[2*id]++]=k;else bList[bOff[id]+fill[2*id+1]++]=k-n;
    }
    return {i0,j0,nx,nz,cid,map,sOff,sList,bOff,bList};
  }
  // The compact number of p's cell in the world's grid (-1: no static solid or boundary piece there).
  function cellAt(world,p) {
    const g=world.grid,i=Math.floor(p.x/CELL)-g.i0,j=Math.floor(p.z/CELL)-g.j0;
    if (!(i>=0 && i<g.nx && j>=0 && j<g.nz)) return -1;
    const c=i*g.nz+j;return g.cid ? g.cid[c] : (g.map.get(c) ?? -1);
  }
  // The same tests as for a solid object (below), on packed solid i.
  const nearBoxP = (S,i,p,r) => p.x>=S.box[4*i]-r && p.x<=S.box[4*i+1]+r && p.z>=S.box[4*i+2]-r && p.z<=S.box[4*i+3]+r;
  const insideP = (S,i,p) => insideXZ(S.xz,S.start[i],S.start[i+1],p.x,p.z);
  const distP = (S,i,p) => distanceXZ(S.xz,S.start[i],S.start[i+1],p.x,p.z);
  const hollowP = (S,i,p,y) => (S.flag[i]&2)!==0 && S.voids.get(i).some(v=>y>v.minY && y<v.maxY && nearBounds(p,v.bounds) && inside(p,v.points));
  const topOfP = (S,i) => S.flag[i]&1 ? Infinity : S.maxY[i];
  const standableP = (S,i) => Number.isFinite(S.maxY[i]) && (S.flag[i]&1)===0 && S.w[i]>=.2;
  // The edges of packed solid i, each given to fn(ax, az, bx, bz) in the order of the old edges(points).
  function edgesP(S,i,fn) {const xz=S.xz,s=S.start[i],e=S.start[i+1];for (let k=s;k<e;k++) {const a=2*k,b=2*(k+1<e ? k+1 : s);fn(xz[a],xz[a+1],xz[b],xz[b+1]);}}
  // The solid objects near p after the packed ones: the static ones added later (addStatic), then (unless staticOnly) the
  // moving ones (dynamic, parked, moving), in that order.
  function objectsNear(world,p,staticOnly=false) {
    const hasDyn=!!world.dynamic && world.dynamic.length>0;
    const key=world.extra.size || (!staticOnly && ((hasDyn && world.dynamicCells) || world.parkedCells)) ? keyAt(p) : 0;
    const base=world.extra.size ? world.extra.get(key) || NONE : NONE;
    if (staticOnly) return base;
    const dyn=!hasDyn ? NONE : world.dynamicCells ? world.dynamicCells.get(key) || NONE : world.dynamicPrepared || (world.dynamicPrepared=prepared(world.dynamic));
    const park=world.parkedCells ? world.parkedCells.get(key) || NONE : NONE, mov=world.moving || NONE;
    if (!dyn.length && !park.length && !mov.length) return base;
    if (!base.length && (dyn.length ? !park.length && !mov.length : !park.length || !mov.length)) return dyn.length ? dyn : park.length ? park : mov;
    return base.concat(dyn,park,mov);
  }
  // Moving solids (door leaves, vehicles, people) live in world.dynamic: set it any time without rebuilding.
  const prepared = list => list.map(o=>o.bounds?o:{...o,bounds:bounds(o.points),minY:o.minY ?? -Infinity,maxY:o.maxY ?? Infinity});
  const hashed = (list,pad) => {const cells=new Map();for (const o of list) {const b=o.bounds;for(let i=Math.floor((b.minX-pad)/CELL);i<=Math.floor((b.maxX+pad)/CELL);i++)for(let j=Math.floor((b.minZ-pad)/CELL);j<=Math.floor((b.maxZ+pad)/CELL);j++){const key=ck(i,j);let c=cells.get(key);if(!c){c=[];cells.set(key,c);}c.push(o);}}return cells;};
  function setDynamic(world,list){world.dynamic=list;world.dynamicPrepared=prepared(list);world.dynamicCells=list.length>24 ? hashed(world.dynamicPrepared,world.radius+.8) : null;}
  // A short list of solids that move every frame (the trams, buses and metro trains near you, issue #111), not hashed.
  function setMoving(world,list){world.moving=list.length ? prepared(list) : NONE;}
  function parkedLayer(list){
    const set=new Set(prepared(list)),byPad=new Map();
    const each=(o,pad,fn)=>{const b=o.bounds;for(let i=Math.floor((b.minX-pad)/CELL);i<=Math.floor((b.maxX+pad)/CELL);i++)for(let j=Math.floor((b.minZ-pad)/CELL);j<=Math.floor((b.maxZ+pad)/CELL);j++)fn(ck(i,j));};
    return {set,byPad,
      cellsFor(pad){if (!byPad.has(pad)) byPad.set(pad,hashed([...set],pad));return byPad.get(pad);},
      // o must carry its bounds (it is kept as it is, so remove() finds it again).
      add(o){if (set.has(o)) return;set.add(o);byPad.forEach((cells,pad)=>each(o,pad,key=>{let c=cells.get(key);if(!c){c=[];cells.set(key,c);}c.push(o);}));},
      remove(o){if (!set.delete(o)) return;byPad.forEach((cells,pad)=>each(o,pad,key=>{const c=cells.get(key);if(c){const k=c.indexOf(o);if(k>=0)c.splice(k,1);}}));}};
  }
  // Static solids added and taken away after the world is made (issue #192: the west's tiles, built and dropped round the player).
  // The same objects must be given to removeStatic (they get their bounds the first time).
  // (They stay objects, in the world's Map extra: cell -> list, after the packed solids of the cell.)
  function addStatic(world,list){const pad=world.radius+.8;for(const o of list){if(!o.bounds){o.bounds=bounds(o.points);if(o.minY===undefined)o.minY=-Infinity;if(o.maxY===undefined)o.maxY=Infinity;}if(o.voids)for(const v of o.voids)if(!v.bounds)v.bounds=bounds(v.points);const b=o.bounds;
    for(let i=Math.floor((b.minX-pad)/CELL);i<=Math.floor((b.maxX+pad)/CELL);i++)for(let j=Math.floor((b.minZ-pad)/CELL);j<=Math.floor((b.maxZ+pad)/CELL);j++){const key=ck(i,j);let c=world.extra.get(key);if(!c){c=[];world.extra.set(key,c);}c.push(o);}}}
  function removeStatic(world,list){const pad=world.radius+.8,gone=new Set(list);for(const o of list){const b=o.bounds;if(!b)continue;
    for(let i=Math.floor((b.minX-pad)/CELL);i<=Math.floor((b.maxX+pad)/CELL);i++)for(let j=Math.floor((b.minZ-pad)/CELL);j<=Math.floor((b.maxZ+pad)/CELL);j++){const key=ck(i,j),c=world.extra.get(key);if(c&&c.some(q=>gone.has(q))){const kept=c.filter(q=>!gone.has(q));if (kept.length) world.extra.set(key,kept);else world.extra.delete(key);}}}}
  // Floors added and taken away after the world is made (issue #219: the west's bridge decks, built and dropped with their tiles).
  // No boundary pieces: a deck's parapets are its sides, and its ends meet the ground. Returns the handles for removeFloors.
  function addFloors(world,list){const fp=world.radius+.05,out=[];
    // (with its slope, as createWorld's floors: until issue #303 a ramp or a stair added here was flat at its start height)
    for(const f of list){const copy=copyFloor(f);
      copy.order=world.floorOrder=(world.floorOrder ?? world.floors.length)+1;world.floors.push(copy);out.push(copy);const b=copy.bounds;
      for(let i=Math.floor((b.minX-fp)/CELL);i<=Math.floor((b.maxX+fp)/CELL);i++)for(let j=Math.floor((b.minZ-fp)/CELL);j<=Math.floor((b.maxZ+fp)/CELL);j++){const key=ck(i,j);let c=world.floorCells.get(key);if(!c){c=[];world.floorCells.set(key,c);}c.push(copy);}}
    return out;}
  function removeFloors(world,handles){const gone=new Set(handles),fp=world.radius+.05;world.floors=world.floors.filter(f=>!gone.has(f));
    for(const f of handles){const b=f.bounds;for(let i=Math.floor((b.minX-fp)/CELL);i<=Math.floor((b.maxX+fp)/CELL);i++)for(let j=Math.floor((b.minZ-fp)/CELL);j<=Math.floor((b.maxZ+fp)/CELL);j++){const c=world.floorCells.get(ck(i,j));if(c){const k=c.indexOf(f);if(k>=0)c.splice(k,1);}}}}
  function setParked(world,layer){world.parkedCells=layer ? layer.cellsFor(Math.round((world.radius+.8)*100)/100) : null;}
  const subtract = (a, b) => ({x:a.x-b.x, z:a.z-b.z});
  const dot = (a, b) => a.x*b.x+a.z*b.z;
  const cross = (a, b) => a.x*b.z-a.z*b.x;
  const length = v => Math.hypot(v.x,v.z);
  const lerp = (a,b,t) => ({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t});
  const edges = points => points.map((a,i) => [a,points[(i+1)%points.length]]);
  const bounds = points => ({minX:Math.min(...points.map(p=>p.x)),maxX:Math.max(...points.map(p=>p.x)),minZ:Math.min(...points.map(p=>p.z)),maxZ:Math.max(...points.map(p=>p.z))});
  const nearBounds = (p,b,r=0) => p.x>=b.minX-r && p.x<=b.maxX+r && p.z>=b.minZ-r && p.z<=b.maxZ+r;
  function closestOnSegment(p,a,b) {
    const d=subtract(b,a), squared=dot(d,d);
    return lerp(a,b,squared ? Math.max(0,Math.min(1,dot(subtract(p,a),d)/squared)) : 0);
  }
  // The distance from (px, pz) to the segment a-b: the same sums as closestOnSegment and length, without making objects.
  function segDist(px,pz,ax,az,bx,bz) {
    const dx=bx-ax,dz=bz-az,sq=dx*dx+dz*dz,t=sq ? Math.max(0,Math.min(1,((px-ax)*dx+(pz-az)*dz)/sq)) : 0;
    return Math.hypot(px-(ax+(bx-ax)*t),pz-(az+(bz-az)*t));
  }
  const distanceToSegment = (p,a,b) => segDist(p.x,p.z,a.x,a.z,b.x,b.z);
  function inside(p,points) {
    const n=points.length,px=p.x,pz=p.z;let result=false;
    for (let i=0;i<n;i++) {
      const a=points[i],b=points[(i+1)%n];
      if (segDist(px,pz,a.x,a.z,b.x,b.z)<EPS) return true;
      if ((a.z>pz)!==(b.z>pz) && px<(b.x-a.x)*(pz-a.z)/(b.z-a.z)+a.x) result=!result;
    }
    return result;
  }
  function distanceToPolygon(p,polygon) {
    if (inside(p,polygon)) return 0;
    const n=polygon.length;let best=Infinity;
    for (let i=0;i<n;i++) {const a=polygon[i],b=polygon[(i+1)%n];best=Math.min(best,segDist(p.x,p.z,a.x,a.z,b.x,b.z));}
    return best;
  }
  // The same two on corners s .. e-1 of a packed list xz (x, z, x, z, ...).
  function insideXZ(xz,s,e,px,pz) {
    let result=false;
    for (let k=s;k<e;k++) {
      const a=2*k,b=2*(k+1<e ? k+1 : s),ax=xz[a],az=xz[a+1],bx=xz[b],bz=xz[b+1];
      if (segDist(px,pz,ax,az,bx,bz)<EPS) return true;
      if ((az>pz)!==(bz>pz) && px<(bx-ax)*(pz-az)/(bz-az)+ax) result=!result;
    }
    return result;
  }
  function distanceXZ(xz,s,e,px,pz) {
    if (insideXZ(xz,s,e,px,pz)) return 0;
    let best=Infinity;
    for (let k=s;k<e;k++) {const a=2*k,b=2*(k+1<e ? k+1 : s);best=Math.min(best,segDist(px,pz,xz[a],xz[a+1],xz[b],xz[b+1]));}
    return best;
  }
  function surfaceFunction(f) {
    if (typeof f.height==='function') return f.height;
    const base=f.y ?? 0, s=f.slope;
    if (!s || (!s.x && !s.z)) return () => base;
    const o=s.origin || {x:0,z:0};
    return p => base+(s.x||0)*(p.x-o.x)+(s.z||0)*(p.z-o.z);
  }
  // Split every floor edge at other edges and keep the exposed pieces. A piece is open
  // when the floor just across it continues at the same height (touching rooms, a stair
  // meeting its landing); floors stacked on other storeys do not hide each other's edges.
  // (the edges and floors are looked up in a grid of BCELL m, issue #219: with the west's ground every edge was tested against
  // every other one, seconds at the start for each world; the result is the same)
  const BCELL = 32, BIG = 64;
  function exposedBoundary(floors) {
    const segments=floors.flatMap(f=>edges(f.points)).map(([c,e])=>[c,e,Math.min(c.x,e.x),Math.max(c.x,e.x),Math.min(c.z,e.z),Math.max(c.z,e.z)]);
    const grid=(x0,x1,z0,z1,f)=>{for(let i=Math.floor(x0/BCELL);i<=Math.floor(x1/BCELL);i++)for(let j=Math.floor(z0/BCELL);j<=Math.floor(z1/BCELL);j++)f(i+','+j);};
    const segCells=new Map();segments.forEach((s,k)=>grid(s[2]-1e-5,s[3]+1e-5,s[4]-1e-5,s[5]+1e-5,key=>{let c=segCells.get(key);if(!c)segCells.set(key,c=[]);c.push(k);}));
    const floorCells=new Map(),bigFloors=[];
    for (const f of floors) {const b=f.bounds||bounds(f.points);if((Math.floor(b.maxX/BCELL)-Math.floor(b.minX/BCELL)+1)*(Math.floor(b.maxZ/BCELL)-Math.floor(b.minZ/BCELL)+1)>BIG){bigFloors.push(f);continue;}grid(b.minX-1e-5,b.maxX+1e-5,b.minZ-1e-5,b.maxZ+1e-5,key=>{let c=floorCells.get(key);if(!c)floorCells.set(key,c=[]);c.push(f);});}
    const floorsAt=p=>{const c=floorCells.get(Math.floor(p.x/BCELL)+','+Math.floor(p.z/BCELL));return c?bigFloors.concat(c):bigFloors;};
    const covered=(p,height,except)=>floorsAt(p).some(f=>f!==except && nearBounds(p,f.bounds,EPS) && inside(p,f.points) && Math.abs(f.surface(p)-height)<JOIN);
    const result=[],stamp=new Int32Array(segments.length).fill(-1);let edgeNo=0;
    for (const floor of floors) for (const [a,b] of edges(floor.points)) {
      const d=subtract(b,a), dd=dot(d,d), span=length(d);
      if (span<EPS) continue;
      const cuts=[0,1],ex0=Math.min(a.x,b.x)-1e-6,ex1=Math.max(a.x,b.x)+1e-6,ez0=Math.min(a.z,b.z)-1e-6,ez1=Math.max(a.z,b.z)+1e-6;
      const near=[],no=edgeNo++;grid(ex0,ex1,ez0,ez1,key=>{const c=segCells.get(key);if(c)for(const k of c)if(stamp[k]!==no){stamp[k]=no;near.push(segments[k]);}});
      for (const [c,e,cx0,cx1,cz0,cz1] of near) {
        if (cx1<ex0 || cx0>ex1 || cz1<ez0 || cz0>ez1) continue;
        const v=subtract(e,c), ac=subtract(c,a), denominator=cross(d,v);
        if (Math.abs(denominator)>EPS) {
          const t=cross(ac,v)/denominator, u=cross(ac,d)/denominator;
          if (t>EPS && t<1-EPS && u>=-EPS && u<=1+EPS) cuts.push(t);
        } else if (Math.abs(cross(ac,d))<EPS) {
          for (const p of [c,e]) {
            const t=dot(subtract(p,a),d)/dd;
            if (t>EPS && t<1-EPS) cuts.push(t);
          }
        }
      }
      cuts.sort((x,y)=>x-y);
      for (let i=1;i<cuts.length;i++) {
        if (cuts[i]-cuts[i-1]<EPS) continue;
        const start=lerp(a,b,cuts[i-1]), end=lerp(a,b,cuts[i]);
        const middle=lerp(start,end,.5), normal={x:-d.z/span*1e-6,z:d.x/span*1e-6}, height=floor.surface(middle);
        const sides=[{x:middle.x+normal.x,z:middle.z+normal.z},{x:middle.x-normal.x,z:middle.z-normal.z}];
        // Exactly one side lies inside this floor; the edge is a barrier unless the other side continues it.
        const outside=inside(sides[0],floor.points)&&!inside(sides[1],floor.points)?sides[1]:inside(sides[1],floor.points)&&!inside(sides[0],floor.points)?sides[0]:null;
        if (outside && covered(outside,height,floor)) continue;
        // A low floor that says so (steppable: a shop's entrance slab on the pavement, issue #231) is stepped onto from the side: its edge is
        // no barrier where the floor across it is less than a step lower or higher.
        if (outside && floor.steppable && floorsAt(outside).some(f=>f!==floor && nearBounds(outside,f.bounds,EPS) && inside(outside,f.points) && Math.abs(f.surface(outside)-height)<STEP-.06)) continue;
        if (!outside && floorsAt(middle).some(f=>f!==floor && inside(middle,f.points) && Math.abs(f.surface(middle)-height)<JOIN && inside(sides[0],f.points) && inside(sides[1],f.points))) continue;
        result.push({a:start,b:end,floor});
      }
    }
    return result;
  }
  const copyFloor=f=>{const copy={points:f.points.map(p=>({x:p.x,z:p.z})),bounds:bounds(f.points),ceilingHeight:f.ceilingHeight ?? Infinity,y:f.y ?? 0,slope:f.slope?{x:f.slope.x||0,z:f.slope.z||0,origin:{...(f.slope.origin||{x:0,z:0})}}:null,height:f.height,name:f.name,surfaceKind:f.surfaceKind,steppable:!!f.steppable};copy.surface=surfaceFunction(copy);return copy;};
  // A base shared by worlds made from the same floors (issue #272: the vehicle worlds, one per vehicle radius): the floors'
  // copies and their exposed boundary are made once, and the grids are kept by margin (pad) for the packed solids they were
  // made from. A world with gridPad uses a grid with that margin (at least its own radius + 0.8 m): every question tests each
  // solid in a cell by its exact distance, so a grid with a wider margin gives the same answers (only a few more solids to look at).
  function worldBase(floors=[]) {const copies=floors.map(copyFloor);return {floors:copies,boundary:exposedBoundary(copies),grids:new Map()};}
  function createWorld({floors=[],obstacles=[],radius=.16,clearance=.08,base=null,gridPad=0}={}) {
    const world={
      floors:base ? base.floors.slice() : floors.map(copyFloor),
      // (packed, issue #242; a packed list from packSolids or another world's obstacles is shared as it is)
      obstacles:packSolids(obstacles),
      radius,clearance
    };
    world.boundary=base ? base.boundary : exposedBoundary(world.floors);
    world.dynamic=[];
    // Grid (CELL m) so each query only tests nearby solids and boundary pieces; solids added later go in the Map extra.
    const pad=Math.max(world.radius+.8,gridPad);
    if (base) {let e=base.grids.get(pad);if (!e || e.obstacles!==world.obstacles) {e={obstacles:world.obstacles,grid:gridOf(world.obstacles,world.boundary,pad)};base.grids.set(pad,e);}world.grid=e.grid;}
    else world.grid=gridOf(world.obstacles,world.boundary,pad);
    world.extra=new Map();
    // Floors too (issue #113: a query looked at every one of the ~1000 floors): big ones (terrain) in a short list, the rest by cell.
    world.floorCells=new Map();world.bigFloors=[];
    world.floors.forEach((f,i)=>{f.order=i;const b=f.bounds,fp=world.radius+.05;if (b.maxX-b.minX>256 || b.maxZ-b.minZ>256) {world.bigFloors.push(f);return;}
      for(let i=Math.floor((b.minX-fp)/CELL);i<=Math.floor((b.maxX+fp)/CELL);i++)for(let j=Math.floor((b.minZ-fp)/CELL);j<=Math.floor((b.maxZ+fp)/CELL);j++){const key=ck(i,j);let c=world.floorCells.get(key);if(!c){c=[];world.floorCells.set(key,c);}c.push(f);}});
    return world;
  }
  // The floors that may hold or roof p, in their original order (so ties go the same way as before).
  function floorsNear(world,p) {
    if (!world.floorCells) return world.floors;
    const c=world.floorCells.get(keyAt(p)), big=world.bigFloors;
    if (!c) return big;if (!big.length) return c;
    const out=[];let i=0,j=0;while (i<big.length || j<c.length) {if (j>=c.length || (i<big.length && big[i].order<c[j].order)) out.push(big[i++]);else out.push(c[j++]);}
    return out;
  }
  function supportAt(world,p,y=0) {
    let best=null,gap=-Infinity;
    for (const f of floorsNear(world,p)) {
      if (!nearBounds(p,f.bounds,EPS) || !inside(p,f.points)) continue;
      // Highest walkable surface within a step: walking into a stair or ramp climbs onto it.
      const height=f.surface(p);
      if (Math.abs(height-y)<=STEP && height>gap) {best={floor:f,y:height};gap=height;}
    }
    if (best && best.y>=y-.06) return best;// on a floor (the usual case): no need to look at the solids' tops
    // The top of a solid you stand on (a bench, a crate, a car roof; issue #144): only from above (you jumped or climbed onto it),
    // never stepped up onto by walking, so walking into a low solid still stops you as before.
    // (solid: the solid object, or the number of a packed static solid)
    const S=world.obstacles,g=world.grid,k=cellAt(world,p);
    if (k>=0) for (let t=g.sOff[k],e=g.sOff[k+1];t<e;t++) {
      const i=g.sList[t],top=S.maxY[i];
      if (top>y+.05 || top<y-STEP || top<=gap || !standableP(S,i) || !nearBoxP(S,i,p,0) || !insideP(S,i,p) || hollowP(S,i,p,top)) continue;
      best={floor:null,solid:i,top:true,y:top};gap=top;
    }
    for (const o of objectsNear(world,p)) {
      if (o.maxY>y+.05 || o.maxY<y-STEP || o.maxY<=gap || !standable(o) || !nearBounds(p,o.bounds) || !inside(p,o.points) || hollow(o,p,o.maxY)) continue;
      best={floor:null,solid:o,top:true,y:o.maxY};gap=o.maxY;
    }
    return best;
  }
  // Jumping (issue #144). A solid's top is a place to stand when it has a real height, is at least ~0.2 m thick (not a fence or
  // a railing: 2 x area / perimeter) and is not marked noJump (water, shop counters): those also stay as tall as a wall in the air.
  const noJump = o => !!o.noJump || o.kind==='water';
  const topOf = o => noJump(o) ? Infinity : o.maxY;
  function polyWidth(points) {let a=0,per=0;for (let i=0;i<points.length;i++) {const p=points[i],q=points[(i+1)%points.length];a+=p.x*q.z-q.x*p.z;per+=Math.hypot(q.x-p.x,q.z-p.z);}return per ? Math.abs(a)/per : 0;}
  const standable = o => Number.isFinite(o.maxY) && !noJump(o) && (o._w ?? (o._w=polyWidth(o.points)))>=.2;
  // The highest place to stand at the point p at or below height y (a floor or a solid's top), or null.
  function groundBelow(world,p,y) {
    let best=null;
    for (const f of floorsNear(world,p)) {
      if (!nearBounds(p,f.bounds,EPS) || !inside(p,f.points)) continue;
      const h=f.surface(p);if (h<=y+EPS && (!best || h>best.y)) best={floor:f,y:h};
    }
    const S=world.obstacles,g=world.grid,k=cellAt(world,p);
    if (k>=0) for (let t=g.sOff[k],e=g.sOff[k+1];t<e;t++) {
      const i=g.sList[t],top=S.maxY[i];
      if (top>y+EPS || (best && top<=best.y) || !standableP(S,i) || !nearBoxP(S,i,p,0) || !insideP(S,i,p) || hollowP(S,i,p,top)) continue;
      best={floor:null,solid:i,top:true,y:top};
    }
    for (const o of objectsNear(world,p)) {
      if (o.maxY>y+EPS || (best && o.maxY<=best.y) || !standable(o) || !nearBounds(p,o.bounds) || !inside(p,o.points) || hollow(o,p,o.maxY)) continue;
      best={floor:null,solid:o,top:true,y:o.maxY};
    }
    return best;
  }
  // Room over the feet at height y: the lowest floor above (more than a step up) or the ceiling of a room whose floor is under
  // the feet (up to 3.2 m under them: a jump or a solid's top), Infinity in the open.
  function headroom(world,p,y) {
    let lowest=Infinity;
    for (const f of floorsNear(world,p)) {
      if (!nearBounds(p,f.bounds,EPS) || !inside(p,f.points)) continue;
      const h=f.surface(p);
      if (h>y+STEP) lowest=Math.min(lowest,h);else if (y-h<=3.2) lowest=Math.min(lowest,h+f.ceilingHeight);
    }
    return lowest-y;
  }
  // In the air with the feet at height y: no solid in the body's way (solids are passed over once the feet are above their top),
  // not inside the side of a floor more than a step above the feet, room for the head, and (maxDrop) something to come down on
  // no more than maxDrop m below. Floor edges are not walls in the air: you can jump over a railing and drop to the ground below,
  // but not off a high roof or balcony (nothing within maxDrop).
  function canPass(world,p,eyeHeight,y,maxDrop=MAX_DROP) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z) || !Number.isFinite(y)) return false;
    const r=world.radius,S=world.obstacles,g=world.grid,k=cellAt(world,p);
    if (k>=0) for (let t=g.sOff[k],e=g.sOff[k+1];t<e;t++) {const i=g.sList[t];if (topOfP(S,i)>y+.04 && S.minY[i]<y+eyeHeight+.10 && nearBoxP(S,i,p,r) && !hollowP(S,i,p,y) && distP(S,i,p)<r-EPS) return false;}
    for (const o of objectsNear(world,p)) if (topOf(o)>y+.04 && o.minY<y+eyeHeight+.10 && nearBounds(p,o.bounds,r) && !hollow(o,p,y) && distanceToPolygon(p,o.points)<r-EPS) return false;
    if (k>=0) for (let t=g.bOff[k],e=g.bOff[k+1];t<e;t++) {
      const piece=world.boundary[g.bList[t]];
      if (distanceToSegment(p,piece.a,piece.b)>=r-EPS) continue;
      const s=piece.floor.surface(closestOnSegment(p,piece.a,piece.b));if (y<s-STEP && y>s-STEP*1.7) return false;
    }
    if (headroom(world,p,y)<eyeHeight+Math.max(.10,world.clearance)) return false;
    if (maxDrop!==Infinity) {const g=groundBelow(world,p,y+STEP);if (!g || g.y<y-maxDrop) return false;}
    return true;
  }
  // Swept move in the air at a fixed feet height y (like move: substeps, contact by bisection, sliding along what stops you).
  function airMove(world,position,delta,eyeHeight,y,maxDrop=MAX_DROP) {
    let p={x:position.x,z:position.z};
    const distance=length(delta);
    if (!Number.isFinite(distance) || distance<EPS) return p;
    const ok=q=>canPass(world,q,eyeHeight,y,maxDrop);
    const count=Math.max(1,Math.ceil(distance/Math.min(.04,world.radius*.25))), step={x:delta.x/count,z:delta.z/count};
    for (let i=0;i<count;i++) {
      const next={x:p.x+step.x,z:p.z+step.z};
      if (ok(next)) {p=next;continue;}
      let low=0,high=1;
      for (let j=0;j<10;j++) {const mid=(low+high)/2;if (ok(lerp(p,next,mid))) low=mid;else high=mid;}
      const contact=lerp(p,next,low), rest={x:step.x*(1-low),z:step.z*(1-low)}, cands=[{x:rest.x,z:0},{x:0,z:rest.z}], reach=world.radius+length(rest)+.001;
      const along=(ax,az,bx,bz)=>{if (segDist(contact.x,contact.z,ax,az,bx,bz)>reach) return;const ex=bx-ax,ez=bz-az,sq=ex*ex+ez*ez;if (sq<EPS) return;const t=(rest.x*ex+rest.z*ez)/sq;cands.push({x:ex*t,z:ez*t});};
      const S=world.obstacles,g=world.grid,k=cellAt(world,contact);
      if (k>=0) for (let t=g.sOff[k],e=g.sOff[k+1];t<e;t++) {const i=g.sList[t];if (topOfP(S,i)>y+.04 && S.minY[i]<y+eyeHeight+.10 && nearBoxP(S,i,contact,reach)) edgesP(S,i,along);}
      for (const o of objectsNear(world,contact)) if (topOf(o)>y+.04 && o.minY<y+eyeHeight+.10 && nearBounds(contact,o.bounds,reach)) {const P=o.points,n=P.length;for (let q=0;q<n;q++) {const a=P[q],b=P[(q+1)%n];along(a.x,a.z,b.x,b.z);}}
      if (k>=0) for (let t=g.bOff[k],e=g.bOff[k+1];t<e;t++) {const piece=world.boundary[g.bList[t]];along(piece.a.x,piece.a.z,piece.b.x,piece.b.z);}
      let best=contact,score=0;
      for (const c of cands) {const q={x:contact.x+c.x,z:contact.z+c.z},progress=dot(c,rest);if (progress>score && ok(q)) {best=q;score=progress;}}
      p=best;
    }
    return p;
  }
  // Climbing what stops you in the air: going in direction dir (unit) from p, find the lowest feet height h from `from` up to
  // maxTop (ledges) / maxVault (thin things) at which you get over it, with room to rise where you are (else null: a low ceiling).
  //  - a place to stand just ahead at about that height (a ledge, a wall's top, a car roof): {x, z, y: where you stand, over: h}
  //  - else, for h <= maxVault, open ground beyond (a fence, a railing, a hedge): {x, z, y: null, over: h, vault: true}
  // Can you pass at height y everywhere on the straight line from a to b (looked at every half radius)?
  function freeWay(world,a,b,eyeHeight,y) {
    const n=Math.max(2,Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/Math.max(.02,world.radius*.5)));
    for (let i=1;i<n;i++) if (!canPass(world,lerp(a,b,i/n),eyeHeight,y,Infinity)) return false;
    return true;
  }
  // over: only a way OVER it is looked for (no place to stand on it), up to 1.3 m ahead: running at a hedge, a bin or a bike you
  // vault it in one go (issue #331; walking at it you climb onto it as before).
  const NEAR=[.12,.3,.5,.75], FAR=[.12,.3,.5,.75,1,1.3];
  function climbAt(world,p,dir,eyeHeight,from,maxTop,maxVault=maxTop,maxDrop=MAX_DROP,over=false) {
    const at=d=>({x:p.x+dir.x*(world.radius+d),z:p.z+dir.z*(world.radius+d)}), top=over ? Math.min(maxTop,maxVault) : maxTop;
    if (from>top+.051) return null;
    // Every 10 cm up, and the highest height allowed itself as the last look: what one look finds must not hang on where the
    // 10 cm steps happen to fall (issue #331: a car roof 1.6 m up was climbed from one take-off spot and not from the next).
    for (let h=from,last=false;!last;h+=.1) {
      if (h>=top+.05) {h=top+.05;last=true;}
      if (!canPass(world,p,eyeHeight,h,Infinity)) return null;// a low ceiling over you: no higher try can work
      for (const d of over ? FAR : NEAR) {
        const q=at(d);
        // The whole way over must be free at this height, not only its end and its middle: a closed door or a pane of glass
        // is thinner than the gap between two looks, and you were pulled through it.
        if (!canPass(world,q,eyeHeight,h,maxDrop) || !freeWay(world,p,q,eyeHeight,h)) continue;
        const g=groundBelow(world,q,h+STEP);if (!g) continue;
        if (g.y>=h-.3) {if (!over && canStand(world,q,eyeHeight,g.y)) return {x:q.x,z:q.z,y:g.y,over:Math.max(h,g.y)};continue;}
        if (h<=maxVault+.051 && canPass(world,q,eyeHeight,g.y+.05,Infinity)) return {x:q.x,z:q.z,y:null,over:h,vault:true};
      }
    }
    return null;
  }
  function ceilingAt(world,p,y=0) {
    let lowest=Infinity;
    for (const f of floorsNear(world,p)) {
      if (!nearBounds(p,f.bounds,world.radius+EPS) || distanceToPolygon(p,f.points)>world.radius+EPS) continue;
      const height=f.surface(closestInside(p,f));
      if (Math.abs(height-y)>STEP*1.7) continue;
      lowest=Math.min(lowest,height+f.ceilingHeight-y);
    }
    return lowest;
  }
  // The lowest thing overhead at the point p above height y: the next floor up (a storey, a bridge deck) or the ceiling of
  // the room whose floor is under y; Infinity in the open. Used by the vehicles' third-person camera (issue #129).
  function roofAt(world,p,y=0) {
    let lowest=Infinity;
    for (const f of floorsNear(world,p)) {
      if (!nearBounds(p,f.bounds,EPS) || !inside(p,f.points)) continue;
      const height=f.surface(p);
      if (height>y+EPS) lowest=Math.min(lowest,height);
      else if (height+f.ceilingHeight>y+EPS) lowest=Math.min(lowest,height+f.ceilingHeight);
    }
    return lowest;
  }
  // The highest floor at or below height y at the point p (-Infinity where there is none).
  function floorAt(world,p,y=0) {
    let highest=-Infinity;
    for (const f of floorsNear(world,p)) {
      if (!nearBounds(p,f.bounds,EPS) || !inside(p,f.points)) continue;
      const height=f.surface(p);if (height<=y+EPS && height>highest) highest=height;
    }
    return highest;
  }
  function closestInside(p,f) {
    if (inside(p,f.points)) return p;
    let best=p,distance=Infinity;
    for (const [a,b] of edges(f.points)) {const q=closestOnSegment(p,a,b),d=length(subtract(p,q));if (d<distance) {distance=d;best=q;}}
    return best;
  }
  const overhead = (o,y,eye) => o.maxY>y+.04 && o.minY<y+eye+.10;
  // Is p (feet at y) in a room hollowed out of this obstacle?
  const hollow = (o,p,y) => !!o.voids && o.voids.some(v=>y>v.minY && y<v.maxY && nearBounds(p,v.bounds) && inside(p,v.points));
  function clampEyeHeight(world,p,requested,minimum=.30,y=0) {
    let maximum=ceilingAt(world,p,y)-Math.max(.10,world.clearance);
    const r=world.radius,S=world.obstacles,g=world.grid,k=cellAt(world,p);
    if (k>=0) for (let t=g.sOff[k],e=g.sOff[k+1];t<e;t++) {const i=g.sList[t];if (S.minY[i]>y+.04 && nearBoxP(S,i,p,r) && distP(S,i,p)<r-EPS) maximum=Math.min(maximum,S.minY[i]-y-.10);}
    for (const obstacle of objectsNear(world,p)) {
      if (obstacle.minY>y+.04 && nearBounds(p,obstacle.bounds,r) && distanceToPolygon(p,obstacle.points)<r-EPS) maximum=Math.min(maximum,obstacle.minY-y-.10);
    }
    return maximum<minimum ? null : Math.min(maximum,Math.max(minimum,requested));
  }
  const barrierActive = (piece,p,y) => Math.abs(piece.floor.surface(closestOnSegment(p,piece.a,piece.b))-y)<STEP*1.7;
  function canStand(world,p,eyeHeight,y=0,staticOnly=false) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z) || !Number.isFinite(eyeHeight) || eyeHeight<=0) return false;
    const support=supportAt(world,p,y);
    if (!support) return false;
    const feet=support.y;
    if (eyeHeight>ceilingAt(world,p,feet)-Math.max(.10,world.clearance)+EPS) return false;
    if (support.top && eyeHeight>headroom(world,p,feet)-Math.max(.10,world.clearance)+EPS) return false;// on a table: the room's ceiling
    const r=world.radius,S=world.obstacles,g=world.grid,k=cellAt(world,p);
    if (k>=0) {
      for (let t=g.bOff[k],e=g.bOff[k+1];t<e;t++) {const piece=world.boundary[g.bList[t]];if (distanceToSegment(p,piece.a,piece.b)<r-EPS && barrierActive(piece,p,feet)) return false;}
      const lo=feet+.04,hi=feet+eyeHeight+.10;// (overhead)
      for (let t=g.sOff[k],e=g.sOff[k+1];t<e;t++) {const i=g.sList[t];if (S.maxY[i]>lo && S.minY[i]<hi && nearBoxP(S,i,p,r) && !hollowP(S,i,p,feet) && distP(S,i,p)<r-EPS) return false;}
    }
    return !objectsNear(world,p,staticOnly).some(o=>overhead(o,feet,eyeHeight) && nearBounds(p,o.bounds,r) && !hollow(o,p,feet) && distanceToPolygon(p,o.points)<r-EPS);
  }
  // Flying objects: does any solid (building, tree, wall, vehicle) come within the world's radius of p between heights y0 and y1?
  // owner (optional): skip the solids marked with this owner (a vehicle's own parked footprint, issue #97).
  function hitsSolid(world,p,y0,y1,owner,staticOnly=false) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) return true;
    const r=world.radius,S=world.obstacles,g=world.grid,k=cellAt(world,p);
    // (the packed static solids have no owner)
    if (k>=0) for (let t=g.sOff[k],e=g.sOff[k+1];t<e;t++) {const i=g.sList[t];if (S.maxY[i]>y0 && S.minY[i]<y1 && nearBoxP(S,i,p,r) && !hollowP(S,i,p,y0) && (insideP(S,i,p) || distP(S,i,p)<r-EPS)) return true;}
    return objectsNear(world,p,staticOnly).some(o=>o.maxY>y0 && o.minY<y1 && (!owner || o.owner!==owner) && nearBounds(p,o.bounds,r) && !hollow(o,p,y0) && (inside(p,o.points) || distanceToPolygon(p,o.points)<r-EPS));
  }
  // How deep the circle of the world's radius round p is in the solids that move (vehicles, trams: the dynamic, parked and
  // moving lists, never the static ones) between heights y0 and y1, in metres (0 = not touching). The push-out direction,
  // weighted by depth, is added to n ({x, z}). Solids with o.owner === owner are skipped. Issue #145: a car that is already
  // in another car may always drive in a direction that does not make this deeper, and is pushed out along n.
  function depthIn(list,p,y0,y1,n,owner,r) {
    let total=0;
    for (const o of list) {
      if (!(o.maxY>y0 && o.minY<y1) || (owner && o.owner===owner) || !nearBounds(p,o.bounds,r)) continue;
      const pts=o.points;let best=Infinity,qx=0,qz=0,isIn=false;
      for (let i=0,j=pts.length-1;i<pts.length;j=i++) {
        const a=pts[j],b=pts[i],dx=b.x-a.x,dz=b.z-a.z,L=dx*dx+dz*dz,t=L ? Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/L)) : 0;
        const cx=a.x+dx*t,cz=a.z+dz*t,d=Math.hypot(p.x-cx,p.z-cz);if (d<best) {best=d;qx=cx;qz=cz;}
        if ((a.z>p.z)!==(b.z>p.z) && p.x<(b.x-a.x)*(p.z-a.z)/(b.z-a.z)+a.x) isIn=!isIn;
      }
      const depth=r-(isIn ? -best : best);if (depth<=EPS) continue;
      // Out of the solid: away from its nearest edge (from its middle when p sits on the edge).
      let ux=isIn ? qx-p.x : p.x-qx,uz=isIn ? qz-p.z : p.z-qz,len=Math.hypot(ux,uz);
      if (len<1e-6) {ux=p.x-(o.bounds.minX+o.bounds.maxX)/2;uz=p.z-(o.bounds.minZ+o.bounds.maxZ)/2;len=Math.hypot(ux,uz) || 1;}
      n.x+=ux/len*depth;n.z+=uz/len*depth;total+=depth;
    }
    return total;
  }
  function overlapDepth(world,p,y0,y1,n,owner) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) return 0;
    const key=keyAt(p), r=world.radius;
    const dyn=!world.dynamic || !world.dynamic.length ? NONE : world.dynamicCells ? world.dynamicCells.get(key) || NONE : world.dynamicPrepared || (world.dynamicPrepared=prepared(world.dynamic));
    const park=world.parkedCells ? world.parkedCells.get(key) || NONE : NONE, mov=world.moving || NONE;
    return depthIn(dyn,p,y0,y1,n,owner,r)+depthIn(park,p,y0,y1,n,owner,r)+depthIn(mov,p,y0,y1,n,owner,r);
  }
  function move(world,position,delta,eyeHeight,y=0) {
    const start=supportAt(world,position,y);
    if (!start || !canStand(world,position,eyeHeight,y)) return {x:position.x,z:position.z,y};
    let p={x:position.x,z:position.z},feet=start.y;
    const distance=length(delta);
    if (!Number.isFinite(distance)) return {...p,y:feet};
    // Small enough for thin obstacles: circle dilation makes each solid at least
    // 2*radius wide, so an entire collision cannot be skipped in one substep.
    const count=Math.max(1,Math.ceil(distance/Math.min(.04,world.radius*.25)));
    const step={x:delta.x/count,z:delta.z/count};
    // The edges that can stop you at p (the boundary pieces, then the solids' edges, in this order), each given to fn(ax, az, bx, bz).
    const activeEdges=fn=>{
      const S=world.obstacles,g=world.grid,k=cellAt(world,p);
      if (k>=0) for (let t=g.bOff[k],e=g.bOff[k+1];t<e;t++) {const piece=world.boundary[g.bList[t]];if (barrierActive(piece,p,feet)) fn(piece.a.x,piece.a.z,piece.b.x,piece.b.z);}
      if (k>=0) for (let t=g.sOff[k],e=g.sOff[k+1];t<e;t++) {const i=g.sList[t];if (S.maxY[i]>feet+.04 && S.minY[i]<feet+eyeHeight+.10 && !hollowP(S,i,p,feet)) edgesP(S,i,fn);}
      for (const o of objectsNear(world,p)) if (overhead(o,feet,eyeHeight) && !hollow(o,p,feet)) {const P=o.points,n=P.length;for (let q=0;q<n;q++) {const a=P[q],b=P[(q+1)%n];fn(a.x,a.z,b.x,b.z);}}
    };
    const advance=q=>{p=q;feet=supportAt(world,q,feet).y;};
    for (let i=0;i<count;i++) {
      const next={x:p.x+step.x,z:p.z+step.z};
      if (canStand(world,next,eyeHeight,feet)) {advance(next);continue;}
      // Approach contact without leaving the footprint embedded in the wall.
      let low=0,high=1;
      for (let j=0;j<12;j++) {
        const mid=(low+high)/2;
        if (canStand(world,lerp(p,next,mid),eyeHeight,feet)) low=mid; else high=mid;
      }
      const contact=lerp(p,next,low);
      const rest={x:step.x*(1-low),z:step.z*(1-low)};
      const candidates=[{x:rest.x,z:0},{x:0,z:rest.z}];
      const reach=world.radius+length(rest)+.001;
      activeEdges((ax,az,bx,bz)=>{
        if (segDist(contact.x,contact.z,ax,az,bx,bz)>reach) return;
        const ex=bx-ax,ez=bz-az,squared=ex*ex+ez*ez;
        if (squared<EPS) return;
        const t=(rest.x*ex+rest.z*ez)/squared;
        candidates.push({x:ex*t,z:ez*t});
      });
      let best=contact,score=0;
      for (const candidate of candidates) {
        const q={x:contact.x+candidate.x,z:contact.z+candidate.z};
        const progress=dot(candidate,rest);
        if (progress>score && canStand(world,q,eyeHeight,feet)) {best=q;score=progress;}
      }
      advance(best);
    }
    return {...p,y:feet};
  }
  // yAt(p): the ground's height at each place tried (issue #309: with one height for all, on a slope every free place more than a
  // step higher or lower was passed over, and you were left inside the solid you were put in, unable to move).
  function findSafeSpawn(world,requested,eyeHeight,{maxDistance=20,step=.08,y=0,yAt=null}={}) {
    const yOf=p=>yAt?yAt(p):y;
    const ok=p=>canStand(world,p,eyeHeight,yOf(p));
    const result=p=>({x:p.x,z:p.z,y:supportAt(world,p,yOf(p)).y});
    if (!world.floors.some(f=>eyeHeight<=f.ceilingHeight-Math.max(.10,world.clearance)+EPS)) return null;
    if (ok(requested)) return result(requested);
    // Expanding radial search returns a nearby safe point; angular spacing is
    // bounded by step so even a narrow doorway remains discoverable.
    for (let radius=step;radius<=maxDistance;radius+=step) {
      const count=Math.max(12,Math.ceil(2*Math.PI*radius/step));
      for (let i=0;i<count;i++) {
        const angle=2*Math.PI*i/count;
        const p={x:requested.x+radius*Math.cos(angle),z:requested.z+radius*Math.sin(angle)};
        if (ok(p)) return result(p);
      }
    }
    return null;
  }
  // Put down on the ground near p (yAt: the ground's height): the nearest free place within maxDistance; if there is none (deep
  // inside a big building), a coarser search out to `wide` m, so you are never left inside a solid (issue #309).
  function spawnOnGround(world,p,eyeHeight,yAt,maxDistance=6,wide=30) {
    return findSafeSpawn(world,p,eyeHeight,{y:yAt(p),yAt,maxDistance}) || findSafeSpawn(world,p,eyeHeight,{y:yAt(p),yAt,maxDistance:wide,step:.3});
  }
  // ---------- The jump (issue #144) ----------
  // A tap lifts the feet TAP m; holding the button for the first HOLD s lowers gravity to HOLD_G, so a full press peaks at APEX m.
  // In the air you keep your speed and steer with AIR m/s²; running into a ledge you cannot clear but can reach (its top no more
  // than REACH m over the feet at take-off) pulls you up onto it in MANTLE s.
  const JUMP = {APEX:1.0,TAP:.5,HOLD:.2,REACH:1.6,VAULT:1.25,AIR:5,MANTLE:.5,CLEAR:.08,RUN:4,BUFFER:.12,COYOTE:.1};
  JUMP.TAP_V=Math.sqrt(2*G*JUMP.TAP);
  // Height gained from v0 when gravity is g1 for the first T s, then G (g1 < G).
  const riseOf=(v0,T,g1)=>{const v=v0-g1*T;return v<=0 ? v0*v0/(2*g1) : v0*T-.5*g1*T*T+v*v/(2*G);};
  {let lo=0,hi=G;for (let i=0;i<60;i++) {const m=(lo+hi)/2;if (riseOf(JUMP.TAP_V,JUMP.HOLD,m)>JUMP.APEX) lo=m;else hi=m;}JUMP.HOLD_G=(lo+hi)/2;}
  // Start a jump from the feet at s.y; scale multiplies the heights (the stash's 3x jump boost).
  function startJump(s,scale=1) {const k=Math.sqrt(scale);s.vy=JUMP.TAP_V*k;s.hold=JUMP.HOLD*k;s.t=0;s.takeoff=s.y;s.mantle=null;return s;}
  // How much higher the feet still go on this arc (held: the button is still down).
  function riseLeft(s,held) {if (s.vy<=0) return 0;const T=held ? Math.max(0,(s.hold||0)-(s.t||0)) : 0;return T>0 ? riseOf(s.vy,T,JUMP.HOLD_G) : s.vy*s.vy/(2*G);}
  const ease=k=>k<.5 ? 2*k*k : 1-Math.pow(-2*k+2,2)/2;
  // One step in the air. s = {x, z, y (feet), vx, vz, vy, t, hold, takeoff, mantle}; o = {eye, held, wish {x, z} m/s, maxDrop}.
  // Returns {landed, impact (m/s down), mantle (started), mantled, bump (head), stuck (landed where you cannot stand)}.
  // What is in the way of a jump (issue #331: "I very often can't jump over things I actually jump higher than"):
  //  1. a thing the feet will rise over on this arc (with CLEAR m to spare) does not take your speed: you wait at its side for
  //     the moment your feet are above it and go on at the speed you had. (Before, touching its side while still rising took all
  //     your speed, and the 5 m/s² of steering did not bring you over it before you came down again.)
  //  2. a thing the arc does not clear is climbed (a ledge in reach) or vaulted (a low fence) when the stick pushes INTO it, also
  //     at an angle: the way over is tried the way you push, then straight across. (Before, only when you met it nearly head-on:
  //     from about 37° you slid along its side and nothing happened.)
  //  3. else you slide along it and keep only the speed along it.
  function stepAir(world,s,dt,o={}) {
    const eye=o.eye ?? 1.65, maxDrop=o.maxDrop ?? MAX_DROP, wish=o.wish || {x:0,z:0};
    if (s.mantle) {
      // Pulling up (or vaulting): up to the top first, then over the edge; a vault then drops on the far side.
      const m=s.mantle;m.t+=dt;const k=Math.min(1,m.t/m.T), up=ease(Math.min(1,k/.6)), fw=ease(Math.max(0,(k-.4)/.6));
      s.y=k<.6 ? m.y0+(m.top-m.y0)*up : m.top+(m.y1-m.top)*ease((k-.6)/.4);s.x=m.x0+(m.x1-m.x0)*fw;s.z=m.z0+(m.z1-m.z0)*fw;
      if (k<1) return {};
      s.mantle=null;s.y=m.y1;s.vy=0;
      // (a vault keeps some of the pace you came with: 2 to 4 m/s)
      if (m.vault) {const v=Math.max(2,Math.min(4,m.v || 0));s.vx=m.dir.x*v;s.vz=m.dir.z*v;s.t=9;return {vaulted:true};}
      s.vx=s.vz=0;return {landed:true,impact:0,mantled:true};
    }
    if (!o.held) s.hold=0;// let go: the extra lift is over for this jump
    // Up and down, exact for this step (the same height at 20 and at 144 frames a second): the low gravity of a held button for
    // what is left of the first `hold` s of the rise, then G. (rise: how much higher the feet still go, from where they are now)
    const rise=riseLeft(s,o.held), t0=s.t||0;let vy=s.vy, dy=0, left=dt;
    if (vy>0 && t0<(s.hold||0)) {const a=Math.min(left,s.hold-t0);dy+=vy*a-.5*JUMP.HOLD_G*a*a;vy-=JUMP.HOLD_G*a;left-=a;}
    if (left>0) {dy+=vy*left-.5*G*left*left;vy-=G*left;}
    s.t=t0+dt;s.vy=vy;
    // Steer a little; with the stick let go you keep your speed.
    const wl=Math.hypot(wish.x,wish.z);
    if (wl>.05) {const dx=wish.x-s.vx,dz=wish.z-s.vz,dl=Math.hypot(dx,dz),a=Math.min(dl,JUMP.AIR*dt);if (dl>1e-9) {s.vx+=dx/dl*a;s.vz+=dz/dl*a;}}
    const out={};
    // Across: pass over what is lower than the feet.
    const want=Math.hypot(s.vx,s.vz)*dt;
    if (want>1e-9) {
      const d={x:s.vx*dt,z:s.vz*dt}, r=airMove(world,s,d,eye,s.y,maxDrop), lx=s.x+d.x-r.x, lz=s.z+d.z-r.z, lost=Math.hypot(lx,lz);
      let keep=false;
      if (lost>want*.05) {
        // 1. Is the way free at the height the feet reach on this arc (less CLEAR)?
        if (rise>JUMP.CLEAR) {const a=airMove(world,s,d,eye,s.y+rise-JUMP.CLEAR,maxDrop);keep=Math.hypot(s.x+d.x-a.x,s.z+d.z-a.z)<=want*.05;}
        // 2. Pushing into it (n: the way into it; not when you only brush along it): climb or vault.
        if (!keep && wl>.05) {
          const n={x:lx/lost,z:lz/lost}, dir={x:wish.x/wl,z:wish.z/wl}, into=dir.x*n.x+dir.z*n.z, base=s.takeoff ?? s.y, nc=s.noClimb;
          if (into>.25) {
            // Looked for from where you are, then from where the step ended (r: at the thing's side, a hair back from it).
            // Nothing to climb there is remembered while you stay on that spot and push the same way: the search is not cheap.
            const same=nc && Math.hypot(r.x-nc.x,r.z-nc.z)<.15 && dir.x*nc.dx+dir.z*nc.dz>.9;
            let L=null, way=dir, p0=s;
            if (!same) {
              const top=Math.min(base+JUMP.REACH,s.y+JUMP.REACH), ways=into<.985 ? [dir,n] : [dir];
              // Running, a thing no higher than a vault and not deep is vaulted in one go; else (and walking) a place to stand on it comes first.
              const spots=[{x:s.x,z:s.z},{x:r.x-n.x*.01,z:r.z-n.z*.01}];
              for (const over of wl>JUMP.RUN ? [true,false] : [false]) for (const w of ways) for (const p of spots) if (!L) {L=climbAt(world,p,w,eye,s.y+.1,top,base+JUMP.VAULT,maxDrop,over);way=w;p0=p;}
              if (!L) s.noClimb={x:r.x,z:r.z,dx:dir.x,dz:dir.z};
            }
            if (L) {
              s.mantle={t:0,x0:p0.x,z0:p0.z,y0:s.y,x1:L.x,z1:L.z,top:L.over,y1:L.vault ? L.over : L.y,vault:!!L.vault,dir:way,v:Math.hypot(s.vx,s.vz),T:L.vault ? JUMP.MANTLE*.7 : JUMP.MANTLE};
              s.x=p0.x;s.z=p0.z;s.vx=s.vz=s.vy=0;out.mantle=true;out.vault=!!L.vault;return out;
            }
          }
        }
      }
      // 3. Sliding along a wall keeps only the speed along it (1: your speed stays, you are only held back for now).
      if (!keep) {s.vx=(r.x-s.x)/dt;s.vz=(r.z-s.z)/dt;}
      s.x=r.x;s.z=r.z;
    }
    // Up and down.
    const y0=s.y, y1=s.y+dy;
    {const g0=groundBelow(world,s,y0+STEP);if (g0 && g0.y>y0) s.y=g0.y;}// the ground rose under you (a slope, a step): onto it
    if (dy>0) {
      if (canPass(world,s,eye,Math.max(s.y,y1),Infinity)) s.y=Math.max(s.y,y1);else {s.vy=0;out.bump=true;}
      return out;
    }
    const g1=groundBelow(world,s,s.y+.001);
    if (g1 && g1.y>=y1) {
      // Landed: on a floor or on a solid's top.
      out.landed=true;out.impact=-s.vy;s.y=g1.y;s.vy=0;
      if (!canStand(world,s,eye,g1.y)) {const sp=findSafeSpawn(world,s,eye,{maxDistance:.6,step:.05,y:g1.y});if (sp) {s.x=sp.x;s.z=sp.z;s.y=sp.y;} else out.stuck=true;}
      return out;
    }
    if (!canPass(world,s,eye,y1,Infinity)) {
      // Coming down onto a thin top (a fence, a railing, an edge): slide off it, the way you are going if you can.
      const hv=Math.hypot(s.vx,s.vz), fx=hv>.1 ? s.vx/hv : 0, fz=hv>.1 ? s.vz/hv : 0;let best=null,score=-Infinity;
      for (const d of [.06,.12,.2,.3,.42]) {for (let i=0;i<8;i++) {const a=i*Math.PI/4, q={x:s.x+Math.cos(a)*d,z:s.z+Math.sin(a)*d}, sc=Math.cos(a)*fx+Math.sin(a)*fz-d*2;if (sc>score && canPass(world,q,eye,y1,maxDrop)) {best=q;score=sc;}}if (best) break;}
      if (best) {s.x=best.x;s.z=best.z;}
    }
    s.y=y1;
    return out;
  }
  // The jump button's small helps (issue #331). b: the timers (start with {}); pressed: the button went down in this frame;
  // where: 'ground' (you stand), 'fell' (in the air since you walked off an edge, not after a jump) or 'air'. True: jump now.
  //  - a press up to JUMP.BUFFER s before you land still jumps, the moment you land;
  //  - a press up to JUMP.COYOTE s after you walked off an edge still jumps.
  function jumpNow(b,dt,pressed,where) {
    b.press=pressed ? 0 : (b.press ?? Infinity)+dt;
    b.off=where==='ground' ? 0 : where==='fell' ? (b.off ?? 0)+dt : Infinity;
    if (b.press<=JUMP.BUFFER && b.off<=JUMP.COYOTE) {b.press=Infinity;return true;}
    return false;
  }
  // Walking with falling: like move, but standing on a solid's top you can walk off its edge and drop (fall: true).
  function walk(world,position,delta,eyeHeight,y=0,maxDrop=MAX_DROP) {
    const r=move(world,position,delta,eyeHeight,y), want=length(delta);
    if (want<1e-6) return {...r,fall:false};
    const s=supportAt(world,position,y);
    const got=Math.hypot(r.x-position.x,r.z-position.z);
    if (!s || !s.top || got>=want*.7) return {...r,fall:false};
    const a=airMove(world,position,delta,eyeHeight,y,maxDrop);
    if (Math.hypot(a.x-position.x,a.z-position.z)<=got+1e-4) return {...r,fall:false};
    const s2=supportAt(world,a,y);
    if (s2) return canStand(world,a,eyeHeight,s2.y) ? {x:a.x,z:a.z,y:s2.y,fall:false} : {...r,fall:false};
    return {x:a.x,z:a.z,y,fall:true};
  }
  return {createWorld,worldBase,packSolids,supportAt,canStand,hitsSolid,overlapDepth,move,findSafeSpawn,spawnOnGround,ceilingAt,roofAt,floorAt,clampEyeHeight,setDynamic,setMoving,parkedLayer,setParked,addStatic,removeStatic,addFloors,removeFloors,STEP,
    groundBelow,headroom,canPass,airMove,climbAt,startJump,stepAir,riseLeft,jumpNow,walk,JUMP,G,MAX_DROP};
});
