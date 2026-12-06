// Jumping (issue #144): a real jump with gravity, landing on tops, clearing fences, climbing ledges.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../walk-collision.js');
const rect = (x,z,w,d) => [{x,z},{x:x+w,z},{x:x+w,z:z+d},{x,z:z+d}];
const ground = (ceilingHeight=Infinity,y=0) => ({points:rect(-20,-20,40,40),ceilingHeight,y});
const box = (x,z,w,d,maxY,extra={}) => ({points:rect(x,z,w,d),minY:-1,maxY,...extra});
const EYE = 1.65, DT = 1/60;
// Jump from (x, z) at speed (vx, 0) holding the button for `hold` s with the stick pushed along +x; until landed (max 3 s).
function jump(world,{x=0,z=0,y=0,vx=6,hold=.3,wish=vx}={}) {
  const s=C.startJump({x,z,y,vx,vz:0}), log={top:y,mantle:false,vault:false};
  for (let t=0;t<3;t+=DT) {
    const e=C.stepAir(world,s,DT,{eye:EYE,held:t<hold,wish:{x:wish,z:0}});
    log.top=Math.max(log.top,s.y);if (e.mantle) log.mantle=true;if (e.vault) log.vault=true;
    if (e.landed) return {...log,s,e,t};
  }
  return {...log,s,e:null};
}

test('a full press peaks at about 1 m, a tap at about 0.5 m, the boost at 3x',()=>{
  const w=C.createWorld({floors:[ground()]});
  const full=jump(w,{vx:0,hold:1}), tap=jump(w,{vx:0,hold:0}), boost=C.startJump({x:0,z:0,y:0,vx:0,vz:0},3);
  assert.ok(Math.abs(full.top-1)<.05,`full ${full.top}`);
  assert.ok(Math.abs(tap.top-.5)<.05,`tap ${tap.top}`);
  let top=0;for (let t=0;t<3;t+=DT) {const e=C.stepAir(w,boost,DT,{held:true});top=Math.max(top,boost.y);if (e.landed) break;}
  assert.ok(Math.abs(top-3)<.12,`boost ${top}`);
  assert.ok(full.e.impact>4,'lands with speed');
});

test('you keep your speed in the air and land on a 0.5 m ledge',()=>{
  const w=C.createWorld({floors:[ground()],obstacles:[box(1.2,-2,3,4,.5)]});
  const r=jump(w,{vx:3});
  assert.equal(r.s.y,.5);assert.ok(r.s.x>1.2 && r.s.x<4.2,`x ${r.s.x}`);
  // On the top you walk, and walking off its edge drops you back down.
  assert.ok(C.canStand(w,r.s,EYE,.5));
  const off=C.walk(w,{x:4,z:0},{x:.5,z:0},EYE,.5);
  assert.equal(off.fall,true);assert.ok(off.x>4.1);
  // Walking (not jumping) into the same low solid still stops you, as before.
  assert.ok(C.move(w,{x:0,z:0},{x:2,z:0},EYE,0).x<1.1);
});

test('a running jump clears a 1.1 m fence and lands beyond it',()=>{
  const w=C.createWorld({floors:[ground()],obstacles:[box(1.5,-5,.06,10,1.1)]});
  const r=jump(w,{vx:6});
  assert.ok(r.s.x>1.8,`landed at ${r.s.x}`);assert.equal(r.s.y,0);
  assert.ok(C.canStand(w,r.s,EYE,0));
});

test('a 2 m wall stops the jump and you come down on your side',()=>{
  const w=C.createWorld({floors:[ground()],obstacles:[box(1.5,-5,.2,10,2)]});
  const r=jump(w,{vx:6});
  assert.ok(r.s.x<1.5,`x ${r.s.x}`);assert.equal(r.s.y,0);assert.equal(r.mantle,false);
});

test('jumping at a 1.5 m ledge pulls you up onto it, not under a low ceiling',()=>{
  const ledge=box(1.5,-5,3,10,1.5);
  const r=jump(C.createWorld({floors:[ground()],obstacles:[ledge]}),{vx:2.5});
  assert.equal(r.mantle,true);assert.equal(r.s.y,1.5);assert.ok(r.s.x>1.5);
  // A room 2.6 m high: no room to rise to 1.5 m with your head.
  const low=jump(C.createWorld({floors:[ground(2.6)],obstacles:[ledge]}),{vx:2.5});
  assert.equal(low.mantle,false);assert.equal(low.s.y,0);assert.ok(low.s.x<1.5);
  // Too high to reach (1.9 m): no climb.
  const high=jump(C.createWorld({floors:[ground()],obstacles:[box(1.5,-5,3,10,1.9)]}),{vx:2.5});
  assert.equal(high.mantle,false);assert.equal(high.s.y,0);
});

