// Goldfall. Distances are in world units at the focal plane.
const CONFIG = {
  seed: 71693,
  beats: {
    gather: 0.38,         // the wide drift starts to wind up
    vortex: 1.35,         // the dust lanes become visible
    ignition: 2.05,       // first light from within the cloud
    assembled: 2.70,
    incandescent: 3.15,
    launch: 4.08,
    shedDelay: 0.70,
    acceleration: 0.19,
    cooling: 4.82,
  },
  camera: {
    frameHeight: 228, focalLength: 260, dolly: 37,
    pushEnd: 3.1, skyPush: 0.19, skyDrift: 0.045, skyRoll: 0.17,
  },
  swarm: {
    embers: 3300, dust: 10300, spread: 410, depth: 155,
    foregroundFraction: 0.046, spin: 0.86, shutter: 0.009, intensity: 1,
    lift: 19,             // maximum typical rebound above the forming shell
  },
  sun: { radius: 29.6, rotation: 0.72, heat: 2.15, corona: 1 },
  flight: { angle: 0.505, speed: 375, strands: 488, segments: 192, turbulence: 1 },
  palette: {
    shadow: [0.000, 0.024, 0.039], cloud: [0.008, 0.078, 0.122],
    ice: [0.145, 0.26, 0.335], gold: [1.00, 0.475, 0.105],
    exposure: 1.0, bloom: 1.0,
  },
};

let sceneState;

const screenVertex = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0., 1.);
}`;

const mathGLSL = /* glsl */`
const float TAU = 6.28318530718;
const float SKY_OVERSCAN = 1.34;
float sat(float x) { return clamp(x, 0., 1.); }
float sq(float x) { return x*x; }
mat2 rot(float a) {
  float c=cos(a), s=sin(a);
  return mat2(c,s,-s,c);
}
`;

const volumeGLSL = /* glsl */`
uniform highp sampler3D uNoise;
float noise3(vec3 p) { return texture(uNoise, (p+.5)/64.).r*2.-1.; }
vec3 warp(vec3 p) {
  return vec3(noise3(p), noise3(p+19.4), noise3(p-13.8));
}
`;

// A static field of interstellar dust. Domain warping is evaluated once,
// so the faintest wisps keep their shape as the lens pushes through space.
const nebulaFragment = /* glsl */`
varying vec2 vUv;
uniform vec2 uFrame;
${mathGLSL}
${volumeGLSL}
float cloud(vec2 p, vec2 center, vec2 size, float a) {
  vec2 q = rot(a)*(p-center)/size;
  return exp(-dot(q,q));
}
float fbm(vec2 p, float z) {
  float value = 0., weight = 1.;
  mat2 turn = rot(.93)*2.07;
  for(int i=0; i<8; i++) {
    value += weight*noise3(vec3(p,z));
    weight *= .594;
    p = turn*p+vec2(9.36,-5.8);
    z += 3.4;
  }
  return value;
}
void main() {
  vec2 p = (vUv-.5)*uFrame*SKY_OVERSCAN;
  vec2 q = p/59.;
  vec2 flow = vec2(fbm(q,3.23),fbm(q,10.1));
  vec2 drift = q + .35*flow;
  vec2 folds = vec2(fbm(drift*1.84,17.86),fbm(drift*1.72,25.8));
  vec2 w = p + flow*12. + folds*6.;
  float band = .53*cloud(w,vec2(-87,51),vec2(78,33),.48)
             + .59*cloud(w,vec2(-143,49),vec2(26,61),.52)
             + .33*cloud(w,vec2(-82,91),vec2(60,36),.6)
             + 1.02*cloud(w,vec2(95,11),vec2(68,34),.57)
             + .44*cloud(w,vec2(140,-44),vec2(38,53),-.5)
             + .34*cloud(w,vec2(84,-80),vec2(84,24),-.55)
             + .19*cloud(w,vec2(33,35),vec2(116,48),-.45);
  float detail = fbm(drift*3.1 + folds*.64,38.16);
  float mist = fbm(drift*1.3+folds*.35,55.54);
  float ridge = exp(-abs(detail+.4*folds.x)*5.5);
  float density = band*(.67+.34*mist+.22*detail+.16*ridge);
  density += .48*band*exp(-abs(mist+.57*detail-.2)*9.)*max(0.,folds.x);
  density += (.18+.13*flow.y+.09*mist)*exp(-dot(p,p)*.000023);
  density += band*band*max(0.,.4+folds.y)*(.26+ridge*.32);
  density *= 1.-.48*cloud(p,vec2(0),vec2(46,35),0.);
  gl_FragColor = vec4(vec3(sat(density*.54)),1.);
}`;

const spaceGLSL = /* glsl */`
uniform vec2 uFrame, uAxis;
uniform float uTime, uPixel, uFocal, uCamera, uRadius, uTravel;
uniform float uPhase, uBurn, uRush, uCold, uFlight;
${mathGLSL}
vec2 projectPoint(vec3 p) { return p.xy*uFocal/(uCamera-p.z); }
vec2 flightPoint(vec2 p) { return mat2(uAxis,vec2(-uAxis.y,uAxis.x))*p; }
`;

// Each instance carries its initial orbital elements, its landing latitude,
// and a radiance seed. Sampling the same orbit twice gives a short exposure
// streak with the correct perspective and direction, even on a random seek.
const moteVertex = /* glsl */`
${spaceGLSL}
uniform float uSpin, uShutter, uStep, uIntensity, uGather, uVortex, uLift;
attribute vec4 orbit;
attribute vec4 grain;
attribute vec4 scatter;
varying vec2 vLocal;
varying vec3 vLight;

