// Coordinates are in a 480-unit-wide drawing field. Angles are radians.
const CONFIG = {
  field: { width: 480, floor: 232, outline: 1.45 },
  palette: {
    paper: '#f9f6ed', horizon: '#8bc2b8', ink: '#161214', hair: '#100f10',
    skin: '#ffebaa', farSkin: '#f2d995', mint: '#68cfc6', darkMint: '#48afa9',
    shorts: '#60c6bd', farShorts: '#389c98', scarlet: '#fa3020', fold: '#bd201b',
    lining: '#d72019', sunlit: '#ff5636', shadow: '#92b9af',
    shoe: '#f63320', farShoe: '#d3291b', sock: '#fffdf7', sole: '#f6f5ed',
    leather: '#714314', leatherDark: '#512e10', leatherLight: '#8d5623',
    brass: '#ffc557', puff: '#fffefb', puffLine: '#92ada9',
    capLight: '#9be3d5', shade: '#5e3d36', scuff: '#79aba4'
  },
  beats: {
    notice: 1.56, leap: 1.74, brake: 2.03, brace: 2.37, stop: 2.87,
    crest: 3.24, fall: 3.92, swing: 4.39, settle: 4.94
  },
  camera: { startX: 129, trackingSpeed: 46, release: 1.75, skidTravel: 77 },
  gait: { step: .29, travel: 88, thigh: 36, shin: 36, arm: 25, forearm: 23 },
  cape: { flutter: .34, ridges: [.295, .585, .813] },
  dust: { strideLife: .54, skidLife: .78 }
};
const {palette: P, beats: T, camera: CAM, gait: G, field: FIELD} = CONFIG;
const TAU = 2 * Math.PI;
const {sin, cos, atan2, hypot, min, max, abs} = Math;
let ctx2d, canvas, scale;
const clamp = a => max(0, min(1, a));
const lerp = (a,b,k) => a + (b-a)*k;
function ramp(a,b,t) {
  const u = clamp((t-a)/(b-a));
  return u*u*(3-2*u);
}
function blend(a,b,k) { return a.map((v,i) => lerp(v,b[i],k)); }
function turn(x,y,r) { return [cos(r)*x-sin(r)*y, sin(r)*x+cos(r)*y]; }
function add([x,y],[u,v]) { return [x+u,y+v]; }
function shift([x,y],[u,v],k) { return [x+u*k,y+v*k]; }
function at([x,y],a,l) { return [x+l*sin(a), y+l*cos(a)]; }

// Shape-preserving cubic Hermite interpolation. Each column can reverse at
// its own key without a stray bounce in a neighboring channel.
function sample(keys,t) {
  if(t <= keys[0][0]) return keys[0].slice(1);
  let i = 0;
  while(i+1 < keys.length && t > keys[i+1][0]) i++;
  if(i+1 === keys.length) return keys[i].slice(1);
  const a=keys[i], b=keys[i+1], dt=b[0]-a[0], u=(t-a[0])/dt;
  const out=[];
  for(let j=1;j<a.length;j++){
    const d=(b[j]-a[j])/dt;
    const tangent = (p,q) => p*q <= 0 ? 0 : 2*p*q/(p+q);
    const prev=keys[i-1], next=keys[i+2];
    const l=prev ? tangent(d,(a[j]-prev[j])/(a[0]-prev[0])) : 0;
    const r=next ? tangent(d,(next[j]-b[j])/(next[0]-b[0])) : 0;
    out.push(lerp(a[j],b[j],u*u*(3-2*u)) + dt*u*(1-u)*((1-u)*l-u*r));
  }
  return out;
}
function paint(d,fill,stroke=P.ink,width=FIELD.outline){
  const p=typeof d==='string' ? new Path2D(d) : d;
  if(fill){ctx2d.fillStyle=fill;ctx2d.fill(p);}
  if(stroke && width>0){ctx2d.strokeStyle=stroke;ctx2d.lineWidth=width;ctx2d.stroke(p);}
}
function line(d,w=1.25,c=P.ink){paint(d,null,c,w);}
function oval(x,y,rx,ry,fill,stroke=null,w=1.3){
  const p=new Path2D(); p.ellipse(x,y,rx,ry,0,0,TAU); paint(p,fill,stroke,w);
}
function local([x,y],r,draw) {
  ctx2d.save(); ctx2d.translate(x,y); ctx2d.rotate(r); draw(); ctx2d.restore();
}
function poly(points) {
  const p=new Path2D(); p.moveTo(...points[0]);
  for(let i=1;i<points.length;i++) p.lineTo(...points[i]);
  return p;
}

