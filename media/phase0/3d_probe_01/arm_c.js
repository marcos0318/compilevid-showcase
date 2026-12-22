// Optical table. Lengths are in half-widths of the crystal, Z is vertical.
const CONFIG = {
  time: { end: 5, firstFlare: 1.49, turn: 2.96, lastFlare: 4.82 },
  camera: {
    // A slow dolly on an arc around the base. Angles in radians.
    azimuth: [0.205, 0.293],
    elevation: [0.637, 0.659],
    distance: [15.12, 14.74],
    shift: [1.060, 0.359],
    focalLengthsPerFrameHeight: 6.48,
    focusDepth: 0.48,
    aperture: 0.94
  },
  prism: {
    height: 1.405, foot: 0.078, ridgeCut: 0.007, heelCut: 0.016,
    ior: [1.510, 1.517, 1.529],
    absorption: [0.039, 0.020, 0.014]
  },
  light: {
    // Ground-space positions of the green line of the fold, then beam azimuth.
    low: [1.45, -0.06, -0.039],
    high: [1.44, 1.58, 0.547],
    rest: [1.31, 0.67, 0.337],
    outwardBow: 0.108,
    halfAngle: 0.875,
    spread: 0.392,
    reach: 1.19,
    power: 1.26,
    keyPosition: [-0.72, 0.61],
    keyRadius: [1.74, 1.70]
  },
  // Linear RGB, prior to exposure.
  palette: {
    key: [1.04, 0.996, 0.975],
    fill: [0.76, 0.932, 1.0],
    glint: [1.0, 0.92, 0.77],
    blue: [0.42, 0.69, 1.0],
    spectrumGain: [1.49, 1.12, 1.14]
  },
  lens: { exposure: 1.02, bloom: 0.092, grain: 0.010 },
  seed: 30671
};

let shot;

const vertexShader = /* glsl */ `
  varying vec2 tex;
  void main() {
    tex = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`;

// A closed, convex, polished solid. Each facet is n.xyz dot p <= w.
// The four small diagonal faces actually refract the light along the ridges.
function cutCrystal(THREE, { height, foot, ridgeCut, heelCut }) {
  const faces = [];
  function plane(x, y, z, w) {
    const l = Math.hypot(x, y, z);
    faces.push(new THREE.Vector4(x/l, y/l, z/l, w/l));
  }
  const k = height - foot;
  for (const [x, y] of [[0,-1], [1,0], [0,1], [-1,0]]) {
    plane(x*k, y*k, 1, height);
    plane(x, y, 0, 1);
    plane(x, y, -1, 1 - heelCut);
    plane((x-y)*k/2, (x+y)*k/2, 1, height - ridgeCut);
  }
  plane(0, 0, -1, 0);
  return faces;
}

function makeGrain(THREE, rand) {
  const n = 512;
  const bytes = new Uint8Array(n * n * 4);
  for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(rand() * 256);
  const noise = new THREE.DataTexture(bytes, n, n, THREE.RGBAFormat);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.generateMipmaps = true;
  noise.minFilter = THREE.LinearMipmapLinearFilter;
  noise.magFilter = THREE.LinearFilter;
  noise.needsUpdate = true;
  return noise;
}

