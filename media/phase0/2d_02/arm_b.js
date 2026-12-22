// All lengths are in drawing units. The origin is at the top left of the
// composition, with the camera centered on x = 200.
const CONFIG = {
  camera: { height: 228, centerX: 200, ground: 194.6, floor: 200.55 },
  timing: {
    stride: .45, brake: .45, heel: .615, plant: .8, skid: .90,
    cover: .69, uncover: 1.21, flip: 1.35, unfold: 1.48,
    fan: 1.80, drift: 2.25, fall: 2.70,
    rise: 3.15, standing: 3.60, relax: 4.05, rest: 4.95
  },
  inkWidth: 1.18,
  palette: {
    paper: '#f9f6ed', line: '#91bcb6', ink: '#131319', hair: '#090a10',
    skin: '#ffedac', farSkin: '#ffeba5', teal: '#59c7bd', farTeal: '#52bdb4',
    cape: '#f32e1e', fold: '#d92519', lining: '#b81f1a',
    shoe: '#ef241b', cotton: '#fffcf6', rubber: '#eae9e4',
    leather: '#58360e', strap: '#48260f',
    dust: '#fdfdfd', dustLine: '#9fb3af'
  },
  courier: {
    startX: 1, strideTravel: 133, hipHeight: 135, bounce: 3.5,
    thigh: 32, shin: 30.8, upperArm: 20, forearm: 19, stopX: 197,
    headRadius: 12.4, toe: 19, ball: 10, sole: 11.5
  },
  // Phase in a full stride, ankle relative x, absolute y, shoe pitch.
  step: [
    [0,14,164,24], [.074,24,178,11], [.145,20,189.05,0],
    [.30,-.6,189.05,0], [.36,-9,185.4,13], [.44,-29,175,46],
    [.50,-51,162,79], [.57,-53,147,98], [.67,-41,144,105],
    [.78,-25,150,87], [.9,-3,154,51], [1,14,164,24]
  ],
  // Delay from heel strike, radius, burst position, drift and lifetime.
  dust: [
    [0,18.5,106,181,48,1.71], [.095,9.8,158,192,59,1.75],
    [.115,8.2,135,189,38,.38], [.165,3.2,176,195,29,.34]
  ],
  // Delay from heel strike, duration, travel, lift and radius.
  motes: [
    [.03,.31,61,8,1.1], [.065,.35,53,3.4,1.4], [.115,.28,52,11,.95],
    [.155,.34,33,2.6,1.45], [.195,.27,25,6.5,1], [.225,.31,20,4,1.25]
  ]
};

const { timing: T, palette: C, courier: R, camera: CAM } = CONFIG;
const rad = Math.PI / 180;
const sin = a => Math.sin(a * rad), cos = a => Math.cos(a * rad);
const clamp = x => Math.min(1, Math.max(0, x));
const mix = (x,y,f) => x+(y-x)*f;
const smooth = (a,b,t) => { const f = clamp((t-a)/(b-a)); return f*f*(3-2*f); };
const add = ([x,y],[u,v]) => [x+u,y+v];
const sub = ([x,y],[u,v]) => [x-u,y-v];
const scale = ([x,y],s) => [x*s,y*s];
const lerp = (a,b,f) => add(a,scale(sub(b,a),f));
const along = (a,d) => [d*sin(a),d*cos(a)];
const offset = (p,a,d) => add(p,along(a+90,d));
const angle = ([x,y]) => Math.atan2(x,y)/rad;
const rot = ([x,y],a) => [x*cos(a)-y*sin(a),y*cos(a)+x*sin(a)];

// Hermite curves with monotone tangents. The loop option joins the stride
// seamlessly, including the velocity of each ankle.
function spline(rows, loop=false) {
  const last = rows.length-1;
  const slopes = rows.slice(1).map((b,i) =>
    b.map((v,j)=>(v-rows[i][j])/(b[0]-rows[i][0])));
  const tangents = rows.map((row,i) => row.map((_,j) => {
    if (!loop && (i===0 || i===last)) return 0;
    const m = slopes[(i+last-1)%last][j], n = slopes[i%last][j];
    return m*n>0 ? 2*m*n/(m+n) : 0;
  }));
  return time => {
    if (time<=rows[0][0]) return rows[0].slice(1);
    if (time>=rows[last][0]) return rows[last].slice(1);
    let i=0;
    while (rows[i+1][0]<time) ++i;
    const a=rows[i], b=rows[i+1], dt=b[0]-a[0], f=(time-a[0])/dt;
    return a.slice(1).map((x,k) => {
      const j=k+1;
      return mix(x,b[j],f*f*(3-2*f)) + dt*f*(1-f)*
        ((1-f)*tangents[i][j]-f*tangents[i+1][j]);
    });
  };
}

