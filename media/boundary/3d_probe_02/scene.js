// All distances are in a 400-unit wide, orthographic tank.
const CONFIG = {
  camera: { width: 400, surface: 29, axis: -4 },
  beats: {
    contact: 0.055,
    plunge: 0.45,
    exit: 1.04,
    unfurl: 1.85,
    dilution: 1.55,
    end: 5
  },
  palette: {
    water: [17, 22, 26],
    glass: [213, 221, 224],
    rim: [228, 241, 249],
    ink: [0.5, 0.5, 0.7],
    scatter: [131, 134, 130]
  },
  seed: 7483,
  // center depth, lateral spread, roll height, thickness, number of lobes
  curtains: [
    [151, 64, 53, 8, 9],
    [212, 79, 49, 11, 11],
    [280, 99, 53, 15, 10]
  ],
  surfaceRadius: 96,
  // side, tip depth, reach, rise, curl radius, onset, camera depth
  scrolls: [
    [-1, 88, 78, 55, 11, 0.29, -27],
    [ 1, 101, 78, 46, 12, 0.32, -18],
    [-1, 163, 114, 44, 16, 0.75, -36],
    [ 1, 149, 99, 45, 15, 0.64, -42]
  ],
  innerRolls: [
    // offset angle, depth at root, radius, lift, delay
    [3.24, 111, 51, 61, 0.31],
    [0.26, 118, 57, 54, 0.46],
    [4.02, 119, 50, 52, 0.37],
    [5.51, 113, 48, 67, 0.54],
    [1.49, 114, 44, 55, 0.29]
  ],
  opacity: 1.14,
  turbulence: 0.54
};

let renderer, scene, camera, volume, uniforms, lobes;
const PI2 = 2 * Math.PI;
const { sin, cos, exp, sqrt, floor, ceil, min, max } = Math;
const clamp = x => min(1, max(0, x));
function smooth(a, b, x) {
  const f = clamp((x-a)/(b-a));
  return f*f*(3-2*f);
}
const rise = (t, scale) => 1-exp(-max(0,t)/scale);

// z increases away from the lens. The first slices above the surface
// allow the incident stream to meet its underwater continuation.
const NX = 184, NY = 152, NZ = 128, S = 1.65, SLICE = NX*NY;
const density = new Float32Array(SLICE*NZ);
const rgba = new Uint8Array(SLICE*NZ*4);
const TOP = 40;
const transmission = new Float32Array(256);
for (let i=0; i<256; i++) transmission[i] = exp(-i*0.0049);

// Compact, smooth particle kernel. Adding concentration before computing
// extinction lets the separate strands coalesce without hard intersections.
function deposit(x,y,z,rx,ry,rz,mass) {
  if (mass<=0 || y-ry>NY*S-TOP) return;
  x=x/S+NX/2; y=(y+TOP)/S; z=z/S+NZ/2;
  rx/=S; ry/=S; rz/=S;
  const ax=1/(rx*rx), ay=1/(ry*ry), az=1/(rz*rz);
  for(let k=max(0,ceil(z-rz)); k<=min(NZ-1,z+rz); k++) {
    const v=1-(k-z)*(k-z)*az;
    const dy=ry*sqrt(max(0,v));
    for(let j=max(0,ceil(y-dy)); j<=min(NY-1,y+dy); j++) {
      const h=v-(j-y)*(j-y)*ay;
      const dx=rx*sqrt(max(0,h)), off=k*SLICE+j*NX;
      const end=min(NX-1,floor(x+dx));
      for(let i=max(0,ceil(x-dx)); i<=end; i++){
        const w=h-(i-x)*(i-x)*ax;
        density[off+i]+=mass*w*w;
      }
    }
  }
}

// Vary the scallops continuously around each toroidal roll.
function buildLobes(random) {
  return CONFIG.curtains.map(([, , , , count]) =>
    Array.from({length:count}, (_,i)=>({
      angle:(i+0.38+random()*0.46)*PI2/count,
      reach:0.79+0.26*random(),
      lift:0.55+0.7*random(),
      width:0.7+0.58*random(),
      twist:random()-0.5,
      phase:random()*PI2
    })));
}