const optics = /* glsl */ `
  varying vec2 tex;
  uniform vec2 size;
  uniform sampler2D grainMap;
  uniform vec4 face[FACET_COUNT];
  uniform vec3 eye, rightDir, upDir, backDir;
  uniform float focal, focus, aperture, foot, height;
  uniform vec3 indexRGB, absorption;
  uniform vec3 key, fill, glint, blue, spectrumGain;
  uniform vec2 source, keyRadius, cusp, axis;
  uniform float spread, fan, reach, power, sweep, flare;

  float sq(float x) { return x*x; }
  float bell(float x) { return exp(-x*x); }
  float spot(vec2 v) { return exp(-dot(v,v)); }
  float line(float d, float w) {
    return bell(d/w) + 0.105 * bell(d/(w*3.7));
  }
  vec4 grain(vec2 p, float scale) {
    return textureLod(grainMap, p*(scale/512.), 0.);
  }
  vec2 exitPoint() { return vec2(1.,mix(-.16,.97,sweep)); }

  // Integrated colour response across an image of the slit. The violet
  // side has the larger deviation and the longest, less intense shoulder.
  vec3 spectrum(float d) {
    float r = bell((d-.235)/.145) + .061*bell((d+.46)/.158);
    float g = .96*bell((d-.042)/.174) + .53*bell((d+.129)/.097);
    float b = .98*bell((d+.217)/.129) + .28*bell((d+.41)/.182);
    return vec3(r,g,b) * spectrumGain;
  }

  // Two adjacent facets project the two sides of a folded image onto
  // the table. 'along' follows a caustic edge, 'across' is its dispersion.
  vec3 caustic(vec2 p, float tooth) {
    vec2 delta = p-cusp;
    vec2 q = vec2(dot(delta,axis), dot(delta,vec2(-axis.y,axis.x)));
    float side = smoothstep(-.04,.04,q.y);
    float a = fan + mix(.025,-.032,side);
    float s = sin(a), c = cos(a);
    float rounded = sqrt(sq(q.y)+.009)-.088;
    float along = max(0., c*q.x + s*rounded);
    float across = s*q.x - c*rounded;
    float l = along / reach;
    float waist = spread * (.53 + .51*exp(-along*3.9) + .22*l*l);
    float band = (across + .013*tooth + .033*l*l) / waist;
    float attenuation = exp(-2.20*along - (1.43+.84*side)*l*l);
    attenuation *= mix(.91+.53*sweep, 1.27-.63*sweep, side);
    vec3 color = spectrum(band) * attenuation;
    // Softer light from the finite width of the source.
    color += .083*spectrum(band*.57)*attenuation;
    color += vec3(.026,.022,.021)*bell(across/.28)*exp(-1.9*along);
    color *= 1. + .59*spot(q/vec2(.24,.20));
    color += vec3(.58,1.68,2.04) * spot((q+vec2(.054,0.))/vec2(.042,.060))*(.53+flare);
    color += vec3(.117,.032,.009)*spot((q-vec2(.15,.0))/vec2(.26,.21));
    color += vec3(.033,.066,.27)*spot((q+vec2(.143,.0))/vec2(.15,.10));
    // Faint converging light from the exit facet on the violet side.
    vec2 feed = cusp-exitPoint();
    float u = clamp(-dot(delta,feed)/dot(feed,feed),0.,1.);
    float offset = length(delta+u*feed);
    color += vec3(.086,.093,.15)*bell(offset/(.035+.13*u))*(1.-.52*u);
    color += fill*.035*line(offset,.018+.021*u)*(1.-u);
    // A thin axial image of the lamp and two much fainter secondary returns.
    color += glint * (.014+.026*flare) * line(q.y-.046*q.x,.009+.007*abs(q.x)) * bell(q.x/.55);
    float sec = (q.y - 1.51*q.x - .038);
    color += spectrum(-sec/.12) * (.12+.09*flare) * bell((q.x+.277)/.115);
    color += glint * .095*line(sec,.028)*bell((q.x+.24)/.144);
    color += spectrum((q.y+.62+.32*q.x)/.15)*.18*bell((q.x+.10)/.043);
    return color * power;
  }

  vec3 table(vec2 p) {
    // Multiscale relief of matte charcoal stock, fixed to the surface.
    vec4 fibres = grain(p, 108.);
    vec4 pits = grain(p, 247.);
    float tooth = dot(fibres.rgb-.5, vec3(.85,-.70,.38))
                + dot(pits.rg-.5, vec2(.79,-.80))
                + .60*(grain(p,42.).b-.5);
    float mottling = grain(p,7.6).g-.5;
    vec2 v = p-source-vec2(.11,.29)*(sweep-.5);
    v.y -= .34*v.x;
    float pool = (.281+.029*flare)*spot(v/keyRadius);
    vec3 c = key*pool + fill*(.013 + .089*spot((p+vec2(1.38,-.17))/vec2(.95,1.25)));
    c += key*.028*spot((p-vec2(.56,2.1))/vec2(1.82,1.54));
    vec2 edge = abs(p)-1.;
    float dist = length(max(edge,vec2(0.)));
    // Negative fill on the down-light side of the base and contact darkening.
    float shade = 1.-smoothstep(-1.21,.1,p.y-.41*p.x);
    float penumbra = spot((p-vec2(.50,-.73))/vec2(1.31,1.04));
    c *= (1.-.77*shade*penumbra)*(1.-.65*exp(-dist*27.));
    c += .072*fill*exp(-dist*12.)*bell((p.y-.54)/.73);
    c += key*(.010+.009*flare)*spot((p-cusp)/vec2(.94,1.17));
    c += caustic(p,tooth);
    // Refraction from the near bottom bevel spills out under the front edge.
    vec2 b = p - vec2(-.32+.34*sweep,-1.34);
    float ridge = b.y-abs(b.x)*.77;
    c += (.37*glint*line(ridge,.018) + .23*spectrum(ridge/.101))*spot(b/vec2(.45,.32));
    c += .065*fill*spot(b/vec2(.40,.26));
    return c * (1. + tooth*.242 + mottling*.061);
  }

  // Slab clipping gives both the exact silhouette and the first interface.
  bool enterCrystal(vec3 o, vec3 d, out vec3 pos, out vec3 normal) {
    float nearT = -1.e4, farT = 1.e4;
    normal = vec3(0.);
    for (int i=0; i<FACET_COUNT; ++i) {
      vec4 f=face[i];
      float denom=dot(f.xyz,d);
      float t=(f.w-dot(f.xyz,o))/(abs(denom)<1.e-7 ? 1.e-7 : denom);
      if (denom<0.) {
        if(t>nearT) { nearT=t; normal=f.xyz; }
      } else farT=min(farT,t);
    }
    pos = o + nearT*d;
    return farT >= nearT && nearT > 0.;
  }

  float nextFace(vec3 p, vec3 d, out vec3 n) {
    float distanceToFace=1.e4;
    n=vec3(0.,0.,1.);
    for (int i=0; i<FACET_COUNT; ++i) {
      vec4 f=face[i];
      float denom=dot(f.xyz,d);
      float t=(f.w-dot(f.xyz,p))/max(1.e-7,denom);
      if (denom>1.e-6 && t<distanceToFace) {
        distanceToFace=t;
        n=f.xyz;
      }
    }
    return max(.0,distanceToFace);
  }

  // The light seen through the solid comes from a flagged overhead diffuser,
  // thin strip lights crossing it, the table and a dark camera surround.
  vec3 studio(vec3 p, vec3 d, vec3 n, float dispersion) {
    vec3 c = vec3(.002,.003,.004) + .003*fill*max(0.,d.z);
    if (n.z < -.96) {
      float under = .213+.036*p.y-.034*p.x;
      under *= 1.-.78*smoothstep(.23,.64,d.x);
      c += mix(fill,key,.72) * under;
      float strip = p.y+.35*p.x-.48-.47*sweep;
      c += .025*glint*line(strip,.025);
      c += .022*spectrum(strip/.132);
    } else if (abs(n.z)<.01) {
      c += mix(blue,key,.66)*(.116+.17*max(0.,n.y));
      c += .56*glint * line(p.z-.044,.006);
    } else if (n.z<0.) {
      c += .20*fill + .34*key*bell((p.x-.12)/.6);
    } else if (d.y>.48 && d.z>.22) {
      vec2 uv = vec2(p.x+.52*(d.x+.26), p.z+.41*(d.z-.62));
      float flag = uv.y-.592-.046*uv.x;
      float window = 1.-smoothstep(-.005,.005,flag);
      float panel = .266+.056*uv.y-.065*uv.x;
      float u = uv.x+.20+.12*(sweep-.5);
      float v = uv.y-.303+.24*(sweep-.5);
      float crossA = v + (.43+.10*sweep)*u + dispersion*.0085;
      float crossB = v - .32*u - dispersion*.006;
      vec3 softbox = mix(key,fill,.13)*panel;
      softbox *= .67+.42*spot(vec2(u+.13,v+.07)/vec2(.61,.40));
      softbox += glint*(.72+.82*flare)*line(crossA,.016);
      softbox += mix(blue,key,.59)*(.20+.30*flare)*line(crossB,.014);
      softbox += .76*glint*spot(vec2(u,v)/vec2(.058,.038))*flare;
      c += softbox * window;
      c += .072*blue*line(flag-.004,.005);
    } else if (d.x<-.51 && d.z>.11) {
      // A reflected, foreshortened copy of the spectrum on the far wall.
      vec2 uv = vec2(p.x+.64*(d.y-.13),p.z);
      vec2 q = uv - vec2(.136+.19*(sweep-.5), .718-.43*(sweep-.5));
      float edge = q.x+.91*abs(q.y)-.37*q.y;
      c += .022*fill*spot((uv-vec2(.60,.08))/vec2(.51,.96));
      c += .018*key*spot((uv-vec2(.21,1.14))/vec2(.54,.62));
      c += (.085+.095*flare)*spectrum(edge/.34)*bell(q.y/.18);
      c += .029*blue*line(edge,.017)*bell(q.y/.34);
      c += .026*glint*line(q.y+.06,.014)*bell(q.x/.36);
      vec2 pin = uv-vec2(-.22+.25*sweep,.106);
      c += (.54+flare)*spectrum(pin.x/.26)*bell(pin.y/.030);
      float strip = uv.y-.278+.19*uv.x;
      c += mix(fill,key,.6)*.17*bell((uv.x+.26)/.24)*line(strip,.024);
      c += .058*blue*line(strip-.76*(uv.x+.22),.015)*bell((uv.x+.22)/.29);
      c += .093*fill*line(uv.x+.23+.24*(uv.y-.32),.024)*bell((uv.y-.20)/.17);
    } else {
      c += .023*blue*bell((p.y-.5)/.26);
      c += .044*fill*line(p.y+.65*p.z-.57,.016);
      c += .076*spectrum((p.y+.38*p.z-.80)/.16)*bell((p.z-.55)/.30);
    }
    return c;
  }

  // Exact dielectric Fresnel at a boundary, including total internal reflection.
  float fresnel(float ca, float cb, float ratio) {
    float s = (ratio*ca-cb)/(ratio*ca+cb);
    float p = (ca-ratio*cb)/(ca+ratio*cb);
    return .5*(s*s+p*p);
  }

  float transmitted(vec3 p, vec3 d, vec3 normal, int band) {
    float index = indexRGB[band];
    vec3 r = refract(d,normal,1./index);
    float path = 0.;
    for (int i=0; i<7; ++i) {
      vec3 n;
      float t = nextFace(p,r,n);
      path += t;
      p += t*r;
      // The narrow rear bevel sees both the diffuser and its reflection.
      // Integrate that return before tracing subpixel images of the heel.
      if (normal.y<-.7 && n.y>.66 && n.z<.01) {
        float rear = .253-.044*p.x+.014*n.z;
        return mix(fill[band],key[band],.73)*rear*exp(-absorption[band]*path);
      }
      vec3 outRay = refract(r,-n,index);
      if(dot(outRay,outRay)>.5) {
        float f = fresnel(dot(n,r),dot(n,outRay),index);
        vec3 light = studio(p,outRay,n,float(band-1));
        float radiance = mix(light[band],.021,f);
        return radiance * exp(-absorption[band]*path);
      }
      r = reflect(r,n);
    }
    return .009;
  }

  vec3 glass(vec3 p, vec3 d, vec3 n) {
    vec3 through;
    for(int k=0; k<3; k++) through[k] = transmitted(p,d,n,k);
    vec3 r = reflect(d,n);
    float f = fresnel(-dot(d,n),-dot(n,refract(d,n,1./indexRGB.g)),1./indexRGB.g);
    vec3 reflection = vec3(.011,.014,.017);
    reflection += fill*.089*spot((r.xy-vec2(.68,.75))/.31);
    reflection += glint*2.41*line(r.z-.235,.021);
    reflection += fill*.31*line(r.x+.62,.048);
    if (n.x<-.75) {
      float strip = p.z+.64*p.y-.75-.093*sweep;
      float panel = smoothstep(-.45,-.32,strip)*(1.-smoothstep(.062,.082,strip));
      reflection += key*.36*panel*spot((r.xy-vec2(-.48,.68))/.25);
      reflection += glint*1.73*line(strip,.022) + .56*spectrum(strip/.18);
      reflection += blue*.24*line(strip-.25,.025);
    }
    vec3 color=mix(through,reflection,f);
    // The adjoining face reflects the edge of the same flagged softbox.
    if (n.x>.75 && n.z>.5) {
      float top = p.y-.16*p.x;
      float bottom = p.y-1.70*p.x+.874+.052*(sweep-.5);
      float window = smoothstep(-.012,.012,bottom)*(1.-smoothstep(-.01,.01,top));
      color *= .14+.86*smoothstep(.10,.21,p.x-p.y);
      color += key*(.19+.044*bell((p.z-1.)/.33))*window;
      color += mix(blue,key,.54)*.19*line(bottom,.035);
      float lowerStrip = p.y-3.15*p.x+1.705-.15*(sweep-.5);
      color += glint*(.19+.30*flare)*line(lowerStrip,.031)*bell((p.x-.52)/.070);
      color += key*.092*line(p.y+1.83*p.x-1.12,.021)*bell((p.x-.71)/.16);
    } else if (n.y<-.75 && n.z>.5) {
      // Grazing return from the foot along the shadowed lower corner.
      float edge = p.x+.30+.15*p.z;
      float falloff = 1.-smoothstep(.32,.53,p.z);
      color += falloff*(.014*blue*bell((edge+.13)/.13)+.073*fill*line(edge,.015));
      color += .14*glint*line(p.z-.51*p.x-.66,.020)*bell((edge+.18)/.18);
    }
    vec2 faceUV = vec2(p.x+.63*p.y,p.z-.32*p.y);
    vec4 dust = grain(faceUV,137.);
    vec4 silk = grain(faceUV,249.);
    color *= 1. + .18*(dust.x-.5) + .17*(silk.y-.5) + .11*(grain(faceUV,55.).r-.5);
    color += .096*fill*smoothstep(.910,.996,dust.y)*(.25+silk.z);
    // Edge polish and the bright specular travelling along the ground bevel.
    float diag = abs(abs(p.x)-abs(p.y));
    float rim = line(diag,.015);
    float polish = .018+.045*bell((p.z-1.26)/.20);
    color += mix(fill,glint,.46)*rim*polish;
    color += .023*blue*line(diag-.021,.006);
    float heightAtLamp = .26+.86*sweep;
    color += rim*line(p.z-heightAtLamp,.021)*glint*(.70+1.56*flare);
    color += .044*fill*line(p.z-foot,.009);
    color += blue*(.06+.18*flare)*spot((p.xy-exitPoint())/vec2(.018,.11));
    color += glint*line(p.z-.016,.007)*(.14+.85*bell((p.x-.71*sweep)/.20));
    if (n.y<-.99) {
      color *= .21+.79*bell((p.x+.22)/.68);
      color += mix(fill,key,.56)*(.026+.15*bell((p.x+.35)/.55));
      color += glint*.58*line(p.z-.042+.019*p.x,.009)*bell((p.x-.33)/.28);
    }
    color += glint*(.052+.38*flare)*bell((p.z-height+.012)/.017);
    return color;
  }

  void main() {
    vec2 film = (tex-.5)*size/size.y;
    vec3 d = normalize(film.x*rightDir + film.y*upDir - focal*backDir);
    vec3 p, n;
    vec3 radiance;
    if(enterCrystal(eye,d,p,n)) {
      radiance = glass(p,d,n);
    } else {
      p = eye - d*(eye.z/d.z);
      radiance = table(p.xy);
    }
    float coc = min(2.6,aperture*abs(dot(p,backDir)-focus));
    gl_FragColor = vec4(max(vec3(0.),radiance),coc);
  }
`;