const step = spline(CONFIG.step,true);
// Hip x, hip y, spine lean, spine length, head pitch, bag swing, bag pitch.
// The hip continues forward while the shoulders brake and recoil.
const posture = spline([
  [T.brake,134,131.5,31,44,5,-52,-35],
  [T.heel,167,135,1,40,-3,-49,-19],
  [.765,173,136,-16,41,-11,-41,9],
  [T.skid,177,136.5,-21,43.5,-13,-17,44],
  [1.10,177,139,-18,41,-21,-13,23],
  [T.flip,180,138,-12,40.5,-20,-9,6],
  [T.fan,192,137,-15,41,-19,-7,8],
  [T.drift,193,133,-13,41,-18,-4,6],
  [T.fall,194,131,-9.5,42,-11,-4,6],
  [T.rise,200,130,-7,42.5,-4,-9,5],
  [T.standing,199,128,-4.5,42,0,-14,6],
  [T.relax,198,128,-3,42,0,-14.5,4],
  [T.rest,198,128,-3,42,0,-14.5,4]
]);
// Upper arm and forearm angles from vertical, measured toward screen right.
const gestures = spline([
  [T.brake,-94,-9,48,141],
  [T.heel,-50,32,22,95],
  [.755,-65,-24,58,116],
  [T.skid,-78,-47,81,125],
  [T.flip,-67,-40,78,118],
  [T.fan,-54,-39,77,108],
  [T.drift,-41,-24,49,84],
  [T.fall,-25,-8,20,60],
  [T.rise,-12,-2,1,3],
  [T.standing,-4,3,-3,0],
  [T.relax,-3,2,-4,0]
]);
// Wrists lag behind the elbows. The fingers tuck together as the arms drop.
const wrists = spline([
  [T.heel,0,0,0], [T.skid,-20,38,0], [T.fan,-22,38,.1],
  [T.fall,-32,11,.64], [T.rise,-16,0,.88], [T.standing,-9,0,1]
]);
// Sample the last running step for the incoming tangent at the brake.
function incomingFoot(phase,dt=0) {
  const [x,y,a]=step(phase-dt/T.stride);
  return [T.brake-dt,R.startX+R.strideTravel*(1-dt/T.stride)+x,y,a];
}
const leadFoot = spline([
  incomingFoot(1,.025), incomingFoot(1), [.53,174,176,-4],
  [T.heel,190,187.85,-16], [.74,196,189,-10],
  ...[[T.plant,0], [T.skid,20], [T.flip,36], [T.fan,39], [T.drift,30],
      [T.fall,20], [T.rise,8], [T.standing,0]].map(([t,a])=>[t,R.stopX,189,a])
]);
const trailingFoot = spline([
  incomingFoot(.5,.025), incomingFoot(.5), [.53,105,148,88], [.625,149,159,43],
  [.735,182,184,2], [T.plant,193,189,-6], [T.skid,R.stopX,189,20]
]);

function poseAt(t) {
  const phase=t/T.stride, wave=cos(360*phase), bounce=cos(720*phase);
  let [x,y,lean,length,pitch,swing,tilt] = posture(t);
  let arms = gestures(t);
  if(t<T.brake) {
    x=R.startX+phase*R.strideTravel;
    y=R.hipHeight-R.bounce*bounce;
    lean=29+2*bounce;
    length=44; pitch=5+2*sin(720*phase);
    swing=-52+4*sin(720*phase); tilt=-35+5*sin(720*phase);
    arms=[-23-71*wave,66-75*wave,-23+71*wave,66+75*wave];
  } else if (t<T.heel) {
    const u=(t-T.brake)/(T.heel-T.brake);
    // Match the incoming run velocity and the start of the short slide.
    x=134+33*u*(2-u)+u*(1-u)*((1-u)*((T.heel-T.brake)*R.strideTravel/T.stride-66)-u*12);
  }
  const hip=[x,y], neck=add(hip,along(-lean,-length));
  const feet=[0,1].map(i=>{
    let fx,fy,a;
    if (t<T.brake) {
      const stridePhase=(phase+i*.5)%1;
      [fx,fy,a]=step(stridePhase);
      fx+=x;
      const contact=smooth(.095,.145,stridePhase)*(1-smooth(.30,.39,stridePhase));
      fx=mix(fx,x+20+(.145-stridePhase)*R.strideTravel,contact);
    } else {
      [fx,fy,a]=(i && t<T.skid ? trailingFoot : leadFoot)(t);
    }
    // Once planted, the ball stays fixed as the heel lifts and lowers.
    const flex=t>=T.plant && a>0;
    if(flex) fx+=R.ball*(1-cos(a))+R.sole*sin(a);
    const pivot=a>0 ? (flex ? R.ball : R.toe) : -6;
    const base=CAM.floor-R.sole*cos(a)-pivot*sin(a);
    fy=Math.min(base,fy);
    if(t>=(i ? T.plant : T.heel)) fy=base;
    return {ankle:[fx,fy],pitch:a,flex};
  });
  // The bag rides up on the strap as the courier leans back to brake.
  const recoil=smooth(T.heel,T.skid,t)*(1-smooth(T.skid,T.flip,t));
  const bag=add(neck,along(swing,46+3*clamp((-swing-12)/40)-4*recoil));
  return {hip,neck,lean,pitch,bag,tilt,arms,feet,
    wrists:wrists(t), open:smooth(.53,.76,t), aligned:smooth(T.fall,T.rise,t)};
}