test('a 1.2 m railing is vaulted from a standing jump; noJump solids stay walls',()=>{
  const w=C.createWorld({floors:[ground()],obstacles:[box(.5,-5,.06,10,1.2)]});
  const r=jump(w,{x:0,vx:0,wish:2.5});
  assert.equal(r.vault,true);assert.ok(r.s.x>.6,`x ${r.s.x}`);assert.equal(r.s.y,0);
  const counter=C.createWorld({floors:[ground()],obstacles:[box(.5,-5,.6,10,.9,{noJump:true})]});
  const c=jump(counter,{vx:4});
  assert.ok(c.s.x<.5);assert.equal(c.mantle,false);
});

test('over a railing you drop to the ground below, but not off a high balcony',()=>{
  // A deck 2 m up with a 1 m railing at its edge; the ground beyond.
  const deck={points:rect(-5,-5,6,10),y:2}, rail=box(.9,-5,.06,10,3);
  const w=C.createWorld({floors:[ground(),deck],obstacles:[rail]});
  const r=jump(w,{x:0,y:2,vx:4});
  assert.equal(r.s.y,0);assert.ok(r.s.x>1,`x ${r.s.x}`);
  // 10 m up: the deck's edge stays closed in the air (nothing to land on within 6 m).
  const high=C.createWorld({floors:[ground(),{points:rect(-5,-5,6,10),y:10}]});
  const h=jump(high,{x:0,y:10,vx:4});
  assert.equal(h.s.y,10);assert.ok(h.s.x<1);
});

test('a jump never takes you through a thin, tall solid (a closed door, a thin wall, a glass pane)',()=>{
  // A door leaf 4 cm thick and 2 m tall across the way, flat floor on both sides. Run and jump at it in every way.
  for (const thick of [.02,.04,.06,.1]) for (const hold of [0,.1,.3,1]) for (const vx of [2,4,6,9]) for (const x0 of [2.75,2.5,1.5,0]) {
    const w=C.createWorld({floors:[ground()],obstacles:[{points:rect(3,-3,thick,6),minY:0,maxY:2}]});
    const r=jump(w,{x:x0,vx,hold});
    assert.ok(r.s.x<3,`thick ${thick} hold ${hold} speed ${vx} from ${x0}: ended at x ${r.s.x.toFixed(2)}${r.mantle ? ' (pulled over)' : ''}`);
    // Keep jumping against it, as a player does.
    let x=r.s.x;for (let k=0;k<4;k++) {const q=jump(w,{x,vx:1,wish:6,hold:k%2 ? 1 : .15});x=q.s.x;assert.ok(x<3,`thick ${thick}: jump ${k+2} against the door ended at x ${x.toFixed(2)}`);}
  }
  // A low fence is still vaulted, a ledge still climbed (the path over them is free).
  const fence=C.createWorld({floors:[ground()],obstacles:[{points:rect(3,-3,.06,6),minY:0,maxY:1.1}]});
  let over=false;for (const x0 of [2.6,2.2,1.5]) {let x=x0;for (let k=0;k<3 && !over;k++) {const q=jump(fence,{x,vx:3,wish:6,hold:1});x=q.s.x;over=x>3.1;}}
  assert.ok(over,'a 1.1 m fence can be got over');
});

// ---------- Issue #331: "I very often can't jump over things I actually jump higher than" ----------
// A jump in any direction: the stick is pushed `turn` radians off the +x axis (0 = straight at a thing that lies across x),
// at `speed` m/s; with from: the body's side is that far from x = face along the way when the button goes down.
function jumpAt(world,{face=3,from=1,turn=0,speed=6,hold=.3,z=0,y=0,dt=DT,still=false}={}) {
  const c=Math.cos(turn), sn=Math.sin(turn), d=(from+world.radius)/c, wish={x:c*speed,z:sn*speed};
  const s=C.startJump({x:face-c*d,z:z-sn*d,y,vx:still ? 0 : wish.x,vz:still ? 0 : wish.z}), log={top:y,mantle:false,vault:false,slow:Infinity};
  for (let t=0;t<4;t+=dt) {
    const e=C.stepAir(world,s,dt,{eye:EYE,held:t<hold,wish});
    log.top=Math.max(log.top,s.y);if (e.mantle) log.mantle=true;if (e.vault) log.vault=true;if (!s.mantle) log.slow=Math.min(log.slow,Math.hypot(s.vx,s.vz));
    if (e.landed) return {...log,s,e,t};
  }
  return {...log,s,e:null};
}
const across=(x,thick,top,extra={}) => ({points:rect(x,-15,thick,30),minY:-1,maxY:top,...extra});
const TURNS=[0,.35,.7,1.05];// 0°, 20°, 40°, 60° off straight

