// All distances are in radii of the assembled star. Times are in seconds.
const CONFIG = {
  seed: 714023,
  timing: {
    firstArrival: 0.48, assembled: 2.20,
    kindle: 0.76, ignition: 2.01, flashWidth: 0.16,
    departure: 2.60, shed: 2.80, end: 5.0,
  },
  camera: {
    fov: 31.5, startDistance: 15.8, portraitDistance: 13.6,
    finalDistance: 14.1, yawStart: -0.165, yawEnd: 0.13, elevation: 0.045,
  },
  sphere: {
    radius: 1, finalScale: 0.84, spin: 0.58,
    finalPosition: [3.18, 0.80, 0.16], dip: 0.27,
  },
  motes: {
    count: 18800, spread: 7.40, curl: 0.27, shutter: 0.0085,
    size: 1.0, shedFraction: 0.62, speed: 3.92, tailBend: 0.96,
  },
  // Emission colors are linear RGB ratios. The dark sky is in display RGB.
  palette: {
    copper: [1, 0.176, 0.006], honey: [1, 0.415, 0.035],
    gold: [1, 0.56, 0.165], whiteHot: [1, 0.82, 0.47],
    scatter: [1, 0.55, 0.17], halo: [1, 0.289, 0.003],
    sky: [0.009, 0.060, 0.099], mist: [0.048, 0.168, 0.244],
  },
  optics: { exposure: 1.0, bloom: [0.125, 0.075, 0.061, 0.063, 0.085], halo: 0.52 },
};

let drawFrame;

const screenVertex = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`;

const noiseCode = `
  uniform highp sampler3D noiseVolume;
  float volumeAt(vec3 p) {
    vec3 f = fract(p);
    return texture(noiseVolume, (floor(p) + f*f*(3.-2.*f) + .5) / 64.).r;
  }
  float clouds(vec3 p) {
    float n = .52 * volumeAt(p);
    p = p.yzx * 2.09 + 13.1;
    n += .252 * volumeAt(p);
    p = p.yzx * 2.05 + 7.3;
    n += .132 * volumeAt(p);
    p = p.yzx * 2.11 + 9.4;
    n += .064 * volumeAt(p);
    return n + .032 * volumeAt(p.zxy * 2.03);
  }
`;

// Bake the distant dust once. Two scales of domain warping break up the
// luminous folds and keep large windows of black between the blue clouds.
const skyFragment = `
  varying vec2 vUv;
  uniform vec3 sky, mist;
  uniform float aspect;
  ${noiseCode}
  void main() {
    vec2 p = (vUv - .5) * vec2(aspect,1.);
    vec3 q = vec3(p*3.7, 23.43);
    vec2 w = vec2(clouds(q),clouds(q+4.9)) - .5;
    vec2 folds = vec2(clouds(q*2.45 + vec3(2.5*w,0.)),
                       clouds(q.yxz*2.8 + vec3(2.1*w,7.))) - .5;
    vec3 r = q + vec3(1.39*w + .53*folds,0.);
    float body = clouds(1.54*r + 9.);
    float filaments = clouds(4.4*r + 1.85*body);
    float dust = clouds(11.*r + 3.2*filaments);
    float h = p.y + .178*p.x - .068*cos(8.*p.x+1.28) + .26*w.x + .1*folds.y;
    float belt = exp(-16.*h*h);
    float ridge = exp(-87.*h*h);
    float density = smoothstep(.18,.82, body*.58 + filaments*.34 + dust*.22);
    float glint = smoothstep(.51,.85, .53*filaments+.29*body+.18*dust);
    vec3 c = vec3(.0018,.003,.006) + sky*(.21+.89*density)*belt;
    c += mist * (.20*density + glint*1.29) * (.42*belt+.58*ridge);
    c += vec3(.042,.035,.041)*smoothstep(.42,.78,body)*exp(-5.*dot(p,p));
    c *= .36 + .72*smoothstep(.10,.74,abs(p.x)+.15*body);
    c *= 1.-.88*smoothstep(.68,1.13,length(p*vec2(.88,1.61)));
    gl_FragColor = vec4(c,1.);
  }
