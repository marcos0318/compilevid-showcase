// A slit of light crossing an unglazed porcelain band.
// Distances are in outer radii. The camera looks towards -Z, with Y up.
const CONFIG = {
  seed: 73129,
  beats: {
    sweep: [0, 5],
    accelerate: [1.85, 3.82],
    innerBounce: [1.14, 3.48],
    powder: [1.35, 3.6],
    air: [2.22, 5.12],
    flag: [3.72, 4.96]
  },
  camera: {
    distance: [12.55, 11.52],
    elevation: [9.3, 9.12],
    centerX: [0.496, 0.494],
    centerY: [0.699, 0.725],
    startWidth: 0.424,
    focusZ: [1.68, 0.86],
    focusPull: [0.08, 1.22],
    aperture: 1.36,
    softness: 0.85
  },
  ring: {
    bore: 0.744, foot: 0.846, height: 0.465,
    shoulder: 0.816, ridgeHeight: 0.294, twist: 0.087,
    segments: 384, microRelief: 0.17
  },
  slit: {
    // Vertical intercept as a fraction of frame height, rise per unit width.
    edge: [0.756, 0.55], slope: [0.181, 0.119],
    width: [0.35, 0.222], spread: [0.086, 0.032],
    penumbra: 0.204, key: [-0.86, 0.49, -0.155],
    throwX: 0.64, throwZ: 0.502
  },
  palette: { // linear reflectance tints, relative to green
    porcelain: [1.175, 1.0, 0.847],
    bounce: [1.6, 1.0, 0.51],
    daylight: [0.956, 1.0, 1.107],
    graphite: [0.994, 1.0, 1.081],
    powder: [1.16, 1.0, 0.815]
  },
  dust: {
    grains: 448, airborne: 38, radius: 0.0055, lift: 0.63,
    // Azimuth, distance down bevel, angular spread, spread down face
    clusters: [
      [-0.017, 0.04, 0.029, 0.12], [0.154, 0.61, 0.046, 0.25],
      [0.242, 0.23, 0.078, 0.19], [0.45, 0.24, 0.106, 0.2],
      [0.695, 0.32, 0.108, 0.21]
    ]
  }
};

const TAU = 2 * Math.PI;
const mix = (a, b, t) => a + (b - a) * t;
const between = ([a, b], t) => mix(a, b, t);
const clamp = x => Math.min(1, Math.max(0, x));
const ramp = ([a, b], t) => clamp((t - a) / (b - a));
const smooth = (span, t) => {
  const x = ramp(span, t);
  return x * x * (3 - 2 * x);
};

let shot;

// Six rounded corners in a radial section. Opposing bevels have different
// pitches as they travel around the ring, leaving a continuous twisted arris.
function profile(angle) {
  const r = CONFIG.ring;
  const x = Math.sin(angle);
  const upper = r.ridgeHeight + r.twist*x + 0.025*x*x;
  const lower = 0.172 - 0.081*x - (0.113 - 0.045*x)*x**6 + 0.004*Math.sin(2*angle);
  const shoulder = r.shoulder + 0.022*x;
  const controls = [
    [r.bore, r.height, 0.029],
    [shoulder, r.height, 0.026],
    [1, upper, 0.024],
    [1, lower, 0.023],
    [r.foot, 0, 0.027],
    [r.bore, 0, 0.022]
  ];
  const path = [];
  const steps = 9;
  for (let i = 0; i < controls.length; i++) {
    const [a, b, fillet] = controls[i];
    function towards([u, v]) {
      const f = Math.min(0.49, fillet / Math.hypot(u-a, v-b));
      return [mix(a, u, f), mix(b, v, f)];
    }
    const left = towards(controls[(i+controls.length-1)%controls.length]);
    const right = towards(controls[(i+1)%controls.length]);
    for (let j = 0; j <= steps; j++) {
      const s = j / steps, k = 1-s;
      path.push([
        left[0]*k*k + 2*k*s*a + right[0]*s*s,
        left[1]*k*k + 2*k*s*b + right[1]*s*s
      ]);
    }
  }
  return { path, lip: 2*steps+1, ridge: 2*steps+2 };
}