// A descending sheet turns outward, rolls back upward, then folds
// into itself. The faster-moving crests stretch the sheet between them.
function curtain(index, age, slow) {
  const [depth,spread,height,size,n] = CONFIG.curtains[index];
  const t = age - index*0.12;
  if(t<=0) return;
  const drop=rise(t,[0.46,0.56,0.63][index]);
  const d=depth*(0.88*drop+0.12*slow);
  const open=rise(t,0.39+index*0.24);
  const radius=spread*(0.53*open+0.47*slow);
  const roll=rise(t,0.8+index*0.34);
  const scale=0.15+0.85*rise(t,0.35);
  const thick=size*scale;
  const drift=-6*slow+3*sin(d*0.037);
  const sectors=lobes[index];
  for(let i=0;i<n;i++) {
    const l=sectors[i], next=sectors[(i+1)%n];
    const da=next.angle+(i===n-1?PI2:0)-l.angle;
    for(let strand=0;strand<9;strand++){
      const f=strand/9, mix=smooth(0,1,f);
      const crest=Math.pow(0.5+0.5*cos(PI2*f),1.4);
      const a=l.angle+da*f+index*0.54+0.23*slow;
      const reach=(l.reach+(next.reach-l.reach)*mix)*(0.68+0.32*crest);
      const lift=(l.lift+(next.lift-l.lift)*mix)*(0.56+0.44*crest);
      const turn=l.twist+(next.twist-l.twist)*mix;
      const width=l.width+(next.width-l.width)*mix;
      const ripple=sin(17*a+index)+0.55*cos(27*a);
      const R=radius*reach;
      const H=height*roll*lift;
      const loop=thick*(0.65+0.48*crest);
      const bright=0.18+0.82*crest;
      for(let j=0;j<=32;j++){
        const u=min(1,j/18);
        const v=max(0,(j-18)/14);
        const phi=v*(3.9+1.8*slow+0.4*sin(l.phase+slow*4));
        const r=R*(0.12+0.75*smooth(0.1,1,u))
          +loop*sin(phi)*(1-0.46*v)+ripple*2.6*u;
        const y=d+drop*(-52*(1-smooth(0,0.48,u))+9*sin(u*3.5))
          -H*smooth(0.46,1,u)+loop*(1-cos(phi))*(1-0.42*v)
          +open*(5*sin(4*a+index)+2.2*ripple+4*cos(7*a+u*4));
        const theta=a+turn*(u*0.64+v*0.25)*roll+0.065*sin(u*5+a*6+slow*2);
        const b=thick*width*(0.76+0.4*crest+0.26*cos(u*5.8))*(1-0.52*v);
        const weight=(0.13+0.52*bright)*(0.32+0.68*u)*(j>18?0.66:1);
        deposit(drift+r*cos(theta),y,r*sin(theta)*0.82,b,b*1.18,b,weight);
      }
    }
  }
}

// Thin return currents rise behind the outer folds and hook back down.
function innerRolls(time,slow) {
  for(const [a,root,radius,lift,delay] of CONFIG.innerRolls){
    const g=rise(time-delay,0.31);
    if(g<=0) continue;
    const y0=root*(0.84*rise(time,0.38)+0.16*slow);
    for(let i=0;i<=40;i++){
      const u=min(1,i/24), theta=max(0,i-24)*0.31;
      const turn=a+0.21*sin(4*u+a+slow)+0.18*slow;
      const r=g*(12+(radius-12)*u*u+7*sin(theta));
      const y=y0-g*(0.92*lift*sin(1.57*u)-7*(1-cos(theta)));
      const b=g*(10-4.2*u+1.4*cos(u*6+a)-0.42*theta);
      deposit(r*cos(turn)-6*slow,y,r*sin(turn),b,b*1.18,b,0.28*g);
    }
  }
}