`;

const spinCode = `
  uniform float spin;
  mat2 turn(float a) {
    float c = cos(a), s = sin(a);
    return mat2(c,s,-s,c);
  }
  vec3 rotateStar(vec3 p, float t) {
    p.xz = turn(-spin*t)*p.xz;
    p.xy = turn(.28+.13*t)*p.xy;
    return p;
  }
`;

const coreVertex = `
  uniform vec3 center;
  uniform float radius, time, heat;
  varying vec3 vSurface, vNormalEye;
  ${spinCode}
  void main() {
    vSurface = normal;
    vec3 n = rotateStar(normal,time);
    vNormalEye = mat3(viewMatrix)*n;
    // Only the incandescent interior occludes grains on the far side.
    vec3 p = center + n*radius*.983*smoothstep(0.,.32,heat);
    gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
  }
`;

const coreFragment = `
  uniform float time, heat, flash;
  uniform vec3 copper, gold, whiteHot;
  varying vec3 vSurface, vNormalEye;
  ${noiseCode}
  void main() {
    vec3 n = normalize(vSurface);
    vec3 p = 3.1*n + vec3(.17,-.34,.21)*time;
    vec3 eddy = vec3(volumeAt(p), volumeAt(p+8.1), volumeAt(p+17.))-.5;
    vec3 q = n*4.5 + 1.66*eddy;
    q.y -= .46*time;
    float medium = clouds(q);
    float convection = clouds(q*2.76 + 2.*medium + .33*time);
    vec3 cell = 29.*n + eddy*3.8 + 2.*convection + vec3(0.,time,0.);
    float fine = volumeAt(cell);
    float lace = 1.-smoothstep(.015,.178,abs(fine-.51));
    float grain = volumeAt(n*43.+1.2*fine+time);
    float hot = smoothstep(.25,.75,.55*medium+.36*convection+.09*grain);
    vec3 eyeNormal = normalize(vNormalEye);
    float limb = 1.-abs(eyeNormal.z);
    // Darker amber cells under a broken layer of white-hot granules.
    float fire = .19 + 1.89*hot + .38*lace*convection + .17*grain*grain;
    fire *= 1.-.32*limb + .12*eyeNormal.y;
    float sparks = smoothstep(.57,.87,.45*grain+.55*fine);
    vec3 tint = mix(copper,gold,.56*hot);
    tint = mix(tint,whiteHot,.10+.26*smoothstep(.35,.83,hot));
    tint.b += .071*(1.-hot);
    vec3 emission = (fire*tint + whiteHot*sparks*1.04)*heat*(1.+.45*flash);
    gl_FragColor = vec4(emission,1.);
  }
`;

// A separate, optically thin outer atmosphere. Vary the scale height along
// the limb so that individual flares taper into fine jets of illuminated gas.
const coronaVertex = `
  uniform vec3 center;
  uniform float radius;
  varying vec2 vPlane;
  void main() {
    vPlane = position.xy*1.69;
    vec4 view = viewMatrix*vec4(center,1.);
    view.xy += vPlane*radius;
    gl_Position = projectionMatrix*view;
  }
`;

const coronaFragment = `
  uniform float time, heat, flash, release;
  uniform vec3 honey, gold;
  varying vec2 vPlane;
  ${noiseCode}
  float lobe(vec2 n, vec2 axis, float sharpness) {
    return exp(-sharpness*max(0.,1.-dot(n,axis)));
  }
  void main() {
    float r = length(vPlane);
    if (r < .948 || r > 1.64) discard;
    float h = max(0.,r-.99);
    vec2 n = vPlane/r;
    float w = volumeAt(vec3(n*7., h*4.-time*.95))-.5;
    vec2 d = normalize(n + vec2(-n.y,n.x)*h*(.27*w+.33*sin(time*1.73+n.x*5.)));
    float surge = .81 + .19*sin(4.*time);
    float plume = lobe(d,vec2(-.798,.603),360.)*surge
                + lobe(d,vec2(.996,-.089),580.)*(1.6-surge)
                + lobe(d,vec2(.598,.801),810.)*.58
                + lobe(d,vec2(-.24,-.971),245.)*.25
                + lobe(d,vec2(-.8944,-.4472),28.)*release;
    float stream = volumeAt(vec3(d*35.,h*5.-time*1.7));
    float threads = volumeAt(vec3(d*93.,h*9.-time*2.1));
    float reach = .022+.057*stream*stream+.188*plume;
    float jet = exp(-h/reach) * (.26+threads*threads) * (.24+plume*2.25);
    float edge = exp(-abs(r-.99+w*.035)*52.);
    vec3 light = gold*edge*(.24+threads) + mix(honey,gold,.4)*jet;
    light *= smoothstep(.948,.986,r)*(1.-smoothstep(1.38,1.63,r));
    gl_FragColor = vec4(light*heat*(1.+flash),1.);
  }