// Screen travel and travel on the ground are separate. A discarded dust
// puff has a fixed world position even as the tracking camera slows down.
function travel(t) {
  const speed=G.travel/G.step, length=T.stop-T.brake;
  const v=2*CAM.skidTravel/length;
  const releaseTime=T.brake-CAM.release;
  const f=clamp((t-CAM.release)/releaseTime);
  const screen=CAM.startX+CAM.trackingSpeed*min(t,T.brake)
    +(v-CAM.trackingSpeed)*releaseTime*f*f/2;
  const u=clamp((t-T.brake)/length), ease=u*(2-u);
  return [screen+CAM.skidTravel*ease, speed*(min(t,T.brake)+length*ease/2)];
}

// Hip offset, hip height, spine lean, skull tilt, satchel angle.
const BODY = [
  [T.notice,0,62,.30,-.04,.12],
  [1.69,0,65,.22,-.15,.21],
  [T.leap,0,66,.10,-.18,.17],
  [1.81,0,59,.03,-.14,.10],
  [1.93,0,73,-.20,-.25,-.13],
  [T.brake,0,63,-.36,-.29,-.18],
  [2.14,-4,52,-.55,-.41,-.34],
  [T.brace,-3,61,-.41,-.32,.15],
  [2.62,-2,60,-.37,-.27,-.04],
  [2.78,1,61,-.27,-.18,.03],
  [T.stop,7,55,-.08,-.04,-.12],
  [3.05,18,58,.26,.23,-.42],
  [3.16,19,55,.27,.045,-.27],
  [3.37,17,61,.13,-.37,.08],
  [3.63,21,72,-.11,-.46,.04],
  [3.83,23,77,-.09,-.24,.20],
  [4.04,21,73,.08,.08,.02],
  [4.37,22,79,.035,-.09,.09],
  [4.65,21,77,.03,-.035,.055],
  [T.settle,21,78,.04,-.055,.07]
];
const BOUNCE = [[0,68],[.24,59],[.43,61],[.62,68],[.81,74],[1,68]];
function body(t) {
  const step=t/G.step, p=step%1;
  const run=[0,sample(BOUNCE,p)[0],.285+.04*sin(TAU*p),-.04+.047*sin(TAU*(p-.09)),
    .17+.19*sin(TAU*(p+.07))];
  const [dx,h,lean,head,bag]=blend(run,sample(BODY,t),ramp(T.notice,T.leap,t));
  const hip=[travel(t)[0]+dx,FIELD.floor-h];
  const torso=(x,y)=>add(hip,turn(x,y,lean));
  const overhead=ramp(2.84,3.17,t)*(1-ramp(3.49,3.82,t));
  return {hip,dx,h,lean,head,bag,torso,step,overhead};
}