let g, width, height, unit;
function local(p,a,draw) {
  g.save(); g.translate(...p); g.rotate(a*rad); draw(); g.restore();
}
function paint(fill,stroke=C.ink,w=CONFIG.inkWidth) {
  if(fill){ g.fillStyle=fill; g.fill(); }
  if(stroke && w>0){ g.lineWidth=w; g.strokeStyle=stroke; g.stroke(); }
}
function path(d,fill=null,stroke=C.ink,w=CONFIG.inkWidth) {
  const p=new Path2D(d);
  if(fill){g.fillStyle=fill; g.fill(p);}
  if(stroke && w>0){g.lineWidth=w; g.strokeStyle=stroke; g.stroke(p);}
}
function oval(x,y,rx,ry,fill,stroke=C.ink,w=CONFIG.inkWidth) {
  g.beginPath(); g.ellipse(x,y,rx,ry,0,0,2*Math.PI); paint(fill,stroke,w);
}
function line(a,b,color,w) {
  g.beginPath();g.moveTo(...a);g.lineTo(...b);paint(null,color,w);
}
function polygon(points,fill,stroke=C.ink,w=CONFIG.inkWidth) {
  g.beginPath();g.moveTo(...points[0]);
  for(const p of points.slice(1)) g.lineTo(...p);
  g.closePath();paint(fill,stroke,w);
}