`;

// Each instance has a destination on the star and an optional time of escape.
// Both ends of the exposure run through the very same trajectory function.
const moteVertex = `
  attribute vec4 orbit, home, style, wake;
  attribute vec3 drift;
  uniform float time, radius, lastRadius, shutter, curl, moteSize, tailBend, heat;
  uniform vec3 center, lastCenter;
  uniform vec2 resolution;
  uniform vec3 honey, gold, whiteHot, copper;
  varying vec2 vDelta;
  varying float vExtent, vWidth;
  varying vec3 vFlux;
  ${spinCode}

  vec3 trajectory(float t, float R, vec3 head) {
    float phase = style.y;
    float landing = orbit.w;
    // Let a few arms fall in late enough to see the last grains land.
    float late = smoothstep(1.48,2.14,landing)*smoothstep(.58,.96,style.w);
    float progress = smoothstep(.39*landing-.47+.56*late, landing, t);
    float distanceLeft = (orbit.x+1.05*(1.-smoothstep(0.,.72,t)))*(1.-progress);
    float theta = orbit.y+.49*t-curl*distanceLeft+1.18/(1.+.85*distanceLeft);
    vec3 cloud = vec3(cos(theta),.64*sin(theta),orbit.z+.24*sin(theta+.5));
    cloud.xy = turn(.20)*cloud.xy;
    cloud.y += .10*cloud.z;
    cloud.z += .058*sin(phase+2.65*t);
    float loft = home.w*(.68+.32*sin(phase+3.25*t));
    vec3 anchor = rotateStar(home.xyz,t)*(1.+loft);
    vec3 p = cloud*distanceLeft + anchor*(R+.10*distanceLeft)/(1.+.46*distanceLeft);

    float age = t-wake.x;
    if (age > -.41) {
      // Roll surface grains round the trailing hemisphere before detachment.
      vec2 yz = wake.yz;
      float back = -sqrt(max(.02,1.-dot(yz,yz)));
      vec3 outlet = vec3(back,yz);
      if (age <= 0.) {
        // Follow the surface even when the outlet is opposite the grain.
        vec3 start = normalize(p);
        vec3 tangent = outlet-start*dot(start,outlet);
        float arc = atan(length(tangent),dot(start,outlet))*smoothstep(-.41,0.,age);
        p = (start*cos(arc)+normalize(tangent)*sin(arc))
            * mix(length(p),R,smoothstep(-.41,-.1,age));
      } else {
        float s = age*drift.z;
        float f = 1.-exp(-1.35*s);
        float a = wake.w;
        float k = (.50+.13*sin(a))*s + a - 1.19*t + .42*sin(3.*wake.x+a);
        float spread = .095+.085*s;
        float bend = -.195*s - tailBend*sin(.628*s)*smoothstep(0.,1.4,s+.68);
        bend += .31*smoothstep(4.8,9.,s);
        vec2 stream = vec2(sin(k)+.35*sin(1.47*k+a), 1.5*cos(k));
        vec2 scatter = drift.xy*(.065+.067*s+.007*s*s);
        vec2 path = vec2(bend,.41*sin(.82*s)) + f*(stream*spread + scatter);
        p = vec3(mix(back,-.73,f)*R-s, path + yz*R*exp(-1.37*s));
      }
    }
    return p + head;
  }

  void main() {
    vec3 p = trajectory(time,radius,center);
    float exposureTime = shutter*(.58+.78*style.z);
    vec3 prior = trajectory(time-exposureTime,
        mix(radius,lastRadius,exposureTime/shutter),
        mix(center,lastCenter,exposureTime/shutter));
    vec4 view = viewMatrix*vec4(p,1.);
    vec4 clip = projectionMatrix*view;
    vec4 old = projectionMatrix*viewMatrix*vec4(prior,1.);
    vec2 velocity = .5*resolution*(clip.xy/clip.w-old.xy/old.w);
    float len = length(velocity);
    vec2 tangent = len > .0001 ? velocity/len : vec2(1.,0.);
    float px = resolution.y/720.;
    float age = time-wake.x;
    float gathered = smoothstep(orbit.w-.32, orbit.w+.12,time);
    float escaping = smoothstep(-.12,.12,age);
    float bound = gathered*(1.-escaping);

    // Defocus the nearest flecks, conserving their integrated radiance.
    float lens = clamp(13.6/max(1.,-view.z),.4,2.6);
    float size = (.54+.95*pow(style.x,4.)+1.08*pow(style.x,35.))*moteSize;
    float focus = (view.z-(viewMatrix*vec4(center,1.)).z);
    float coc = .12*max(0.,abs(focus)-1.4)*lens;
    float width = size*px*lens*(1.-.18*bound);
    vWidth = sqrt(width*width+coc*coc*px*px+.15);
    vExtent = min(len*.5,11.*px);
    vec2 extent = vec2(vExtent,0.)+3.7*vWidth;
    vDelta = position.xy*extent;
    vec2 offset = tangent*(vDelta.x-vExtent) + vec2(-tangent.y,tangent.x)*vDelta.y;
    clip.xy += offset*(2./resolution)*clip.w;
    gl_Position = clip;

    float twinkle = .5+.5*sin(style.y+time*(3.4+style.z*4.6));
    float energy = (.24+1.65*style.w*style.w+.62*pow(style.x,8.))*(.48+.8*twinkle);
    energy += 3.1*pow(twinkle,12.)*smoothstep(.73,1.,style.x);
    // As grains fuse, transfer their light to the continuous photosphere.
    float fused = smoothstep(.0,.94,heat)*smoothstep(orbit.w-.16,orbit.w+.25,time);
    float infall = .64+.36*smoothstep(.62,1.68,time);
    float settled = mix(.22+.55*heat,.085,fused);
    energy *= mix(mix(infall,settled,gathered),1.,escaping);
    energy *= width*width/(vWidth*vWidth) / (1.+.64*vExtent/vWidth);
    energy *= 1.+.48*smoothstep(0.,.27,age);
    energy *= 1.-smoothstep(.96,2.35,age);
    energy *= 1.-.50*smoothstep(.18,1.65,age);
    vec3 tint = mix(copper,honey,smoothstep(.0,.54,style.z));
    tint = mix(tint,gold,smoothstep(.42,.88,style.z));
    tint = mix(tint,whiteHot,smoothstep(.81,1.,style.z)*(.63+.37*twinkle));
    tint = mix(tint,whiteHot,.24*smoothstep(-.05,.13,age)*(1.-smoothstep(.13,.75,age)));
    vFlux = tint * energy;
  }