// An arched sheet feeds a spiral at its tip. Offset the strands in z
// so the light grazes the rolled lip and catches the inner seam.
function outerRolls(time,slow,front) {
  for(const [side,depth,reach,lift,size,start,z] of CONFIG.scrolls){
    const t=time-start;
    if(t<=0) continue;
    const upper=depth<130;
    const open=rise(t,upper?0.34:0.68);
    const extent=reach*open*(upper?0.90+0.10*slow:0.65+0.35*slow);
    const curl=size*rise(t,0.28);
    const tip=min(front-0.52*lift,depth+9*(1-open)+4*slow);
    const bend=sin(4*slow+z);
    for(let k=-4;k<=4;k++){
      const f=k/4;
      const radius=curl*(1-0.43*f*f+0.09*sin(6*f+z+slow*5));
      for(let i=0;i<=56;i++){
        const u=min(1,i/28), v=max(0,i-28)/28;
        const theta=v*(4.25+2.15*slow+0.55*f);
        const spiral=radius*(1-0.65*v);
        const x=extent*(0.29+0.71*u)+spiral*sin(theta);
        const y=tip+lift*(1-u)**(1.6+0.5*bend)+radius-spiral*cos(theta)
          +3*sin(5*u+side+slow*3)+4*f+1.5*sin(7*f+theta+slow*4);
        const b=curl*(0.37+0.25*(1-u)+0.10*sin(theta+f)-0.12*f*f-0.09*v);
        deposit(side*x-5*slow,y,z*u+curl*f+6*sin(6*u+theta+slow*4),
          b,b*1.08,b,0.42*open);
        // A fine thread peels away from the camera-facing fold.
        if(k===-3){
          const gap=curl*(0.37+0.29*sin(4*u+slow*4))*(1-0.6*v);
          const w=curl*(0.17-0.07*v);
          deposit(side*(x+gap*sin(theta))-5*slow,y-gap*cos(theta),
            z*u-curl*1.34+3*sin(5*u+theta),w,w,w*1.5,0.24*open);
        }
      }
    }
  }
}

function makeInk(time) {
  density.fill(0);
  const B=CONFIG.beats, age=max(0,time-B.contact);
  if(!age) return;
  const fast=age/(B.plunge-B.contact)*0.395;
  const slow=rise(age,B.unfurl)/rise(B.end-B.contact,B.unfurl);
  const plunge=rise(age,B.exit*0.70);
  const front=171*plunge+110*slow;
  const growth=rise(fast,0.23);
  // The leading mass of dye is denser and more bulbous than the wake.
  const head=36*growth;
  deposit(-3,front,0,head*1.36,head*0.91,head,3.2);
  for(let i=0;i<13;i++){
    const a=i*PI2/13;
    const b=head*(0.52+0.16*sin(i*34));
    deposit(head*0.98*cos(a)-3,front+head*0.26*sin(5*a+fast),head*0.72*sin(a),b,b*1.17,b,2);
  }
  const neck=rise(fast,0.14);
  for(let y=-36;y<min(226,front+4);y+=4) {
    const q=max(0,y);
    const r=(10+3*neck+19*smooth(32,112,q)+9*exp(-q/19))*
      (0.85+0.09*sin(y*0.11-fast*2)+0.09*cos(y*0.17+slow*6));
    const x=3.6*sin(y*0.049+slow*5)-4*slow;
    deposit(x,y,1,r,11,r,1.3);
    for(let j=0;j<8;j++){
      const theta=j*PI2/8+0.016*y+0.5*sin(y*0.025-slow*3+j);
      const rr=r*(0.96+0.16*sin(j*17+y*0.056));
      deposit(x+rr*cos(theta),y,rr*sin(theta),r*0.37,9,r*0.37,0.42);
    }
  }
  for(let i=0;i<CONFIG.curtains.length;i++) curtain(i,fast,slow);
  innerRolls(fast,slow);
  outerRolls(fast,slow,front);

  // A thin disk spreads under the meniscus, curling down at its edge.
  const R=CONFIG.surfaceRadius*(0.53*rise(fast,0.54)+0.47*slow);
  const strands=ceil(PI2*CONFIG.surfaceRadius/3);
  for(let i=0;i<strands;i++){
    const a=PI2*i/strands;
    const edge=R*(0.97+0.043*sin(7*a)+0.047*sin(13*a+slow*2));
    const wave=sin(a*16+slow*2)+0.55*cos(a*9);
    for(let j=0;j<=22;j++){
      const u=min(1,j/14), v=max(0,(j-14)/8)*4.5;
      const r=edge*u+5*sin(v)*neck;
      const y=neck*(3+4*u+14*(1-u)**5+wave*2.1*u*u+2.8*(1-cos(v)));
      const w=neck*(6-3*u+0.9*wave*u);
      deposit(r*cos(a)-2*slow,y,r*sin(a)*0.78,w+1,w+1,w+1,(0.35+0.5*u)*108/strands);
    }
  }
}