function makeRing(T) {
  const positions = [], normals = [], index = [];
  const count = CONFIG.ring.segments;
  const sections = [];
  for (let i = 0; i < count; i++) {
    const a = TAU*i/count;
    sections.push(profile(a).path.map(([r, y]) =>
      new T.Vector3(r*Math.sin(a), y, r*Math.cos(a))));
  }
  const m = sections[0].length;
  for (let i = 0; i < count; i++) {
    const row = sections[i], next = sections[(i+1)%count];
    const prev = sections[(i+count-1)%count];
    for (let j = 0; j < m; j++) {
      const k = (j+1)%m;
      const p = row[j];
      const along = next[j].clone().sub(prev[j]);
      const across = row[k].clone().sub(p).normalize()
        .add(p.clone().sub(row[(j+m-1)%m]).normalize());
      const n = across.cross(along).normalize();
      positions.push(p.x, p.y, p.z);
      normals.push(n.x, n.y, n.z);
      const a = i*m, b = ((i+1)%count)*m;
      index.push(a+j, a+k, b+j, b+j, a+k, b+k);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  geo.setIndex(index);
  return geo;
}

function makeTexture(T, data, w, h, tile) {
  const map = new T.DataTexture(data, w, h, T.RGBAFormat);
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.generateMipmaps = true;
  if (tile) map.wrapS = map.wrapT = T.RepeatWrapping;
  map.needsUpdate = true;
  return map;
}

// Periodic clay height field and independent, multiscale graphite flecks.
// Baking the derivatives keeps fine relief stable during the macro dolly.
function makeSurfaces(T, random) {
  const n = 512, mask = n-1, size = n*n;
  const clay = new Float32Array(size);
  const felt = new Float32Array(size);
  const data = new Uint8Array(size*4);
  const noise = () => random()*2-1;
  const grid = (s) => {
    const v = Float32Array.from({length:s*s}, noise);
    return (x,y) => {
      const u = Math.floor(x), w = Math.floor(y);
      const i = u & (s-1), j = (u+1) & (s-1);
      const k = (w & (s-1))*s, l = ((w+1) & (s-1))*s;
      const a = x-u, b = y-w;
      return mix(mix(v[k+i], v[k+j], a*a*(3-2*a)),
                 mix(v[l+i], v[l+j], a*a*(3-2*a)), b*b*(3-2*b));
    };
  };
  const broad = grid(16), fine = grid(64), grain = grid(256);
  const cells = 32;
  const centers = Array.from({length:cells*cells}, () => [random(), random()]);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = x+n*y, u = x/n, v = y/n;
    const a = broad(16*u,16*v), b = fine(64*u,64*v);
    const c = grain(256*u,256*v);
    const X = cells*u + a*0.24 + b*0.066;
    const Y = cells*v + broad(16*v,16*u)*0.18 + c*0.019;
    let first = 4, second = 4;
    for (let j = Math.floor(Y)-1; j <= Math.floor(Y)+1; j++)
      for (let k = Math.floor(X)-1; k <= Math.floor(X)+1; k++) {
        const pt = centers[(k&31)+(j&31)*cells];
        const d = (X-k-pt[0])**2 + (Y-j-pt[1])**2;
        if (d < first) { second = first; first = d; }
        else if (d < second) second = d;
      }
    const seam = Math.exp(-11*(Math.sqrt(second)-Math.sqrt(first)));
    clay[i] = 0.42*a + 0.47*b + 0.105*c + 0.06*noise() - 0.42*seam;
    felt[i] = 0.115*a + 0.193*b + 0.42*c + 0.445*noise();
    data[4*i+3] = Math.round(255*random());
  }
  // Scatter short, soft fibres through the dark ground.
  for (let i = 0; i < 7300; i++) {
    const x = random()*n, y = random()*n, a = TAU*random();
    const dx = Math.cos(a), dy = Math.sin(a), len = 3+random()*13;
    const value = 0.57*noise();
    for (let j = 0; j < len; j++) {
      const ix = Math.floor(x+j*dx)&mask, iy = Math.floor(y+j*dy)&mask;
      felt[iy*n+ix] += value*Math.sin(Math.PI*j/len);
    }
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y*n+x;
    const dx = clay[y*n+((x+1)&mask)] - clay[y*n+((x-1)&mask)];
    const dy = clay[((y+1)&mask)*n+x] - clay[((y-1)&mask)*n+x];
    data[4*i] = 255*clamp(0.5+dx);
    data[4*i+1] = 255*clamp(0.5+dy);
    data[4*i+2] = 255*clamp(0.5+felt[i]*0.51);
  }
  return makeTexture(T, data, n, n, true);
}

// The grains live on the actual sloping section. Stamp their tiny contact
// shadows in an XY atlas of the front face at the same time.
function makePowder(T, random) {
  const cfg = CONFIG.dust, h = CONFIG.ring.height;
  const w = 1024, rows = 384;
  const occlusion = new Uint8Array(w*rows*4);
  const geo = new T.IcosahedronGeometry(1, 0);
  const instance = new T.InstancedMesh(geo, undefined, cfg.grains);
  const transform = new T.Object3D(), response = [];
  const bell = () => (random()+random()+random()+random()-2)*1.73;
  for (let i = 0; i < cfg.grains; i++) {
    const group = cfg.clusters[i%cfg.clusters.length];
    const scattered = random() < 0.45;
    const a = scattered ? -0.68+1.85*random() : group[0]+group[2]*bell();
    const f = clamp(scattered ? random()**2 : group[1]+group[3]*bell());
    const {path, lip, ridge} = profile(a);
    const r = mix(path[lip][0], path[ridge][0], f);
    const y = mix(path[lip][1], path[ridge][1], f);
    const scale = cfg.radius * (0.36 + 2.26*random()**5) *
      (scattered ? 0.48 : 1) * (a < 0.25 ? 1.36 : 0.87);
    const x = Math.sin(a)*r, z = Math.cos(a)*r;
    transform.position.set(x, y + scale*0.36, z + scale*0.29);
    transform.rotation.set(TAU*random(),TAU*random(),TAU*random());
    transform.scale.set(scale, scale*(0.5+random()*0.49), scale*(0.61+random()*0.65));
    transform.updateMatrix();
    instance.setMatrixAt(i, transform.matrix);
    response.push(random(), random());
    const cx = (0.5 + (x+0.81*scale)*0.5)*w, cy = (y-0.54*scale)/h*rows;
    const sx = 0.72*w*scale, sy = 1.18*rows*scale/h;
    for (let j = Math.max(0, Math.floor(cy-2*sy)); j < Math.min(rows, cy+2*sy); j++)
      for (let k = Math.max(0, Math.floor(cx-2*sx)); k < Math.min(w, cx+2*sx); k++) {
        const amount = Math.exp(-(((k-cx)/sx)**2 + ((j-cy)/sy)**2));
        const id = 4*(j*w+k);
        occlusion[id] = Math.min(255, occlusion[id]+Math.floor(240*amount));
      }
  }
  geo.setAttribute('aResponse', new T.InstancedBufferAttribute(new Float32Array(response), 2));
  instance.instanceMatrix.needsUpdate = true;
  return {instance, map:makeTexture(T,occlusion,w,rows,false)};
}

const surfaceVertex = /* glsl */ `
  varying vec3 vPoint, vNormal;
  #ifdef USE_INSTANCING
    attribute vec2 aResponse;
    varying vec2 vResponse;
  #endif
  void main() {
    vec4 p = vec4(position,1.);
    vec3 n = normal;
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
      mat3 basis = mat3(instanceMatrix);
      vec3 scaleSq = vec3(dot(basis[0],basis[0]), dot(basis[1],basis[1]), dot(basis[2],basis[2]));
      n = basis * (n / scaleSq);
      vResponse = aResponse;
    #endif
    vPoint = (modelMatrix*p).xyz;
    vNormal = normalize(mat3(modelMatrix)*n);
    gl_Position = projectionMatrix * viewMatrix * vec4(vPoint,1.);
  }
`;

const common = /* glsl */ `
  varying vec3 vPoint, vNormal;
  uniform vec3 uClay, uWarm, uDay, uStone, uDust, uLight;
  uniform vec2 uLead, uTrail, uThrow;
  uniform float uBounce, uReveal, uFlag, uHeight, uRelief;
  uniform float uFocus, uAperture, uSoftness, uPenumbra;
  uniform sampler2D uSurface, uContact;

  float sq(float x) { return x*x; }
  float sat(float x) { return clamp(x,0.,1.); }
  float edge(vec3 p, vec2 line) { return p.z - line.y*p.x - line.x; }

  // Wider source penumbra above the ground. A second flag cuts the key
  // from below as the trailing edge of the slit passes the front foot.
  float keyAt(vec3 p) {
    float d = edge(p,uLead) + .153 + .108*p.y;
    float entry = pow(smoothstep(-.32,.48,d),1.83);
    float end = edge(p,uTrail) + .616 - .88*p.y;
    return entry * (1.-.933*uFlag*smoothstep(-.5,.48,end));
  }

  // Compress scene radiance into the supersampled target and store the
  // circle of confusion separately. Tone mapping follows the lens pass.
  vec3 encodeLight(vec3 L) {
    return sqrt(max(L,vec3(0.))/(max(L,vec3(0.))+.6));
  }
  vec4 expose(vec3 L, vec3 p) {
    float depth = -(viewMatrix*vec4(p,1.)).z;
    float defocus = uAperture*abs(depth-uFocus)*uFocus/max(.1,depth);
    return vec4(encodeLight(L), min(1.,length(vec2(uSoftness,defocus))/5.));
  }
`;

const floorFragment = common + /* glsl */ `
  float shadow(vec2 p) {
    // Projection of the foot, lower flange and raised shoulder onto the stage.
    vec2 foot = uThrow*.17;
    float f = sat(dot(p-foot,uThrow)/(.83*dot(uThrow,uThrow)));
    float hull = length(p-mix(foot,uThrow,f))-mix(.946,.875,f);
    float sd = min(length(p)-.854,hull);
    float softness = .01+.016*f;
    return smoothstep(-softness,softness,sd);
  }
  void main() {
    vec3 p = vPoint;
    vec2 st = p.xz;
    vec2 uvFine = mat2(.97,.23,-.23,.97)*(st*vec2(.49,.198));
    vec4 textureA = texture2D(uSurface,uvFine);
    vec4 textureB = texture2D(uSurface,st*vec2(.232,.105)+.4);
    float fleck = textureA.b-.5;
    float weave = textureB.b-.5;
    float speck = textureA.a-.5;
    float grit = exp(2.75*fleck + 1.38*weave + 1.19*speck - .138);
    float tooth = fleck*.157+weave*.093;
    float a = smoothstep(-uPenumbra,uPenumbra,edge(p,uLead)+tooth);
    float b = 1.-smoothstep(-.5,.5,edge(p,uTrail)+tooth);
    float vis = shadow(st);
    float ao = smoothstep(.86,1.38,length(st));
    float falloff = 1.-.54*smoothstep(-2.65,2.36,p.x);
    falloff += .19*(1.-smoothstep(-2.45,-1.36,p.x));
    falloff += .12*uBounce*smoothstep(.8,2.45,p.x);
    falloff *= .84+.16*smoothstep(-1.2,2.6,p.z);
    vec3 key = mix(uStone,vec3(1.035,1.,.947),smoothstep(.25,2.8,p.x));
    vec3 direct = key*.202*falloff*grit*a*b*vis;
    float low = .007 + .005*smoothstep(-1.,2.55,p.z);
    low += (fleck+.42*weave)*.009;
    low *= mix(.69,1.,vis)*mix(.28,1.,ao);
    float spill = .023*exp(-sq(edge(p,uTrail)*1.15))*vis;
    float returnLight = .027*uBounce*exp(-sq((length(st)-.87)*33.))*smoothstep(.28,.91,p.z);
    vec4 stage = expose(direct + (low+spill)*uStone + returnLight*uWarm*grit,p);
    // The unlit backdrop shares its focus channel with the airborne dust.
    stage.a = mix(min(stage.a,.27),stage.a,smoothstep(-.8,.1,edge(p,uLead)));
    gl_FragColor = stage;
  }
`;

const clayFragment = common + /* glsl */ `
  void main() {
    vec3 p = vPoint;
    vec3 N = normalize(vNormal);
    vec3 radial = normalize(vec3(p.x,0.,p.z));
    vec3 tangent = vec3(radial.z,0.,-radial.x);
    vec3 across = normalize(cross(N,tangent));
    float h = p.y/uHeight;
    float side = dot(radial,N);
    float interior = 1.-smoothstep(-.74,-.08,side);
    float cap = smoothstep(.22,.73,N.y);
    float base = 1.-smoothstep(-.72,-.03,N.y);
    float angle = atan(p.x,p.z);
    float lengthwise = length(p.xz)-p.y;
    // Three tiles around the circumference, skewed slightly across the bevel.
    vec2 st = vec2(angle*.47746483 + .196*lengthwise, .375*lengthwise);
    vec4 pores = texture2D(uSurface,st);
    vec4 detail = texture2D(uSurface,st*2.+.22);
    vec2 relief = 2.*pores.rg-1. + .52*(2.*detail.rg-1.);
    vec3 n = normalize(N + uRelief*(tangent*relief.x+across*relief.y));
    vec3 V = normalize(cameraPosition-p);
    float ndv = sat(dot(n,V));
    float ndl = sat(dot(n,uLight));
    float wrap = sat(.48+.49*n.x);
    float top = smoothstep(.926,1.,h);
    float light = keyAt(p);
    float tex = 1.+.12*(pores.b-.5)+.076*(detail.a-.5);
    float foot = smoothstep(-.06,.2,p.y);

    // Cool, narrow strip reflector on the left and a warm fill card on the
    // right. Leave a black reflection under the bottom chamfer.
    float fill = .021 + .026*wrap + .012*h + .017*sq(sat(radial.x));
    fill += cap*(.047+.041*wrap);
    fill *= mix(1.,.49,base)*(.42+.58*foot);
    vec3 L = uClay * fill;
    float strip = exp(-sq((radial.x+.91)*5.1));
    L += uDay * .036*strip*cap;
    L += uWarm * .012*sq(wrap)*cap;

    // Broad diffuse bounce plus a grazing lobe on the upper facet.
    // The burnished shoulder takes a much brighter strip reflection.
    float grazing = .76*sq(ndl)+6.1*pow(ndl,5.);
    float bounce = .082*(1.-.82*smoothstep(-.12,.64,radial.x));
    float sideLight = .214*pow(sat(-radial.x+.04),2.35);
    float feather = 1.-.84*smoothstep(-.36,.67,radial.x);
    float diffuse = mix(sideLight,(grazing+bounce)*feather,cap);
    diffuse *= (.25+.75*foot)*(1.-.31*base);
    vec3 directTint = mix(uClay,uDay,cap*.26*ndl);
    L += light * directTint * diffuse;
    vec3 halfV = normalize(V+uLight);
    float spec = pow(sat(dot(halfV,n)),26.);
    L += uDay * light * (.33*spec*cap + .072*pow(1.-ndv,4.)*(1.-base));
    L += uWarm * light * sideLight * .26 * foot;
    L += uClay * light * pow(sat(-radial.x),16.) * (1.-base) * .87;
    L += uWarm * uBounce * sq(wrap) * .029 * foot * (1.-base);
    L += vec3(.016,.002,0.)*wrap*(.45+uBounce)*(1.-base)*foot;
    // As the slit clears the foot, the cool reflector takes over on the left.
    float cut = uFlag*(1.-smoothstep(-.54,.21,radial.x));
    L *= 1.-cut*(.49-.32*cap);
    L += cut*uDay*(.051*cap+.185*pow(sat(-radial.x),8.)*(1.-base));
    L += uDay*.042*strip*sq(1.-light)*smoothstep(.08,.28,p.y);

    // The bowl sees a warm return from the opposite side, then a narrower
    // white reflection near the inside of the right edge.
    float backLight = smoothstep(.53,1.,uBounce);
    float kick = smoothstep(.29,1.,radial.x);
    float rim = pow(sat(n.y),9.) * smoothstep(.952,1.,h);
    float innerLight = .027+.028*pow(sat(h),4.)+.018*sat(-radial.x);
    vec3 bore = mix(uClay,uWarm,.56)*innerLight;
    bore += uWarm*uBounce*(.17+.123*h+.076*sat(-radial.x));
    bore += uDay*.019*exp(-sq((uBounce-.22)*6.));
    bore += uDay*(.041+.084*uBounce)*pow(sat(h),22.);
    bore += uDay*backLight*1.28*sq(kick)*smoothstep(.33,1.,h);
    L = mix(L,bore,interior);
    float lipLight = smoothstep(.05,.86,uBounce);
    // A narrow strip of reflected light precedes the broader interior fill.
    float skim = exp(-sq((radial.x-.25)*3.))*smoothstep(.03,.25,uBounce);
    L += uClay*.59*skim*top*cap*(1.-backLight)*smoothstep(.4,.72,p.z);
    L += (uClay*.81 + uDay*.35)*rim*(.018+.94*lipLight);
    L += uDay*backLight*top*(.15+1.1*kick)*(.6+.4*rim);
    L += uWarm*backLight*kick*cap*.48*pow(sat(h),13.);
    L += uWarm*(.087+.169*kick)*uBounce*pow(sat(h),8.)*cap;
    L *= tex;
    float occlusion = texture2D(uContact,vec2(p.x*.5+.5,h)).r;
    L *= 1.-occlusion*(.03+.24*uReveal)*smoothstep(.04,.21,p.z);
    gl_FragColor = expose(L,p);
  }
`;

const powderFragment = common + /* glsl */ `
  varying vec2 vResponse;
  void main() {
    vec3 p = vPoint;
    vec3 n = normalize(vNormal);
    vec3 view = normalize(cameraPosition-p);
    float light = keyAt(p);
    float sparkle = pow(sat(dot(n,normalize(uLight+view))),18.);
    float front = sat(dot(n,uLight));
    float seed = vResponse.y;
    // The grazing reflection travels along the lip before reaching the
    // larger grains farther down the facet.
    float lip = pow(sat(p.y/uHeight),8.);
    float glint = smoothstep(.02,.86,uReveal + .32*p.x + .16*lip - .44*seed);
    glint *= smoothstep(0.,.15,uReveal);
    vec3 L = uDust*(.109 + .022*vResponse.x + .054*uBounce);
    L += uClay*light*(.082+.16*front);
    L += uWarm*uBounce*.48*lip;
    L += uDust*glint*(3.2*sparkle+sq(front)*(.16+.71*seed));
    L += uDay*glint*pow(vResponse.x,12.)*1.14;
    L += uDay*light*pow(sat(.23-p.x),3.)*4.;
    gl_FragColor = expose(L,p);
  }
`;

// The first group lifts from the dusty shoulder. Farther motes cross
// the beam independently. All paths are evaluated from absolute time.
function makeMotes(T, random, uniforms) {
  const geo = new T.InstancedBufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute([
    -1,-1,0, 1,-1,0, 1,1,0, -1,1,0
  ],3));
  geo.setIndex([0,1,2,0,2,3]);
  const places = [], drift = [], size = [];
  const {airborne:n, clusters, lift} = CONFIG.dust;
  const rising = Math.floor(n*.3);
  for (let i = 0; i < n; i++) {
    const near = i < rising;
    const phase = near ? (i+random())/rising : (i-rising+random())/(n-rising);
    const peak = between(CONFIG.beats.air,phase);
    const life = near ? .54+.32*random() : .26+.33*random();
    if (near) {
      const angle = clusters[i%clusters.length][0]+(random()-.5)*.09;
      const {path,lip} = profile(angle);
      const [r,y] = path[lip];
      places.push(r*Math.sin(angle),y,r*Math.cos(angle),peak);
      drift.push(.28*random()-.08,lift*(.78+.54*random()),-.19*random(),life);
    } else {
      places.push(4.52*random()-2.26,.61+1.05*random(),1.4-2.2*random(),peak);
      drift.push((random()-.36)*1.12,(random()-.43)*.56,random()*.3-.15,life);
    }
    const r = near ? .006+.008*random() : .009+.024*random()**3;
    const intensity = near ? .23+.36*random()**2 : .115+.26*random()**3;
    size.push(r,intensity,random()*TAU,Number(near));
  }
  geo.setAttribute('aPlace',new T.InstancedBufferAttribute(new Float32Array(places),4));
  geo.setAttribute('aDrift',new T.InstancedBufferAttribute(new Float32Array(drift),4));
  geo.setAttribute('aSize',new T.InstancedBufferAttribute(new Float32Array(size),4));
  geo.instanceCount = n;
  const mat = new T.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false, toneMapped:false,
    blending:T.CustomBlending, blendSrc:T.SrcAlphaFactor,
    blendDst:T.OneMinusSrcAlphaFactor, blendSrcAlpha:T.ZeroFactor, blendDstAlpha:T.OneFactor,
    vertexShader: /* glsl */ `
      uniform float uTime, uReveal;
      attribute vec4 aPlace, aDrift;
      attribute vec4 aSize;
      varying vec2 vUV;
      varying float vBrightness;
      void main() {
        float s = uTime-aPlace.w;
        float age = s+aSize.w*aDrift.w;
        vec3 p = aPlace.xyz + age*aDrift.xyz;
        p.x += .036*(sin(age*3.4+aSize.z)-sin(aSize.z));
        p.y -= .076*age*age;
        vec4 eye = viewMatrix*vec4(p,1.);
        vec2 dir = normalize(aDrift.xy+vec2(.001));
        float r = aSize.x;
        float tail = length(aDrift.xy)*.016;
        eye.xy += dir*position.x*(r+tail) + vec2(-dir.y,dir.x)*position.y*r;
        gl_Position = projectionMatrix*eye;
        vUV = position.xy;
        float pulse = 1.-smoothstep(.06,aDrift.w,abs(s));
        float lift = smoothstep(0.,.14,age);
        vBrightness = smoothstep(.14,.6,uReveal)*aSize.y*pulse*mix(1.,lift,aSize.w);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUV;
      varying float vBrightness;
      void main() {
        float w = 1.-smoothstep(.03,1.,dot(vUV,vUV));
        gl_FragColor = vec4(.907,.891,.864,w*vBrightness);
      }
    `
  });
  const cloud = new T.Mesh(geo,mat);
  cloud.frustumCulled = false;
  return cloud;
}