// Cape cutting pattern in collar space. Each silhouette consists of two
// cubics along the lower edge, two across the hem and two back to the clasp.
// At the turn, the visible hem folds over to become the crest of the curl.
const streamed = [
  -6,4,  -23,2,-30,8,-44,13,  -58,17,-72,22,-83,24,
  -83,19,-85,15,-86,10,  -87,5,-84,-2,-84,-6,
  -72,-4,-60,-5,-44,-7,  -25,-9,-5,-12,1,-2
];
const draped = [
  -4,8, -8,16,-8,29,-8,42, -8,56,-8,68,-8,84,
  -12,83,-15,83,-18,82, -21,81,-25,80,-28,80,
  -27,67,-26,52,-24,41, -21,22,-15,5,-5,-1
];
const cloth = spline([
  [T.brake,...streamed],
  [T.heel, -9,3, -29,1,-35,-12,-49,-12, -66,-12,-72,-6,-84,-3,
    -85,-8,-85,-13,-83,-17, -82,-23,-79,-28,-75,-31,
    -60,-35,-44,-35,-31,-30, -15,-24,-13,-6,-1,0],
  [.741, -11,6, -19,-11,-20,-28,-32,-31, -45,-35,-56,-31,-68,-22,
    -65,-32,-59,-42,-49,-49, -38,-57,-24,-62,-13,-54,
    -2,-46,-8,-33,-9,-23, -10,-12,-5,-4,-2,0],
  [T.skid, -14,7, -18,-12,-12,-21,-14,-27, -19,-44,-49,-25,-55,-10,
    -50,-37,-24,-69,1,-70, 19,-72,30,-61,30,-45,
    30,-30,23,-25,15,-18, 8,-12,0,-7,-1,1],
  [1.055, -10,4, -22,-2,-19,-18,-23,-25, -31,-36,-42,-21,-50,-12,
    -49,-48,-19,-67,8,-64, 24,-63,40,-56,39,-47,
    38,-38,17,-38,3,-32, -12,-26,-11,-9,-1,0],
  [1.207, -10,6, -28,13,-46,0,-46,-15, -46,-24,-40,-33,-34,-39,
    -26,-47,-9,-55,9,-55, 21,-55,29,-51,34,-55,
    36,-39,24,-39,8,-39, -30,-39,-33,-6,-1,0],
  [T.flip, -9,8, -32,14,-54,2,-53,-19, -52,-33,-44,-41,-34,-46,
    -22,-52,-9,-53,5,-52, 16,-52,24,-48,28,-53,
    27,-44,24,-37,19,-37, -21,-32,-28,-4,-1,0],
  [1.55, -7,6, -25,14,-46,14,-60,1, -69,-8,-74,-20,-70,-30,
    -64,-42,-41,-51,-25,-52, -10,-54,3,-49,14,-55,
    3,-49,-10,-38,-16,-28, -25,-14,-12,-2,0,0],
  [T.fan, -6,5, -18,13,-30,20,-45,18, -71,16,-81,-3,-91,-29,
    -68,-34,-54,-37,-39,-47, -27,-48,-14,-51,2,-54,
    -13,-49,-22,-32,-21,-21, -20,-9,-11,-1,0,0],
  [T.drift, -7,4, -16,16,-32,32,-53,32, -69,32,-85,25,-100,17,
    -94,4,-84,-12,-67,-20, -57,-35,-41,-44,-27,-44,
    -32,-34,-31,-22,-24,-13, -18,-5,-8,0,0,0],
  [T.fall, -5,6, -19,18,-31,34,-47,45, -60,53,-72,59,-84,59,
    -84,45,-79,26,-74,14, -68,-4,-66,-16,-55,-25,
    -49,-16,-38,-11,-27,-7, -15,-2,-7,-1,-4,0],
  [T.rise, -6,4, -15,19,-22,35,-35,51, -42,61,-54,72,-64,79,
    -69,67,-73,49,-74,36, -75,22,-75,5,-69,-1,
    -60,3,-47,5,-33,4, -22,4,-8,0,-4,0],
  [T.standing, -4,8, -11,19,-15,34,-19,49, -22,61,-26,77,-30,87,
    -39,81,-47,75,-56,63, -63,53,-67,40,-68,33,
    -56,32,-41,25,-30,19, -15,10,-12,4,-5,-1],
  [T.relax, -4,8, -10,19,-12,36,-13,49, -14,62,-15,75,-16,86,
    -23,83,-31,79,-38,74, -46,68,-53,61,-57,55,
    -47,50,-38,41,-31,32, -18,15,-14,5,-5,-1],
  [4.56, -4,8, -7,11,-7,23,-8,39, -9,52,-10,67,-10,84,
    -14,83,-19,82,-24,80, -29,78,-33,76,-37,74,
    -35,66,-30,52,-26,42, -21,29,-15,7,-5,-1],
  [T.rest,...draped]
]);