// Integrate optical thickness from the two strip lights and the back
// window. Store the resulting irradiance with the dye in a 3D texture.
function illuminate() {
  for(let k=NZ-1;k>=0;k--){
    for(let j=0;j<NY;j++){
      const first=k*SLICE+j*NX;
      let left=255,right=255;
      for(let p=first;p<first+NX;p++){
        const m=min(255,density[p]*155)|0;
        const off=p*4;
        rgba[off]=m;
        rgba[off+1]=left;
        left*=transmission[m];
        rgba[off+3]=k===NZ-1?255:Math.round(rgba[off+SLICE*4+3]*transmission[rgba[off+SLICE*4]]);
      }
      for(let p=first+NX-1;p>=first;p--){
        rgba[p*4+2]=right;
        right*=transmission[rgba[p*4]];
      }
    }
  }
  volume.needsUpdate=true;
}

// Periodic vector noise with several scales baked into one texture.
function currents(THREE,random) {
  const N=64, data=new Uint8Array(N*N*N*4);
  const field=new Float32Array(N*N*N*3);
  for(let n=4;n<=32;n*=2) {
    const values=Float32Array.from({length:n*n*n*3},()=>random()*2-1);
    const amp=78*Math.pow(4/n,0.83);
    for(let z=0;z<N;z++) for(let y=0;y<N;y++) for(let x=0;x<N;x++){
      const a=x*n/N,b=y*n/N,c=z*n/N;
      const f=smooth(0,1,a%1), g=smooth(0,1,b%1), h=smooth(0,1,c%1);
      const dest=3*(x+N*(y+N*z));
      for(let i=0;i<8;i++){
        const u=i&1,v=(i>>1)&1,w=i>>2;
        const weight=amp*(u?f:1-f)*(v?g:1-g)*(w?h:1-h);
        const src=3*((floor(a)+u)%n+n*((floor(b)+v)%n+n*((floor(c)+w)%n)));
        for(let j=0;j<3;j++) field[dest+j]+=weight*values[src+j];
      }
    }
  }
  for(let i=0;i<N*N*N;i++) for(let c=0;c<3;c++)
    data[i*4+c]=max(0,min(255,128+field[3*i+c]));
  const tex=new THREE.Data3DTexture(data,N,N,N);
  tex.wrapS=tex.wrapT=tex.wrapR=THREE.RepeatWrapping;
  tex.minFilter=tex.magFilter=THREE.LinearFilter;
  tex.needsUpdate=true;
  return tex;
}