// The first pass stores linear radiance and a circle of confusion. A small
// aperture filter, plus successively broader halation, precede the film curve.
const lens = /* glsl */ `
  varying vec2 tex;
  uniform vec2 size;
  uniform sampler2D imageMap, grainMap;
  uniform float bloom, grainStrength;

  vec3 imageAt(vec2 p, float level) {
    return textureLod(imageMap, p, level).rgb;
  }
  void main() {
    vec4 tap = textureLod(imageMap,tex,0.);
    vec2 uv = tex-.5;
    float scale = size.y/720.;
    float rad = max(.86, scale*(.78 + tap.a));
    float lod = max(0.,log2(rad)-.50);
    vec2 h = rad/size;
    vec2 diag = .824*h;
    vec3 col = tap.rgb*4.;
    col += 2.*(imageAt(tex+vec2(h.x,0.),lod)+imageAt(tex-vec2(h.x,0.),lod)
             + imageAt(tex+vec2(0.,h.y),lod)+imageAt(tex-vec2(0.,h.y),lod));
    col += imageAt(tex+diag,lod)+imageAt(tex-diag,lod);
    diag.x *= -1.;
    col += imageAt(tex+diag,lod)+imageAt(tex-diag,lod);
    col *= .0625;
    float base = max(0.,log2(scale));
    vec3 surround = .49*imageAt(tex,base+2.6)
                  + .31*imageAt(tex,base+4.35)
                  + .20*imageAt(tex,base+5.85);
    col += bloom*(surround*.55+max(surround-.14,vec3(0.)));
    col *= 1.-.42*dot(uv,uv)-.40*pow(dot(uv,uv),2.);
    gl_FragColor = vec4(col,1.);
    #include <tonemapping_fragment>
    // Retain the chromaticity of the strongest caustics on the film shoulder.
    float high = max(col.r,max(col.g,col.b));
    float low = min(col.r,min(col.g,col.b));
    vec3 chroma = col/max(high,.001);
    float strength = smoothstep(.32,.87,1.-low/max(high,.001));
    vec3 mapped = gl_FragColor.rgb;
    float peak = max(mapped.r,max(mapped.g,mapped.b));
    gl_FragColor.rgb = mix(mapped, peak*pow(chroma,vec3(1.38)), .84*strength);
    #include <colorspace_fragment>
    vec2 noise = textureLod(grainMap,gl_FragCoord.xy/512.,0.).rg;
    gl_FragColor.rgb += .008 + grainStrength*(noise.x+noise.y-1.);
  }
`;