// Shoe space pivots are on the rubber sole. This keeps a heel or toe in
// contact during the roll through stance and the long sliding heel plant.
function sole(x,angle) {
  const pivot=angle>0 ? 16 : -8;
  const [sx,sy]=turn(pivot,11,angle);
  return [x+pivot-sx,sy,angle];
}
const SWING = [
  [.53,...sole(24-.53*G.travel,.41)], [.62,...sole(24-.62*G.travel,.78)],
  [.84,-48,37,1.12], [1.04,-47,48,1.35], [1.23,-29,44,1.27],
  [1.46,-1,31,.91], [1.67,27,26,.25], [1.84,40,20,-.31],
  [2,...sole(24,-.22)], [2.12,24-.12*G.travel,11,0]
];
const FAR_PLANT = [
  [1.75,-45,45,1.29], [1.85,-8,47,1.03], [1.95,36,32,-.22],
  [2.005,49,19,-.48], [T.brake,...sole(55,-.47)],
  [2.13,...sole(61,-.53)], [T.brace,...sole(57,-.41)], [2.68,...sole(51,-.33)],
  [T.stop,...sole(46,-.12)], [2.98,...sole(46,0)]
];
const NEAR_PLANT = [
  [1.86,...sole(-12,0)], [1.92,...sole(-30,.78)], [2,-33,34,1.09],
  [2.10,-20,26,.96], [2.21,...sole(-7,.51)], [T.brace,...sole(-7,.33)],
  [2.53,...sole(-7,.19)], [2.66,...sole(-7,0)], [T.stop,...sole(-7,0)],
  [3.10,...sole(-7,.51)], [3.36,...sole(-7,.39)], [3.51,...sole(-7,.62)],
  [3.65,6,28,.68], [3.78,14,18,.21], [3.88,...sole(11,0)]
];
function leg(t,b,near) {
  const p=(b.step+(near?0:1))%2;
  const roll = -.22*(1-ramp(0,.17,p))+.78*ramp(.44,.62,p);
  const run = p < .62 ? sole(24-p*G.travel,roll) : sample(SWING,p);
  const plant=sample(near?NEAR_PLANT:FAR_PLANT,t);
  const mix=near?ramp(1.92,2,t):ramp(T.leap,1.86,t);
  const [x,height,angle]=blend(run,plant,mix);
  const hip=add(b.hip,[near?-3:3,0]);
  const clearance=max(height,sole(0,angle)[1]);
  const foot=[b.hip[0]-b.dx+x,FIELD.floor-clearance];
  const vx=foot[0]-hip[0],vy=foot[1]-hip[1], d=max(.1,hypot(vx,vy));
  const along=(d*d+G.thigh**2-G.shin**2)/(2*d);
  const bend=Math.sqrt(max(0,G.thigh**2-along**2));
  const knee=add(hip,[(vx*along+vy*bend)/d,(vy*along-vx*bend)/d]);
  return {foot,angle,hip,knee,near};
}
function shoe(point,angle,near) {
  local(point,angle,()=>{
    paint('M-7 -3 Q-2 -1 5 -5 L10 1 Q18 2 18 9 L-7 9 Q-9 4 -7 -3Z',near?P.shoe:P.farShoe);
    paint('M-7 -2 L-3 -1 Q-1 2 -1 8 L-7 8Z',P.sock,P.ink,1.05);
    paint('M11 2 Q18 3 18 8 L10 8 Q9 5 11 2Z',P.sock,P.ink,1.1);
    paint('M-8 7.3 Q7 8.5 18 7 L18 9 L16 11 H-8Z',P.sole);
    line('M4 -1 L7 -2 M6 .9 L9 -.1 M8 3 L10 2',1.05);
  });
}
function drawLeg({hip,knee,foot,angle,near}) {
  const tube=poly([hip,knee,foot]);
  line(tube,16.2);
  line(tube,13.3,near?P.skin:P.farSkin);
  const [dx,dy]=[foot[0]-knee[0],foot[1]-knee[1]];
  const l=hypot(dx,dy);
  local(foot,atan2(-dx,dy),()=>{
    const top=-min(20,l*.58);
    paint(`M-6.4 1 L-7.1 ${top} Q0 ${top+1} 7.1 ${top} L6.4 1Z`,P.sock);
    line(`M-6.6 ${top+3} q6.5 1 13.2 0`,1);
    for(let i=-5;i<=5;i+=2.6) line(`M${i} ${top+4.5}v1`,.72);
  });
  shoe(foot,angle,near);
  local(hip,atan2(hip[0]-knee[0],knee[1]-hip[1]),()=>{
    paint('M-11 -5 Q-13 1 -11 12 L-11 24 Q-1 22.4 11 24 L11 6 Q12 -9 6 -10 L-8 -9Z',
      near?P.shorts:P.farShorts);
  });
}