test('#331: the height of a jump does not depend on the frame rate',()=>{
  const w=C.createWorld({floors:[ground()]});
  for (const fps of [15,20,30,60,144]) {
    const full=jumpAt(w,{speed:0,hold:9,dt:1/fps}), tap=jumpAt(w,{speed:0,hold:0,dt:1/fps});
    assert.ok(Math.abs(full.top-1)<.02,`${fps} fps: a full jump is ${full.top.toFixed(3)} m`);
    assert.ok(Math.abs(tap.top-.5)<.02,`${fps} fps: a tap is ${tap.top.toFixed(3)} m`);
  }
});

test('#331: a late jump at a low box keeps its speed and goes over it (it stopped dead in the air before)',()=>{
  // A bench-like box 0.5 m high and 0.6 m deep; the button goes down 0.3 m before it, at a run and at a walk, full press and tap.
  for (const top of [.3,.45]) for (const speed of [6,2.5]) for (const hold of [0,.3]) for (const from of [.05,.3,.6]) for (const fps of [20,30,60]) {
    const w=C.createWorld({floors:[ground()],obstacles:[across(3,.6,top)]});
    const r=jumpAt(w,{from,speed,hold,dt:1/fps});
    assert.ok(r.s.x>3.6+w.radius-.01 || (r.s.y===top && r.s.x>3),`top ${top}, ${speed} m/s, hold ${hold}, ${from} m before, ${fps} fps: came down at x ${r.s.x.toFixed(2)}, y ${r.s.y}`);
    assert.equal(r.mantle,false,'no pulling up is needed for a thing lower than the jump');
    if (speed===6) assert.ok(r.s.x>3.6+w.radius,`running: over it, not onto it (x ${r.s.x.toFixed(2)})`);
  }
  // The speed is kept while you wait at its side: you leave it at running pace.
  const w=C.createWorld({floors:[ground()],obstacles:[across(3,.6,.45)]}), r=jumpAt(w,{from:.1,speed:6,hold:.3});
  assert.ok(r.slow>5.9,`slowest ${r.slow.toFixed(2)} m/s`);assert.ok(r.s.x>6,`landed at x ${r.s.x.toFixed(2)}`);
});

test('#331: a thing lower than the jump is jumped over from any side, not only head-on',()=>{
  // A 0.8 m fence and a 0.9 m bench-high wall 0.5 m deep: run at them 0°, 20°, 40° and 60° off straight, early and late.
  for (const [thick,top] of [[.06,.8],[.5,.9],[.06,.5],[1.2,.6]]) for (const turn of TURNS) for (const speed of [6,2.5]) for (const from of speed===6 ? [.1,.5,1.2,2] : [.05,.25,.5]) {
    const w=C.createWorld({floors:[ground()],obstacles:[across(3,thick,top)]});
    const r=jumpAt(w,{from,turn,speed,hold:.4});
    const overIt=r.s.x>3+thick+w.radius-.01 && r.s.y===0, onIt=r.s.y===top && r.s.x>3 && r.s.x<3+thick;
    assert.ok(overIt || onIt,`${top} m high, ${thick} m deep, ${Math.round(turn*57.3)}° off, ${from} m before, ${speed} m/s: came down at x ${r.s.x.toFixed(2)}, y ${r.s.y}`);
  }
});