`;

const moteFragment = `
  varying vec2 vDelta;
  varying float vExtent, vWidth;
  varying vec3 vFlux;
  void main() {
    vec2 d = vec2(max(0.,abs(vDelta.x)-vExtent),vDelta.y)/vWidth;
    float d2 = dot(d,d);
    float along = 1.+.52*vDelta.x/(vExtent+vWidth);
    vec3 profile = vec3(exp(-d2)) + vec3(.068,.045,.021)*exp(-.225*d2);
    gl_FragColor = vec4(vFlux * profile * along,1.);
  }
`;

function particleGeometry(THREE, random) {
  const cfg = CONFIG.motes, beats = CONFIG.timing;
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex([0,1,2,2,3,0]);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    -1,-1,0, 1,-1,0, 1,1,0, -1,1,0
  ],3));
  geometry.instanceCount = cfg.count;
  const reserve = (name,n) => {
    const array = new Float32Array(cfg.count*n);
    geometry.setAttribute(name,new THREE.InstancedBufferAttribute(array,n));
    return array;
  };
  const orbit = reserve('orbit',4), home = reserve('home',4);
  const style = reserve('style',4), wake = reserve('wake',4), drift = reserve('drift',3);
  const tau = 2*Math.PI;
  const bell = () => 2*(random()+random()+random()-1.5);
  const arms = [.32, 1.17, 2.82, 3.51, 4.42, 5.91];
  for (let i=0; i<cfg.count; ++i) {
    const u = random(), arm = Math.floor(random()*arms.length);
    const diffuse = random()<.27;
    const angle = arms[arm] + bell()*(diffuse ? .84 : .068+.089*u);
    const depth = .28*Math.sin(arm*2.31) + bell()*(diffuse ? .37 : .095);
    const d = (.54 + cfg.spread*Math.pow(u,.84))*(.89+.24*random());
    const arrival = beats.firstArrival + (beats.assembled-beats.firstArrival)
      * (.84*u + .16*random());
    orbit.set([d,angle,depth,arrival],4*i);
    const z = 2*random()-1, az = tau*random();
    const rr = .927+.082*random(), xy = Math.sqrt(1-z*z)*rr;
    const loft = random()<.047 ? .047+.54*random()**3 : .036*random();
    home.set([xy*Math.cos(az),xy*Math.sin(az),z*rr,loft],4*i);
    style.set([random(),tau*random(),random(),random()],4*i);

    const escape = random()<cfg.shedFraction ?
      beats.shed+(beats.end-beats.shed+.36)*random() : beats.end+2;
    const offset = tau*random(), r = .84*Math.sqrt(random());
    const strand = Math.floor(random()*7)*tau/7;
    const tailSpread = .13 + 1.54*random()**3;
    wake.set([escape,r*Math.cos(offset)-.11,r*Math.sin(offset),strand],4*i);
    drift.set([bell()*tailSpread,bell()*tailSpread,
      cfg.speed*(.97+.085*bell()+.105*Math.sin(strand))],3*i);
  }
  return geometry;
}

// Successive low-pass filters approximate lens scatter at five radii. The
// return pass accumulates the weighted levels in linear, unclipped light.
const blurFragment = `
  varying vec2 vUv;
  uniform sampler2D source, detail;
  uniform vec2 stepUV;
  uniform float weight;
  vec3 tap(vec2 d) { return texture2D(source,vUv+d).rgb; }
  void main() {
    vec2 a = stepUV, b = stepUV*vec2(1.,-1.);
    vec3 sum = .25*(tap(a)+tap(-a)+tap(b)+tap(-b));
    if (weight > 0.) sum += weight*texture2D(detail,vUv).rgb;
    else sum *= -weight;
    gl_FragColor = vec4(sum,1.);
  }