// A cloth panel with two cubic rails from the collar to opposite corners
// of the hem. The outer corner leads on the upswing. The other corner
// lingers in front of the face as the cape starts to drop.
//        time   lower rail controls   corner B   corner F    return controls  hem bow
const CAPE = [
  [1.74,     -39,20, -76,32,    -109,  3,  -73,-52,   -39,-51, -33, -4, 11],
  [1.99,     -40, 4, -78,32,    -110, 10,  -75,-42,   -38,-53, -38,  1, 12],
  [2.14,     -41, 8, -84, 5,    -108,-19,  -54,-67,   -30,-58, -23, -5, 14],
  [T.brace,  -26,23, -82,26,    -104,-40,    7,-71,   -18,-61, -29,-27, 12],
  [2.59,     -32,23, -91, 7,    -102,-46,   12,-73,   -16,-62, -30,-23, 13],
  [2.78,     -37,16, -90, 0,     -94,-59,   22,-72,    -8,-65, -25,-26, 15],
  [T.stop,   -46,11, -87,-14,    -81,-73,   37,-71,     7,-66, -19,-33, 16],
  [3.04,     -60,-6, -69,-67,    -24,-98,   82,-44,    39,-76, -36,-44, 21],
  [T.crest,  -79,-17,-33,-108,    30,-99,   88, 21,    69,-77, -55,-63, 37],
  [3.38,     -88,-17,-20,-105,    43,-89,   81, 36,    80,-82, -66,-69, 40],
  [3.55,     -78, -9,-63,-76,     -7,-93,   91,  4,    41,-76, -59,-51, 32],
  [3.73,     -36, 9, -89,-19,    -76,-56,   45,-69,    13,-69, -21,-28, 17],
  [T.fall,   -24,22, -51,42,     -98, 17,  -49,-67,   -43,-48, -37, -7, 17],
  [4.11,      -5,29, -24,70,     -67, 67,  -92,  8,   -54, 19, -46,-10, 13],
  [T.swing,    5,25,  11,68,       1, 99,  -53, 79,   -36, 55, -40,  6, 10],
  [4.65,       0,23,  -7,74,     -27, 95,  -74, 62,   -45, 51, -40,  5, 11],
  [4.84,       3,25,   0,73,     -13, 99,  -62, 76,   -39, 57, -39,  6, 10],
  [5,          2,25,  -3,73,     -17, 98,  -64, 73,   -40, 56, -39,  6, 10]
];
function cape(t,b) {
  const flutter=TAU*t/CONFIG.cape.flutter;
  const wave=sin(flutter), trail=sin(flutter-1.7);
  const air=[-38,17+7*wave, -75,38+11*trail, -111+4*trail, 9-12*wave,
    -77-6*wave,-49-7*wave, -50,-55+11*trail, -34,-4+6*wave, 12];
  const a=blend(air,sample(CAPE,t),ramp(1.71,2.03,t));
  const c1=a.slice(0,2), c2=a.slice(2,4), B=a.slice(4,6), F=a.slice(6,8);
  const c3=a.slice(8,10), c4=a.slice(10,12);
  const length=hypot(F[0]-B[0],F[1]-B[1]);
  const U=[(F[0]-B[0])/length,(F[1]-B[1])/length], V=[U[1],-U[0]];
  const hem=u=>shift(blend(B,F,u),V,4*u*(1-u)*a[12]);
  const collar=b.torso(-7,-43);
  const lifted=ramp(T.brake,T.brace,t)*(1-ramp(3.78,4.19,t));
  const curl=ramp(3.01,T.crest,t)*(1-ramp(3.43,3.74,t));
  local(collar,0,()=>{
    const cloth=new Path2D();
    cloth.moveTo(0,0);
    cloth.bezierCurveTo(...c1,...c2,...blend(B,c2,.22*curl));
    cloth.quadraticCurveTo(...B,...blend(B,hem(.12),.62*curl));
    const folds=[];
    const width=min(1,length/79);
    for(const u of CONFIG.cape.ridges) {
      const corner=hem(u);
      const tip=shift(corner,V,5*width);
      const tuck=shift(shift(corner,U,-4*width),V,-4*width);
      const inner=shift(shift(corner,U,2*width),V,-2*width);
      cloth.quadraticCurveTo(...shift(hem(u-.13),V,-3.2),...tuck);
      cloth.quadraticCurveTo(...shift(tip,U,-1.5),...tip);
      folds.push({u,tip,tuck,inner});
    }
    const edge=shift(hem(.90),V,-4.5+curl*6);
    const end=shift(blend(F,c3,.16*curl),V,-6*curl);
    cloth.quadraticCurveTo(...edge,...blend(F,edge,.68*curl));
    cloth.bezierCurveTo(...F,...shift(F,V,-8*curl),...end);
    cloth.bezierCurveTo(...c3,...c4,0,0);
    cloth.closePath();
    paint(cloth,P.scarlet,null);
    ctx2d.save();
    ctx2d.clip(cloth);
    // A strip of lining turns into view as the hem rolls over the cap.
    const lining=new Path2D();
    lining.moveTo(...end);
    lining.bezierCurveTo(...c3,...c4,0,0);
    lining.bezierCurveTo(...shift(c4,U,-4-6*curl),
      ...shift(shift(c3,U,-7-10*curl),V,19*curl),...end);
    paint(lining,P.lining,null);
    for(const {u,tip,tuck,inner} of folds){
      const triangle=poly([tuck,tip,inner,tuck]);
      paint(triangle,P.fold,P.ink,1.12);
      // Each dark crease is a partial isocurve, tapered at its free end.
      const h=shift(blend(c2,c3,u),U,-9*width);
      const k=shift(blend(c1,c4,u),U,-7*width);
      const span=.42+.13*sin(Math.PI*u)+.04*lifted;
      const ridge=Array.from({length:21},(_,j)=>{
        const f=j/20, q=span*f, s=1-q;
        const bend=width*sin(f*TAU)*s*(2.9+1.2*sin(flutter-u*5)*(1-ramp(1.7,2,t)));
        return shift([0,1].map(i=>s*s*s*tip[i]+3*s*s*q*h[i]+3*s*q*q*k[i]),U,bend);
      });
      // The sun-facing side of each pleat broadens on the upswing.
      const light=poly(ridge), curve=poly(ridge);
      for(let j=19;j>=0;j--) {
        const f=j/20;
        light.lineTo(...shift(ridge[j],U,(4+4*lifted+3*curl)*width*sin(f*Math.PI)));
        curve.lineTo(...shift(ridge[j],U,1.55*(1-f**4)));
      }
      paint(light,P.sunlit,null);
      paint(curve,P.ink,null);
    }
    ctx2d.restore();
    paint(cloth,null);
  });
}