const lensFragment = /* glsl */ `
  uniform sampler2D uImage;
  uniform vec2 uPixel;
  uniform float uRadius;
  varying vec2 vUV;
  vec3 decodeLight(vec3 packedLight) {
    vec3 c = packedLight*packedLight;
    return .60*c/max(vec3(.006),1.-c);
  }
  void main() {
    vec4 center = texture2D(uImage,vUV);
    float radius = center.a*uRadius;
    vec3 L = decodeLight(center.rgb);
    float weight = 1.;
    // Keep the aperture continuous through focus. A small contribution
    // from the far side of a silhouette softens in-focus edges.
    vec2 spoke = vec2(.966,.259);
    for (int i = 0; i < 32; i++) {
      float len = sqrt((float(i)+.5)/32.);
      vec4 s = texture2D(uImage, vUV + spoke*(len*radius)*uPixel);
      float w = (1.-len*len)*(1.-.98*smoothstep(.18,.46,abs(s.a-center.a)));
      L += decodeLight(s.rgb)*w;
      weight += w;
      spoke = mat2(-.737369,.67549,-.67549,-.737369)*spoke;
    }
    L /= weight;
    vec2 field = vUV-vec2(.495,.354);
    L *= 1.-.30*dot(field,field);
    gl_FragColor = vec4(L,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    float dither = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    gl_FragColor.rgb += (dither-.5)*.004;
  }
`;

