// A ceramic band on charcoal. All lengths are in units of the outer radius.
const CONFIG = {
  seed: 81507,
  beats: {
    open: [0, 1.96],
    graze: [0.08, 2.64],
    reveal: [1.55, 2.32],
    breeze: [2.64, 3.42],
    settle: [3.96, 5.0],
  },
  camera: {
    fov: 12.7,
    distance: [11.71, 10.96],
    elevation: [0.18, 0.144],
    azimuth: [-0.097, 0.046],
    frameY: [0.707, 0.721],
    focusForward: [0.62, 0.91],
    softness: 1.26,
  },
  ring: {
    height: 0.45, bore: 0.72,
    bevel: 0.119, taper: 0.076, foot: 0.875,
    crazing: 1.32,
  },
  palette: {
    ivory: 0xffead2, glaze: 0xfffcf6, reflected: 0xffdbb2,
    charcoal: 0xbcbcc1, powder: 0xfff3e2,
  },
  studio: {
    key: 2.52, strip: 6.4, stripArc: [-1.19, 1.12],
    shadow: [1.42, 0.54], exposure: 1.0, diffusion: 0.023,
  },
  dust: {
    deposit: 960, lifted: 780, ambient: 130, whorls: 86,
    center: 0.17, drift: 0.83, rise: 1.19,
    looseFraction: 0.65,
  },
};

let shot;
const TAU = 2 * Math.PI;
const mix = (a, b, u) => a + (b - a) * u;
const between = (pair, u) => mix(pair[0], pair[1], u);
const clamp = x => Math.max(0, Math.min(1, x));

// Tileable grain and a fine network of shallow fissures in the fired glaze.
// Storing slopes in RG lets the glaze catch a different light at every angle.
function surfaceMaps(T, random) {
  const size = 512, cells = 18;
  const quartz = new Uint8Array(size * size * 4);
  const glaze = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  const seeds = Array.from({ length: cells * cells }, () =>
    [0.09 + 0.82 * random(), 0.08 + 0.84 * random(), random()]);
  const byte = x => Math.round(255 * clamp(x));
  for (let j = 0; j < size; ++j) {
    for (let i = 0; i < size; ++i) {
      const k = j * size + i, p = k * 4;
      const s = TAU * i / size, t = TAU * j / size;
      const x = cells * i / size + 0.084 * Math.sin(6*t + Math.sin(4*s)) +
        0.033 * Math.sin(13*s + 17*t) + 0.014 * Math.cos(31*t - 22*s);
      const y = cells * j / size + 0.13 * Math.sin(5*s - Math.sin(6*t)) +
        0.038 * Math.cos(16*s - 9*t) + 0.017 * Math.sin(19*s + 34*t);
      let first = 10, second = 10, patch = 0;
      const ix = Math.floor(x), iy = Math.floor(y);
      for (let b = iy - 1; b <= iy + 1; b++) {
        for (let a = ix - 1; a <= ix + 1; a++) {
          const seed = seeds[((b+cells)%cells)*cells + ((a+cells)%cells)];
          const dx = x - a - seed[0], dy = y - b - seed[1];
          const d = dx*dx + dy*dy;
          if (d < first) {
            second = first;
            first = d;
            patch = seed[2];
          } else if (d < second) second = d;
        }
      }
      const edge = Math.sqrt(second) - Math.sqrt(first);
      const cut = Math.exp(-edge * 21);
      height[k] = 0.058*patch - 0.46*cut - 0.16*Math.exp(-edge*6) + 0.031*random();
      glaze[p+2] = byte(cut);
      glaze[p+3] = byte(0.39*patch + 0.61*random());
      quartz[p] = byte(random());
      quartz[p+1] = byte(random());
      quartz[p+2] = byte(random() ** 8);
      quartz[p+3] = byte(random());
    }
  }
  const at = (i,j) => height[((j+size)%size)*size + (i+size)%size];
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const p = (j*size+i)*4;
      glaze[p] = byte(0.5 + at(i+1,j) - at(i-1,j));
      glaze[p+1] = byte(0.5 + at(i,j+1) - at(i,j-1));
    }
  }
  const asTexture = data => {
    const map = new T.DataTexture(data, size, size);
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.generateMipmaps = true;
    map.minFilter = T.LinearMipmapLinearFilter;
    map.magFilter = T.LinearFilter;
    map.needsUpdate = true;
    return map;
  };
  return [asTexture(glaze), asTexture(quartz)];
}