// Absolute angles measured forward from the downward vertical.
//       time    near arm     far arm     near/far wrist rotations
const ARMS = [
  [1.60,   .51,1.94,  -.68,.73,    0,0],
  [T.leap,-1.17,.25,  1.18,2.54,   0,0],
  [1.86,  -.14,1.61,   .03,1.94,   0,0],
  [2.01,  1.12,2.19,  -.96,.18,   .22,.07],
  [2.12,  -.10,1.44,   .50,2.12,  .03,-.29],
  [2.24,  -.94,-.33,   .86,1.98,  .20,-.54],
  [T.brace,-.98,-.61,  1.00,1.82,  .24,-.72],
  [2.56, -1.02,-.71,   .94,1.78,   .09,-.59],
  [2.77,  -.81,-.43,  1.24,1.94,  .06,-.51],
  [T.stop,-.52,.49,   1.18,1.64,  -.08,-.24],
  [2.96,  -.19,1.28,  1.12,1.74,  -.08,-.29],
  [3.06,   .31,1.47,  1.06,1.93,  -.08,-.36],
  [T.crest,.51,1.59,  1.25,2.14,   .07,-.31],
  [3.37,   .17,1.46,  1.05,2.15,   .08,-.26],
  [3.51,  -.35,1.17,   .84,1.86,   .04,-.20],
  [3.63,  -.53,.32,    .65,1.54,   .03,-.09],
  [3.96,  -.72,-.15,   .40,.96,    .05,.10],
  [4.23,  -.29,.52,    .17,.62,   -.02,.01],
  [4.49,  -.51,.26,    .32,.74,    .10,.04],
  [T.settle,-.43,.33,  .26,.67,    .08,0]
];
function arms(t,b) {
  const c=cos(Math.PI*(b.step+.045)), lift=1.47+.32*(1-c*c);
  const run=[-.14-1.25*c,lift-.98*c,-.14+1.25*c,lift+.98*c,0,0];
  return blend(run,sample(ARMS,t),ramp(1.67,1.83,t));
}
function hand(t,point,r,skin) {
  const open=ramp(1.86,2.085,t)*(1-ramp(3.52,4.11,t));
  local(point,r,()=>{
    if(open<.08) {
      paint('M-2 -4 Q1 -7 5 -6 Q8 -6 8 -4 Q12 -4 11 -1 L10 4 Q9 7 5 6 L0 5 L-2 4',skin);
      line('M8 -4 Q8 -1 4 -1 L3 -2 M7 3 L10 3',1.04);
    } else {
      // Fan the fingers. Their rounded contour stays joined at the palm.
      ctx2d.scale(.74+.26*open,.68+.32*open);
      paint('M-2 -4 Q2 -5 5 -8.5 C7 -11 9 -9 8 -7 L6 -4 L13 -5.8 C16 -6.4 16.4 -3.7 14 -3 L10 -1.6 L16 -2 C18.5 -2 18.5 .8 16 1 L10 1.7 L14.5 2.1 C17 2.5 16.6 5 14.2 5 L9 4.5 L12 5.7 C14 6.8 13 9 10.8 8.2 L4 6 Q1 5 -2 4',skin,P.ink,1.23);
    }
  });
}
function arm(t,b,a,near) {
  const i=near?0:2, skin=near?P.skin:P.farSkin;
  const shoulder=b.torso(near?-5:6,-36);
  const elbow=at(shoulder,a[i],G.arm), wrist=at(elbow,a[i+1],G.forearm);
  const path=poly([shoulder,elbow,wrist]);
  line(path,12.1);
  line(path,9.35,skin);
  hand(t,wrist,Math.PI/2-a[i+1]+a[near?4:5],skin);
  const sleeve='M-8 -3 C-9 3 -9 11 -10 17 L10 17 L9 0 Q8 -8 1 -8 Q-5 -8 -8 -3Z';
  local(shoulder,-a[i],()=>paint(sleeve,near?P.mint:P.darkMint));
  if(near) {
    // Erase the seam only inside the torso, retaining the outer contour.
    local(b.hip,b.lean,()=>{
      ctx2d.clip(new Path2D(SHIRT));
      local([-5,-36],-a[i]-b.lean,()=>{
        paint('M-8.3 -2 Q-6 -9 1 -9 Q9 -9 9.3 1 L5 4 L-6 4Z',P.mint,null);
      });
    });
  }
}
const SHIRT='M-12 -3 L-14 -33 Q-15 -43 -6 -45 L5 -46 Q12 -46 14 -36 L15 -2 Q0 1 -12 -3Z';
function shirt(b){
  local(b.hip,b.lean,()=>{
    paint(SHIRT,P.mint);
    paint('M-11 -4 L-13 -33 Q-6 -28 -5 -16 L-3 -2.5Z',P.darkMint,null);
    paint('M-10 -44 Q-4 -49 7 -47 L9 -42 Q3 -39 -9 -41Z',P.scarlet);
  });
}
function satchel(b){
  const center=add(b.hip,[-24-14*sin(b.bag),5+3*cos(2*b.bag)]);
  const from=b.torso(6,-44), to=add(center,turn(9,-10,b.bag));
  const cp=b.torso(2,-26);
  const strap=new Path2D();
  strap.moveTo(...from);
  strap.quadraticCurveTo(...cp,...to);
  line(strap,4.3);
  line(strap,1.85,P.leather);
  local(center,b.bag,()=>{
    paint('M-13 -12 L12 -12 L14 -10 L14 12 L-13 13Z',P.leatherDark);
    paint('M-13 -12 L10 -12 L10 13 L-13 13Z',P.leather);
    paint('M-13 -12 L10 -12 L10 -3 Q9 -1 6 -1 L-10 -1 Q-13 -1 -13 -4Z',
      P.leatherLight,P.ink,1.15);
    line('M-11 -10.3 H8',1,P.leather);
    paint('M-12 0 H9 L9 2.5 L-12 1Z',P.leatherDark,null);
    paint('M-3 -3 L1 -3 L1 1 L-3 1Z',P.brass,P.ink,1);
  });
}