export async function setup(ctx) {
  const {THREE, width, height, stage} = ctx;
  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(ctx.width, ctx.height, false);
  Object.assign(renderer.domElement.style,{width:'100%',height:'100%'});
  stage.appendChild(renderer.domElement);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const {camera: cam, palette, ring, slit, seed} = CONFIG;
  const aspect = width/height;
  const focal = cam.distance[0]*cam.startWidth/2;
  const fov = 360/Math.PI * Math.atan(.5/(aspect*focal));
  const camera = new THREE.PerspectiveCamera(fov,aspect,.1,320);
  const scene = new THREE.Scene();
  // Resolve a fixed grid in the lens shader, including subpixel powder.
  const scale = width < 1600 ? 2 : 1;
  const target = new THREE.WebGLRenderTarget(width*scale,height*scale,{
    minFilter:THREE.LinearFilter, magFilter:THREE.LinearFilter
  });
  const random = ctx.seededRandom(seed);
  const surfaces = makeSurfaces(THREE,random);
  const powder = makePowder(THREE,ctx.seededRandom(seed+1));
  const v3 = a => new THREE.Vector3(...a);
  const uniforms = {
    uSurface:{value:surfaces}, uContact:{value:powder.map},
    uLead:{value:new THREE.Vector2()}, uTrail:{value:new THREE.Vector2()},
    uThrow:{value:new THREE.Vector2(slit.throwX,slit.throwZ)},
    uLight:{value:v3(slit.key).normalize()},
    uClay:{value:v3(palette.porcelain)}, uWarm:{value:v3(palette.bounce)},
    uDay:{value:v3(palette.daylight)}, uStone:{value:v3(palette.graphite)},
    uDust:{value:v3(palette.powder)}, uHeight:{value:ring.height},
    uRelief:{value:ring.microRelief}, uAperture:{value:cam.aperture}, uSoftness:{value:cam.softness},
    uPenumbra:{value:slit.penumbra}, uFocus:{value:0}, uTime:{value:0},
    uBounce:{value:0}, uReveal:{value:0}, uFlag:{value:0}
  };
  const surfaceMaterial = fragmentShader => new THREE.ShaderMaterial({
    vertexShader:surfaceVertex, fragmentShader, uniforms, toneMapped:false
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(480,480),surfaceMaterial(floorFragment));
  floor.rotation.x = -Math.PI/2;
  const band = new THREE.Mesh(makeRing(THREE),surfaceMaterial(clayFragment));
  powder.instance.material = surfaceMaterial(powderFragment);
  scene.add(floor,band,powder.instance,makeMotes(THREE,ctx.seededRandom(seed+2),uniforms));

  const lens = new THREE.Scene();
  const screen = new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  const image = new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
    uniforms:{
      uImage:{value:target.texture}, uPixel:{value:new THREE.Vector2(1/width,1/height)},
      uRadius:{value:5*width/400}
    },
    vertexShader: /* glsl */ `
      varying vec2 vUV;
      void main() { vUV=uv; gl_Position=vec4(position.xy,0.,1.); }
    `,
    fragmentShader:lensFragment, depthTest:false, depthWrite:false
  }));
  image.frustumCulled = false;
  lens.add(image);
  shot = {renderer,camera,scene,target,uniforms,lens,screen,width,height,aspect,focal};
}