test('#331: a fence a little higher than the jump is vaulted, a ledge climbed, also at an angle',()=>{
  for (const turn of TURNS) for (const speed of [6,2.5]) for (const from of speed===6 ? [.05,.6,1.5] : [.05,.25,.5]) for (const hold of [0,.4]) {
    // a 1.2 m railing: over it
    const rail=C.createWorld({floors:[ground()],obstacles:[across(3,.06,1.2)]}), a=jumpAt(rail,{from,turn,speed,hold});
    assert.ok(a.s.x>3.06 && a.s.y===0,`railing, ${Math.round(turn*57.3)}° off, ${from} m, ${speed} m/s, hold ${hold}: x ${a.s.x.toFixed(2)}`);
    // a 1.5 m ledge: onto it
    const ledge=C.createWorld({floors:[ground()],obstacles:[across(3,4,1.5)]}), b=jumpAt(ledge,{from,turn,speed,hold});
    assert.ok(b.s.x>3 && b.s.y===1.5,`ledge, ${Math.round(turn*57.3)}° off, ${from} m, ${speed} m/s, hold ${hold}: x ${b.s.x.toFixed(2)}, y ${b.s.y}`);
    assert.equal(b.mantle,true);
  }
  // Standing at the railing and pushing 40° off: the same.
  const rail=C.createWorld({floors:[ground()],obstacles:[across(3,.06,1.2)]}), st=jumpAt(rail,{from:.02,turn:.7,speed:2.5,hold:.4,still:true});
  assert.ok(st.s.x>3.06,`standing start: x ${st.s.x.toFixed(2)}`);assert.equal(st.vault,true);
});

test('#331: running at a hedge, a bin or a bike you vault over it in one go; walking at it you climb onto it',()=>{
  // 1.1 m high (a little more than the jump), 0.75 m deep, open ground behind.
  for (const turn of [0,.35,.7]) for (const from of [.05,.5,1.2]) {
    const hedge=C.createWorld({floors:[ground()],obstacles:[across(3,.75,1.1)]}), r=jumpAt(hedge,{from,turn,speed:6,hold:.4});
    assert.ok(r.vault && r.s.y===0 && r.s.x>3.75+hedge.radius-.01,`running, ${Math.round(turn*57.3)}° off, ${from} m: x ${r.s.x.toFixed(2)}, y ${r.s.y}, vault ${r.vault}`);
  }
  const hedge=C.createWorld({floors:[ground()],obstacles:[across(3,.75,1.1)]}), w=jumpAt(hedge,{from:.2,speed:2.5,hold:.4});
  assert.ok(w.mantle && !w.vault && w.s.y===1.1,`walking: onto it (y ${w.s.y})`);
  // Too deep to vault (3 m), or higher than a vault (a car roof, 1.45 m): onto it, also at a run.
  for (const [thick,top] of [[3,1.1],[1.8,1.45]]) {const d=C.createWorld({floors:[ground()],obstacles:[across(3,thick,top)]}), r=jumpAt(d,{from:.5,speed:6,hold:.4});assert.ok(r.mantle && !r.vault && r.s.y===top,`${thick} m deep, ${top} m high: y ${r.s.y}`);}
  // No open ground behind it (a wall): onto it.
  const shut=C.createWorld({floors:[ground()],obstacles:[across(3,.75,1.1),across(3.75,.3,4)]}), q=jumpAt(shut,{from:.5,speed:6,hold:.4});
  assert.ok(q.s.y===1.1 && q.s.x<3.75,`against a wall: x ${q.s.x.toFixed(2)}, y ${q.s.y}`);
  // After a running vault you keep some pace (2 to 4 m/s), you are not dropped at a standstill.
  const f=C.createWorld({floors:[ground()],obstacles:[across(3,.06,1.2)]}), s=C.startJump({x:2.5,z:0,y:0,vx:6,vz:0});let after=null;
  for (let t=0;t<3 && after===null;t+=DT) {const e=C.stepAir(f,s,DT,{eye:EYE,held:t<.4,wish:{x:6,z:0}});if (e.vaulted) after=Math.hypot(s.vx,s.vz);}
  assert.ok(after>=3.9 && after<=4.01,`speed after the vault ${after}`);
});