function head(t,b){
  const lean=b.lean;
  const nod=(1-ramp(T.notice,T.leap,t))*sin(TAU*(b.step-.19));
  const center=b.torso(1.9,-60.7+nod*.95);
  const lookUp=ramp(3.08,3.32,t)*(1-ramp(3.62,4.00,t));
  const startled=ramp(T.notice,1.84,t)*(1-ramp(3.69,4.16,t));
  const blink=(a,d)=>max(0,1-abs(t-a)/d);
  const close=max(blink(.91,.067),blink(2.15,.084),blink(3.06,.112),blink(4.06,.079));
  const eyeHeight=max(.12,(1.76+.47*startled)*(1-1.36*close));
  const smile=ramp(4.04,4.41,t);
  const capBounce=.025*nod+sample([[1.96,0],[2.16,.13],[2.32,-.064],[2.6,0],
    [2.85,0],[3.10,.14],[3.33,-.025],[3.72,.018],[4.11,0]],t)[0];
  local(b.torso(0,-45),lean,()=>{
    paint('M-5 2 L-6 -10 L6 -10 L6 2Z',P.skin);
    paint('M-10 -2 Q-4 2 8 0 L9 4 Q1 6 -10 3Z',P.scarlet);
  });
  local(center,b.head,()=>{
    const face=new Path2D('M-14 -3 C-13 -12 -6 -15 2 -14 C11 -14 15 -7 15 1 C15 9 10 14 2 14.5 C-7 15 -15 10 -14 -3Z');
    paint(face,P.skin);
    // The visor casts a small wedge. The cape sweeps a second shade over it.
    ctx2d.save();
    ctx2d.clip(face);
    ctx2d.globalAlpha=.16;
    local([0,0],capBounce,()=>paint('M-10 -15 H18 V-6 Q9 -1 -10 1Z',P.shade,null));
    ctx2d.globalAlpha=.14*b.overhead;
    const edge=-7+15*b.overhead;
    paint(`M-17 -16 H17 V${edge-5} Q1 ${edge+2} -17 ${edge}Z`,P.shade,null);
    ctx2d.restore();
    paint('M-14 3 C-18 -3 -14 -14 -6 -15 L7 -14 Q5 -6 -2 -6 Q0 -4 -1 -1 L-5 2 Q-3 7 -7 11 C-13 9 -15 6 -14 3Z',P.hair);
    paint('M-2 1 C-5 -4 -10 -1 -8 3 Q-7 6 -4 6',P.skin,P.ink,1.2);
    const ex=9.4-.55*lookUp, ey=-.52-2.15*lookUp;
    if(eyeHeight<.6) line('M7.4 .4 Q9 -1.3 11.2 .2',1.55);
    else oval(ex,ey,1.12,eyeHeight,P.hair);
    if(startled>.05)
      line(`M6.9 ${-3.8-startled*1.9-lookUp}q1.8 -1.35 3.7 -.5`,1.12);
    if(startled>.49) oval(10.4,6.2,1.33,1.95*startled,P.ink);
    else line(`M6.9 6.6 q2.1 ${.65+2*smile} 4.6 ${-.3-1.1*smile}`,1.12);
    local([0,0],capBounce,()=>{
      // The crown and peak move on the same pivot as the headband.
      const crown='M-18 -4 Q-15 -10 -10 -12 C-5 -15 2 -24 8 -23 C12 -22 11 -17 6 -13 L-13 -4Z';
      paint(crown,P.mint);
      ctx2d.globalAlpha=.65*b.overhead;
      paint(crown,P.darkMint,null);
      ctx2d.globalAlpha=1-b.overhead;
      paint('M-6 -13 Q4 -23 8 -21.7 Q5 -21 3 -18Z',P.capLight,null);
      ctx2d.globalAlpha=1;
      paint('M-15 -4 Q1 -10 17 -10 Q21 -10 18 -8 L-4 -4 L-14 -1Z',P.hair);
      paint('M-19 -5 Q-8 -9 6 -15 L9 -10 L-15 -1 Q-19 0 -19 -5Z',P.mint);
    });
  });
}