// The broad front facet rolls into a slim, almost vertical right flank.
function shoulder(a) {
  const c = CONFIG.ring;
  return [c.bevel - c.taper*Math.sin(a) + 0.032*Math.cos(a),
    0.12 - 0.077*Math.sin(a) + 0.035*Math.cos(a)];
}

function porcelain(T) {
  const {height: h, bore, foot} = CONFIG.ring;
  const vertices = [], coords = [], indices = [];
  const segments = 384;
  let stride;
  for (let i = 0; i <= segments; ++i) {
    const angle = i * TAU / segments;
    const x = Math.sin(angle), z = Math.cos(angle);
    const [width, drop] = shoulder(angle);
    const base = 0.104 - 0.052*x;
    const profile = [];
    const line = (r,y) => profile.push([r,y]);
    function round(r,y,u,v,n=8) {
      const [r0,y0] = profile[profile.length-1];
      for (let k=1; k<=n; ++k) {
        const t = k/n, s = 1-t;
        line(s*s*r0 + 2*s*t*r + t*t*u, s*s*y0 + 2*s*t*y + t*t*v);
      }
    }
    line(bore, 0.046);
    line(bore, h-0.049);
    round(bore,h, bore+0.041,h,12);
    line(1-width-0.014,h);
    round(1-width,h, 1-width*0.85,h-drop*0.15);
    line(1-width*0.13,h-drop*0.87);
    round(1,h-drop, 1,h-drop-0.021);
    line(1,base+0.018);
    round(1,base, 1-(1-foot)*0.16,base*0.84);
    line(foot+0.027,0.017);
    round(foot+0.008,0, foot-0.012,0);
    line(bore+0.05,0);
    round(bore,0, bore,0.046);
    stride = profile.length;
    let length = 0;
    profile.forEach(([r,y], j) => {
      if (j) length += Math.hypot(r-profile[j-1][0], y-profile[j-1][1]);
      const waviness = 0.00045*Math.cos(13*angle+19*y) + 0.00024*Math.sin(29*angle-9*y);
      vertices.push((r+waviness)*x, y, (r+waviness)*z);
      coords.push(6*i/segments, length);
      if (i && j) {
        const n = i*stride+j;
        indices.push(n-stride-1,n-stride,n, n-stride-1,n,n-1);
      }
    });
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(coords,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normals = geometry.attributes.normal;
  for (let j=0; j<stride; j++) {
    const start = new T.Vector3().fromBufferAttribute(normals,j);
    const end = new T.Vector3().fromBufferAttribute(normals,segments*stride+j);
    start.add(end).normalize();
    for (const k of [j,segments*stride+j]) normals.setXYZ(k,start.x,start.y,start.z);
  }
  return geometry;
}

// Linear radiance in RGB, distance from the focal plane in A.
const surfaceVertex = /* glsl */`
  centroid varying vec3 P, N;
  centroid varying vec2 st;
  varying float defocus;
  uniform float focus;
  void main() {
    P = (modelMatrix * vec4(position,1.)).xyz;
    N = mat3(modelMatrix) * normal;
    st = uv;
    vec4 eye = viewMatrix * vec4(P,1.);
    defocus = -eye.z - focus;
    gl_Position = projectionMatrix * eye;
  }
`;

const studio = /* glsl */`
  centroid varying vec3 P, N;
  centroid varying vec2 st;
  varying float defocus;
  uniform float opening, sweep, arc, key, stripPower, bandHeight, settle;
  uniform vec2 shadowSlope;
  uniform sampler2D grit;
  float sat(float x) { return clamp(x,0.,1.); }
  float bell(float x) { return exp(-x*x); }
  vec3 keyDir() { return normalize(vec3(-shadowSlope.x,1.,-shadowSlope.y)); }
`;

const ceramicFragment = studio + /* glsl */`
  uniform vec3 ivory, clearCoat, bounce;
  uniform sampler2D glaze;
  uniform float crazing;
  void main() {
    vec3 V = normalize(cameraPosition-P);
    vec3 radial = normalize(vec3(P.x,0.,P.z));
    vec3 T = vec3(radial.z,0.,-radial.x);
    vec3 n0 = normalize(N);
    vec3 B = normalize(cross(T,n0));
    vec4 tile = texture2D(glaze,st*vec2(1.,0.92),-0.28);
    vec4 micro = texture2D(grit,st*0.81);
    float relief = crazing*(0.34+0.89*smoothstep(0.16,0.66,n0.y));
    vec2 slope = (tile.rg-0.5)*0.245*relief + 0.026*(micro.rg-0.5);
    vec3 n = normalize(n0-slope.x*T-slope.y*B);
    float inner = smoothstep(0.05,0.95,-dot(n0,radial));
    float up = max(0.,n.y);
    float y = P.y/bandHeight;
    float edge = smoothstep(0.025,0.41,y);
    float occlusion = mix(0.10,1.,edge) * mix(1.,0.21+0.79*y,inner);
    float grain = 1.+0.048*(tile.a-0.5)+0.047*(micro.b-0.12)-0.20*tile.b*relief;
    vec3 body = ivory * grain;

    // A flagged left softbox, a high rear card and warm interreflection in the bore.
    vec3 L = keyDir();
    float parl = dot(n,L);
    float diffuse = 0.5*(parl+sqrt(parl*parl+0.017));
    float flag = smoothstep(-0.49,0.47,-P.x + 0.53*opening - 1.21 + 0.34*y - 0.10*settle);
    float power = key * (0.37+0.63*opening) * (0.13+0.87*flag);
    float shoulder = smoothstep(0.12,0.64,n0.y);
    vec3 light = vec3(0.89,0.96,1.06) * power * diffuse * mix(0.28,1.,shoulder);
    light += clearCoat*opening*shoulder*3.6*smoothstep(0.55,0.97,-P.x);
    vec3 rear = normalize(vec3(0.42,0.44,-1.0));
    light += vec3(1.,0.93,0.87) * (0.13+0.32*opening) * max(0.,dot(n,rear));
    light += vec3(0.022+0.038*y*y + up*(0.046+0.062*opening));
    light += bounce * (0.061*up + 0.025*smoothstep(0.52,1.,y));
    light = mix(light, bounce*(0.31+0.44*y) + 0.43*light, inner);
    light += inner*bell((P.x-0.59)/0.15)*y*y*clearCoat*(0.24+1.64*opening);
    light += vec3(0.11,0.09,0.082) * bell((P.x-0.89)/0.38) * (0.43+0.57*y);
    light += vec3(0.022,0.020,0.019)*max(0.,n0.z)*(1.-shoulder);
    vec3 color = body*light*occlusion;
    color += bounce*0.013*bell((y-0.125)/0.13);

    // The long, narrow strip is reflected in the polished edge. Its half
    // vector follows the sloped shoulder as the lamp turns above the band.
    vec3 axis = vec3(sin(arc),0.,cos(arc));
    vec3 tangent = vec3(axis.z,0.,-axis.x);
    vec3 H = normalize(axis*0.726+vec3(0.,0.688,0.));
    vec3 stripL = reflect(-V,H);
    float facing = sat(dot(H,n));
    float across = dot(n,tangent);
    float along = dot(n,cross(H,tangent));
    float fresnel = 0.042+0.958*pow(1.-sat(dot(n,V)),5.);
    float lobe = bell(across/0.052)*bell(along/0.19)*smoothstep(0.72,0.98,facing);
    float halo = exp(-39.*(1.-facing));
    float brush = bell(dot(radial,tangent)/0.34)*sat(dot(radial,axis));
    color += sweep*stripPower*(clearCoat*(lobe+0.073*halo)*(0.71+3.3*fresnel)
        + body*0.059*brush*max(0.,dot(n,stripL)))*occlusion;

    vec3 R = reflect(-V,n);
    float leftBox = bell((R.x+0.78)/0.38)*bell((R.y-0.53)/0.36)*smoothstep(-0.9,-0.3,R.z);
    float hairline = bell((R.y-0.23)/0.135)*smoothstep(0.68,0.99,-R.z);
    float rim = bell((R.x-0.29)/0.35)*bell((R.y-0.35)/0.25)*sat(-R.z);
    float lip = bell((1.-y)/0.037)*max(0.,radial.z);
    float card = smoothstep(-0.78,0.32,P.z);
    color += clearCoat*(leftBox*4.6+(hairline*1.14+rim*5.6)*mix(0.29,1.,card))*fresnel
      * (0.38+0.62*opening)*occlusion;
    color += clearCoat*lip*(0.10+0.36*opening+3.6*brush*sweep+0.44*settle)*up;
    color *= smoothstep(0.,0.075,y);
    gl_FragColor = vec4(color,defocus);
  }
`;

const charcoalFragment = studio + /* glsl */`
  uniform vec3 charcoal;
  // Project the foot, straight wall and upper bevel onto the table.
  float shadowGap(vec2 q, float y0, float y1, float r0, float r1) {
    vec2 v = (y1-y0)*shadowSlope;
    vec2 d = q-y0*shadowSlope;
    float u = sat(dot(d,v)/dot(v,v));
    return min(length(d-u*v)-mix(r0,r1,u),min(length(d)-r0,length(d-v)-r1));
  }
  void main() {
    vec2 q = P.xz;
    vec2 weave = q*vec2(0.41,0.126);
    vec4 medium = texture2D(grit,weave*0.37);
    vec4 fine = texture2D(grit,weave+0.002*medium.rg);
    vec4 coarse = texture2D(grit,0.044*q);
    float gritValue = 0.88+1.24*(fine.r-fine.g)+0.59*(medium.g-medium.a)
                         +0.27*(coarse.r-0.5);
    float flakes = pow(fine.b,3.)*6.8 + pow(medium.b,4.)*5.2;
    float penumbra = 0.014+0.020*sat((q.x+0.55)*0.66);
    float gap = min(shadowGap(q,0.,0.085,0.88,1.),
                    min(shadowGap(q,0.085,bandHeight-0.088,1.,1.),
                        shadowGap(q,bandHeight-0.088,bandHeight,1.,0.937)));
    float lit = smoothstep(-penumbra,penumbra,gap + 0.019*(fine.a-0.5));
    float contact = smoothstep(0.86,1.24,length(q));
    float d = q.y - 0.85*q.x + 0.11*(coarse.g-0.5);
    float slash = smoothstep(-1.28,-0.80,d) * (1.-smoothstep(2.05,3.21,d));
    float spill = 0.68+0.32*opening-0.12*settle;
    float pool = slash*spill*bell(0.24*(q.x+0.71))*bell(0.28*q.y);
    float spot = sweep*bell((q.x-1.3*sin(arc))/0.88)*bell((q.y-0.27)/1.2);
    vec3 dark = vec3(0.0061+0.0033*mix(coarse.a,0.5,smoothstep(4.,8.,-q.y)))
              * mix(0.43,1.,contact);
    dark *= 1.-0.68*smoothstep(0.1,2.6,P.y);
    vec3 light = charcoal*(0.37*pool+0.037*spot*slash)*lit;
    vec3 color = dark+light*max(0.05,gritValue+flakes);
    color += vec3(0.017,0.011,0.006)*bell((length(q)-1.0)/0.095)*contact;
    gl_FragColor = vec4(color,clamp(defocus,-8.,8.));
  }
`;

// Each grain has a persistent place on the bevel and its own time of release.
// Separate coarse crumbs, fine airborne grains and very soft clouds of fines.
function makePowder(T, random, shared) {
  const c = CONFIG.dust, beats = CONFIG.beats;
  const count = c.deposit+c.lifted+c.ambient+c.whorls;
  const positions = new Float32Array(count*3);
  const sizes = new Float32Array(count*4);
  const motions = new Float32Array(count*3);
  const data = [];
  const normal = () => random()+random()+random()-1.5;
  const clusters = Array.from({length: 35}, (_,i) => ({
    a: i<13 ? c.center+0.092*normal() : -0.04+0.78*random(),
    depth: 0.016+0.72*random()**3.6,
    scale: 0.26+random(),
  }));
  for (let i = 0; i < count; ++i) {
    const lifted = i>=c.deposit;
    const ambient = i>=c.deposit+c.lifted;
    const cloud = i>=count-c.whorls;
    const patch = clusters[i%clusters.length];
    const a = random()<0.82 ? patch.a + normal()*0.037*patch.scale :
      c.center + normal()*0.34 + 0.22*random();
    const u = clamp(random()<0.71 ? patch.depth+0.11*normal() : random()**2.9);
    const [width, drop] = shoulder(a);
    const r = 1-width*(1-u);
    const seed = random();
    const ridge = Math.exp(-((a-c.center)**2/0.0046 + u*u/0.053));
    const size = cloud ? 0.13+0.19*random() :
      ambient ? 0.0017+0.0059*seed**3 :
      lifted ? 0.00162+0.0041*seed**4 :
      0.0021+(0.0075+0.004*ridge)*seed**5;
    const off = (cloud ? 0 : size)*(0.34+random()*(0.75+1.42*ridge))
      + 0.009*ridge*(1-u);
    const x = (r+off)*Math.sin(a), y = CONFIG.ring.height-drop*u+off;
    const z = (r+off)*Math.cos(a);
    const phase = TAU*random();
    const reveal = between(beats.reveal, clamp((a+0.15)*1.07)) + normal()*0.085;
    const start = between(beats.breeze,clamp(0.07 + a*0.50 + random()**2*0.57 + normal()*0.13));
    const flight = 1.04+1.28*random()+0.17*normal();
    // Some of the larger grains break free too. Their shorter arcs leave
    // a sparse residue on the shoulder underneath the rising plume.
    const loose = !lifted && random() < c.looseFraction;
    const weight = loose ? 1/(1+size*96) : 1;
    const direction = normal();
    data.push({
      x: ambient&&!cloud ? normal()*2.69 : x,
      y: ambient&&!cloud ? 0.32+1.83*random() : y,
      z: ambient&&!cloud ? -3.6+6.4*random() : z,
      size, start, reveal, phase, loose, flight: flight*weight,
      type: cloud ? 3 : ambient ? 2 : lifted ? 1 : 0,
      speed: c.drift*(0.50+0.69*direction+0.41*random()),
      loft: c.rise*(0.18+0.99*random()**1.75)*(1.16-0.38*seed)*weight,
      near: 0.59*normal(),
      energy: 0.27+1.51*random()**3,
      freq: 3+random()*9,
      curl: 0.027+0.108*random(),
    });
  }
  const geometry = new T.BufferGeometry();
  const attr = (array,n) => new T.BufferAttribute(array,n).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position', attr(positions,3));
  geometry.setAttribute('grain', attr(sizes,4));
  geometry.setAttribute('motion', attr(motions,3));
  const material = new T.ShaderMaterial({
    uniforms: shared, depthWrite: false, transparent: true,
    blending: T.CustomBlending, blendSrc: T.OneFactor,
    blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.ZeroFactor,
    blendDstAlpha: T.OneFactor,
    vertexShader: powderVertex,
    fragmentShader: powderFragment,
  });
  const points = new T.Points(geometry,material);
  points.frustumCulled = false;

  function update(t, smooth, settling) {
    for (let i=0; i<count; ++i) {
      const p = data[i];
      const {type, phase, freq} = p;
      let {x,y,z,size} = p;
      let vx=0, vy=0, vz=0;
      let opacity = smooth(p.reveal-0.15,p.reveal+0.19,t);
      let intensity = p.energy*(0.87+0.13*Math.cos(phase));
      if (type===2) {
        // Occasional floating lint crosses the light even before the gust.
        x += p.speed*(t-2.5)*0.37+0.055*Math.sin(phase+t*1.5);
        y += (t-2.5)*(p.loft-0.66)*0.46;
        z += p.near*t*0.53;
        vx = p.speed*0.37+0.0825*Math.cos(phase+t*1.5);
        vy = (p.loft-0.66)*0.46;
        vz = p.near*0.53;
        const ray = (x+1.93*y-1.57);
        opacity = (0.015+0.54*Math.exp(-ray*ray*1.7))*(0.41+0.59*opacity);
        intensity *= 0.62+1.82*Math.pow(Math.max(0,Math.sin(phase+t*freq*0.4)),8);
      } else if (type===1 || type===3 || p.loose) {
        // Integrate a short linear acceleration ramp analytically. At release
        // the streak is exactly zero, then lengthens with the grain's speed.
        const elapsed = Math.max(0,t-p.start);
        const accelerationTime = 0.105;
        const speedFraction = clamp(elapsed/accelerationTime);
        const age = elapsed*speedFraction-0.5*accelerationTime*speedFraction**2;
        const f = age/p.flight;
        const drag = 1-Math.exp(-1.54*age);
        const a = phase+age*3.7;
        const b = phase+age*2.53;
        const wind = 0.52*drag+0.43*age;
        const flutter = p.curl*drag;
        x += p.speed*wind + flutter*Math.sin(a);
        y += p.loft*(1.38*drag - 0.35*age*age) + flutter*0.61*Math.cos(a);
        z += p.near*wind + flutter*Math.sin(b);
        const gust = 0.52*1.54*(1-drag)+0.43;
        const flutterRate = p.curl*1.54*(1-drag);
        vx = speedFraction*(p.speed*gust+3.7*flutter*Math.cos(a)+flutterRate*Math.sin(a));
        vy = speedFraction*(p.loft*(2.1252*(1-drag)-0.70*age)
          -2.257*flutter*Math.sin(a)+0.61*flutterRate*Math.cos(a));
        vz = speedFraction*(p.near*gust+2.53*flutter*Math.cos(b)+flutterRate*Math.sin(b));
        opacity *= (1-smooth(0.54,1.03,f)) * smooth(0.015,0.19,y);
        if (p.loose) {
          opacity *= 1-0.77*smooth(0.02,0.36,age);
        } else if (type===3) {
          size *= 0.33+1.17*drag;
          opacity *= smooth(0,0.33,age)*0.009*(1-0.89*settling);
          intensity *= 0.31;
        } else {
          const inBeam = Math.exp(-1.7*(x+0.46*y-1.18)**2);
          const airborne = smooth(0,0.18,age);
          intensity *= mix(1.18,(0.88+1.81*Math.max(0,Math.cos(phase+freq*t))**8)
            * (0.46+1.76*inBeam) * (1-0.47*settling),airborne);
        }
      }
      if (type===0) {
        // Grazing light first picks out the little heaps, then leaves a
        // subdued, chalky residue as the fines peel off into the beam.
        const glint = Math.exp(-13*(t-p.reveal-0.22)**2);
        intensity = (0.32+0.74*intensity)*(1+0.82*glint);
      }
      positions[3*i]=x; positions[3*i+1]=y; positions[3*i+2]=z;
      sizes[4*i]=size; sizes[4*i+1]=opacity;
      sizes[4*i+2]=intensity; sizes[4*i+3]=type;
      motions[3*i]=vx; motions[3*i+1]=vy; motions[3*i+2]=vz;
    }
    for (const a of Object.values(geometry.attributes)) a.needsUpdate=true;
  }
  return {points,update};
}

const powderVertex = /* glsl */`
  attribute vec4 grain;
  attribute vec3 motion;
  uniform float focus, softness;
  uniform vec2 resolution;
  varying vec4 shape;
  varying vec2 trail;
  varying vec3 light;
  varying float focalDelta;
  void main() {
    vec4 eye = modelViewMatrix*vec4(position,1.);
    gl_Position = projectionMatrix*eye;
    float px = resolution.y*0.5*projectionMatrix[1][1]/(-eye.z);
    float radius = grain.x*px;
    focalDelta = -eye.z-focus;
    float coc = abs(focalDelta)*softness*resolution.y/465.;
    float sigma = sqrt(radius*radius+coc*coc+0.36);
    trail = (mat3(viewMatrix)*motion).xy*px*(grain.w==2. ? 0.021 : 0.008);
    float lengthPx = length(trail);
    float span = ceil(2.*sigma+2.*lengthPx+2.);
    gl_PointSize = span;
    float gain = radius*radius / (sigma*(sigma+lengthPx));
    shape = vec4(span,sigma,grain.w,gain*grain.y);
    light = vec3(grain.z, radius/sigma, grain.y);
    if (grain.y<0.0001) gl_Position=vec4(2.,2.,2.,1.);
  }
`;

const powderFragment = /* glsl */`
  uniform vec3 powder;
  uniform sampler2D surfaces;
  uniform vec2 resolution;
  varying vec4 shape;
  varying vec2 trail;
  varying vec3 light;
  varying float focalDelta;
  void main() {
    vec2 q = (gl_PointCoord-0.5)*vec2(1.,-1.)*shape.x;
    float len = length(trail);
    vec2 axis = len>0.0001 ? trail/len : vec2(1.,0.);
    vec2 uv = vec2(dot(q,axis)/(shape.y+len),dot(q,vec2(-axis.y,axis.x))/shape.y);
    float d = dot(uv,uv);
    if (d>1.) discard;
    float soft = exp(-2.9*d)*(1.-smoothstep(0.65,1.,d));
    float sharp = 1.-smoothstep(0.24,1.,d);
    float cover = mix(soft,sharp,light.y*light.y*(shape.z<0.5 ? 1. : 0.52));
    float lum = light.x;
    float absorption = 0.16;
    if (shape.z<0.5) {
      float normalLight = clamp(0.52 - 0.65*uv.x + 0.67*uv.y,0.,1.);
      lum = 0.045+lum*(0.085+1.34*normalLight);
      absorption = 0.97;
    } else if (shape.z>2.5) {
      cover = soft;
      absorption = 0.0;
    }
    float gap = texture2D(surfaces,gl_FragCoord.xy/resolution).a - focalDelta;
    float visible = shape.z>2.5 ? smoothstep(-0.11,0.11,gap) : smoothstep(-0.004,0.001,gap);
    float alpha = shape.w*cover*visible;
    gl_FragColor = vec4(powder*lum*alpha,alpha*absorption);
  }
`;

// Focus the solid objects first, so a distant black backdrop cannot blur
// a tiny, sharply focused speck passing in front of it.
const screenVertex = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv=uv;
    gl_Position=vec4(position.xy,0.,1.);
  }
`;
const lensFragment = /* glsl */`
  varying vec2 vUv;
  uniform sampler2D surfaces;
  uniform vec2 resolution;
  uniform float softness;
  void main() {
    vec4 center = texture2D(surfaces,vUv);
    float radius = clamp(abs(center.a)*2.64*softness,0.32,5.6);
    vec2 stepUV = radius*resolution.y/(720.*resolution);
    vec3 sum = center.rgb;
    float weight = 1.;
    vec2 polar = vec2(1.,0.);
    for (int k=0;k<24;k++) {
      float r = sqrt((float(k)+0.5)/24.);
      vec4 tap = texture2D(surfaces,vUv+polar*r*stepUV);
      // Limit foreground spill to the blur radius of the nearer surface.
      float reach = clamp(abs(tap.a)*2.64*softness,0.32,radius);
      float w = 1.-smoothstep(0.,1.,r*radius/reach);
      sum += w*tap.rgb;
      weight += w;
      polar = mat2(-0.73737,0.67549,-0.67549,-0.73737)*polar;
    }
    gl_FragColor=vec4(sum/weight,1.);
  }
`;

const softFragment = /* glsl */`
  varying vec2 vUv;
  uniform sampler2D source;
  uniform vec2 stepUV;
  void main() {
    vec3 sum = texture2D(source,vUv).rgb*0.227027;
    vec2 a=stepUV*1.384615, b=stepUV*3.230769;
    sum += 0.316216*(texture2D(source,vUv-a).rgb+texture2D(source,vUv+a).rgb);
    sum += 0.070270*(texture2D(source,vUv-b).rgb+texture2D(source,vUv+b).rgb);
    gl_FragColor=vec4(sum,1.);
  }
`;

const finishFragment = /* glsl */`
  varying vec2 vUv;
  uniform sampler2D negative, diffusionMap, grit;
  uniform float diffusion;
  void main() {
    vec3 original = texture2D(negative,vUv).rgb;
    vec3 glow = texture2D(diffusionMap,vUv).rgb;
    vec3 color = mix(original,glow,diffusion);
    vec2 uv = vUv-vec2(0.5,0.42);
    float vignette = 1.-0.38*dot(uv,uv);
    gl_FragColor = vec4(color*vignette,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    vec2 noise = texture2D(grit,gl_FragCoord.xy/512.).rg;
    gl_FragColor.rgb += (noise.x-noise.y)*(0.004+0.009*gl_FragColor.g);
  }
`;

export async function setup(ctx) {
  const {THREE:T, stage, width, height, ease} = ctx;
  const renderer = new T.WebGLRenderer({antialias:true, preserveDrawingBuffer:true});
  renderer.setPixelRatio(1);
  renderer.setSize(width,height,false);
  Object.assign(renderer.domElement.style,{width:'100%',height:'100%'});
  stage.appendChild(renderer.domElement);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = CONFIG.studio.exposure;
  renderer.autoClear = false;
  renderer.setClearColor(new T.Color(0.008,0.008,0.008),1);

  const random = ctx.seededRandom(CONFIG.seed);
  const [glaze,grit] = surfaceMaps(T,random);
  const scene = new T.Scene(), air = new T.Scene();
  const camera = new T.PerspectiveCamera(CONFIG.camera.fov,width/height,0.1,90);
  const target = (w,h,depth=false) => new T.WebGLRenderTarget(w,h,{
    type:T.HalfFloatType, depthBuffer:depth, samples:depth ? 4 : 0,
    magFilter:T.LinearFilter, minFilter:T.LinearFilter,
  });
  const beauty = target(width,height,true);
  const focused = target(width,height);
  const smallW = Math.ceil(width/4), smallH = Math.ceil(height/4);
  const blurA = target(smallW,smallH), blurB = target(smallW,smallH);
  const u = value => ({value});
  const uniforms = {
    resolution:u(new T.Vector2(width,height)),
    focus:u(0), softness:u(CONFIG.camera.softness),
    opening:u(0), sweep:u(0), arc:u(0), settle:u(0),
    key:u(CONFIG.studio.key), stripPower:u(CONFIG.studio.strip),
    shadowSlope:u(new T.Vector2(...CONFIG.studio.shadow)),
    bandHeight:u(CONFIG.ring.height), crazing:u(CONFIG.ring.crazing),
    ivory:u(new T.Color(CONFIG.palette.ivory)),
    clearCoat:u(new T.Color(CONFIG.palette.glaze)),
    bounce:u(new T.Color(CONFIG.palette.reflected)),
    charcoal:u(new T.Color(CONFIG.palette.charcoal)),
    powder:u(new T.Color(CONFIG.palette.powder)),
    grit:u(grit), glaze:u(glaze),
    surfaces:u(beauty.texture), negative:u(focused.texture),
    diffusionMap:u(blurB.texture), diffusion:u(CONFIG.studio.diffusion),
  };
  const finish = fragmentShader => new T.ShaderMaterial({
    vertexShader:surfaceVertex, fragmentShader, uniforms,
  });
  const band = new T.Mesh(porcelain(T),finish(ceramicFragment));
  // Fold the far edge up behind the shot, including above the grazing horizon.
  const sweep = new T.PlaneGeometry(32,20,1,2);
  for (let i=0; i<2; ++i) {
    sweep.attributes.position.setZ(i,7);
    sweep.attributes.position.setY(i+2,9);
  }
  const table = new T.Mesh(sweep,finish(charcoalFragment));
  table.rotation.x = -Math.PI/2;
  scene.add(table,band);
  const powder = makePowder(T,random,uniforms);
  air.add(powder.points);

  const screen = new T.OrthographicCamera(-1,1,1,-1,0,1);
  const plane = new T.PlaneGeometry(2,2);
  function pass(fragmentShader, inputs = uniforms) {
    const mesh = new T.Mesh(plane,new T.ShaderMaterial({
      uniforms:inputs,vertexShader:screenVertex,fragmentShader,
      depthTest:false,depthWrite:false,
    }));
    mesh.frustumCulled = false;
    return mesh;
  }
  const lens = pass(lensFragment);
  const horizontal = pass(softFragment,{
    source:u(focused.texture),stepUV:u(new T.Vector2(1.45/smallW,0)),
  });
  const vertical = pass(softFragment,{
    source:u(blurA.texture),stepUV:u(new T.Vector2(0,1.45/smallH)),
  });
  const grade = pass(finishFragment);
  const center = new T.Vector3(0,CONFIG.ring.height*0.5,0);

  shot = t => {
    const {camera:cam, beats, studio:light} = CONFIG;
    const smooth = ease.smoothstep;
    const travel = 0.32*(t/5)+0.68*smooth(-0.57,5.31,t);
    const dolly = 1-Math.pow(1-travel,1.51);
    const radius = between(cam.distance,dolly);
    const tilt = between(cam.elevation,travel);
    const yaw = between(cam.azimuth,travel);
    camera.position.set(Math.sin(yaw)*Math.cos(tilt),Math.sin(tilt),
      Math.cos(yaw)*Math.cos(tilt)).multiplyScalar(radius).add(center);
    camera.lookAt(center);
    // Vertical lens shift keeps the product low without tilting the table.
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[9] = 2*between(cam.frameY,dolly)-1;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    uniforms.focus.value = radius-between(cam.focusForward,smooth(0.42,2.29,t));
    uniforms.opening.value = smooth(...beats.open,t);
    const uArc = clamp((t-beats.graze[0])/(beats.graze[1]-beats.graze[0]));
    uniforms.arc.value = between(light.stripArc,0.52*uArc+0.48*smooth(0,1,uArc));
    uniforms.sweep.value = smooth(0,0.23,uArc)*(1-smooth(0.78,1,uArc));
    uniforms.settle.value = smooth(...beats.settle,t);
    powder.update(t,smooth,uniforms.settle.value);

    renderer.setRenderTarget(beauty);
    renderer.clear();
    renderer.render(scene,camera);
    renderer.setRenderTarget(focused);
    renderer.render(lens,screen);
    renderer.render(air,camera);
    renderer.setRenderTarget(blurA);
    renderer.render(horizontal,screen);
    renderer.setRenderTarget(blurB);
    renderer.render(vertical,screen);
    renderer.setRenderTarget(null);
    renderer.render(grade,screen);
  };
}

export function renderAt(t) {
  shot(Math.min(5,Math.max(0,t)));
}