const fragmentShader = /* glsl */`
precision highp sampler3D;
uniform sampler3D dye, flow;
uniform vec2 resolution;
uniform float clockTime, age, travel, fade, opacity, turbulence;
uniform vec3 water, glass, rim, ink, scatter;
uniform float viewWidth, lineY, axis;
uniform vec3 grid, origin;
float sat(float x){return clamp(x,0.,1.);}
float bell(float x,float width){x/=width;return exp(-x*x);}
float hash(vec2 v){
  vec3 p=fract(vec3(v.xyx)*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
vec3 stir(vec3 v){return texture(flow,v).xyz-.502;}
vec3 warp(vec3 p) {
  float stretch=smoothstep(12.,65.,p.y)*(1.-smoothstep(75.,135.,p.y));
  vec3 q=p;
  q.y-=travel*(.21+.79*smoothstep(8.,157.,p.y));
  q.y*=1.-.34*stretch;
  q.x+=clockTime*1.7;
  vec3 a=stir(q/119.);
  vec3 b=stir((q+21.*a)/49.+.32);
  vec3 c=stir((q+9.*b+13.*a)/20.-.12);
  // Stretch the small eddies along the descending flow.
  vec3 d=(26.*a+10.*b+3.4*c)*turbulence;
  vec3 filaments=stir((q+12.*a+6.*b)*vec3(.135,.038,.105));
  d.xz+=turbulence*(1.7+1.8*stretch+fade)*filaments.xz;
  d.y*=.31+.69*smoothstep(2.,34.,p.y);
  return p+d;
}

vec3 plume(vec3 bg,vec2 xy,float jitter) {
  if(age<=0. || abs(xy.x)>143.)return bg;
  float above=1.-smoothstep(-1.,1.,xy.y);

  float depth=mix(xy.y,-xy.y*.86,above);
  float width=mix(25.,139.,smoothstep(0.,.8,age));
  if(abs(xy.x)>width+12.)return bg;
  float tr=1.;
  vec3 sum=vec3(0.);
  float dz=1.25;
  float zMax=min(104.,width);
  for(int i=0;i<168;i++){
    float z=-zMax+(float(i)+jitter)*dz;
    if(z>zMax || tr<.004)break;
    vec3 p=vec3(xy.x,depth,z);
    // Mirror the nearby folds where the surface is viewed from below.
    p.y=mix(depth,xy.y,above*smoothstep(4.,14.,-xy.y));
    vec3 uv=(warp(p)+origin)/grid;
    vec4 s=texture(dye,uv);
    if(s.r<.002)continue;
    float rho=smoothstep(.022,.48,s.r);
    float alpha=1.-exp(-dz*opacity*mix(1.,.36,fade)*(.12*s.r+.88*rho));
    float side=s.g+s.b;
    float edge=side*(.064+.92*s.a)+.16*s.a;
    // Short oblique paths to the soft boxes pick out finer creases.
    vec3 stepUV=vec3(2.1,-1.65,-.75)/grid;
    float l=texture(dye,uv+stepUV*vec3(-1.,1.,1.)).r;
    float r=texture(dye,uv+stepUV).r;
    float relief=max(0.,s.r-min(l,r));
    // Narrow highlights follow the thin, backlit margins of each fold.
    float lip=abs(l-r)*(1.-rho)*(.24+.76*min(side,1.));
    float light=edge*.86+relief*(.065+.24*side)+.24*lip+.011*side;
    vec3 color=ink+scatter*(light*(.88+.28*fade)+fade*(.038+.064*(1.-rho)));
    sum+=color*(alpha*tr);
    tr*=1.-alpha;
  }
  return mix(bg,sum+tr*bg,smoothstep(0.,.055,age)*(1.-above*.27));
}

float mote(vec2 p,float cell) {
  vec2 id=floor(p/cell);
  vec2 off=vec2(hash(id+1.221),hash(id+9.7));
  vec2 v=(fract(p/cell)-.12-.76*off)*cell;
  return exp(-dot(v,v)*8.)*pow(hash(id+87.),5.);
}
void main(){
  vec2 p=(gl_FragCoord.xy-.5*resolution)*vec2(1.,-1.)*viewWidth/resolution.x;
  p.y+=.5*viewWidth*resolution.y/resolution.x;
  float x=abs(p.x)/200.;
  float y=p.y;
  float line=lineY+2.1*x*x+10.*pow(x,6.);
  float h=y-line;
  float grain=hash(gl_FragCoord.xy);
  float under=smoothstep(-1.,1.,h);
  float glow=bell(p.x+108.,84.)*bell(y-89.,120.);
  vec3 col=water*(.89+.28*glow+.09*x-.10*y/225.);
  col+=vec3(1.,2.,3.)*bell(y-48.,24.);
  col*=mix(.26,1.,under);
  float rear=12.-10.*x*x;
  col+=vec3(15.,21.,26.)*bell(y-rear,2.6);
  col+=vec3(7.,9.,11.)*bell(y-rear-2.,1.2);
  col+=vec3(6.,7.,7.)*(1.-smoothstep(57.,60.,y))*under*x;
  col+=vec3(5.,7.,8.)*bell(y-73.,2.6)*bell(p.x-113.,37.);
  col+=vec3(4.,6.,7.)*bell(y-110.,120.)*bell(p.x+129.,45.);
  vec2 local=vec2(p.x-axis,y-lineY);
  col=plume(col,local,grain);

  // Nearly vertical side walls reflect long, diffused studio lights.
  float d=200.-abs(p.x)+.75*sin(y*.012)+sign(p.x)*.85;
  float panel=1.-smoothstep(66.,70.,d);
  float strip=.23+.55*bell(d-7.,36.)+.21*bell(d-11.,14.);
  strip+=.043*bell(d-57.,13.);
  strip+=.15*bell(y-14.,23.)+.05*bell(y-2.,7.);
  strip-=.085*bell(d-39.,2.3)*bell(y-9.,32.);
  vec3 wall=glass*strip+vec3(-10.,2.,15.)*(1.-strip);
  wall+=vec3(10.)*bell(d-62.,1.1);
  col=mix(col,wall,panel*.975);
  col+=vec3(13.,18.,22.)*bell(d-69.,1.2)*(.24+.76*bell(y-10.,18.));
  col+=rim*bell(d-10.,6.5)*.072;
  col=mix(col,vec3(8.,16.,19.)+vec3(32.,53.,56.)*under,1.-smoothstep(2.,4.7,d));
  col+=rim*(.34*bell(d-4.5,.72)+.14*bell(d-1.,.65));
  // A luminous front meniscus and its narrow refracted lower border.
  float meniscus=1.-smoothstep(1.35,3.9,abs(h+.55));
  float reflection=bell(local.x,33.)*smoothstep(0.,.35,age);
  col=mix(col,rim*(.82+.08*x-.13*reflection),meniscus*.88);
  col+=rim*(.19*bell(h-1.4,.67)+.08*bell(h+1.25,.65)+.027*bell(h,6.));
  col+=vec3(35.,46.,72.)*bell(h-2.55,.49);
  col+=rim*.16*bell(h-3.9,.6)*x*x;
  col+=vec3(1.,1.05,1.12)*(mote(p+vec2(0.,clockTime*.65),10.5)*24.
          +mote(p+vec2(42.,0.),18.)*37.)*(.45+.55*under);
  col+=(grain-.5)*2.25;
  gl_FragColor=vec4(col/255.,1.);
}
`;