`;

const finishFragment = `
  varying vec2 vUv;
  uniform sampler2D lightMap, bloomMap, skyMap;
  uniform vec2 resolution;
  uniform vec3 screenStar, scatter, halo;
  uniform float aura, exposure, time, heat;
  vec3 filmic(vec3 x) {
    // ACES fitted curve, applied independently to preserve the amber shoulder.
    return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);
  }
  vec3 encode(vec3 x) {
    return mix(12.92*x,1.055*pow(x,vec3(1./2.4))-.055,step(vec3(.0031308),x));
  }
  void main() {
    vec2 uv = vUv;
    vec2 skyUV = (uv-.5)*(.981-.005*time)+.5+vec2(.005*(time-2.5),-.002*time);
    vec3 space = texture2D(skyMap,skyUV).rgb;
    vec2 d = (uv-screenStar.xy)*resolution;
    float r = length(d)/max(1.,screenStar.z);
    vec3 radiance = texture2D(lightMap,uv).rgb;
    // Soften subpixel scintillation on the disk while keeping free motes crisp.
    if (r < 1.08) {
      vec2 a = vec2(.36)/resolution;
      vec2 b = vec2(a.x,-a.y);
      vec3 soft = .25*(texture2D(lightMap,uv+a).rgb + texture2D(lightMap,uv-a).rgb
                     + texture2D(lightMap,uv+b).rgb + texture2D(lightMap,uv-b).rgb);
      radiance = mix(radiance,soft,smoothstep(.0,.55,heat)*(1.-smoothstep(1.,1.08,r)));
    }
    vec3 glow = texture2D(bloomMap,uv).rgb;
    float height = max(0.,r-.90);
    float falloff = .76*exp(-2.96*height)+.24*exp(-.78*height);
    vec3 haze = halo*aura*falloff;
    haze *= .92+.74*space.b;
    vec3 light = radiance + glow*scatter + haze;
    vec3 rgb = encode(filmic(light*exposure));
    rgb += (1.-rgb)*space*(1.-.72*smoothstep(.02,.55,rgb.r));
    float grain = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    gl_FragColor = vec4(rgb+(grain-.5)*.0045,1.);
  }
