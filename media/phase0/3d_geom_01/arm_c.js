// All dimensions are in units of the clear radius of the outer bezel.
const CONFIG = {
  beats: {
    takeUp: [0.02, 0.30],
    crack: [0.09, 1.13],
    open: [0.44, 3.98],
    seat: [3.98, 4.36],
    ignition: [0.14, 0.82],
    surge: [3.35, 4.08, 4.88],
  },
  iris: {
    count: 9, pivot: 1.09, curvature: 1.20, clocking: 7.8,
    closed: 0, glint: 0.062, open: 0.322, overshoot: 0.007,
    teeth: 112, gearTravel: 15.6, brushAngle: 149,
  },
  camera: {
    height: [2.315, 2.17], distance: 6.8,
    yaw: [-4.1, 1.65], pitch: [2.3, -1.35], roll: [-1.2, 0.48],
  },
  core: { radius: 0.394, front: -0.065, power: 0.91, drift: 0.36 },
  // Linear reflectances and emission chromaticities
  palette: {
    leaf: [0.96, 0.515, 0.118], gold: [0.94, 0.51, 0.145],
    bronze: [0.48, 0.207, 0.055], iron: [0.114, 0.105, 0.11],
    steel: [0.46, 0.445, 0.42], casting: [0.047, 0.051, 0.059],
    black: [0.016, 0.015, 0.018], cyan: [0.002, 0.84, 1.0],
    deepBlue: [0.001, 0.078, 0.208],
  },
  exposure: 1.02, seed: 93137,
};

const TAU = 2 * Math.PI;
const deg = Math.PI / 180;
const mix = (a, b, x) => a + (b-a)*x;
function smooth(t, [a,b]) {
  const x = Math.min(1, Math.max(0, (t-a)/(b-a)));
  return x*x*(3-2*x);
}
function motion(t) {
  const B = CONFIG.beats, I = CONFIG.iris;
  const take = smooth(t, B.takeUp), crack = smooth(t, B.crack);
  const sweep = smooth(t, B.open), settle = smooth(t, B.seat);
  const pulse = smooth(t, B.surge) - smooth(t, B.surge.slice(1));
  const aperture = mix(I.closed, I.glint, crack) +
    (I.open + I.overshoot - I.glint)*sweep - I.overshoot*settle;
  const travel = (aperture-I.closed)/(I.open-I.closed);
  const energy = CONFIG.core.power * smooth(t, B.ignition) *
    (0.46 + 0.54*travel + 0.42*pulse);
  return {
    aperture, travel, energy, dolly: smooth(t,[0,5]),
    gear: -deg * (1.8*take + I.gearTravel*travel),
  };
}

// One repeatable tile. Independent channels for stipple, casting, brush and scoring.
function makeGrain(T, random) {
  const n = 1024, data = new Uint8Array(n*n*4);
  const field = new Float32Array(n*n);
  const byte = x => Math.max(0, Math.min(255, Math.round(x)));
  const fade = x => x*x*(3-2*x);
  for (let cell = 128; cell >= 2; cell /= 2) {
    const s = n/cell, values = Float32Array.from({length:s*s}, () => random()-.5);
    for(let y=0;y<n;y++) {
      const v = y/cell, k = Math.floor(v), fy = fade(v-k);
      const a = k*s, b = ((k+1)%s)*s;
      for(let x=0;x<n;x++) {
        const u=x/cell, i=Math.floor(u), j=(i+1)%s, fx=fade(u-i);
        field[y*n+x] += mix(mix(values[a+i],values[a+j],fx),
                            mix(values[b+i],values[b+j],fx),fy)*58;
      }
    }
  }
  for(let y=0;y<n;y++) {
    const striation = (random()-.5)*138;
    let a=random(), b=random();
    for(let x=0;x<n;x++) {
      if (x%64===0) { a=b; b=random(); }
      const i=y*n+x;
      data[4*i]=byte(255*random());
      data[4*i+1]=byte(128+field[i]);
      data[4*i+2]=byte(128+striation + 100*(mix(a,b,(x%64)/64)-.5) + 22*(random()-.5));
    }
  }
  for(let line=0;line<1450;line++) {
    const x=random()*n, y=random()*n, theta=TAU*random();
    const len=4+200*Math.pow(random(),5), strength=35+210*random();
    for(let i=0;i<len;i+=0.6) {
      const u=(Math.floor(x+i*Math.cos(theta))+n)%n;
      const v=(Math.floor(y+i*Math.sin(theta))+n)%n;
      const k=4*(v*n+u)+3;
      data[k]=Math.max(data[k],byte(strength*Math.sin(Math.PI*i/len)));
    }
  }
  const texture = new T.DataTexture(data,n,n,T.RGBAFormat);
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.generateMipmaps=true;
  texture.minFilter=T.LinearMipmapLinearFilter;
  texture.magFilter=T.LinearFilter;
  texture.anisotropy=4;
  texture.needsUpdate=true;
  return texture;
}