function cubic(a,b,c,d,u) {
  const v=1-u;
  return add(add(scale(a,v*v*v),scale(b,3*v*v*u)),
             add(scale(c,3*v*u*u),scale(d,u*u*u)));
}
function cape(t,neck) {
  local(neck,0,()=>{
    const shape=cloth(t);
    const p=[];
    for(let i=0;i<shape.length;i+=2) {
      const x=shape[i], y=shape[i+1];
      const wind=(1-smooth(T.brake,T.heel,t))*clamp(-x/72);
      p.push([x, y+wind*(3.7*Math.sin(18*(t-T.brake)+x*.083)
                       -3.7*Math.sin(x*.083))]);
    }
    const hem = f => f<.5 ? cubic(...p.slice(6,10),2*f) : cubic(...p.slice(9,13),2*f-1);
    const roll=smooth(T.unfold,T.fan,t)*(1-smooth(T.fan,T.drift,t));
    const puff=smooth(T.fan,T.drift,t)*(1-smooth(T.rise,4.5,t));
    const onEdge = (a,b,c,d,f) => cubic(p[a],p[b],p[c],p[d],f);
    const bottom=f=>f<.5 ? onEdge(6,5,4,3,2*f) : onEdge(3,2,1,0,2*f-1);
    const top=f=>f<.5 ? onEdge(12,13,14,15,2*f) : onEdge(15,16,17,18,2*f-1);
    const seam=(u,v)=>lerp(bottom(v),top(v),u);
    if(t>1.09 && t<1.6){
      const r=smooth(1.09,T.flip,t)*(1-smooth(T.flip,1.6,t));
      local(p[12],0,()=>{
        g.scale(r,r);
        path('M-9 7 Q-4 -5 1 0 C5 3 7 13 3 12 L-10 9Z',C.lining);
      });
    }
    g.beginPath();g.moveTo(...p[0]);
    for(const i of [1,4]) g.bezierCurveTo(...p[i],...p[i+1],...p[i+2]);
    // Each fold turns out at the crest, then inflates as air catches the hem.
    const pleats=[];
    if (roll>0 || puff>0) {
      // Split the original hem at its midpoints so the first and last
      // frames of the folds agree exactly with the uninterrupted curve.
      const controls=[];
      for(const k of [6,9]) {
        const l=lerp(p[k],p[k+1],.5), m=lerp(p[k+1],p[k+2],.5);
        const r=lerp(p[k+2],p[k+3],.5);
        controls.push([l,lerp(l,m,.5)],[lerp(m,r,.5),r]);
      }
      for(let i=0;i<4;i++) {
        const u=i/4, a=hem(u), b=hem(u+.25);
        const lip=i ? add(a,scale([-1.5,i===2?-10:-6],roll)) : a;
        if(i && roll>0) {
          const back=add(a,scale([-5.5,1.6],roll));
          pleats.push([a,back,lip]);
          g.lineTo(...back);
          g.quadraticCurveTo(...add(lip,[-3*roll,0]),...lip);
        }
        const n=sub(hem(u+.125),seam(u+.125,.12));
        const lift=scale(n,puff*(i===0 ? .12 : .55));
        const c1=add(lerp(lip,b,.25),lift);
        const c2=add(lerp(lip,b,.74),add(scale(lift,i===3?.18:.65),
                                        scale([0,i===3?2:-.8],roll)));
        const [left,right]=controls[i], strength=roll+puff;
        g.bezierCurveTo(...lerp(left,c1,strength),...lerp(right,c2,strength),...b);
      }
    } else {
      for(const i of [7,10]) g.bezierCurveTo(...p[i],...p[i+1],...p[i+2]);
    }
    for(const i of [13,16]) g.bezierCurveTo(...p[i],...p[i+1],...p[i+2]);
    g.closePath();paint(C.cape);
    g.save();g.clip();
    for(const triangle of pleats) polygon(triangle,C.lining,C.ink,.95);
    // Shorten the creases as the fan collapses into vertical folds.
    const depth=(1-smooth(.57,T.cover,t))*.38+smooth(1.4,T.fan,t)*.5
                -.05*smooth(T.fall,T.standing,t);
    g.globalAlpha=smooth(0,.12,depth);
    for(let j=1;j<=3;j++) {
      const u=j/4, end=depth*(j===2?1.04:.97);
      if(end<.008) continue;
      // At full extension the folds curl under the lip before turning down.
      const a=hem(u);
      const b=add(seam(u,end*.28),[-6*roll,0]);
      const c=add(seam(u,end*.68),[-7*roll,-5*roll-2*puff]);
      const d=add(seam(u,end),[(2*j-8)*roll,-5*roll-3*puff]);
      const edge=sub(hem(u+.02),hem(u-.02));
      const bias=scale(edge,(.65+.55*puff)/(Math.hypot(...edge)||1));
      g.beginPath();g.moveTo(...sub(a,bias));
      g.bezierCurveTo(...sub(b,bias),...c,...d);
      g.bezierCurveTo(...add(c,bias),...add(b,bias),...add(a,bias));
      g.closePath();paint(C.fold,null);
      g.beginPath();g.moveTo(...a);g.bezierCurveTo(...b,...c,...d);
      paint(null,C.ink,1.06);
    }
    g.restore();
  });
}

// A continuous bent limb outline, with a round outer elbow/knee and a
// shorter inside radius. Positive limb angles point towards the right.
function limb(root,joint,tip,w1,w2,w3,fill,bow=0) {
  const a=angle(sub(joint,root)), b=angle(sub(tip,joint));
  const bend=Math.atan2(sin(b-a),cos(b-a))/rad;
  const mid=offset(lerp(joint,tip,.5),b,bow);
  const round=sign=>{
    const v=sign*w2;
    const corner=offset(joint,a+bend*.5,v/Math.max(.45,cos(bend*.5)));
    const outer=sign*bend<0;
    const start=outer ? offset(joint,sign>0?a:b,v) : corner;
    if(sign<0 && bow) g.quadraticCurveTo(...offset(mid,b,v),...start);
    else g.lineTo(...start);
    if(outer) g.quadraticCurveTo(...corner,...offset(joint,sign>0?b:a,v));
  };
  g.beginPath();g.moveTo(...offset(root,a,w1)); round(1);
  if(bow) g.quadraticCurveTo(...offset(mid,b,w2),...offset(tip,b,w3));
  else g.lineTo(...offset(tip,b,w3));
  g.lineTo(...offset(tip,b,-w3));round(-1);
  g.lineTo(...offset(root,a,-w1));g.closePath();paint(fill);
}