// A single broken circle and its little inward curl form each dust cel.
// Birth time, position on ground, drift back, lift, radius, lifetime, drift exponent.
const PUFFS=[];
for(let i=-2;i<=5;i++){
  PUFFS.push([G.step*(i+.615),-14,10,17+4*(i&1),8+2*(i&1),CONFIG.dust.strideLife]);
}
PUFFS.push(
  [T.brake+.006,46,122,33,17.5,.98,4],
  [T.brake+.166,36,31,12,6.4,.54],
  [2.203,-7,78,21,14,CONFIG.dust.skidLife],
  [2.434,-13,35,12,6.9,.60],
  [2.619,-12,49,24,9,.68],
  [2.764,-11,29,10,5.5,.54]
);
function dust(t) {
  const [x,ground]=travel(t);
  for(const [birth,offset,drift,rise,r,life,exponent=2] of PUFFS) {
    const u=(t-birth)/life;
    if(u<0||u>=1) continue;
    const spread=1-(1-u)**2;
    const radius=r*(.18+.82*(1-(1-u)**3));
    // The first heel strike kicks dust back along the ground before it rises.
    const carry=1-(1-u)**exponent;
    const px=x+offset-(ground-travel(birth)[1])-drift*carry;
    const py=FIELD.floor-radius-1-rise*spread;
    local([px,py],-.78*spread+offset*.057,()=>{
      ctx2d.globalAlpha=(1-ramp(.51,1,u))*.96;
      const d=new Path2D();
      d.arc(0,0,radius,1.87,TAU+1.87);
      d.bezierCurveTo(-radius*.62,radius*.76,-radius*.41,radius*.49,-radius*.24,radius*.51);
      paint(d,P.puff,P.puffLine,1.16);
    });
  }
  if(t<T.brake || t>T.stop+.28) return;
  for(const [delay,offset,dy,lifetime] of [[0,46,-1,.99],[.04,36,-3,.76],[.18,-7,1,.91],[.24,-13,-3,.69]]){
    const start=T.brake+delay, u=(t-start)/lifetime;
    if(u<0 || u>1) continue;
    const dist=(ground-travel(start)[1])*(1-ramp(.55,1,u));
    const y=FIELD.floor+dy;
    const end=x+offset;
    const mark=poly([[end-dist,y],[end-4,y-1.25],[end,y],[end-dist*.6,y+.48]]);
    ctx2d.save();
    ctx2d.globalAlpha=.82*ramp(0,.06,u)*(1-ramp(.6,1,u));
    paint(mark,P.scuff,null);
    ctx2d.restore();
  }
}