const vertex = /* glsl */`
varying vec3 vLocal, vWorld, vNormalW;
void main() {
  vLocal = position;
  vec4 w = modelMatrix * vec4(position,1.);
  vWorld = w.xyz;
  vNormalW = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const common = /* glsl */`
varying vec3 vLocal, vWorld, vNormalW;
uniform sampler2D uGrain;
uniform vec3 uCyan, uBlue;
uniform float uTime, uPower, uHole, uTravel;
mat2 rot(float a) {float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float sq(float x) {return x*x;}
float gauss(vec2 p) {return exp(-dot(p,p));}
float lobe(vec3 v, vec3 axis, float power) {
  return pow(max(0.,dot(v, normalize(axis))),power);
}
float stripe(float x, float w) {return exp(-sq(x/w));}
float grain(vec2 p) {return texture2D(uGrain,p).g-.5;}
vec3 rimBounce(vec2 p,float r) {
  float bounce=.79*stripe(r-.979,.022)+.139*stripe(r-.944,.084);
  return vec3(1.,.48,.053)*bounce*smoothstep(.32,1.34,p.x-p.y);
}

// Finite studio cards in the reflection field, with a dark flag on the right.
vec3 studio(vec3 r, vec3 p, float rough) {
  vec3 q=normalize(r+vec3(p.xy*.47,0.));
  float widen=1.+rough*2.2;
  vec3 key=vec3(1.,.934,.84);
  vec3 c=vec3(.047,.049,.057) + .028*max(0.,q.y);
  c+=key*2.45*lobe(q,vec3(-.78,.58,.94),17./widen);
  c+=vec3(.64,.79,1.)*1.18*lobe(q,vec3(-1.,-.09,.25),22./widen);
  c+=vec3(1.,.69,.38)*1.95*lobe(q,vec3(.68,-1.,.29),23./widen);
  c+=vec3(.67,.78,1.)*.39*lobe(q,vec3(.66,.78,.44),19./widen);
  c+=vec3(.55,.67,.82)*.10*lobe(q,vec3(.96,.12,.57),31./widen);
  c+=key*.30*lobe(q,vec3(-.51,-.62,.5),20./widen);
  float strips = stripe(q.x+.65+.17*q.y,.041*widen)*smoothstep(.05,.5,q.y)
               + stripe(q.y+.82,.026*widen)*smoothstep(.0,.68,q.x)
               + stripe(q.x+.946,.02*widen)*.66;
  c+=key*strips*(3.1-2.*rough);
  return c;
}
`;

const finish = /* glsl */`
  vec2 screenPoint = vWorld.xy;
  float vignetting = 1.0 - 0.34*smoothstep(.92,2.14,length(screenPoint));
  gl_FragColor = vec4(color*vignetting,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  vec2 pixel = gl_FragCoord.xy;
  float dither = fract(52.982*fract(dot(pixel,vec2(.06711056,.00583715))));
  gl_FragColor.rgb += (dither-.5)*.005;
}`;

const hardware = common + /* glsl */`
uniform vec3 uTint;
uniform float uRough, uGain, uTurned, uRecess, uSlot, uSeat, uBack, uEdge;
void main() {
  vec3 V=normalize(cameraPosition-vWorld);
  vec3 N=normalize(vNormalW);
  vec2 p=vLocal.xy;
  float radius=length(p);
  vec2 radial=p/max(radius,.00001);
  vec2 uv=p*1.42+vLocal.z*.65;
  vec4 tex=texture2D(uGrain,uv);
  vec2 polar=vec2((p.x+.52*p.y)*.25,radius*1.37);
  float lines=texture2D(uGrain,polar).b-.5;
  float patina=grain(uv*.37)+.5*(tex.g-.5);
  float pits=smoothstep(.66,.9,tex.g)*smoothstep(.63,.98,tex.r);
  float scratch=tex.a+.35*texture2D(uGrain,uv*.54).a;
  vec2 bump=vec2(tex.r-.5,texture2D(uGrain,uv+.315).r-.5);
  N=normalize(N+vec3(mix(bump,radial*lines,uTurned)*(.065+uRough*.32)
    +bump*(.046+scratch*.28),0.));
  vec3 R=reflect(-V,N);
  vec3 light=studio(R,vWorld,uRough);
  float facing=clamp(dot(N,V),0.,1.);
  vec3 f=mix(uTint,vec3(.88),pow(1.-facing,5.));
  float wear = 1.+.62*patina+.31*(tex.r-.5)+1.12*lines*uTurned-.59*pits;
  vec3 color=(f*light+uTint*.088*(.64+.36*N.y))*uGain;
  color*=max(.16,wear)*(1.-.55*scratch);
  color+=uGain*(scratch*scratch)*.16*light;
  color*=1.-.62*smoothstep(.89,1.55,vWorld.x);
  if(uEdge>0.) {
    color+=rimBounce(vWorld.xy,radius);
    color+=uTint*.29*smoothstep(.12,.68,vWorld.x)*max(0.,N.y);
    color+=uCyan*.16*uPower*exp(-abs(radius-uHole)*23.);
  }
  if(uBack>0.) {
    float rimDist=length(vWorld.xy+vec2(-.046,.06));
    color*=.13+.87*smoothstep(1.38,1.53,rimDist);
    color*=.54+.46*(1.-smoothstep(1.48,1.565,abs(vWorld.x)));
  }
  if(uRecess>0.) {
    float gap=radius-uHole;
    color*=.24+.76*(1.-smoothstep(-.14,.015,gap));
    color+=uPower*uCyan*(.016+.38*pow(max(0.,-dot(N.xy,radial)),2.))
             *(.4+.6*lines)*exp(-max(0.,radius-.48)*7.);
  }
  if (uSeat>0.) {
    // Contact shadows under the six countersunk screws.
    vec2 a=abs(vWorld.xy);
    float sd=min(length(a-vec2(.99898,.67384)),length(a-vec2(0.,1.205)));
    color*=.19+.81*smoothstep(.085,.128,sd);
    color*=.56+.44*smoothstep(1.081,1.118,radius);
    color*=max(.32,.91+.83*patina-.4*scratch);
  }
  if (uSlot>0.) {
    // Worn crowns reflect a narrow strip of the key along the rounded edge.
    float crown=radius/uSlot;
    float nick=grain(p*12.)+.6*grain(p*27.);
    color*=.09+.54*smoothstep(.51,.94,crown+.14*nick);
    color+=vec3(.42,.56,.64)*stripe(R.x+.67,.13)*smoothstep(.04,.7,R.y);
    color+=vec3(.28,.24,.22)*stripe(R.y-.40,.08)*smoothstep(.25,.8,R.x);
    color+=vec3(.47,.51,.59)*(.14+.74*scratch)*smoothstep(.26,.78,nick+crown*.46);
    color*=max(.16,1.+nick*.94-.67*scratch);
    float edge=abs(p.y)/uSlot;
    color*=.14+.86*smoothstep(.090,.179,edge);
    color*=1.+1.7*stripe(edge-.171,.018);
  }
` + finish;

// The cutting circles enclose the aperture. Each exposed leaf lies outside
// its own circle and inside its neighbor's, up to the rim of the bezel.
const brass = common + /* glsl */`
uniform vec3 uGold;
uniform float uCurve, uStep, uPivotAngle, uSeed, uAngle, uBrush;
void main() {
  vec2 p=vWorld.xy, local=vLocal.xy;
  float r=length(p);
  vec2 centre=vec2(uHole-uCurve,0.);
  float lip=max(0.,length(local-centre)-uCurve);
  float overlap=max(0.,uCurve-length(local-rot(-uStep)*centre));
  vec2 mill = rot(-uPivotAngle)*(local-centre);
  vec2 uv=rot(uBrush)*mill + vec2(uSeed, .31*uSeed);
  vec4 metal=texture2D(uGrain,uv*1.2);
  vec4 brushed=texture2D(uGrain,uv*vec2(.77,1.23));
  float fine=brushed.b-.5;
  float streak=texture2D(uGrain,uv*vec2(.53,.29)).b-.5;
  float oxid=grain(uv*.53)+.56*(metal.g-.5);
  float scored=metal.a+.4*texture2D(uGrain,uv*.68).a;
  float grainValue=.94*fine+.66*streak+.28*(metal.r-.5);
  float tilt=lip/(lip+overlap+.002);
  vec2 axis = vec2(cos(uAngle),sin(uAngle));
  vec2 across=vec2(-axis.y,axis.x);
  vec2 eye=normalize(cameraPosition-vWorld).xy;
  vec2 q = p - eye*.93 + .15*axis + across*(.26*tilt-.14+.048*grainValue);
  // The key and amber bounce sweep over the camber of each separate leaf.
  float travel=uTravel;
  float key=gauss((rot(-.42)*(q-vec2(-.75,.02+.25*travel)))/vec2(.55,.29));
  vec2 bounce=rot(.27)*(q-vec2(.79-.14*travel,.22+.26*travel));
  float fill=gauss(bounce/vec2(.32,.57));
  float kick=gauss((rot(-.64)*(q-vec2(.76,-.94)))/vec2(.54,.12));
  float directional=.51+.49*dot(axis,vec2(.63,-.77));
  float wash=.018+.026*directional+.045*(1.-tilt);
  float light=wash+key*1.42+fill*.44+kick*(.10+.14*travel);
  vec3 base=mix(uGold,vec3(1.,.74,.352),key*.54+fill*.16);
  vec3 color=base*light*max(.14,1.+.58*oxid + grainValue);
  color+=vec3(1.,.8,.46)*(.09*key+.064*fill) + vec3(.006,.009,.012);
  // Long strip reflected along the grain as the blade turns past the key.
  vec2 brush=rot(uAngle+uPivotAngle-uBrush)*vec2(1.,0.);
  float strip=dot(vec2(brush.y,-brush.x),p-vec2(.77-.25*travel,.46));
  color+=vec3(1.,.74,.31)*fill*(.25+.76*grainValue)*stripe(strip,.035);
  color*=1.-.5*scored;
  color+=.14*scored*light;
  // Bevel glint, shadow from the overlapping plate, and the cast bezel shadow.
  float aa=max(.0008,min(.005,fwidth(lip)));
  float contact=smoothstep(0.,.032+.018*r,overlap);
  float occlusion=(.29+.71*contact)*(.08+.92*smoothstep(.002,.008+aa,overlap));
  // The warm card grazes the right-hand lips, filling the gaps between leaves.
  float grazing=smoothstep(-.15,.54,p.x+.23*p.y);
  occlusion=mix(occlusion,1.,grazing*(.31+.42*travel));
  color*=occlusion;
  float rim=1.-smoothstep(.001,.004+aa,lip);
  vec2 lipN=rot(uAngle) * normalize(centre-local);
  float catchLight=max(0.,dot(lipN,vec2(-.8,.6)));
  float reflection=pow(catchLight,5.)*(.21+.79*grazing);
  color+=vec3(1.,.64,.19)*(rim*(.028+.87*reflection+.27*fill+.64*kick)
         +.38*reflection*exp(-lip*47.))*(1.+.48*grainValue);
  color*=mix(.20+.80*smoothstep(0.,.0016+aa,lip),1.,grazing*.76);
  float shade = length(p+vec2(-.039,.055));
  color*=.074+.926*(1.-smoothstep(.912,.987,shade));
  color*=.36+.64*(1.-smoothstep(.93,1.,r));
  color+=rimBounce(p,r)*occlusion*(1.+grainValue);
  float halo = uPower * smoothstep(.001,.072,uHole);
  color+=halo*uCyan*(.021*exp(-abs(r-uHole)*12.)+.14*rim*exp(-abs(r-uHole)*19.));
` + finish;

// Refract a view ray through the glass and sample several depths of the emitter.
const glass = common + /* glsl */`
uniform float uDrift;
void main() {
  vec3 N=normalize(vNormalW);
  vec3 V=normalize(cameraPosition-vWorld);
  vec3 ray=refract(-V,N,.728);
  vec3 R=reflect(-V,N);
  float facing=max(0.,dot(N,V));
  float r=length(N.xy);
  float phase=uTime*uDrift;
  vec3 inside=N+ray*(-dot(ray,N));
  vec2 p=inside.xy*1.38;
  float sum=0.;
  vec2 curl=vec2(0.);
  for (int i=0; i<5; ++i) {
    float f=float(i)*.25;
    vec3 point=N+.22*float(i)*ray;
    vec2 q=rot(phase+f*1.57)*(point.xy*.34);
    q+=vec2(point.z*.1,phase*.076)+curl*.04;
    float noise=grain(q)+.38*grain(q*2.4+.2);
    curl+=vec2(noise,grain(q.yx+.28));
    sum+=.2*noise;
  }
  p+=.011*curl;
  float dist=length(p);
  vec3 color=uBlue*(.44+.77*facing+.38*sum);
  color+=uCyan*(.027+.49*exp(-5.2*dist*dist))*(1.+.53*sum);
  float fire=exp(-sq(dist/.224));
  color+=uCyan*fire*1.36;
  // Blue light is visible through the first slit before the white focus builds.
  float ignition=smoothstep(.29,.73,uTravel);
  vec2 focus=rot(.71)*(p+.009*curl)/vec2(.191,.164);
  focus/=mix(.43,1.,smoothstep(.22,.91,uTravel));
  color+=vec3(.68,1.,1.)*7.5*ignition*exp(-sq(dot(focus,focus)));
  // Caustic arcs on the back surface.
  vec2 h=N.xy+.022*curl;
  float k=length(h-vec2(-.18,.16));
  color+=uCyan*(.19*stripe(k-.91,.094)+.055*stripe(k-.95,.022))*
              smoothstep(.25,.86,h.x-h.y);
  color+=uBlue*stripe(r-.76,.064)*(.28+sum);
  color*=uPower*(.24+.76*smoothstep(.00,.57,facing));
  vec2 spec=rot(-.67)*(R.xy-vec2(-.53,.50));
  float rect=length(pow(abs(spec/vec2(.34,.173)),vec2(3.)));
  color+=vec3(.025,.72,.91)*.15*(1.-smoothstep(.16,2.8,rect))*smoothstep(.14,.55,R.z);
  // Curved reflections of two narrow lights across the polished front surface.
  vec2 arc=rot(-.91)*(R.xy-vec2(.72,-.47));
  color+=vec3(.056,.95,1.)*(1.15*gauss(arc/vec2(.225,.097))*smoothstep(-.02,.47,R.z)
      +.55*lobe(R,vec3(-.77,.61,.19),89.));
  color+=uCyan*.11*stripe(r-.55,.096)*smoothstep(.10,.76,N.y-N.x);
  color+=studio(R,vWorld,.13)*(.004+.14*pow(1.-facing,3.));
  color+=uCyan*.54*stripe(facing-.21,.097)*(.64+.31*N.x);
  float shadeWidth=min(.105,uHole*.58);
  vec2 offset=vec2(-.021,.024)*smoothstep(.025,.16,uHole);
  color*=1.-.72*smoothstep(uHole-shadeWidth,uHole+.018,length(vWorld.xy+offset));
` + finish;

const glow = common + /* glsl */`
void main() {
  float d=length(vWorld.xy);
  float spread=min(.41,uHole*1.64+.047);
  float glow=uPower*smoothstep(.001,.054,uHole);
  vec3 c=uCyan*(.076*exp(-sq(d/spread))+.023*exp(-sq(d/(spread*2.))));
  c+=uCyan*.105*smoothstep(.84,1.31,uPower)*exp(-sq(d/.51));
  c+=vec3(.15,.83,1.)*.066*exp(-sq(d/(.08+spread*.22)));
  gl_FragColor=vec4(c*glow,1.);
}`;

let state;

export async function setup(ctx) {
  const T=ctx.THREE, C=CONFIG, I=C.iris, palette=C.palette;
  const random=ctx.seededRandom(C.seed);
  const renderer=new T.WebGLRenderer({antialias:true, preserveDrawingBuffer:true});
  renderer.setPixelRatio(1);
  renderer.setSize(ctx.width,ctx.height,false);
  Object.assign(renderer.domElement.style,{width:'100%',height:'100%',display:'block'});
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=C.exposure;
  renderer.setClearColor(0x020306);
  ctx.stage.appendChild(renderer.domElement);
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(19,ctx.width/ctx.height,.1,20);
  const shared={
    uGrain:{value:makeGrain(T,random)}, uCyan:{value:new T.Vector3(...palette.cyan)},
    uBlue:{value:new T.Vector3(...palette.deepBlue)},
    uTime:{value:0}, uHole:{value:0}, uTravel:{value:0}, uPower:{value:0},
  };
  function shader(fragmentShader, params={}, opts={}) {
    const uniforms={...shared};
    for(const [k,v] of Object.entries(params))
      uniforms[k]={value:Array.isArray(v)?new T.Vector3(...v):v};
    return new T.ShaderMaterial({vertexShader:vertex,fragmentShader,uniforms,...opts});
  }
  function metal(tint,gain,rough,turned=1,options={}) {
    return shader(hardware,{uTint:palette[tint],uGain:gain,uRough:rough,
      uTurned:turned,uSlot:0,uRecess:0,uSeat:0,uBack:0,uEdge:0,...options});
  }
  const gold=metal('gold',.89,.23), bright=metal('gold',1.38,.14);
  const bronze=metal('bronze',.52,.41), iron=metal('iron',.78,.54);
  const polished=metal('steel',.67,.24), shadow=metal('black',.23,.84);
  const cast=metal('casting',.69,.79,0,{uBack:1}), side=metal('iron',.34,.72,.03);
  const seat=metal('iron',.61,.48,1,{uSeat:1});
  const well=metal('iron',.52,.30,1,{uRecess:1});
  const innerGold=metal('gold',.55,.26,1,{uRecess:1});

  function add(geo,material,parent=scene) {
    const mesh=new T.Mesh(geo,material);
    parent.add(mesh);
    return mesh;
  }
  function geometry(vertices,indices,normals) {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    g.setIndex(indices);
    if (normals) g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
    else g.computeVertexNormals();
    return g;
  }
  // A radial section is a list of [radius, z] stations. Duplicate vertices
  // between stations preserve the crisp ground facets of the turned parts.
  function turned(profile, material, parent=scene, segments=384) {
    const pos=[],norm=[],tri=[];
    for(let j=1;j<profile.length;j++) {
      const [r0,z0]=profile[j-1], [r1,z1]=profile[j];
      const dr=r1-r0, dz=z1-z0, len=Math.hypot(dr,dz);
      for(let i=0;i<=segments;i++) {
        const a=TAU*i/segments, c=Math.cos(a),s=Math.sin(a);
        const k=pos.length/3;
        pos.push(r0*c,r0*s,z0,r1*c,r1*s,z1);
        for(let l=0;l<2;l++) norm.push(-dz*c/len,-dz*s/len,dr/len);
        if(i<segments) tri.push(k,k+1,k+2,k+1,k+3,k+2);
      }
    }
    return add(geometry(pos,tri,norm),material,parent);
  }

  // Cast back plate, shadow reveal and scalloped outer rails.
  add(new T.BoxGeometry(3.38,4.5,.22),cast).position.z=-.56;
  function rail(profile, material, sign) {
    const pos=[],tri=[];
    for(let j=1;j<profile.length;j++) {
      for(let i=0;i<=260;i++) {
        const y=-1.7+i*3.4/260;
        const k=pos.length/3;
        for(const [x,z,f] of [profile[j-1],profile[j]]) {
          const ear=.24*(1-smooth(Math.abs(y),[.38,.68]))
            -.106*Math.exp(-Math.pow(y/.127,2));
          pos.push(sign*(x+ear*f),y,z);
        }
        if(i<260) {
          const pair=[k,k+1,k+2,k+1,k+3,k+2];
          tri.push(...(sign>0?pair:pair.reverse()));
        }
      }
    }
    add(geometry(pos,tri),material);
  }
  for(const sign of [-1,1]) {
    rail([[1.46,-.53,.10],[1.49,-.37,.10],[1.504,-.36,.10],
      [1.512,-.36,.10],[1.525,-.42,.10],[1.61,-.42,.1]],shadow,sign);
    rail([[1.535,-.43,.23],[1.535,-.245,.23],[1.55,-.224,.23],
      [1.56,-.221,.23],[1.708,-.221,1],[1.725,-.235,1],[1.73,-.51,1]],side,sign);
  }
  turned([[1.27,-.436],[1.40,-.406],[1.437,-.424],[1.495,-.445]],shadow);

  // Slotted fasteners cut as two solid half heads, with a floor in the slot.
  function screw(x,y,z,r,angle,tint) {
    const group=new T.Group();
    group.position.set(x,y,z);
    group.rotation.z=angle;
    scene.add(group);
    const profile=(pts,mat)=>turned(pts.map(([a,b])=>[r*a,r*b]),mat,group,72);
    profile([[0,.016],[1.05,.016],[1.09,.027],[1.19,.021],[1.23,-.002]],shadow);
    profile([[1.02,.021],[1.073,.074],[1.122,.076],[1.16,.031]],tint);
    profile([[0,.064],[.941,.064],[.982,.016]],shadow);
    const head=metal('steel',.73,.32,.71,{uSlot:r});
    const section=[[.105,.30],[.46,.296],[.78,.26],[.89,.216],[.956,.143],[.964,.064]];
    for(const sign of [-1,1]) {
      const pos=[],tri=[];
      const steps=56;
      for(let j=0;j<section.length;j++) {
        const [radius,h]=section[j], cut=Math.asin(.105/radius);
        for(let i=0;i<=steps;i++) {
          const a=mix(cut,Math.PI-cut,i/steps);
          const k=pos.length/3;
          pos.push(sign*r*radius*Math.cos(a),sign*r*radius*Math.sin(a),r*h);
          if(i<steps && j<section.length-1) {
            const b=k+steps+1;
            tri.push(k,b,k+1,k+1,b,b+1);
          }
        }
      }
      add(geometry(pos,tri),head,group);
      const wall=[],wallTri=[];
      for(let j=1-section.length;j<section.length;j++) {
        const [radius,h]=section[Math.abs(j)];
        const dx=Math.sign(j)*Math.sqrt(Math.max(0,radius*radius-.105*.105));
        const k=wall.length/3;
        wall.push(sign*dx*r,sign*.105*r,.061*r,sign*dx*r,sign*.105*r,h*r);
        if(j<section.length-1) wallTri.push(k,k+2,k+1,k+1,k+2,k+3);
      }
      add(geometry(wall,wallTri),iron,group);
    }
  }
  for (const x of [-1,1]) for (const y of [-1,1]) {
    screw(x*1.197,y*1.085,-.438,.173,(random()-.5)*Math.PI+.95*x*y,polished);
    screw(x*1.814,y*.391,-.218,.099,.48+(random()-.5)*.67,iron);
  }

  // The toothed actuator travels behind the stationary front retaining ring.
  const gear=new T.Group();
  gear.position.z=.052;
  scene.add(gear);
  turned([[1.31,-.38],[1.31,-.115],[1.368,-.115],[1.377,-.127],[1.377,-.34]],gold,gear);
  {
    const pos=[],tri=[];
    const outline=[[0,0],[.18,0],[.234,.13],[.32,.91],[.378,1],[.685,1],
                   [.743,.91],[.836,.13],[.89,0],[1,0]];
    const stations=[[-.012,-.124],[0,-.137],[0,-.27],[-.012,-.287]];
    for(let n=0;n<I.teeth;n++) {
      for(let j=0;j<stations.length;j++) {
        for(let i=0;i<outline.length;i++) {
          const [s,h]=outline[i], angle=TAU*(n+s)/I.teeth;
          const [offset,z]=stations[j], r=1.376+h*.061+offset;
          const k=pos.length/3;
          if (j===0) pos.push(1.31*Math.cos(angle),1.31*Math.sin(angle),-.124);
          pos.push(r*Math.cos(angle),r*Math.sin(angle),z);
          if(i<outline.length-1) {
            if(j===0) tri.push(k,k+1,k+2,k+1,k+3,k+2);
            else {
              // First band interleaves the inner and outer vertices.
              const b=j===1?k-2*outline.length+i+1:k-outline.length;
              const next=j===1?b+2:b+1;
              tri.push(b,k,next,k,k+1,next);
            }
          }
        }
      }
    }
    add(geometry(pos,tri),gold,gear);
  }

  // Fixed bezel, inlaid fillets, hairline grooves and a recessed black throat.
  turned([[1,-.174],[1,.043],[1.01,.063],[1.04,.069],[1.10,.07],[1.31,.065],
          [1.338,.023],[1.338,-.198]],shadow);
  turned([[1,.027],[1.006,.062],[1.012,.078],[1.019,.085],[1.037,.095],
          [1.048,.098],[1.055,.086]],gold);
  turned([[1.048,.097],[1.057,.104],[1.068,.106],[1.079,.096],[1.084,.088]],bronze);
  turned([[1.055,.103],[1.061,.113],[1.067,.113],[1.069,.109]],bright);
  turned([[1.078,.084],[1.084,.116],[1.092,.128],[1.109,.135],[1.128,.136],
          [1.134,.133],[1.141,.136],[1.267,.136],[1.278,.135],[1.284,.129],
          [1.292,.131],[1.306,.126],[1.318,.113],[1.321,.082],[1.322,-.085]],seat);
  turned([[1.079,.103],[1.083,.12],[1.088,.124]],polished);
  turned([[1.307,.118],[1.313,.119],[1.321,.113],[1.334,.082],[1.335,-.12]],gold);
  turned([[1.323,.074],[1.334,.074],[1.342,.058],[1.342,-.102]],bronze);
  for (const r of [1.115,1.127,1.265,1.274]) {
    turned([[r-.001,.1361],[r+.001,.1361]],iron);
  }
  for (const a of [34,90,146,214,270,326]) {
    screw(1.205*Math.cos(a*deg),1.205*Math.sin(a*deg),.1365,.080,random()*Math.PI+a*deg*1.32,iron);
  }

  // Nested lens cell. The clear glass extends underneath the first lip.
  const radius=C.core.radius, z=C.core.front-radius;
  const cell=(profile,mat)=>turned(profile.map(([r,dz])=>[r*radius,z+dz]),mat);
  cell([[0,-.09],[2.17,-.09]],shadow);
  cell([[.938,.086],[.97,.143],[.988,.154],[1.021,.157],[1.043,.145],
        [1.071,.115],[1.087,.042],[1.51,.01],[1.535,-.02]],well);
  cell([[.946,.112],[.96,.151],[.97,.158],[.982,.155]],innerGold);
  cell([[1.049,.124],[1.063,.142],[1.082,.138],[1.104,.077],[1.104,.036]],innerGold);
  cell([[1.12,.068],[1.142,.095],[1.218,.095],[1.236,.071],[1.25,.039]],well);
  cell([[1.265,.048],[1.277,.093],[1.29,.106],[1.318,.111],[1.33,.103],[1.349,.05]],innerGold);
  cell([[1.348,.043],[1.383,.132],[1.422,.151],[1.444,.153],[1.49,.108],[1.6,.079]],well);
  const illuminated=shader(common + `
    void main(){
      float cycle=atan(vLocal.y,vLocal.x)*6.;
      float arc=smoothstep(-.97,-.82,cos(cycle));
      vec3 color=uPower*(.01+arc)*uCyan*.76;
    ` + finish);
  cell([[1.16,.096],[1.175,.096]],illuminated);
  add(new T.SphereGeometry(radius,128,80),shader(glass,{uDrift:C.core.drift})).position.z=z;

  // Sample the circular cutting edge by arc length. For each radius, copy
  // the preceding leaf's edge to make an exact shared seam at every opening.
  const leaves=[], rows=108, columns=14, nose=22;
  const step=TAU/I.count;
  const g=new T.BufferGeometry();
  const position=new T.BufferAttribute(new Float32Array((rows+1)*(columns+1)*3),3);
  position.setUsage(T.DynamicDrawUsage);
  g.setAttribute('position',position);
  const normals=[],indices=[];
  for(let j=0;j<=rows;j++) {
    for(let i=0;i<=columns;i++) {
      normals.push(0,0,1);
      if(i<columns && j<rows) {
        const k=j*(columns+1)+i, b=k+columns+1;
        indices.push(k,b,k+1,k+1,b,b+1);
      }
    }
  }
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  g.setIndex(indices);
  const wall=new T.BufferGeometry();
  const wallPos=new T.BufferAttribute(new Float32Array((rows+1)*4*3),3);
  const wallNormals=new T.BufferAttribute(new Float32Array((rows+1)*4*3),3);
  wallPos.setUsage(T.DynamicDrawUsage);
  wallNormals.setUsage(T.DynamicDrawUsage);
  const wallIndices=[];
  for(let j=0;j<=rows;j++) {
    if(j<rows) {
      const k=j*4;
      wallIndices.push(k,k+4,k+1,k+1,k+4,k+5);
      if(j<nose) wallIndices.push(k+2,k+3,k+6,k+3,k+7,k+6);
    }
  }
  wall.setAttribute('position',wallPos);
  wall.setAttribute('normal',wallNormals);
  wall.setIndex(wallIndices);
  const cutEdge=metal('gold',.68,.42,0,{uEdge:1});
  for(let i=0;i<I.count;i++) {
    const mat=shader(brass,{uGold:palette.leaf,uCurve:I.curvature,uStep:step,
      uAngle:0,uPivotAngle:0,uBrush:I.brushAngle*deg,uSeed:i*1.693});
    const blade=add(g,mat);
    const edge=add(wall,cutEdge,blade);
    blade.frustumCulled=edge.frustumCulled=false;
    leaves.push(blade);
  }

  function setIris(opening) {
    const R=I.curvature, P=I.pivot, D=R-opening;
    // The cutting circle stays a fixed distance from the pin as it swings.
    const pivotAngle=Math.acos((R*R-D*D-P*P)/(2*D*P));
    const millAngle=Math.atan2(P*Math.sin(pivotAngle),P*Math.cos(pivotAngle)+D);
    const joinRadius=Math.sqrt(R*R-(D*Math.sin(step/2))**2)-D*Math.cos(step/2);
    const join=Math.asin(joinRadius*Math.sin(step/2)/R);
    const end=Math.acos((D*D+R*R-1.076**2)/(2*D*R));
    const prevX=-D*Math.cos(step), prevY=D*Math.sin(step);
    for(let j=0;j<=rows;j++) {
      const s=j<=nose?join*j/nose:mix(join,end,Math.pow((j-nose)/(rows-nose),1.36));
      const x=R*Math.cos(s)-D, y=R*Math.sin(s);
      const rho=Math.hypot(x,y), theta=Math.atan2(y,x);
      const lower=j<nose?-theta:theta-step;
      for(let i=0;i<=columns;i++) {
        const alpha=mix(lower,theta,i/columns);
        const px=rho*Math.cos(alpha), py=rho*Math.sin(alpha);
        const clearance=Math.max(0,R-Math.hypot(px-prevX,py-prevY));
        const height=.022*clearance;
        position.setXYZ(j*(columns+1)+i,px,py,height);
        if(i===0 || i===columns) {
          const k=4*j+(i===0?2:0);
          wallPos.setXYZ(k,px,py,height);
          wallPos.setXYZ(k+1,px,py,-.027);
          // The two arcs bounding the nose share the same cutting circle.
          const nx=-(px+D)/R, ny=-py/R;
          wallNormals.setXYZ(k,nx,ny,0);
          wallNormals.setXYZ(k+1,nx,ny,0);
        }
      }
    }
    position.needsUpdate=wallPos.needsUpdate=wallNormals.needsUpdate=true;
    for(let i=0;i<leaves.length;i++) {
      const a=i*step+I.clocking*deg-pivotAngle;
      leaves[i].rotation.z=a;
      const u=leaves[i].material.uniforms;
      u.uAngle.value=a;
      u.uPivotAngle.value=millAngle;
    }
  }
  const halo=add(new T.PlaneGeometry(4.8,4.8),shader(glow,{},{
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    depthTest:false,toneMapped:false,
  }));
  halo.position.z=.21;
  halo.renderOrder=10;
  state={renderer,camera,scene,shared,gear,setIris};
}

export function renderAt(t) {
  const {renderer,camera,scene,shared,gear,setIris}=state;
  const m=motion(t), lens=CONFIG.camera;
  shared.uTime.value=t;
  shared.uHole.value=m.aperture;
  shared.uTravel.value=m.travel;
  shared.uPower.value=m.energy;
  setIris(m.aperture);
  gear.rotation.z=m.gear;
  const lerp=pair=>mix(pair[0],pair[1],m.dolly);
  const yaw=lerp(lens.yaw)*deg, pitch=lerp(lens.pitch)*deg;
  const distance=lens.distance;
  camera.position.set(distance*Math.sin(yaw)*Math.cos(pitch),
    distance*Math.sin(pitch),distance*Math.cos(yaw)*Math.cos(pitch));
  camera.lookAt(0,0,0);
  camera.rotateZ(lerp(lens.roll)*deg);
  camera.fov=2*Math.atan(lerp(lens.height)/(2*distance))/deg;
  camera.updateProjectionMatrix();
  renderer.render(scene,camera);
}