function sneaker({ankle,pitch,flex}) {
  local(ankle,pitch,()=>{
    // Roll through the ball of the foot, leaving the toe flat on the floor.
    const ball=[R.ball,R.sole], toe=add(ball,along(90+(flex?pitch:0),R.toe-R.ball));
    const cap=lerp([14,3],add(toe,[-7,-6]),flex?smooth(0,18,pitch):0);
    const front=sub(toe,[0,2.95]);
    path(`M-6 -.8 L-2 -.7 Q2 1.8 5 -.6 L5.5 -3.2 L9 -3.2 L9 .5 L${cap}
      Q${add(front,[-.4,-3.8])} ${front} L${ball} L-6 10Z`,C.shoe);
    path(`M${R.ball+1} 9 Q${add(cap,[-2,.9])} ${cap}
      Q${add(front,[-.4,-3.8])} ${front} L${ball}Z`,C.cotton,C.ink,.95);
    path('M-6 3.7 Q-.4 4 .4 9.3 H-6Z',C.cotton,C.ink,.9);
    path('M7.1 .6 l3 -1.4 M9.2 2.1 l3 -1.4',null,C.ink,1);
    polygon([[-6,8.55],[R.ball,8.55],front,toe,ball,[-6,R.sole]],C.rubber);
  });
}
function leg(hip,foot,far,t) {
  const {ankle}=foot, delta=sub(ankle,hip), d=Math.hypot(...delta);
  const side=(R.thigh**2-R.shin**2+d*d)/(2*d);
  const bend=Math.sqrt(Math.max(0,R.thigh**2-side*side));
  const axis=angle(delta);
  const knee=offset(add(hip,along(axis,side)),axis,bend*(1-smooth(T.drift,T.standing,t)));
  const shin=angle(sub(ankle,knee)), thigh=angle(sub(knee,hip));
  limb(hip,knee,ankle,7,7,5.85,far?C.farSkin:C.skin);
  local(ankle,-shin,()=>{
    path('M-6.4 -13 H6.4 L5.8 2 L-5.8 2Z',C.cotton);
    path('M-6.25 -10.7 H6.25',null,C.ink,.78);
    for(let k=-5;k<6;k+=2) line([k,-12.9],[k,-10.8],C.ink,.42);
  });
  sneaker(foot);
  local(hip,-thigh,()=>{
    path('M-9 -5 Q-12 1 -10 8 L-9.2 23 Q-1 22 10 23 L10 1 Q9 -7 4 -8Z',
         far?C.farTeal:C.teal);
  });
}