function groundShadow(b,front,back){
  const gap=({foot,angle})=>FIELD.floor-foot[1]-sole(0,angle)[1];
  const air=ramp(0,10,min(gap(front),gap(back)));
  const center=lerp(b.hip[0],(front.foot[0]+back.foot[0])/2,.6);
  ctx2d.save();
  ctx2d.globalAlpha=.23-.12*air;
  oval(center+3,FIELD.floor+.5,45-6*air,2.2,P.shadow);
  for (const foot of [front,back]) {
    const [x]=foot.foot;
    const a=foot.angle;
    ctx2d.globalAlpha=.38*(1-ramp(0,6,gap(foot)));
    oval(x+4+6*sin(a),FIELD.floor+.45,14-6*abs(sin(a)),1.4,P.shadow);
  }
  ctx2d.restore();
}

export async function setup(ctx) {
  canvas=document.createElement('canvas');
  canvas.width=ctx.width;
  canvas.height=ctx.height;
  canvas.style.cssText='display:block;width:100%;height:100%';
  ctx.stage.replaceChildren(canvas);
  ctx2d=canvas.getContext('2d',{alpha:false});
  scale=min(ctx.width/FIELD.width,ctx.height/270);
}

export function renderAt(t) {
  const c=ctx2d;
  c.setTransform(1,0,0,1,0,0);
  c.fillStyle=P.paper;
  c.fillRect(0,0,canvas.width,canvas.height);
  c.setTransform(scale,0,0,scale,(canvas.width-scale*FIELD.width)/2,(canvas.height-scale*270)/2);
  c.lineCap='round';
  c.lineJoin='round';
  const b=body(t), a=arms(t,b);
  const farLeg=leg(t,b,false), nearLeg=leg(t,b,true);
  groundShadow(b,farLeg,nearLeg);
  line(`M-480 ${FIELD.floor}H960`,1.37,P.horizon);
  dust(t);
  cape(t,b);
  arm(t,b,a,false);
  drawLeg(farLeg);
  drawLeg(nearLeg);
  shirt(b);
  satchel(b);
  arm(t,b,a,true);
  head(t,b);
}