float orbitPhase(float phase) {
  // Lengthen the onset for late arrivals to keep their infall monotonic.
  float onset = max(uGather+.54,1.55*orbit.w);
  return phase-orbit.w*smoothstep(0.,onset,phase);
}
vec3 orbitAt(float time, float s) {
  float infall = exp(-.31*s-.55*s*s)*(1.-smoothstep(2.02,2.72,s));
  float lockOn = smoothstep(1.70,2.7,s);
  float turn = min(s,2.15);
  float brake = sat((s-2.15)/.60);
  turn += .60*(brake-.5*brake*brake);
  float winding = smoothstep(0.,uGather+.38,turn);
  float a = orbit.x-uSpin*(.42*turn + winding*turn*turn*(.91+.28*grain.x))
          - .59*max(0.,s-2.15);
  a += (.14*sin(time*3.4+scatter.x*TAU)+.12*sin(a*3.+s*2.))*(1.-lockOn);
  // Compress the stream along winding arms, leaving gaps between them.
  float curl = smoothstep(.78,1.72,s)*(1.-lockOn);
  float lane = a-1.78*log(1.+orbit.y*infall*.055)+1.36*s;
  a += curl*(.26*sin(2.*lane)+.09*sin(3.*lane+1.7))-.62;

  float lat = grain.y;
  float shell = uRadius*(.89+.117*grain.z);
  float r = orbit.y*infall + shell*sqrt(max(0.,1.-lat*lat))*smoothstep(.72,2.36,s);
  // A few surface grains rebound on impact, then fall back into the shell.
  float impact = smoothstep(2.14,2.62,s)*(1.-smoothstep(2.62,3.19,s));
  r += uLift*impact*scatter.w*pow(scatter.z,8.)*(.55+.9*grain.z);
  float z = orbit.z*exp(-.42*s*s)*(1.-lockOn) + shell*lat*smoothstep(.64,2.48,s);
  float ripple = (1.-lockOn)*(1.9+4.6*infall);
  r += ripple*sin(5.8*time+scatter.y*TAU);
  z += ripple*cos(5.*time+orbit.x*7.);
  vec3 p = vec3(r*cos(a),r*sin(a),z);
  p.yz = rot(.18*sin(.67*time)+.12)*p.yz;
  return p;
}