function hand(wrist,a,open,tuck,color) {
  local(wrist,-a,()=>{
    // The thumb and fingertips unfold as the runner reaches back to balance.
    const f=open*(1-tuck);
    g.scale(1.1-.1*open-.19*tuck,1);
    g.beginPath();
    g.moveTo(-3.4,-1.5);
    g.quadraticCurveTo(-4.6,.5,-4.3,3);
    g.lineTo(-4.5-2*f,5.8+2*f);
    g.bezierCurveTo(-4.7-2*f,7.2+2*f,-3.2-2*f,7.6+2*f,-2.65-1.6*f,6.4+2*f);
    g.lineTo(-2,4.5);
    g.lineTo(-2.3-.5*f,7+3*f);
    g.bezierCurveTo(-2.3-.5*f,8.4+3*f,-.4-.4*f,8.5+3*f,-.3-.25*f,7+3*f);
    g.lineTo(.25,4.6);
    g.lineTo(.25+.35*f,7.5+3.2*f);
    g.bezierCurveTo(.35+.4*f,9+3*f,2.3+.5*f,8.7+3*f,2.25+.4*f,7.3+3*f);
    g.lineTo(2.3,4.5);
    g.lineTo(2.6+1.25*f,6.1+2.5*f);
    g.bezierCurveTo(3.1+1.3*f,7.6+2.4*f,4.6+1.6*f,7+2.3*f,4.5+1.3*f,5.6+2.5*f);
    g.lineTo(4.15,3.2-.6*f);
    g.bezierCurveTo(5+3.5*f-tuck,4+f,6+3.5*f-2*tuck,2.2+f,5.55+2.5*f-1.5*tuck,1.25);
    g.lineTo(3.3,-1.6);
    g.closePath();paint(color,C.ink,1.02);
    if (open<1) {
      g.save();g.globalAlpha=1-open;
      path('M4.15 3.2 Q3 1 .8 2',null,C.ink,.92);
      g.restore();
    }
    // Merge the palm with the forearm.
    oval(0,-.85,3.3,2.1,color,null);
  });
}
function arm(p,far) {
  const skin=far?C.farSkin:C.skin;
  const [a,b]=p.arms.slice(far?2:0);
  const [nearTwist,farTwist,tuck]=p.wrists;
  const shoulder=add(p.neck,rot([far?mix(4,-3,p.aligned):-5,far?9:8],p.lean));
  const elbow=add(shoulder,along(a,R.upperArm+(far?1:0)));
  const reach=far ? 1.05-.2*p.open : 1+.15*p.open+.095*tuck;
  const wrist=add(elbow,along(b,R.forearm*reach));
  limb(shoulder,elbow,wrist,4.75,4.4,3.58,skin,-2.5*p.open*(1-tuck));
  hand(wrist,b+(far?farTwist:nearTwist),p.open,tuck,skin);
  local(shoulder,-a,()=>{
    const cuff='M6.8 5 L6.6 18 L-7.2 18 L-7 6 Q-7 -3 1 -4';
    path(cuff+' Q7 -4 6.8 5Z',far?C.farTeal:C.teal,far?C.ink:null);
    if(!far) path('M6.8 5 L6.6 18 L-7.2 18 L-7 6 Q-7 -3 -1 -3.8');
  });
}
function shirt(p) {
  local(p.neck,p.lean,()=>{
    const h=Math.hypot(...sub(p.hip,p.neck));
    g.beginPath();g.moveTo(-6,-1);
    g.bezierCurveTo(-13,4,-11,15,-10.8,h+1);
    g.quadraticCurveTo(1,h+2.5,11.6,h+.6);
    g.bezierCurveTo(11,26,11,12,6,3);
    g.quadraticCurveTo(3,-1,-6,-1);g.closePath();paint(C.teal);
    path('M-6 -5 L-5 1 Q0 4 5 .4 L5 -6Z',C.skin);
  });
}
function strap(start,mid,end) {
  for (const [w,color] of [[4,C.ink],[1.85,C.leather]]) {
    g.beginPath();g.moveTo(...start);g.quadraticCurveTo(...mid,...end);
    paint(null,color,w);
  }
}
function satchel(p) {
  const start=add(p.neck,rot([4,4],p.lean));
  const end=add(p.bag,rot([8,-6],p.tilt));
  strap(start,add(lerp(start,end,.51),rot([12,3],p.lean)),end);
  local(p.bag,p.tilt,()=>{
    path('M-10.5 -10 L10.5 -10 L10.5 10.5 H-10.5Z',C.leather);
    path('M7.6 -10 V10.5 L10.5 10.5 V-10Z',C.strap,C.ink,1);
  });
}

function head(p,t) {
  const reach=(.67+.33*smooth(T.brake,T.heel,t))*(1-smooth(1.1,1.55,t));
  const lift=smooth(T.fan,T.fall,t)*(1-smooth(T.fall,T.standing,t));
  const center=add(p.neck,rot([.4+6.5*reach+3*lift,-13.4],p.pitch));
  local(center,p.pitch,()=>{
    oval(0,0,R.headRadius,12,C.skin);
    path('M-11 -6 Q-15 4 -7.5 9 L-4 6 Q-7 3 -4 1 Q-.5 3 .5 -6 L-2 -10Z',C.hair);
    path('M-4 5 C-8 5 -8.8 -.6 -5.4 -.8 Q-3.8 -1 -2.6 1',C.skin,C.ink,.95);
    const shut=Math.max(1-clamp(Math.abs(t-.769)/.06),1-clamp(Math.abs(t-3.735)/.077));
    oval(7.2,-1.35,1.02+shut*.6,1.8-1.36*shut,C.ink,null);
    // Peaked cap. The top, band and visor turn together with the head.
    path('M-12.5 -8.5 L5.8 -17.4 L9.3 -8.4 L-10 -4Z',C.teal);
    path('M-12 -5 Q-2 -9.3 8.3 -9.2 Q15 -8.8 16.2 -7.2 Q9 -6.6 3.7 -6.2 L-10.8 -3.9Z',C.hair);
    path('M-15 -9.8 C-8 -12.2,-3.2 -15,2 -18.6 Q8.1 -23.1 8.5 -18.3 Q8.8 -15.4 4.1 -13.5 C-.8 -11.1 -6.8 -8.2 -11.3 -7.3 Q-16.1 -6.6 -16.3 -8.7 Q-16.3 -9.3 -15 -9.8Z',C.teal);
  });
}
function collar(p) {
  local(p.neck,p.lean,()=>{
    path('M-7 -1.6 Q-1 .6 5.2 -.5 L7 2.5 Q.4 4 -7.8 1Z',C.cape);
    path('M4 2 Q8 2 7.4 9 Q4.6 7 4 2Z',C.fold,C.ink,.96);
  });
}