export async function setup(ctx) {
  const { THREE, width, height } = ctx;
  const { camera, lens: film, light, prism, palette } = CONFIG;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(ctx.width, ctx.height, false);
  Object.assign(renderer.domElement.style, { width: '100%', height: '100%' });
  ctx.stage.appendChild(renderer.domElement);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = film.exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const target = new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: true,
    depthBuffer: false,
    stencilBuffer: false
  });
  const facets = cutCrystal(THREE, prism);
  const grainMap = makeGrain(THREE, ctx.seededRandom(CONFIG.seed));
  const size = new THREE.Vector2(width,height);
  const values = {
    grainMap, size, face: facets,
    eye: new THREE.Vector3(), rightDir: new THREE.Vector3(),
    upDir: new THREE.Vector3(), backDir: new THREE.Vector3(),
    focal: camera.focalLengthsPerFrameHeight,
    focus: camera.focusDepth, aperture: camera.aperture,
    indexRGB: prism.ior, absorption: prism.absorption,
    foot: prism.foot, height: prism.height,
    source: light.keyPosition, keyRadius: light.keyRadius,
    cusp: new THREE.Vector2(), axis: new THREE.Vector2(),
    spread: light.spread, fan: light.halfAngle, reach: light.reach,
    power: light.power, sweep: 0, flare: 0, ...palette
  };
  const uniforms = Object.fromEntries(
    Object.entries(values).map(([k,value]) => [k, {value}])
  );
  const plane = new THREE.PlaneGeometry(2, 2);
  function pass(fragmentShader, uniforms, toneMapped, defines = {}) {
    const material = new THREE.ShaderMaterial({
      uniforms, vertexShader, fragmentShader, defines,
      depthTest: false, depthWrite: false, toneMapped
    });
    const mesh = new THREE.Mesh(plane,material);
    mesh.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(mesh);
    return scene;
  }
  const opticsPass = pass(optics,uniforms,false,{ FACET_COUNT: facets.length });
  const lensPass = pass(lens,{
    imageMap: { value: target.texture }, grainMap: { value: grainMap },
    size: { value: size }, bloom: { value: film.bloom }, grainStrength: { value: film.grain }
  },true);
  shot = {
    renderer, target, opticsPass, lensPass, uniforms,
    screen: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2)
  };
}