test('#331: what is higher than the reach still stops, from any side; brushing along a railing does not vault it',()=>{
  for (const turn of TURNS) for (const from of [.05,.6,1.5]) for (const speed of [6,2.5]) for (const hold of [0,.4]) {
    const say=`${Math.round(turn*57.3)}° off, ${from} m, ${speed} m/s, hold ${hold}`;
    // a 2 m wall, a 1.9 m ledge, a thin 1.4 m fence (too high to vault, too thin to stand on), a counter marked noJump
    for (const [name,o] of [['2 m wall',across(3,.2,2)],['1.9 m ledge',across(3,4,1.9)],['1.4 m fence',across(3,.06,1.4)],['counter',across(3,.6,.9,{noJump:true})],['house',across(3,8,9)]]) {
      const w=C.createWorld({floors:[ground()],obstacles:[o]}), r=jumpAt(w,{from,turn,speed,hold});
      assert.ok(r.s.x<3-w.radius+.01 && r.s.y===0,`${name}, ${say}: x ${r.s.x.toFixed(2)}, y ${r.s.y}`);assert.equal(r.mantle,false,`${name}, ${say}: not climbed`);
    }
    // a door leaf 4 cm thick, 2 m tall
    const door=C.createWorld({floors:[ground()],obstacles:[{points:rect(3,-15,.04,30),minY:0,maxY:2}]}), d=jumpAt(door,{from,turn,speed,hold});
    assert.ok(d.s.x<3,`door, ${say}: x ${d.s.x.toFixed(2)}`);
  }
  // Running along a 1.2 m railing, only 8° into it: you stay on your side (no vault without pushing into it).
  const rail=C.createWorld({floors:[ground()],obstacles:[across(3,.06,1.2)]});
  for (const from of [.02,.3]) {const r=jumpAt(rail,{from,turn:Math.PI/2-.14,speed:6,hold:.4});assert.ok(r.s.x<3,`brushing, ${from} m: x ${r.s.x.toFixed(2)}`);assert.equal(r.vault,false);}
  // A low ceiling over a low box: no way over it (the head), and no hanging in the air for ever.
  const low=C.createWorld({floors:[ground(2.0)],obstacles:[across(3,.6,.9)]}), l=jumpAt(low,{from:.3,speed:6,hold:.4});
  assert.ok(l.e && l.s.x<3 && l.s.y===0,`under a low ceiling: x ${l.s.x.toFixed(2)}`);
});

test('#331: a roof at the edge of the reach is climbed from every take-off spot, not from one and not from the next',()=>{
  // The climb looked every 10 cm up from the feet, so whether the last look was high enough hung on the feet's height at
  // that moment: a car roof 1.6 m up was climbed from one spot and stopped you from a spot 10 cm away.
  for (const [top,climbs] of [[1.45,true],[1.6,true],[1.64,true],[1.8,false]]) {
    const car=C.createWorld({floors:[ground()],obstacles:[box(3,-4,1.7,8,top)]});let n=0, up=0;
    for (const dt of [1/20,1/30,1/60]) for (const [speed,hold] of [[6.5,.4],[6.5,.1],[3.5,.4],[3.5,.1]]) for (const turn of [0,.7]) for (let from=.05;from<=1.6;from+=.05) {
      const r=jumpAt(car,{from,turn,speed,hold,dt});n++;if (r.e && r.s.y>top-.05 && r.s.x>3) up++;
    }
    assert.equal(up,climbs ? n : 0,`a ${top} m roof: climbed in ${up} of ${n} jumps`);
  }
});

test('#331: a barrier that stands turned (not along the axes) is got over like any other',()=>{
  // The paintball barriers stand turned by 2.5 rad. Touching a turned side, the spot you stand on is a hair inside or outside it,
  // and a climb looked for only from that spot found nothing: a run at such a barrier 20 degrees off straight stopped.
  for (const yaw of [.3,.64,1.1,2.5]) for (const [w,d,top] of [[1,.25,.9],[3,.6,.97],[.6,.6,1.1]]) {
    const C0=Math.cos(yaw), S0=Math.sin(yaw), pt=(a,b)=>({x:a*C0+b*S0,z:-a*S0+b*C0});
    const world=C.createWorld({floors:[ground()],obstacles:[{points:[pt(0,-w/2),pt(d,-w/2),pt(d,w/2),pt(0,w/2)],minY:-1,maxY:top}]});
    const into=pt(1,0), side=pt(0,1), far=p=>p.x*into.x+p.z*into.z;// into: straight across the barrier (its near side is at 0, its far side at d)
    for (const turn of [0,.35,.7]) for (const [speed,hold] of [[6.5,.4],[6.5,.1]]) for (const from of [.1,.5,1.5]) for (const dt of [1/30,1/60]) {
      const c=Math.cos(turn), sn=Math.sin(turn), m={x:into.x*c+side.x*sn,z:into.z*c+side.z*sn}, wish={x:m.x*speed,z:m.z*speed}, D=(from+world.radius)/c;
      const s=C.startJump({x:-m.x*D,z:-m.z*D,y:0,vx:wish.x,vz:wish.z});let e=null;
      for (let t=0;t<4 && !(e && e.landed);t+=dt) e=C.stepAir(world,s,dt,{eye:EYE,held:t<hold,wish});
      assert.ok(e && e.landed && far(s)>d,`turned ${yaw} rad, ${w} x ${d} x ${top} m, ${Math.round(turn*57.3)}° off, ${speed} m/s, hold ${hold}, from ${from}, ${Math.round(1/dt)} fps: ended ${far(s).toFixed(2)} m across`);
    }
  }
});