export function renderAt(t) {
  const {renderer,camera,scene,target,uniforms,lens,screen,width,height,aspect,focal} = shot;
  const {camera:cam,beats,ring,slit} = CONFIG;
  const dolly = mix(ramp(beats.sweep,t),smooth(beats.sweep,t),.19);
  const distance = between(cam.distance,dolly);
  const elevation = between(cam.elevation,dolly)*Math.PI/180;
  const s = Math.sin(elevation), c = Math.cos(elevation);
  const axis = ring.height/2;
  const x = between(cam.centerX,dolly), y = between(cam.centerY,dolly);
  camera.position.set(0,axis+distance*s,distance*c);
  camera.lookAt(0,axis,0);
  camera.setViewOffset(width,height,width*(.5-x),height*(.5-y),width,height);
  uniforms.uFocus.value = distance - between(cam.focusZ,smooth(cam.focusPull,t));
  const sweepTime = Math.max(0, t - 0.8);
  uniforms.uTime.value = sweepTime;
  uniforms.uBounce.value = smooth(beats.innerBounce,t);
  uniforms.uReveal.value = smooth(beats.powder,sweepTime);
  uniforms.uFlag.value = smooth(beats.flag,t);

  // Back-project the two screen-space slit boundaries onto the floor. Both
  // the porcelain and its surroundings then sample the same moving light.
  const travel = ramp(beats.sweep,sweepTime);
  const accelerated = smooth(beats.accelerate,sweepTime);
  const sweep = mix(1-Math.pow(1-travel,1.26),accelerated,.17);
  const intercept = between(slit.edge,sweep);
  const slope = between(slit.slope,mix(travel,accelerated,.42));
  function projectBoundary(line, b, m) {
    const offset = (b-y)/aspect + m*x;
    const denom = focal*s + offset*c;
    line.set((offset*(distance+axis*s)-focal*axis*c)/denom, m*focal/denom);
  }
  projectBoundary(uniforms.uLead.value,intercept,slope);
  projectBoundary(uniforms.uTrail.value,intercept+between(slit.width,travel),
    slope+between(slit.spread,travel));

  renderer.setRenderTarget(target);
  renderer.render(scene,camera);
  renderer.setRenderTarget(null);
  renderer.render(lens,screen);
}