function drawDust(t) {
  for (const [delay,life,travel,lift,r] of CONFIG.motes) {
    const f=(t-T.heel-delay)/life;
    if(f<=0 || f>=1) continue;
    const x=184-travel*f*(2-f), y=CAM.ground+2-4*lift*f*(1-f);
    const size=r*Math.sin(Math.PI*f);
    local([x,y],angle([lift*(1-2*f)*4,travel]),()=>{
      oval(0,0,1.55*size,.82*size,C.dust,C.dustLine,.68*size);
    });
  }
  for(const [delay,r,x,y,travel,life] of CONFIG.dust) {
    const birth=T.heel+delay, age=t-birth;
    if(age<=0 || age>=life) continue;
    const big=life>1;
    const grow=big ? T.skid-birth : .115;
    const u=clamp(age/grow);
    const drift=Math.max(0,age-grow), decay=clamp(drift/(life-grow));
    const cx=x+(182-x)*(1-u)-travel*(1-Math.exp(-(big?4:3)*drift));
    const rise=big ? (r<12 ? 42 : 46) : 8;
    const cy=mix(196,y,u)-rise*(1-Math.exp(-.87*drift));
    // The smaller trailing puff expands a little longer before dispersing.
    const swell=big && r<12 ? .7 : .25;
    const size=r*(1-(1-u)**3)*(1-.8*decay**1.48)*(1+swell*Math.sin(decay*Math.PI));
    g.save();g.globalAlpha=smooth(0,.055,age)*(1-smooth(.855,1,age/life));
    local([cx,cy],-17+(r<12?25:65)*drift,()=>{
      const w=Math.min(1.04,size*.45);
      if(big) {
        // Turn a small curl in the contour as the dust lifts off the line.
        g.beginPath();
        g.arc(0,0,size,1.16,2*Math.PI+1.04);
        g.bezierCurveTo(.28*size,1.04*size,.21*size,.62*size,.43*size,.76*size);
        paint(C.dust,C.dustLine,w);
      } else if(r>4) {
        oval(0,0,size,size,C.dust,null);
        g.beginPath();g.arc(0,0,size,-1.8,-.15);
        paint(null,C.dustLine,w);
      } else {
        oval(0,0,size,size*.92,C.dust,C.dustLine,w);
      }
    });
    g.restore();
  }
}

function courier(t) {
  const pose=poseAt(t);
  // Swap layers while the moving edge is clear of the hat or bag.
  const overHat=t>=T.cover && t<T.uncover;
  const overBag=t>=T.fall;
  if(!overHat && !overBag) cape(t,pose.neck);
  if(t<T.skid) leg(pose.hip,pose.feet[1],true,t);
  arm(pose,true);
  leg(pose.hip,pose.feet[0],false,t);
  // The return side of the strap passes behind the shirt.
  const back=add(pose.bag,rot([-7,-8],pose.tilt));
  strap(pose.neck,add(lerp(pose.neck,back,.5),[-2,1]),back);
  shirt(pose);
  satchel(pose);
  if(overBag) cape(t,pose.neck);
  head(pose,t);
  if(overHat) cape(t,pose.neck);
  collar(pose);
  arm(pose,false);
}

export async function setup(ctx) {
  width=ctx.width;
  height=ctx.height;
  unit=height/CAM.height;
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  canvas.style.cssText='width:100%;height:100%;display:block';
  ctx.stage.replaceChildren(canvas);
  g=canvas.getContext('2d',{alpha:false});
  g.lineJoin='round';g.lineCap='round';
}

export function renderAt(t) {
  g.setTransform(1,0,0,1,0,0);
  g.fillStyle=C.paper;g.fillRect(0,0,width,height);
  g.setTransform(unit,0,0,unit,width*.5-unit*CAM.centerX,0);
  line([CAM.centerX-width/unit,CAM.ground],[CAM.centerX+width/unit,CAM.ground],C.line,1.12);
  drawDust(t);
  courier(t);
}