test('#331: through the window of a paintball wall (a 0.9 m sill between two wall pieces, all turned), also a little off straight',()=>{
  // The real pieces of the paintball course (paintball-data.js): a sill 1 m wide in a wall 0.25 m thick, turned by -2.504 rad.
  // When the climb was looked for only from the spot at the sill's side, a run 20 degrees off straight stopped at it.
  const th=-2.504061, CC=Math.cos(th), SS=Math.sin(th), at=(u,v)=>({x:u*CC+v*SS,z:-u*SS+v*CC});
  const piece=(u,v,w,d,top)=>({points:[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>at(u+a*w/2,v+b*d/2)),minY:-1,maxY:top});
  const world=C.createWorld({floors:[{points:rect(-40,-40,80,80),ceilingHeight:Infinity,y:0}],obstacles:[piece(-12,-5.75,.25,2.5,2.7),piece(-12,-2.25,.25,2.5,2.7),piece(-12,-4,.25,1,.9)]});
  const c=at(-12,-4);let n=0;
  for (const sg of [1,-1]) for (const turn of [0,.35,-.35]) for (const [speed,hold] of [[6,.4],[6,.1],[2.5,.4]]) for (const gap of [.1,.5,1.5]) for (const dt of [1/30,1/60]) {
    const into=at(sg,0), side=at(0,sg), cs=Math.cos(turn), sn=Math.sin(turn), m={x:into.x*cs+side.x*sn,z:into.z*cs+side.z*sn}, wish={x:m.x*speed,z:m.z*speed};
    const D=(.125+world.radius+gap)/cs, s=C.startJump({x:c.x-m.x*D,z:c.z-m.z*D,y:0,vx:wish.x,vz:wish.z});let e=null;
    for (let t=0;t<4 && !(e && e.landed);t+=dt) e=C.stepAir(world,s,dt,{eye:EYE,held:t<hold,wish});
    const across=(s.x-c.x)*into.x+(s.z-c.z)*into.z;n++;
    assert.ok(e && e.landed && (across>.125 || s.y>.85),`side ${sg}, ${Math.round(turn*57.3)}° off, ${speed} m/s, hold ${hold}, pressed ${gap} m before, ${Math.round(1/dt)} fps: ended ${across.toFixed(2)} m across at ${s.y.toFixed(2)} m`);
  }
  assert.equal(n,108);
});

test('#331: the jump button: a press just before landing and just after walking off an edge still jumps',()=>{
  const dt=1/30;
  // On the ground: a press jumps at once, and only once.
  let b={};assert.equal(C.jumpNow(b,dt,true,'ground'),true);assert.equal(C.jumpNow(b,dt,false,'ground'),false);
  // In the air after a jump: a press 0.1 s before landing jumps on landing; a press 0.3 s before does not.
  b={};assert.equal(C.jumpNow(b,dt,true,'air'),false);assert.equal(C.jumpNow(b,dt,false,'air'),false);assert.equal(C.jumpNow(b,dt,false,'air'),false);
  assert.equal(C.jumpNow(b,dt,false,'ground'),true,'pressed 0.1 s before landing');assert.equal(C.jumpNow(b,dt,false,'ground'),false);
  b={};C.jumpNow(b,dt,true,'air');for (let i=0;i<8;i++) assert.equal(C.jumpNow(b,dt,false,'air'),false);assert.equal(C.jumpNow(b,dt,false,'ground'),false,'pressed 0.3 s before landing');
  // Walked off an edge: a press within 0.1 s jumps, later it does not; after a jump there is no second jump in the air.
  b={};C.jumpNow(b,dt,false,'ground');assert.equal(C.jumpNow(b,dt,false,'fell'),false);assert.equal(C.jumpNow(b,dt,true,'fell'),true,'0.07 s after the edge');
  b={};C.jumpNow(b,dt,false,'ground');for (let i=0;i<5;i++) C.jumpNow(b,dt,false,'fell');assert.equal(C.jumpNow(b,dt,true,'fell'),false,'0.2 s after the edge');
  b={};assert.equal(C.jumpNow(b,dt,true,'ground'),true);assert.equal(C.jumpNow(b,dt,true,'air'),false,'no double jump');
  assert.ok(C.JUMP.BUFFER<=.15 && C.JUMP.COYOTE<=.12,'the helps stay small');
});