void main() {
  float fine = scatter.w;
  float s = orbitPhase(uPhase);
  vec3 p = orbitAt(uTime,s);
  vec3 old = orbitAt(uTime-uShutter,orbitPhase(uPhase-uStep));
  vec2 center = projectPoint(p);
  vec2 streak = center-projectPoint(old);
  float mag = uFocal/(uCamera-p.z);
  float defocus = abs(mag-1.);
  float gathered = smoothstep(1.92,2.36,s);
  float settle = smoothstep(2.20,2.76,s);
  float flash = .70+.21*sin(scatter.z*TAU+uTime*(3.+6.*grain.z))
                     +.09*cos(orbit.x*5.+uTime*13.);
  // Keep distant grains faint, with a few hot, irregular foreground flecks.
  float winding = smoothstep(uGather,uVortex,uPhase);
  float flare = pow(grain.w,26.);
  float swirl = smoothstep(.87,1.73,s)*(1.-gathered);
  float loosePower = mix(.95,.41,winding)*pow(grain.w,4.+6.*winding-5.*swirl)
                   + mix(6.9,2.05,swirl)*flare;
  float shellPower = .012+.52*pow(grain.w,4.)+2.8*pow(grain.w,29.);
  float power = mix(loosePower,shellPower,gathered)*flash;
  float heat = .98-.41*winding+.4*smoothstep(uVortex,1.95,uPhase)+1.89*gathered;
  float width = (.15+.185*scatter.x)*mag;
  // Pick out the last scattered embers against the tightening spiral.
  float late = smoothstep(.12,.62,uPhase-s);
  width *= 1.+.32*late*smoothstep(1.,1.72,uPhase)*(1.-gathered);
  width *= 1.+(1.-gathered)*(.49-.42*swirl)*flare;
  if(fine>.5) {
    width *= .63;
    power *= .75;
    heat = .032*(1.-winding)+smoothstep(uVortex-.27,2.36,uPhase)*(.22+1.01*gathered);
  }
  power *= heat*mix(1.,.48,settle);
  float embedded = settle*(1.-uRush)*smoothstep(.0,3.,uRadius-length(center));
  power *= 1.-.52*embedded;
  float drift = smoothstep(2.30,2.72,s);
  power *= mix(1.,.48+.52*grain.z,drift);
  // Let the faintest grains disappear first toward the sides of the frame.
  float edge = smoothstep(.25,.5,abs(center.x)/uFrame.x);
  power *= 1.-edge*(.91-.48*flare);
  width *= 1.-.19*settle;
  float blur = .55*defocus*defocus+.27*embedded;
  float sigma = sqrt(width*width+blur*blur+.15*uPixel*uPixel);
  power *= width*width/(sigma*sigma);

  // On ejection the outer layers lag behind by different fractions of
  // the flight distance. Individual sparks keep their transverse velocity.
  if(uFlight>0.) {
    float drag = mix(pow(scatter.z,1.8),1.,.38*smoothstep(.62,1.,scatter.z));
    float lag = drag*uTravel;
    float shed = smoothstep(0.,95.,lag);
    vec2 initial = vec2(dot(center,uAxis),dot(center,vec2(-uAxis.y,uAxis.x)));
    float driftTime = uFlight*(.25+drag);
    vec2 bend = vec2(sin(scatter.x*TAU+driftTime*10.),cos(orbit.x+driftTime*8.));
    vec2 offsets = initial*vec2(1.-.43*uRush,1.-.38*uCold);
    offsets += bend*shed*(3.+scatter.y*(13.+8.*uCold));
    center = flightPoint(vec2(uTravel-lag,0.)+offsets);
    streak = mix(streak,uAxis*(.6+3.6*(1.-drag))+bend*1.4*drag,uRush);
    power *= (1.-.83*uCold)*mix(1.,.46,shed)*(1.+uCold*drag*1.5);
  }
  float len = length(streak);
  vec2 dir = len>.0001 ? streak/len : vec2(1.,0.);
  float halfLine = .5*min(len,12.)*(.32+1.1*scatter.y*scatter.y+.85*swirl+.2*gathered);
  power *= mix(1.,.64,smoothstep(2.5,10.,len));
  vLocal = position.xy*vec2(halfLine+3.6*sigma,3.6*sigma);
  vLight = vec3(halfLine,sigma,power*uIntensity);
  vec2 xy = center + mat2(dir,vec2(-dir.y,dir.x))*vLocal;
  gl_Position = vec4(xy*2./uFrame,0.,1.);
}`;

const moteFragment = /* glsl */`
varying vec2 vLocal;
varying vec3 vLight;
void main() {
  float taper = vLocal.x/(vLight.x+2.*vLight.y);
  vec2 q = vec2(max(0.,abs(vLocal.x)-vLight.x),vLocal.y)/vLight.y;
  q.y *= 1.-.38*taper+.36*taper*taper;
  float e = vLight.z*exp(-.5*dot(q,q))*max(0.,1.+.43*taper-.48*taper*taper);
  gl_FragColor = vec4(e,e,.0,1.);
}`;

// Analytic sphere intersection on a camera-facing patch. A rotating 3-D
// temperature field runs continuously across the surface and over the limb.
const sunVertex = /* glsl */`
${spaceGLSL}
varying vec2 vPoint;
void main() {
  vPoint = position.xy*uRadius*2.65;
  gl_Position = vec4((vPoint+uTravel*uAxis)*2./uFrame,0.,1.);
}`;

const sunFragment = /* glsl */`
${spaceGLSL}
${volumeGLSL}
varying vec2 vPoint;
uniform float uRotation, uHeat, uCorona;
float tongue(vec2 d, float h, float angle, float extent, float width, float bend) {
  float k = max(0.,h)/extent;
  vec2 axis = vec2(cos(angle),sin(angle));
  float x = dot(d,vec2(-axis.y,axis.x))*uRadius + bend*k*(1.42-k);
  float f = x/(width*max(.18,1.-k*.86));
  return max(dot(d,axis),0.)*(1.-smoothstep(.03,1.,k))
       * (exp(-f*f)*.78 + .18*exp(-.10*f*f));
}
void main() {
  vec2 p = vPoint;
  vec2 trail = vec2(dot(p,uAxis),dot(p,vec2(-uAxis.y,uAxis.x)));
  trail.x /= 1.+.25*uRush;
  p = flightPoint(trail);
  float radius = uRadius*(1.+.06*(1.-uBurn)-.095*uRush-.26*uCold);
  vec2 d = p/max(length(p),.001);
  float t = uTime;
  float r = length(p);
  float h = r-radius;
  if(h>34.) discard;
  vec3 edgeP = vec3(d*8.,t*.66);
  float broken = noise3(edgeP)*.57+.29*noise3(edgeP*4.5)+.16*noise3(edgeP*11.);
  h -= broken*(1.21+1.8*(1.-uBurn)+1.75*uRush);
  float aa = max(.45,uPixel)+1.9*uRush;
  float cover = 1.-smoothstep(-aa,aa,h);

  float surface = 0.;
  if(cover>0.) {
    vec3 n = vec3(p/radius,sqrt(sat(1.-sq(r/radius))));
    n.xy = rot(t*.52)*n.xy;
    n.xz = rot(t*uRotation)*n.xz;
    vec3 pos = n*3.25+vec3(11.8,.22*t,4.);
    vec3 currents = warp(pos*1.28+vec3(.21*t,0.,0.));
    vec3 cell = pos+currents*.29;
    float broad = noise3(cell);
    float plume = noise3(cell*2.8+.32*t);
    vec3 granules = cell*6.5+warp(cell*4.-t*.49)*.62;
    float fine = noise3(granules);
    float sparks = noise3(granules*2.3);
    float thread = noise3(granules*3.9);
    float temp = 1.6*broad+1.62*plume+1.08*fine+.74*sparks+.42*thread;
    float veins = exp(-abs(fine+.34*plume)*11.);
    float limb = exp(-abs(h)*.28);
    // Compress the hottest cells while retaining isolated molten grains.
    float grain = smoothstep(.44,.87,sparks+.35*thread);
    float fire = uHeat*exp2(clamp(temp,-2.7,1.58))+.5*veins+2.7*grain;
    // A slowly drifting active region shines through the finer granulation.
    vec2 pole = vec2(.17*sin((t-3.2)*1.6),.78);
    float hotSpot = exp(-dot(p/radius-pole,p/radius-pole)*16.);
    fire += hotSpot*(3.1+1.7*plume)+limb*(.39+.7*abs(plume));
    fire *= mix(.72+.16*uBurn,1.,smoothstep(.03,.65,r/radius));
    fire = mix(fire,2.6+.48*plume,uRush*.45);
    surface = cover*fire;
  }

  float height = max(h,0.);
  float a = .09*sin(2.4*t)-.19*(t-3.3);
  vec3 rayP = vec3(d*(13.+.085*height),.92*t-.092*height);
  float plumeNoise = noise3(rayP)+.52*noise3(rayP*3.1)+.26*noise3(rayP*8.);
  float rays = exp2(2.75*plumeNoise)*exp(-height/(2.25+1.05*plumeNoise));
  float prominences =
      tongue(d,h,2.5+a,17.,2.05, 5.)*(1.1+.39*cos(6.*t))
    + tongue(d,h,1.22-a,14.,1.12,-2.)*(.64+.52*sin(7.*t))
    + tongue(d,h,.93-a,20.,1.51,-3.)*(.52+.46*sin(6.3*t))
    + tongue(d,h,-.10+.5*a,17.,1.55,-3.5)*(1.2+.41*cos(t*6.3))
    + tongue(d,h,-.8+a,14.,1.52,1.5)*(.45+.36*cos(t*6.))
    + tongue(d,h,-1.96-a,10.,1.15,2.3)*(.63+.45*cos(t*9.))
    + tongue(d,h,3.-a,11.,1.42,1.9)*(.49+.41*sin(t*7.));
  float corona = (.14*rays+prominences*(.78+.62*plumeNoise))
               *smoothstep(-2.,0.,h)*uCorona*(1.-.76*uRush);
  float rim = 1.7*exp(-abs(h)*1.48)*max(.08,1.+1.24*plumeNoise);
  float e = (surface+corona+rim)*uBurn*(1.+.29*uRush);
  gl_FragColor = vec4(e,e*(.205+.14*uRush),0.,1.);
}`;

// Lagrangian streamers, parameterized from the moving head back to a
// release point. Nearby strands share an eddy field, with finer independent
// curls and a small population of high, wide loops around the main flow.
const strandVertex = /* glsl */`
${spaceGLSL}
${volumeGLSL}
uniform float uTurbulence, uSegment;
attribute vec4 spool;
attribute vec4 style;
attribute vec4 curl;
varying vec3 vThread;