`;

export async function setup(ctx) {
  const {THREE, width, height, stage} = ctx;
  const {camera: cam, sphere, timing, motes, optics, palette} = CONFIG;
  const random = ctx.seededRandom(CONFIG.seed);
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(ctx.width, ctx.height, false);
  Object.assign(renderer.domElement.style, {width:'100%',height:'100%'});
  stage.appendChild(renderer.domElement);
  renderer.setClearColor(0x000000,0);
  const camera = new THREE.PerspectiveCamera(cam.fov,width/height,.1,65);
  const scene = new THREE.Scene();
  const plane = new THREE.PlaneGeometry(2,2);
  const fxCamera = new THREE.OrthographicCamera(-1,1,1,-1,0,2);
  fxCamera.position.z = 1;
  const quad = new THREE.Mesh(plane);
  quad.frustumCulled = false;
  const fx = new THREE.Scene();
  fx.add(quad);

  const target = (w,h,depth=false) => new THREE.WebGLRenderTarget(w,h,{
    type: THREE.HalfFloatType, depthBuffer:depth, stencilBuffer:false,
    minFilter:THREE.LinearFilter, magFilter:THREE.LinearFilter,
  });
  const skyRT = target(width,height);
  const lightRT = target(width,height,true);
  const levels = optics.bloom.map((weight,i) => {
    const scale = 2**(i+1);
    return target(Math.ceil(width/scale),Math.ceil(height/scale));
  });
  const sums = levels.slice(0,-1).map(rt => target(rt.width,rt.height));
  const bytes = new Uint8Array(64**3);
  for(let i=0;i<bytes.length;i++) bytes[i] = Math.floor(256*random());
  const volume = new THREE.Data3DTexture(bytes,64,64,64);
  volume.format = THREE.RedFormat;
  volume.wrapS = volume.wrapT = volume.wrapR = THREE.RepeatWrapping;
  volume.minFilter = volume.magFilter = THREE.LinearFilter;
  volume.needsUpdate = true;

  const uniform = value => ({value});
  const U = {
    noiseVolume:uniform(volume), aspect:uniform(width/height),
    time:uniform(0), center:uniform(new THREE.Vector3()), lastCenter:uniform(new THREE.Vector3()),
    radius:uniform(1), lastRadius:uniform(1), heat:uniform(0), flash:uniform(0),
    resolution:uniform(new THREE.Vector2(width,height)), spin:uniform(sphere.spin),
    shutter:uniform(motes.shutter), moteSize:uniform(motes.size), curl:uniform(motes.curl),
    tailBend:uniform(motes.tailBend), screenStar:uniform(new THREE.Vector3()),
    aura:uniform(0), release:uniform(0), exposure:uniform(optics.exposure),
    lightMap:uniform(lightRT.texture), skyMap:uniform(skyRT.texture),
    bloomMap:uniform(sums[0].texture),
  };
  for (const [key,rgb] of Object.entries(palette)) U[key] = uniform(new THREE.Vector3(...rgb));

  const material = (vertexShader,fragmentShader,options={}) => new THREE.ShaderMaterial({
    vertexShader, fragmentShader, uniforms:U, toneMapped:false, ...options,
  });
  const screenPass = (frag,uniforms=U) => material(screenVertex,frag,{
    uniforms, depthTest:false, depthWrite:false, blending:THREE.NoBlending,
  });
  const runPass = (mat,rt) => {
    quad.material = mat;
    renderer.setRenderTarget(rt);
    renderer.render(fx,fxCamera);
  };
  runPass(screenPass(skyFragment),skyRT);
  const core = new THREE.Mesh(new THREE.SphereGeometry(1,112,80),material(coreVertex,coreFragment));
  const additive = {transparent:true, depthWrite:false, blending:THREE.AdditiveBlending};
  const corona = new THREE.Mesh(plane,material(coronaVertex,coronaFragment,additive));
  const swarm = new THREE.Mesh(particleGeometry(THREE,random),material(moteVertex,moteFragment,additive));
  for (const mesh of [core,corona,swarm]) {
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
  const filter = {source:uniform(null), detail:uniform(null), stepUV:uniform(new THREE.Vector2()), weight:uniform(0)};
  const blur = screenPass(blurFragment,filter);
  const finish = screenPass(finishFragment);
  function filterLevel(from,to,scale,weight,detail) {
    filter.source.value = from.texture;
    filter.detail.value = (detail || from).texture;
    filter.stepUV.value.set(scale/from.width,scale/from.height);
    filter.weight.value = weight;
    blur.uniformsNeedUpdate = true;
    runPass(blur,to);
  }
  function bloom() {
    let src = lightRT;
    for(let i=0;i<levels.length;i++) {
      const weight = i===levels.length-1 ? optics.bloom[i] : 1;
      filterLevel(src,levels[i],.78,-weight);
      src = levels[i];
    }
    for(let i=sums.length-1;i>=0;i--) {
      filterLevel(src,sums[i],.61,optics.bloom[i],levels[i]);
      src = sums[i];
    }
  }

  const {smoothstep,clamp01} = ctx.ease;
  const mix = (x,y,s) => x+(y-x)*s;
  const flashAt = t => Math.exp(-(((t-timing.ignition)/timing.flashWidth)**2));
  function pose(t,center) {
    const s = clamp01((t-timing.departure)/(timing.end-timing.departure));
    const travel = s*s*(2-s);
    const [x,y,z] = sphere.finalPosition;
    center.set(x*travel,y*travel-sphere.dip*Math.sin(Math.PI*s)**2,z*travel);
    const mass = smoothstep(.5*timing.firstArrival,timing.assembled,t);
    const growing = .18+.82*Math.pow(mass,.62);
    const shedding = smoothstep(timing.shed,timing.end,t);
    return sphere.radius*growing*(1+.032*flashAt(t))*mix(1,sphere.finalScale,shedding);
  }

  drawFrame = t => {
    U.time.value = t;
    U.radius.value = pose(t,U.center.value);
    U.lastRadius.value = pose(t-motes.shutter,U.lastCenter.value);
    U.heat.value = smoothstep(timing.kindle,timing.ignition,t);
    U.flash.value = flashAt(t);
    U.release.value = smoothstep(timing.departure,timing.shed,t)
      * (1-.80*smoothstep(timing.shed,timing.shed+.42,t));
    U.aura.value = optics.halo*(.92*U.heat.value+.08*smoothstep(timing.firstArrival,timing.kindle,t))
      * (1+.90*U.flash.value+.16*U.release.value);
    const orbit = mix(cam.yawStart,cam.yawEnd,t/timing.end);
    const pitch = cam.elevation*Math.cos(Math.PI*t/timing.end);
    const distance = mix(cam.startDistance,cam.portraitDistance,smoothstep(-.7,timing.assembled,t))
      +(cam.finalDistance-cam.portraitDistance)*smoothstep(timing.departure,timing.end,t);
    camera.position.setFromSphericalCoords(distance,Math.PI*.5-pitch,orbit);
    camera.lookAt(0,0,0);
    camera.updateMatrixWorld();
    const projected = U.screenStar.value.copy(U.center.value).applyMatrix4(camera.matrixWorldInverse);
    const apparentRadius = U.radius.value*height*camera.projectionMatrix.elements[5]/(-2*projected.z);
    projected.applyMatrix4(camera.projectionMatrix);
    projected.set(.5+.5*projected.x,.5+.5*projected.y,apparentRadius);

    renderer.setRenderTarget(lightRT);
    renderer.render(scene,camera);
    bloom();
    runPass(finish,null);
  };
}

export function renderAt(t) {
  drawFrame(t);
}