export async function setup(ctx) {
  const {THREE,width,height}=ctx;
  renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
  renderer.setPixelRatio(1);
  renderer.setSize(width,height,false);
  Object.assign(renderer.domElement.style,{width:'100%',height:'100%',display:'block'});
  ctx.stage.appendChild(renderer.domElement);
  camera=new THREE.OrthographicCamera(-1,1,1,-1,0,2);
  camera.position.z=1;
  scene=new THREE.Scene();
  const random=ctx.seededRandom(CONFIG.seed);
  lobes=buildLobes(random);
  volume=new THREE.Data3DTexture(rgba,NX,NY,NZ);
  volume.minFilter=volume.magFilter=THREE.LinearFilter;
  const values={
    dye:volume, flow:currents(THREE,random),
    resolution:new THREE.Vector2(width,height),
    grid:new THREE.Vector3(NX*S,NY*S,NZ*S),
    origin:new THREE.Vector3((NX/2+.5)*S,TOP+.5*S,(NZ/2+.5)*S),
    clockTime:0, age:0, travel:0, fade:0,
    opacity:CONFIG.opacity,turbulence:CONFIG.turbulence,
    viewWidth:CONFIG.camera.width,lineY:CONFIG.camera.surface,axis:CONFIG.camera.axis
  };
  for(const [key,rgb] of Object.entries(CONFIG.palette))
    values[key]=new THREE.Vector3(...rgb);
  uniforms=Object.fromEntries(Object.entries(values).map(([key,value])=>[key,{value}]));
  const material=new THREE.ShaderMaterial({
    uniforms,depthTest:false,depthWrite:false,
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader
  });
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2),material));
}

export function renderAt(t) {
  const B=CONFIG.beats;
  const age=max(0,t-B.contact);
  uniforms.clockTime.value=t;
  uniforms.age.value=age;
  uniforms.travel.value=77*rise(age,B.exit*.69)+12*age;
  uniforms.fade.value=smooth(B.dilution,B.end,t);
  makeInk(t);
  illuminate();
  renderer.render(scene,camera);
}