vec3 filament(float q) {
  float origin = (spool.x-.50)*56.+uCold*(10.+14.*style.z);
  float lag = (uTravel-origin)*q;
  float x = uTravel-lag;
  float age = smoothstep(0.,125.,max(0.,lag));
  float loose = curl.w;
  float roll = spool.y + q*(1.8+spool.z*2.) + .97*uFlight
              + .65*sin(.037*x+spool.w*6.-3.*uFlight);
  float shell = pow(spool.z,.5+.32*uCold)*(26.-6.*q+5.*q*q*q);
  // The cooling wake tapers towards the head and fans out at the release.
  shell *= mix(1.,.19+.69*q,uCold);
  shell += loose*(13.+15.*curl.z)*sin(q*3.14)*smoothstep(0.,128.,uTravel);
  vec2 yz = shell*vec2(cos(roll),sin(roll));
  float flow = x-37.*uFlight;
  vec3 p = vec3(flow,yz);
  vec3 eddy = warp(p*.046+vec3(8.,4.,-uFlight));
  vec3 wave = warp(p*.107+eddy*.19+spool.w*3.);
  float freq = (.075+.107*curl.x)*flow + 6.28*style.y;
  vec3 loops = vec3(cos(freq),sin(freq),sin(freq*.83+spool.y));
  float amplitude = (.29+.77*age+.55*q*q)*(1.-.26*loose);
  amplitude *= mix(1.,.48+.71*smoothstep(.24,.91,q),uCold);
  vec3 offset = (eddy*8.3 + wave*4.8 + loops*(1.+curl.y*3.1));
  offset += warp(p*.35+spool.w*42.)*mix(1.65,.22,loose);
  offset *= amplitude*uTurbulence;
  offset.y += (1.-q)*sin(.064*flow)*3.6;
  // The oldest strands roll back on themselves at the point of release.
  float loop = smoothstep(.48,1.,q)*uCold*uTurbulence;
  offset.xy += loop*vec2(cos(freq),sin(freq))*(3.+8.*curl.y);
  vec3 path = vec3(x,yz)+offset;
  return vec3(flightPoint(path.xy),path.z);
}
void main() {
  float q = position.x;
  vec3 pos = filament(q);
  vec2 center = projectPoint(pos);
  vec2 tangent = projectPoint(filament(q+uSegment))-projectPoint(filament(q-uSegment));
  vec2 normal = vec2(-tangent.y,tangent.x)/max(.0001,length(tangent));
  float broad = style.w;
  float radius = mix(.062+.101*style.x,.53+1.07*style.x,broad);
  radius *= (1.-uCold*.26);
  float sigma = sqrt(radius*radius+.15*uPixel*uPixel);
  float along = dot(center,uAxis);
  float lag = max(0.,uTravel-along);
  float phase = curl.x*41.+.16*along+5.*uFlight;
  float ripple = .76+.24*sin(phase);
  float gaps = smoothstep(-.83,.22,sin(phase*.47)+.55*cos(phase*1.7+spool.y));
  ripple *= mix(1.,.08+1.25*gaps,uCold*smoothstep(.2,.8,q));
  float release = smoothstep(.0,.16,1.-q)*smoothstep(-.01,.105,q);
  float lift = smoothstep(32.,91.,along);
  float energy = 1.82*(1.-uCold)*exp(-lag/70.)+.23*exp(-lag/325.);
  energy *= 1.+uCold*(.65*lift+.46*exp(-lag/95.));
  energy *= .062+1.04*pow(style.z,4.);
  energy *= mix(1.,.47+.59*lift+1.45*pow(style.z,10.),uCold);
  energy *= mix(1.,.083,broad)*mix(1.,.62,curl.w);
  energy *= radius/sigma*ripple*release*smoothstep(5.,69.,uTravel);
  vThread = vec3(position.y*3.5,energy,broad);
  center += normal*(vThread.x*sigma);
  gl_Position = vec4(center*2./uFrame,0.,1.);
}`;

const strandFragment = /* glsl */`
varying vec3 vThread;
void main() {
  float e = vThread.y*exp(-.5*vThread.x*vThread.x);
  gl_FragColor = vec4(e,e*(.23+.16*vThread.z),0.,1.);
}`;

// Successive tent filters diffuse the optical glow without softening
// the direct image. G carries only the light scattered by the lens.
const downFragment = /* glsl */`
uniform sampler2D uSource;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec2 h = uTexel*1.42;
  float b = texture2D(uSource,vUv).g*.16;
  b += .12*(texture2D(uSource,vUv+vec2(h.x,0.)).g
          + texture2D(uSource,vUv-vec2(h.x,0.)).g
          + texture2D(uSource,vUv+vec2(0.,h.y)).g
          + texture2D(uSource,vUv-vec2(0.,h.y)).g);
  b += .09*(texture2D(uSource,vUv+h).g+texture2D(uSource,vUv-h).g
          + texture2D(uSource,vUv+vec2(h.x,-h.y)).g
          + texture2D(uSource,vUv-vec2(h.x,-h.y)).g);
  gl_FragColor=vec4(0.,b,0.,1.);
}`;

const compositeFragment = /* glsl */`
${spaceGLSL}
uniform sampler2D uSky, uDirect, uSoft1, uSoft2, uSoft3, uSoft4, uSoft5;
uniform vec3 uShadow, uCloud, uIce, uGold;
uniform float uExposure, uBloom, uZoom, uRoll, uHalo, uSkyPan;
varying vec2 vUv;
void main() {
  vec2 p = (vUv-.5)*uFrame;
  vec2 sky = rot(-uRoll)*(p+uSkyPan*vec2(3.,-6.))/uZoom;
  sky += vec2(10.,16.-7.*smoothstep(20.,110.,sky.x));
  vec2 st = .5+sky/(uFrame*SKY_OVERSCAN);
  vec2 blur = vec2(.95)/uFrame;
  float density = .6*texture2D(uSky,st).r
                + .1*(texture2D(uSky,st+blur).r+texture2D(uSky,st-blur).r
                      +texture2D(uSky,st+vec2(blur.x,-blur.y)).r
                      +texture2D(uSky,st+vec2(-blur.x,blur.y)).r);
  density *= 1.84*(1.-(.09+.24*smoothstep(.0,4.9,uTime))*smoothstep(12.,135.,-sky.x));
  vec3 bg = mix(vec3(.0,.003,.007),uShadow,smoothstep(.0,.29,density));
  bg = mix(bg,uCloud,smoothstep(.26,.74,density));
  bg = mix(bg,uIce,smoothstep(.72,1.63,density));
  bg *= 1.-.23*smoothstep(.34,.72,length(vUv-.5));

  float scatter = .30*texture2D(uSoft1,vUv).g+.22*texture2D(uSoft2,vUv).g
                + .19*texture2D(uSoft3,vUv).g+.17*texture2D(uSoft4,vUv).g
                + .15*texture2D(uSoft5,vUv).g;
  vec2 toSun = p-uTravel*uAxis;
  float h = max(0.,length(toSun)-uRadius*(1.-.12*uRush));
  float aura = .264*exp(-h/8.)+.096*exp(-h/19.);
  aura *= 1.+.8*(density-.24)*smoothstep(6.,62.,h);
  aura *= uHalo*(1.+.73*uRush)*(1.-.94*uCold);
  float spark = 1.-smoothstep(1.21,2.17,uPhase);
  scatter *= mix(.021,1.,smoothstep(1.58,2.44,uPhase));
  float e = (texture2D(uDirect,vUv).r+scatter*uBloom+aura)*uExposure;

  // An amber emulsion toe preserves saturated pin lights and very faint
  // copper haze. Blend through to ACES for the white-hot photosphere.
  float root = sqrt(max(0.,e));
  vec3 response = vec3(.985*(1.-exp(-2.27*root)),
                       1.-exp(-root*(.90+.12*smoothstep(.0,.85,root))),
                       1.-exp(-.322*pow(max(0.,e-.34),.88)));
  response *= sqrt(uGold/vec3(1.,.475,.105));
  vec3 hot = toneMapping(e*uGold);
  hot = pow(max(hot,vec3(0.)),vec3(1./2.2));
  vec3 fire = mix(response,hot,.41*smoothstep(1.5,7.,e));
  fire.b *= 1.-.053*smoothstep(1.,4.,e);
  fire.gb += spark*vec2(.16,.157)*fire.r;
  fire.g *= 1.-.09*uBurn*(1.-uCold)*(1.-smoothstep(.15,.75,root));
  vec3 outColor = sqrt(fire*fire+bg*bg*exp(-root*9.));
  float dither = fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  gl_FragColor=vec4(outColor+(dither-.5)/255.,1.);
}`;

function noiseVolume(T, random) {
  const voxels = new Uint8Array(64 ** 3);
  for (let i = 0; i < voxels.length; i++) voxels[i] = random() * 256;
  const volume = new T.Data3DTexture(voxels, 64, 64, 64);
  volume.format = T.RedFormat;
  volume.minFilter = volume.magFilter = T.LinearFilter;
  volume.wrapR = volume.wrapS = volume.wrapT = T.RepeatWrapping;
  volume.needsUpdate = true;
  return volume;
}

function particleGeometry(T, random, fine) {
  const { embers, dust, depth, spread, foregroundFraction } = CONFIG.swarm;
  const count = fine ? dust : embers;
  const geo = new T.InstancedBufferGeometry();
  geo.copy(new T.PlaneGeometry(2, 2));
  geo.instanceCount = count;
  const orbit = [], grain = [], scatter = [];
  for (let i = 0; i < count; i++) {
    const angle = random() * 2 * Math.PI;
    const r = Math.sqrt(random());
    const lane = angle + .158 * Math.sin(4 * angle + 2.2 * r);
    const late = fine ? 0 : .78 * random() ** 6;
    const offset = (random() + random() - 1) * (fine ? .34 : .52) + late;
    // Keep a sparse near-camera layer in frame during the wide opening.
    const near = !fine && i < count * foregroundFraction;
    const radialScale = near ? .36 : fine ? .8 : 1;
    const z = near ? .72 + .35 * random() : random() * 2 - 1;
    orbit.push(lane, (34 + (spread - 34) * r) * radialScale, z * depth, offset);
    grain.push(.57 * r + .43 * random(), random() * 2 - 1, random(), random());
    scatter.push(random(), random(), random(), fine ? 1 : 0);
  }
  for (const [name, data] of Object.entries({ orbit, grain, scatter })) {
    geo.setAttribute(name, new T.InstancedBufferAttribute(new Float32Array(data), 4));
  }
  return geo;
}

function strandGeometry(T, random) {
  const { strands, segments } = CONFIG.flight;
  const geo = new T.InstancedBufferGeometry();
  const positions = [], indices = [];
  for (let i = 0; i <= segments; i++) {
    positions.push(i / segments, -1, 0, i / segments, 1, 0);
    const j = i * 2;
    if (i) indices.push(j - 2, j - 1, j, j, j - 1, j + 1);
  }
  geo.setIndex(indices);
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  const spool = [], style = [], curl = [];
  for (let i = 0; i < strands; i++) {
    spool.push(random(), random() * Math.PI * 2, random(), random());
    style.push(random(), random(), random(), i % 8 === 0 ? 1 : 0);
    curl.push(random(), random(), random(), i % 9 === 1 ? 1 : 0);
  }
  for (const [name, data] of Object.entries({ spool, style, curl })) {
    geo.setAttribute(name, new T.InstancedBufferAttribute(new Float32Array(data), 4));
  }
  geo.instanceCount = strands;
  return geo;
}

export async function setup(ctx) {
  const { THREE, width, height, stage } = ctx;
  const { seed, camera, palette, flight, sun, swarm, beats } = CONFIG;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(ctx.width, ctx.height, false);
  Object.assign(renderer.domElement.style, { width: '100%', height: '100%' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0x000000, 0);
  stage.appendChild(renderer.domElement);

  // All projections (including depth of field) use the same focal plane.
  const view = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  view.position.z = 1;
  const plane = new THREE.PlaneGeometry(2, 2);
  const random = ctx.seededRandom(seed);
  const param = value => ({ value });
  const uniforms = {
    uFrame: param(new THREE.Vector2(camera.frameHeight * width / height, camera.frameHeight)),
    uPixel: param(camera.frameHeight / height),
    uAxis: param(new THREE.Vector2(Math.cos(flight.angle), Math.sin(flight.angle))),
    uNoise: param(noiseVolume(THREE, random)),
    uFocal: param(camera.focalLength),
    uCamera: param(camera.focalLength + camera.dolly),
    uPhase: param(0), uTime: param(0), uBurn: param(0), uRush: param(0),
    uTravel: param(0), uCold: param(0), uFlight: param(0), uHalo: param(0),
    uSkyPan: param(0), uZoom: param(1), uRoll: param(0),
    uSpin: param(swarm.spin), uShutter: param(swarm.shutter),
    uGather: param(2.7 * beats.gather / beats.assembled),
    uVortex: param(2.7 * beats.vortex / beats.assembled),
    uStep: param(swarm.shutter * 2.7 / beats.assembled),
    uIntensity: param(swarm.intensity), uLift: param(swarm.lift),
    uTurbulence: param(flight.turbulence),
    uSegment: param(.48 / flight.segments), uRadius: param(sun.radius),
    uRotation: param(sun.rotation), uHeat: param(sun.heat), uCorona: param(sun.corona),
    uShadow: param(new THREE.Vector3(...palette.shadow)),
    uCloud: param(new THREE.Vector3(...palette.cloud)),
    uIce: param(new THREE.Vector3(...palette.ice)),
    uGold: param(new THREE.Vector3(...palette.gold)),
    uExposure: param(palette.exposure), uBloom: param(palette.bloom),
  };
  function target(w, h, type = THREE.HalfFloatType) {
    return new THREE.WebGLRenderTarget(w, h, {
      type, depthBuffer: false, stencilBuffer: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    });
  }
  function mesh(geometry, vertexShader, fragmentShader, params, additive = false, final = false) {
    const material = new THREE.ShaderMaterial({
      uniforms: params, vertexShader, fragmentShader,
      transparent: additive, depthTest: false, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NoBlending,
      side: THREE.DoubleSide, toneMapped: final,
    });
    material.forceSinglePass = true;
    const object = new THREE.Mesh(geometry, material);
    object.frustumCulled = false;
    return object;
  }

  const sky = target(Math.ceil(width * 1.35), Math.ceil(height * 1.35), THREE.UnsignedByteType);
  const backdrop = mesh(plane, screenVertex, nebulaFragment, uniforms);
  renderer.setRenderTarget(sky);
  renderer.render(backdrop, view);
  renderer.setRenderTarget(null);
  backdrop.material.dispose();

  const layers = new THREE.Scene();
  const swarmLayer = mesh(particleGeometry(THREE, random, false), moteVertex, moteFragment, uniforms, true);
  const dust = mesh(particleGeometry(THREE, random, true), moteVertex, moteFragment, uniforms, true);
  const globe = mesh(plane, sunVertex, sunFragment, uniforms, true);
  const tail = mesh(strandGeometry(THREE, random), strandVertex, strandFragment, uniforms, true);
  layers.add(globe, swarmLayer, dust, tail);

  const direct = target(width, height);
  const filters = [];
  const inputs = { ...uniforms, uSky: param(sky.texture), uDirect: param(direct.texture) };
  let previous = direct;
  for (let i = 1; i <= 5; i++) {
    const dest = target(Math.ceil(width / 2 ** i), Math.ceil(height / 2 ** i));
    const blur = mesh(plane, screenVertex, downFragment, {
      uSource: param(previous.texture),
      uTexel: param(new THREE.Vector2(1 / previous.width, 1 / previous.height)),
    });
    filters.push({ dest, blur });
    inputs['uSoft' + i] = param(dest.texture);
    previous = dest;
  }
  const composite = mesh(plane, screenVertex, compositeFragment, inputs, false, true);
  sceneState = {
    renderer, view, uniforms, layers, direct, filters, composite, globe, tail,
    smooth: ctx.ease.smoothstep,
  };
}

// A smooth velocity ramp followed by ballistic flight. The integral is
// explicit so neither the head nor the wake depends on the last frame.
function distanceAt(seconds, acceleration, speed) {
  if (seconds >= acceleration) return speed * (seconds - .5 * acceleration);
  const k = seconds / acceleration;
  return speed * acceleration * k ** 3 * (1 - .5 * k);
}

export function renderAt(t) {
  const { beats: b, flight, camera, sun } = CONFIG;
  const { renderer, view, uniforms: u, layers, direct, filters, composite,
          globe, tail, smooth } = sceneState;
  const flightTime = t - b.shedDelay;
  const elapsed = Math.max(0, flightTime - b.launch);
  const push = smooth(0, camera.pushEnd, t);
  const gathered = smooth(b.ignition, b.assembled, t);
  const burning = smooth(b.assembled - .08, b.incandescent, t);
  u.uTime.value = t;
  u.uPhase.value = 2.7 * t / b.assembled;
  u.uCamera.value = camera.focalLength + camera.dolly * (1 - push);
  u.uZoom.value = 1 + camera.skyPush * push + camera.skyDrift * (t / 5);
  u.uRoll.value = camera.skyRoll * (.7 * push + .3 * t / 5);
  u.uSkyPan.value = Math.max(0, t - b.launch);
  u.uFlight.value = elapsed;
  u.uTravel.value = distanceAt(elapsed, b.acceleration, flight.speed);
  u.uRush.value = smooth(.01, b.acceleration * 1.38, elapsed);
  u.uCold.value = smooth(b.launch + b.acceleration * 2.02, b.cooling, flightTime);
  u.uBurn.value = .48 * gathered ** 1.75 + .52 * burning;
  u.uHalo.value = sun.corona * (.008 * smooth(b.vortex, b.ignition, t)
    + .33 * gathered + .69 * burning + .146 * smooth(b.incandescent, b.launch, t));
  globe.visible = t > b.ignition;
  tail.visible = u.uTravel.value > 5;

  renderer.setRenderTarget(direct);
  renderer.render(layers, view);
  for (const { dest, blur } of filters) {
    renderer.setRenderTarget(dest);
    renderer.render(blur, view);
  }
  renderer.setRenderTarget(null);
  renderer.render(composite, view);
}