const lerp = (a, b, t) => a+(b-a)*t;
const pulse = (t, center, width) => Math.exp(-(((t-center)/width)**2));

export function renderAt(t) {
  const { renderer, target, opticsPass, lensPass, uniforms: u, screen } = shot;
  const { time, camera, light } = CONFIG;
  t = Math.min(time.end, Math.max(0, t));
  const progress = t/time.end;
  const arc = progress - .36*Math.sin(2*Math.PI*progress)/(2*Math.PI);
  const az = lerp(...camera.azimuth, arc);
  const el = lerp(...camera.elevation, arc);
  const distance = lerp(...camera.distance, arc);
  const ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el);
  const right = u.rightDir.value.set(ca,sa,0);
  const up = u.upDir.value.set(-sa*se,ca*se,ce);
  const back = u.backDir.value.set(sa*ce,-ca*ce,se);
  u.eye.value.copy(back).multiplyScalar(distance)
    .addScaledVector(right,camera.shift[0]).addScaledVector(up,camera.shift[1]);

  // A single sweep of the light. Start in motion, pause at the far end,
  // then ease back towards the camera. Both curves have zero speed at turn.
  const rising = t <= time.turn;
  const phase = rising ? t/time.turn : (t-time.turn)/(time.end-time.turn);
  const s = phase*phase*(3-2*phase) + (rising ? .40*phase*(1-phase)**3 : 0);
  const a = rising ? light.low : light.high;
  const b = rising ? light.high : light.rest;
  const bow = light.outwardBow * (rising ? -.86 : 1) * Math.sin(Math.PI*s);
  const x = lerp(a[0],b[0],s) + bow;
  const y = lerp(a[1],b[1],s);
  const angle = lerp(a[2],b[2],s);
  const sweep = (y-light.low[1])/(light.high[1]-light.low[1]);
  const flare = pulse(t,time.firstFlare,.51) + .95*pulse(t,time.lastFlare,.58);
  u.cusp.value.set(x,y);
  u.axis.value.set(Math.cos(angle),Math.sin(angle));
  u.sweep.value = sweep;
  u.flare.value = flare;
  u.fan.value = light.halfAngle + .038*(sweep-.5) + .043*flare;
  u.spread.value = light.spread*(.72+.22*sweep+.28*flare);
  u.power.value = light.power*(.27+.34*sweep+.90*flare);
  u.reach.value = light.reach*(.59+.34*sweep+.35*flare);

  renderer.setRenderTarget(target);
  renderer.render(opticsPass, screen);
  renderer.setRenderTarget(null);
  renderer.render(lensPass, screen);
}
