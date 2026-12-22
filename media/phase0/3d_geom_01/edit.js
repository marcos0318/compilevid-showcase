// The mouth of the shutter is one world unit in radius. +Z faces the camera.
const CONFIG = {
  camera: {
    startZ: 8.6, endZ: 6.85, initialFrameHeight: 2.28,
    startXY: [-0.006, 0], endXY: [0.003, 0.006],
    easeIn: 0.12, easeOut: 0.58, settle: 5.0
  },
  timing: {
    irisDelay: 0.6,
    // [time, aperture travel, velocity in fractions of travel per second]
    aperture: [
      [0, 0, 0], [0.45, 0.029, 0.119], [1.36, 0.207, 0.244],
      [3.15, 0.636, 0.228], [4.14, 0.850, 0.207], [5.0, 1, 0]
    ],
    firstLight: [0.12, 0.81],
    glassReflection: [2.83, 3.62],
    grazingFlare: [3.88, 4.87]
  },
  iris: {
    leaves: 9, arcRadius: 1.37, maxRadius: 0.961, overlapRadius: 1.045,
    azimuth: 53.5, sweep: -104, camLead: 5.5, radialSteps: 112, arcSteps: 36
  },
  // Reflected light directions in degrees, driven by blade travel.
  lighting: { key: 180, keySweep: -48, keyLead: 4, strip: 48, stripSweep: -88 },
  chassis: { teeth: 116, boltCircle: 1.125, boltAngle: 34.5 },
  optic: {
    ringRadii: [0.161, 0.211, 0.376, 0.497, 0.610],
    hotRadius: 0.069, intensity: 1.0
  },
  // Linear reflectance and emission tints, before the filmic response.
  palette: {
    brass: [1.0, 0.535, 0.135], champagne: [1.0, 0.711, 0.284],
    steel: [0.76, 0.78, 0.91], gunmetal: [0.180, 0.169, 0.193],
    cyan: [0.002, 0.85, 1.0], blue: [0.001, 0.23, 0.53],
    coreGlow: [1.0, 0.095, 0.003], pearl: [1.0, 0.13, 0.012]
  },
  exposure: 1.0, seed: 57193
};

let scene, renderer, camera, uniforms, composite;
const radians = x => x * Math.PI / 180;
const clamp = x => Math.min(1, Math.max(0, x));

function smoothRange([start, end], t) {
  const x = clamp((t - start) / (end - start));
  return x * x * (3 - 2 * x);
}

// Piecewise Hermite cam profile. The same cam controls rotation and clearance.
function opening(t) {
  const keys = CONFIG.timing.aperture;
  for (let i = 1; i < keys.length; ++i) {
    const [b, y, vy] = keys[i];
    if (t > b) continue;
    const [a, x, vx] = keys[i - 1];
    const u = clamp((t - a) / (b - a));
    return x + (y - x) * u * u * (3 - 2 * u)
      + (b - a) * u * (1 - u) * ((1 - u) * vx - u * vy);
  }
  return keys[keys.length - 1][1];
}

function dollyProgress(t) {
  const {easeIn, easeOut, settle} = CONFIG.camera;
  // Integrate a constant-speed track with short cosine ramps at its ends.
  const ramp = (u, duration) =>
    0.5 * (u - duration * Math.sin(Math.PI * u / duration) / Math.PI);
  const total = settle - (easeIn + easeOut) * 0.5;
  const travel = t < easeIn ? ramp(t, easeIn) :
    t > settle - easeOut ? total - ramp(Math.max(0, settle - t), easeOut) :
    t - 0.5 * easeIn;
  return clamp(travel / total);
}

function makeGrain(T, random) {
  const n = 512;
  const data = new Uint8Array(n * n * 4);
  for (let i = 0; i < data.length; ++i) data[i] = random() * 256;
  const map = new T.DataTexture(data, n, n, T.RGBAFormat);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

const COMMON = /* glsl */`
  uniform sampler2D grain;
  uniform vec3 brass, champagne, steel, gunmetal, cyan, blue, coreGlow, pearl;
  uniform float clearance, travel, firstLight, glassLight, flare;
  varying vec3 world;
  float sq(float x) { return x*x; }
  float bell(float x) { return exp(-x*x); }
  float spot(vec2 a, vec2 b, float k) {
    return exp(k*(dot(a,b)-1.0));
  }
  // Each channel is independent. Combine fine pits, rubbed patches and tarnish.
  float patina(vec2 p) {
    float m = texture2D(grain,p*.032).r-.5;
    float n = texture2D(grain,p*.133).g-.5;
    float grit = texture2D(grain,p*.655).b-.5;
    float pore = texture2D(grain,p*.309).a;
    return 1.0 + .125*m + .14*n + .25*grit - .37*smoothstep(.81,.97,pore);
  }
  vec2 rot(vec2 v, float a) {
    float c=cos(a), s=sin(a);
    return vec2(c*v.x-s*v.y,s*v.x+c*v.y);
  }
`;

const SURFACE_VERTEX = /* glsl */`
  varying vec3 world, N, local;
  void main() {
    local = position;
    world = (modelMatrix*vec4(position,1.)).xyz;
    N = normalize(mat3(modelMatrix)*normal);
    gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
  }
`;

// Reflected softboxes are evaluated in the shader so the tiny turned edges
// catch the same lights as the broad lacquered faces.
const HARDWARE = COMMON + /* glsl */`
  varying vec3 N, local;
  uniform float finish, strength, slot, slotAngle;
  uniform vec3 pigment;

  float boxLight(vec3 r, vec3 target, float spread) {
    return exp(spread*(dot(r, normalize(target))-1.0));
  }

  void main() {
    vec2 p = world.xy;
    float r = length(p);
    vec2 d = p/max(.0001,r);
    vec3 n = normalize(N);
    vec3 eye = normalize(cameraPosition-world);
    vec3 ray = reflect(-eye,n);
    float face = clamp(n.z,0.,1.);
    float edge = 1.0 - pow(face,10.);
    float key = spot(d,vec2(-.720,.694),4.8);
    float amber = spot(d,vec2(.68,-.733),6.0);
    float side = spot(d,vec2(-.998,.063),3.);
    float right = spot(d,vec2(.87,.493),15.);
    float access = .018 + .82*key + .064*side + .060*right + .105*amber;
    float wear = patina(p);
    float cuts = texture2D(grain,vec2(r*1.08,p.y*.018)).g-.5;
    float brush = texture2D(grain,vec2(r*.37,p.x*.046)).b-.5;
    float lathed = 1.+.34*cuts+.21*brush;
    float grazing = pow(1.-clamp(dot(n,eye),0.,1.),4.);
    float sheen = boxLight(ray,vec3(-.72,.75,.35),19.)
                + .41*boxLight(ray,vec3(-.84,.22,.53),32.)
                + .49*boxLight(ray,vec3(.79,-.63,.35),26.)
                + .28*boxLight(ray,vec3(.63,.81,.53),34.);
    float soft = max(dot(n,normalize(vec3(-.65,.5,.44))),0.);
    vec3 tint = mix(pigment, vec3(1.), .24*grazing);
    vec3 c = tint*(.016+.86*access) * (.62+.82*soft);
    vec3 glint = mix(tint, champagne, .14)*(.036+access*.42+2.6*sheen);
    if (finish < .5) {
      // Milled bezel and the concentric brass fillets.
      c *= lathed;
      c += glint*edge;
      c += pigment*(.061*amber+.016*right)*pow(face,5.);
      // The rolled lip shades the recessed barrel on the key side.
      float recess = 1.-smoothstep(.986,1.016,r);
      c *= 1.-recess*(.73+.24*side);
      c += champagne*amber*bell((r-.990)/.010)*(.47+1.19*edge);
      float hair = texture2D(grain,vec2(r*1.91,p.x*.012)).a;
      c *= 1.0-.38*smoothstep(.74,.97,hair);
      if(r>1.03 && r<1.225) {
        float seat = min(r-1.03,1.225-r);
        c *= .56+.44*smoothstep(0.,.037,seat);
        float burr = texture2D(grain,p*.51).g;
        c += champagne*.21*smoothstep(.86,.98,burr)*(.23+key);
      }
      // Reflection of the emitter in the inner, beveled barrel.
      float rim = bell((r-.990)/.011);
      c += cyan*rim*(.014+.31*edge)*(.07*glassLight+flare)*(.05+side+.68*right);
    } else if (finish < 1.5) {
      // The gear is in shadow behind the front lip.
      c *= (.052+1.10*key+.19*side)*(.63+.37*smoothstep(1.241,1.282,r));
      c += glint*edge*.43*(.08+access);
    } else if (finish < 2.5) {
      // Blackened, hammered casting on either side of the mechanism.
      float pool = .052+.34*smoothstep(-.65,1.85,-p.x+.37*p.y);
      c = pigment*pool*(.16+soft)*(.67+wear*.33);
      c += edge*glint*(.035+.51*side+.22*key);
      c *= .34+.66*smoothstep(1.28,1.395,r);
      c *= .37+.63*smoothstep(.005,.04,abs(abs(p.x)-1.501));
      float flange = (1.-smoothstep(-.02,.0,world.z))*smoothstep(1.43,1.51,abs(p.x));
      c *= 1.-.63*flange;
      wear = 1.+(wear-1.)*1.75;
    } else {
      // Domed slotted screw. The slot is shaded in head coordinates.
      float radius = length(local.xy)/slot;
      vec2 q = rot(local.xy,-slotAngle)/slot;
      float a = abs(q.y);
      float aa = max(.002, fwidth(q.y)*.63);
      float k = .052+.64*key+.48*side+.32*right+.13*amber;
      float bevel = smoothstep(.62,.87,radius);
      float scuff = texture2D(grain,q*vec2(.007,.056)).b-.5;
      float polish = boxLight(ray,vec3(-.41,.64,.68),42.);
      c = pigment*k*(.088+.064*soft+.052*bevel+2.18*sheen);
      c += vec3(.77,.91,1.)*(.16+k)*(.18+1.45*edge)*polish;
      c += vec3(.68,.81,.79)*(.18+side)*boxLight(ray,vec3(-.55,.49,.61),21.);
      c += champagne*(.035+.74*right+.31*key+.13*side)*boxLight(ray,vec3(.48,-.15,.86),36.);
      c *= (.72+.58*scuff+.38*smoothstep(-.64,.68,q.x))*lathed;
      c *= .56+.44*smoothstep(.035,.115,a);
      c += k*mix(champagne,vec3(.85,.91,1.),step(0.,q.y))
         *(.13+.44*step(0.,q.y))*bell((a-.163)/(.032+.43*aa));
      c *= mix(.024,1.,smoothstep(.132-aa,.132+aa,a));
      c *= 1.-.76*smoothstep(.88,1.,radius);
      c += pigment*k*.12*bell((radius-.80)/.021);
      c *= 1.-.70*smoothstep(1.22,1.42,r)*smoothstep(.45,1.1,p.x);
      wear = 1.+2.8*(wear-1.);
    }
    c *= strength*max(.24,wear);
    gl_FragColor = vec4(max(c,vec3(0.)),1.);
  }
`;

// Each leaf starts tangent to the aperture circle. Its cutting arc has
// centre (clearance - arcRadius, 0) in the rotating frame of the leaf.
// Intersecting it with each radial sample gives a gap-free fan of leaves.
const LEAF_VERTEX = /* glsl */`
  uniform float clearance, sweep, arcRadius, leafSpan, overlapRadius;
  varying vec3 world;
  varying vec2 toolSpace;
  varying vec3 edges;
  varying float leaf;
  void main() {
    leaf = position.z;
    float alpha = sweep + leaf*leafSpan;
    float f = position.y;
    float r = mix(clearance, overlapRadius, position.x*position.x);
    float offset = arcRadius-clearance;
    float cs = (clearance*(arcRadius+offset)-r*r)/(2.*max(r,.000001)*offset);
    float angle = acos(clamp(cs,-1.,1.));
    float phi = angle + f*leafSpan;
    vec2 pt = vec2(cos(phi),sin(phi))*r;
    toolSpace = pt + vec2(offset,0.);
    float projected = leafSpan*r*max(.18,sin(angle)*offset/arcRadius);
    edges = vec3(f*projected,(1.-f)*projected,f);
    float z = .0045 * (1.-f) * smoothstep(0.,.022,r-clearance);
    world = vec3(r*cos(alpha+phi),r*sin(alpha+phi),z);
    gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
  }
`;

const LEAF_FRAGMENT = COMMON + /* glsl */`
  uniform float leafSpan;
  uniform vec2 keyDir, stripDir;
  varying vec2 toolSpace;
  varying vec3 edges;
  varying float leaf;
  void main() {
    vec2 p = world.xy;
    float r = length(p);
    float h = r-clearance;
    vec2 dir = p/max(.00001,r);
    float aa = max(.0002,fwidth(r)*.55);

    // Hand-lapped radial striations move with the leaf's own cutting arc.
    vec2 q = rot(toolSpace, -.365) + vec2(leaf*.173,leaf*.13);
    float fine = texture2D(grain,q*vec2(1.04,.027)).r-.5;
    float streak = texture2D(grain,q*vec2(.465,.014)).g-.5;
    float buff = texture2D(grain,q*vec2(.164,.028)).b-.5;
    float scratches = texture2D(grain,q*vec2(.92,.009)).a;
    float surface = (1.+.55*fine+.31*streak+.15*buff)
                  * patina(q) + .55*smoothstep(.78,.98,scratches);

    // Broad anisotropic reflection lobes split at the rolled edge of each leaf.
    vec2 lobe = rot(dir, (.50-edges.z)*leafSpan*.36);
    float left = spot(lobe,keyDir,7.6);
    float strip = spot(rot(lobe,(.68-r)*.56),stripDir,16.5);
    float sky = spot(dir,vec2(-.34,.9404),3.45);
    float kick = spot(dir,vec2(.77,-.638),4.6);
    float warm = spot(dir,stripDir,3.7);
    float fill = .039+.107*sky+.034*warm+.029*(1.-r);
    vec3 c = brass * fill;
    float keyPower = .68+.26*(1.-r)+.29*bell((travel-.33)/.17);
    float stripPower = .377+.064*bell((travel-.12)/.10)+.072*bell((travel-.51)/.12);
    stripPower *= 1.-.38*smoothstep(.55,.76,travel);
    c += champagne*left*keyPower + mix(champagne,brass,.29)*strip*stripPower;
    c += brass*(.063*spot(lobe,rot(keyDir,.69),6.)+.028*warm);
    c *= (.90+.19*edges.z+.043*sin(leaf*43.0)) * surface;
    c *= mix(vec3(1.),vec3(.88,.93,1.),smoothstep(.22,.85,r)*sky);

    // Projected shadow of the heavy upper lip and the warm bounce opposite.
    float shadow = .972-length(p-vec2(.055,-.059));
    float visibility = smoothstep(.009,.087,shadow);
    c *= .012+.988*visibility;
    c *= 1.-.67*smoothstep(.923,.99,r);
    float goldEdge = bell((r-.938)/.041)*kick;
    vec3 amber = brass*vec3(1.,.79,.16);
    c += amber*kick*(.052+.27*travel)*bell((r-.949)/.166)*surface;
    c += amber*goldEdge*(.43+.20*surface) + brass*kick*bell((r-.963)/.007);

    // Contact shadows also occlude the bounced rim light. Keep the polished
    // bevel on the opposite side, tapering both at the tangent point.
    float mask = smoothstep(.0002,.015,h)*smoothstep(.002,.055,r);
    float shade = .28*bell(edges.y/.023)+.72*bell(edges.y/(.009+.003*left+aa));
    float glint = bell(min(edges.x,edges.y+.003)/(.004+aa));
    float lightSide = smoothstep(.04,.78,dir.x+.19*dir.y+.52*travel);
    float contrast = .34+.66*smoothstep(-.77,-.21,-dir.y+.6*left);
    c *= 1.-shade*mask*(1.-.53*lightSide)*contrast;
    c *= 1.-mask*(1.-lightSide)*.99*bell(edges.x/(.007+.003*left+aa))*contrast;
    float bevel = glint*mask*lightSide*visibility*(1.-.87*smoothstep(.64,1.,dir.y));
    c += (champagne*.27+brass*.14)*bevel*(.09+1.44*warm);
    c *= .48+.52*smoothstep(0.,.009,h);
    float spill = firstLight*(.043+.073*(1.-smoothstep(.05,.4,clearance)));
    float edgeLight = .028+.16*flare*spot(dir,vec2(-1.,0.),6.);
    c += cyan*(spill*exp(-max(h,0.)*13.)*(1.-.76*travel)
              +edgeLight*firstLight*bell(h/.006));
    gl_FragColor = vec4(c,1.);
  }
`;

const GLASS = COMMON + /* glsl */`
  varying vec3 N, local;
  uniform float rings[5], hotRadius, intensity;
  float ring(float x) {
    return mix(bell(x),bell(sq(x)),.69);
  }
  // A set of coaxial internal reflections under a single convex cover.
  void main() {
    vec2 p = world.xy;
    float r = length(p);
    vec2 d = p/max(r,.00001);
    float side = pow(abs(d.x),8.);
    float diagonal = pow(abs(dot(d, vec2(.81,-.5864))),14.);
    float dust = texture2D(grain,p*.091).r-.5;
    float glass = texture2D(grain,p*.038).g-.5;
    float u = r+.003*dust+.006*glass;
    float caustic = bell((d.y-.025)/.108);
    float arc = spot(d,vec2(-.74,.6726),27.);
    float inner = bell((u-rings[0])/.023);
    float second = ring((u-rings[1])/.032);
    float third = ring((u-rings[2])/.041);
    float fourth = ring((u-rings[3])/.024);
    float fifth = ring((u-rings[4])/.025);
    float clearGlass = 1.-smoothstep(.59,.68,r);

    // Dark gaps between the reflected rings keep the core legible in bloom.
    vec3 c = vec3(.002,.003,.005) + blue*.009*bell((r-.76)/.14);
    c += blue*.099*clearGlass*(.67+.62*side) + coreGlow*.43*bell(r/.217);
    c += cyan*(inner*(.015+1.02*diagonal)+second*(.048+.40*diagonal)
              +third*(.012+.076*side+.32*arc+.023*diagonal)
              +fourth*(.009+.127*side+.043*arc)
              +fifth*(.103+.47*side+.095*arc));
    c += blue*(second*.08+third*.055+fourth*.056+fifth*.11);
    float focus = caustic*max(0.,d.x);
    c += cyan*(.035*side+.23*focus)*bell((u-rings[4])/.037);
    c += cyan*1.62*focus*bell((u-rings[4])/.014);
    c += cyan*fourth*caustic*(.08+.25*max(d.x,0.));
    c += cyan*third*.17*spot(d,vec2(.969,-.247),60.);
    c += coreGlow*(.99*bell(r/.108)+.063*bell(r/.19));
    c *= 1.+.21*glass+.17*dust;
    float core = hotRadius*(.68+.32*smoothstep(.045,.24,clearance));
    vec2 source = rot(p,.68);
    float hot = mix(r,pow(sq(sq(source.x))+sq(sq(source.y)),.25),.47);
    c += pearl*3.6*bell(sq((hot+.006*glass)/core));
    c *= intensity;

    // Virtual strip lights reflected by the front element. Use the reflected
    // camera ray so that the cards slide slightly during the axial dolly.
    vec3 reflection = reflect(normalize(world-cameraPosition),normalize(N));
    vec2 uv = rot(reflection.xy,-2.34-.043*travel);
    float rho = length(uv);
    // The advancing shutter clips the outside edge of the reflected cards.
    float limit = .39+.202*smoothstep(.47,1.,travel);
    float softbox = smoothstep(.341,.437,rho)*(1.-smoothstep(limit-.013,limit+.007,rho))
                  * bell(sq((uv.y+.012)/.150))*smoothstep(0.,.34,uv.x);
    float bounce = bell((rho-.493)/.123)*bell(sq((uv.y-.016)/.177))*smoothstep(0.,.34,-uv.x);
    c += vec3(.159,.197,.166)*softbox*glassLight;
    c += glassLight*bounce*mix(vec3(.128,.079,.048),vec3(.032,.092,.080),smoothstep(.44,.61,rho));
    c += vec3(.043,.062,.035)*glassLight*bounce*bell((rho-.587)/.019);
    c += cyan*.012*glassLight*bell((r-.72)/.055)*side;
    c += cyan*flare*bell((r-.930)/.005)*side*(.022+.21*max(0.,-d.x));
    c *= .75+.25*smoothstep(.0,.044,clearance-r+.012);
    gl_FragColor = vec4(c,1.);
  }
`;

// Lighting is accumulated in linear HDR. A low-resolution separable diffusion
// pass softens hot edges while preserving the machining on the shutter.
const QUAD_VERTEX = /* glsl */`
  varying vec2 tex;
  void main() { tex=uv; gl_Position=vec4(position.xy,0.,1.); }
`;
const DIFFUSE = /* glsl */`
  uniform sampler2D source;
  uniform vec2 stepUV;
  varying vec2 tex;
  void main() {
    vec3 c = texture2D(source,tex).rgb*.227027;
    c += (texture2D(source,tex+stepUV*1.384615).rgb+
          texture2D(source,tex-stepUV*1.384615).rgb)*.316216;
    c += (texture2D(source,tex+stepUV*3.230769).rgb+
          texture2D(source,tex-stepUV*3.230769).rgb)*.070270;
    gl_FragColor = vec4(c,1.);
  }
`;
const FINISH = /* glsl */`
  uniform sampler2D source, bloom, grain;
  uniform vec3 cyan, blue, coreGlow;
  uniform vec2 axisOffset;
  uniform float flare, firstLight, fieldHeight, aspect, clearance;
  varying vec2 tex;
  float bell(float x) { return exp(-x*x); }
  void main() {
    vec2 p = (tex-.5)*fieldHeight*vec2(aspect,1.)+axisOffset;
    float r = length(p);
    vec3 c = texture2D(source,tex).rgb;
    vec3 haze = texture2D(bloom,tex).rgb;
    c += .081*haze*smoothstep(.025,.60,max(haze.r,haze.g));
    float port = min(1.,clearance*11.);
    c += coreGlow*.098*bell(r/.19)*firstLight*port;
    float y = p.y-.006;
    float stripe = bell(y/.021)*.018+bell(y/.095)*.037+bell(y/.175)*.016;
    float ghost = bell((p.x+1.0)/.38);
    c += (blue+cyan*.21)*stripe*(.56*port*bell(r/.91)
            +flare*(.37*bell(p.x/1.62)+1.67*ghost));
    c += flare*cyan*ghost*1.08*bell((p.x+1.006)/.015)*bell(y/.081);
    float vignette = 1.-.49*smoothstep(1.02,2.30,r);
    c *= vignette;
    gl_FragColor = vec4(c,1.);
    #include <tonemapping_fragment>
    // Retain the saturated cyan fringe at the shoulder of the film curve.
    float tint = smoothstep(.008,.15,gl_FragColor.g-gl_FragColor.r);
    float gray = dot(gl_FragColor.rgb,vec3(.2126,.7152,.0722));
    gl_FragColor.rgb = max(vec3(0.),mix(vec3(gray),gl_FragColor.rgb,1.+.30*tint));
    gl_FragColor.r += .0022*tint;
    #include <colorspace_fragment>
    gl_FragColor.rgb += (texture2D(grain,gl_FragCoord.xy/512.).a-.5)*.009;
  }
`;

function makeSurface(T, fragment, extras = {}, vertex = SURFACE_VERTEX) {
  const u = {...uniforms};
  for (const [name, value] of Object.entries(extras)) u[name] = {value};
  return new T.ShaderMaterial({
    uniforms: u, vertexShader: vertex, fragmentShader: fragment,
    toneMapped: false
  });
}

function addMesh(T, geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new T.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  scene.add(mesh);
  return mesh;
}

function turn(T, profile, material, x = 0, y = 0, z = 0, segments = 384) {
  const points = profile.map(([r, depth]) => new T.Vector2(r, depth));
  const geometry = new T.LatheGeometry(points, segments);
  geometry.rotateX(Math.PI / 2);
  return addMesh(T, geometry, material, x, y, z);
}

function buildHardware(T) {
  const colors = CONFIG.palette;
  const metal = (pigment, strength, finish = 0, slot = 1, slotAngle = 0) =>
    makeSurface(T, HARDWARE, {pigment, strength, finish, slot, slotAngle});
  const black = metal(colors.gunmetal,.092);
  const gold = metal(colors.brass,.79);
  const highlight = metal(colors.champagne,1.08);
  const bezel = metal(colors.gunmetal,.79);
  const dimBrass = metal(colors.brass,.47);
  const darkCase = metal(colors.gunmetal,1.06,2);
  const iron = metal(colors.steel,.44,2);

  function extrude(shape, z, depth, width, material) {
    const geo = new T.ExtrudeGeometry(shape,{
      depth, bevelThickness: width, bevelSize: width, bevelSegments: 3,
      steps: 1, curveSegments: 20
    });
    return addMesh(T,geo,material,0,0,z);
  }
  function plate(w, depth, z, material) {
    const shape = new T.Shape();
    shape.moveTo(-w,-1.53);
    shape.lineTo(w,-1.53);
    shape.lineTo(w,1.53);
    shape.lineTo(-w,1.53);
    shape.closePath();
    const opening = new T.Path();
    opening.absarc(0,0,1.012,0,Math.PI*2,true);
    shape.holes.push(opening);
    return extrude(shape,z,depth,.018,material);
  }
  plate(2.5,.09,-.65,metal(colors.gunmetal,.085,2));
  for (const s of [-1,1]) {
    const frame = new T.Shape();
    frame.moveTo(s*1.29,-1.5);
    frame.lineTo(s*1.565,-1.5);
    frame.lineTo(s*1.565,-.68);
    frame.bezierCurveTo(s*1.57,-.444,s*1.79,-.55,s*1.79,-.355);
    frame.lineTo(s*1.79,.355);
    frame.bezierCurveTo(s*1.79,.55,s*1.57,.444,s*1.565,.68);
    frame.lineTo(s*1.565,1.5);
    frame.lineTo(s*1.29,1.5);
    frame.closePath();
    extrude(frame,-.4,.36,.021,darkCase);
    const fillet = new T.Shape();
    fillet.moveTo(s*1.48,-1.5);
    fillet.lineTo(s*1.565,-1.5);
    fillet.lineTo(s*1.565,-.63);
    fillet.bezierCurveTo(s*1.565,-.46,s*1.78,-.52,s*1.78,-.354);
    fillet.bezierCurveTo(s*1.78,-.157,s*1.72,-.225,s*1.72,0);
    fillet.bezierCurveTo(s*1.72,.225,s*1.78,.157,s*1.78,.354);
    fillet.bezierCurveTo(s*1.78,.52,s*1.565,.46,s*1.565,.63);
    fillet.lineTo(s*1.565,1.5);
    fillet.lineTo(s*1.48,1.5);
    fillet.lineTo(s*1.48,.51);
    fillet.bezierCurveTo(s*1.48,.14,s*1.68,.20,s*1.68,0);
    fillet.bezierCurveTo(s*1.68,-.20,s*1.48,-.14,s*1.48,-.51);
    fillet.lineTo(s*1.48,-1.5);
    fillet.closePath();
    extrude(fillet,-.042,.051,.012,iron);
  }
  plate(1.413,.264,-.346,darkCase);
  plate(1.364,.17,-.196,metal(colors.gunmetal,1.26,2));

  function screw(x,y,z,r,angle,shine) {
    const section = rows => rows.map(([a,b]) => [a*r,b*r]);
    turn(T,section([[1.18,-.26],[1.18,.002],[1.09,.06],[1.02,.056],
      [.947,-.05],[.01,-.05]]),black,x,y,z,72);
    turn(T,section([[1.14,.01],[1.122,.064],[1.07,.079],[1.04,.065],
      [1.016,.046]]),metal(colors.steel,.15*shine),x,y,z,72);
    const head = metal(colors.steel,shine,3,r,radians(angle));
    turn(T,section([[.98,-.08],[.98,.024],[.937,.119],[.832,.19],
      [.712,.216],[.52,.227],[.29,.232],[0,.234]]),head,x,y,z,80);
  }
  for (const s of [-1,1]) {
    screw(s*1.71,.366,.032,.102,s<0 ? 12 : -6,.96);
    screw(s*1.71,-.366,.032,.101,s<0 ? 41 : -64,.96);
    screw(s*1.095,.974,.029,.167,s<0 ? -66 : 52,1.04);
    screw(s*1.095,-.974,.029,.164,s<0 ? 81 : 22,1.04);
  }

  const gear = new T.Shape();
  const pitch = 2*Math.PI/CONFIG.chassis.teeth;
  // Crown, flank and root of a tooth, repeated in a single annular extrusion.
  for (let i=0;i<CONFIG.chassis.teeth;i++) {
    for (const [f,r] of [[0,1.255],[.17,1.257],[.233,1.268],[.28,1.307],
                         [.33,1.314],[.66,1.314],[.72,1.307],[.776,1.268],[.85,1.257]]) {
      const a = pitch*(i+f);
      const x = Math.cos(a)*r, y = Math.sin(a)*r;
      if (!i && !f) gear.moveTo(x,y);
      else gear.lineTo(x,y);
    }
  }
  gear.closePath();
  const bore = new T.Path();
  bore.absarc(0,0,1.127,0,2*Math.PI,true);
  gear.holes.push(bore);
  extrude(gear,.038,.061,.005,metal(colors.brass,1.47,1));

  turn(T,[[1.239,.076],[1.239,.109],[1.231,.132],[1.221,.136],
          [1.198,.137],[1.189,.124]],gold);
  turn(T,[[1.223,.11],[1.221,.136],[1.214,.149],[1.206,.154],
          [1.194,.155],[1.19,.153],[1.186,.155],[1.18,.155],
          [1.165,.156],[1.091,.156],[1.056,.156],[1.037,.154],
          [1.025,.149],[1.012,.132],[1.008,.065]],bezel);
  turn(T,[[1.219,.137],[1.216,.146],[1.214,.148],[1.211,.148]],dimBrass);
  turn(T,[[1.041,.151],[1.038,.157],[1.035,.158],[1.029,.151]],dimBrass);
  turn(T,[[1.026,.134],[1.022,.151],[1.014,.155],[1.006,.152],
          [.993,.142],[.987,.127],[.985,.095],[.982,.086]],gold);
  turn(T,[[.982,.086],[.978,.074],[.978,.066],[.979,.060],
          [.979,.037],[.973,.029],[.973,.018]],highlight);
  const {boltAngle,boltCircle} = CONFIG.chassis;
  for (const [a,slot] of [[boltAngle,84],[180-boltAngle,-56],
                         [180+boltAngle,17],[-boltAngle,-27]]) {
    screw(boltCircle*Math.cos(radians(a)),boltCircle*Math.sin(radians(a)),
          .159,.082,slot,1.08);
  }
}

function buildIris(T) {
  const {leaves, arcRadius, overlapRadius, radialSteps, arcSteps} = CONFIG.iris;
  // A fixed parameter mesh is deformed by the cam in the vertex shader.
  const positions = [], indices = [];
  for (let i=0;i<leaves;i++) {
    for (let j=0;j<=radialSteps;j++) {
      for (let k=0;k<=arcSteps;k++) {
        const a = positions.length/3, b = a+arcSteps+1;
        positions.push(j/radialSteps,k/arcSteps,i);
        if (j<radialSteps && k<arcSteps) indices.push(a,b,a+1,a+1,b,b+1);
      }
    }
  }
  const geom = new T.BufferGeometry();
  geom.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geom.setIndex(indices);
  const material = makeSurface(T,LEAF_FRAGMENT,{
    arcRadius, overlapRadius, leafSpan: Math.PI*2/leaves
  },LEAF_VERTEX);
  const mesh = addMesh(T,geom,material);
  mesh.frustumCulled = false;
}

function buildLens(T) {
  const profile = [];
  for (let i=48;i>=0;i--) {
    const r = 1.04*i/48;
    profile.push([r,-.082-.151*r*r-.013*r**4]);
  }
  const {ringRadii, hotRadius, intensity} = CONFIG.optic;
  turn(T,profile,makeSurface(T,GLASS,{rings:ringRadii,hotRadius,intensity}));
}

function makeComposite(T,w,h) {
  const target = (width,height,samples=0) => new T.WebGLRenderTarget(width,height,{
    type:T.HalfFloatType, samples, depthBuffer:samples>0,
    minFilter:T.LinearFilter, magFilter:T.LinearFilter
  });
  const frame = target(w,h,4);
  const bw = Math.ceil(w/4), bh = Math.ceil(h/4);
  const blurX = target(bw,bh), blurY = target(bw,bh);
  const screen = new T.Scene();
  const ortho = new T.OrthographicCamera(-1,1,1,-1,0,1);
  const pass = (fragmentShader, params, toneMapped=false) =>
    new T.ShaderMaterial({
      uniforms:params, vertexShader:QUAD_VERTEX, fragmentShader,
      toneMapped, depthTest:false, depthWrite:false
    });
  const horizontal = pass(DIFFUSE,{
    source:{value:frame.texture}, stepUV:{value:new T.Vector2(1.65/bw,0)}
  });
  const vertical = pass(DIFFUSE,{
    source:{value:blurX.texture}, stepUV:{value:new T.Vector2(0,1.65/bh)}
  });
  const finish = pass(FINISH,{
    ...uniforms, source:{value:frame.texture}, bloom:{value:blurY.texture},
    aspect:{value:w/h}
  },true);
  const quad = new T.Mesh(new T.PlaneGeometry(2,2),horizontal);
  quad.frustumCulled = false;
  screen.add(quad);
  function draw(material, destination) {
    quad.material = material;
    renderer.setRenderTarget(destination);
    renderer.render(screen,ortho);
  }
  return () => {
    renderer.setRenderTarget(frame);
    renderer.render(scene,camera);
    draw(horizontal,blurX);
    draw(vertical,blurY);
    draw(finish,null);
  };
}

export async function setup(ctx) {
  const THREE = ctx.THREE;
  const {width,height} = ctx;
  renderer = new THREE.WebGLRenderer({antialias:true, preserveDrawingBuffer:true});
  renderer.setPixelRatio(1);
  renderer.setSize(ctx.width, ctx.height, false);
  Object.assign(renderer.domElement.style,{width:'100%',height:'100%',display:'block'});
  ctx.stage.appendChild(renderer.domElement);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = CONFIG.exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x020205,1);

  scene = new THREE.Scene();
  const {initialFrameHeight,startZ} = CONFIG.camera;
  const fov = 2*Math.atan(initialFrameHeight/(2*startZ))*180/Math.PI;
  camera = new THREE.PerspectiveCamera(fov,width/height,.5,18);
  camera.position.z = startZ;
  uniforms = {
    grain:{value:makeGrain(THREE,ctx.seededRandom(CONFIG.seed))},
    fieldHeight:{value:initialFrameHeight},
    axisOffset:{value:new THREE.Vector2()},
    keyDir:{value:new THREE.Vector2()}, stripDir:{value:new THREE.Vector2()},
    clearance:{value:0}, travel:{value:0}, sweep:{value:0},
    firstLight:{value:0}, glassLight:{value:0}, flare:{value:0}
  };
  for (const [key,value] of Object.entries(CONFIG.palette)) {
    uniforms[key] = {value:new THREE.Vector3(...value)};
  }
  buildIris(THREE);
  buildHardware(THREE);
  buildLens(THREE);
  composite = makeComposite(THREE,width,height);
}

export function renderAt(t) {
  const {timing, iris, lighting, camera:track} = CONFIG;
  const irisTime = t - timing.irisDelay;
  const travel = opening(irisTime);
  // Advance the cam early while preserving the stationary start and stop.
  const phase = 3*travel/(1+2*travel);
  const lead = iris.camLead*Math.sin(Math.PI*phase);
  const key = radians(lighting.key + lighting.keySweep*travel
                      - lighting.keyLead*Math.sin(Math.PI*travel));
  const strip = radians(lighting.strip + lighting.stripSweep*travel);
  const progress = dollyProgress(t);
  const alongTrack = (a,b) => a+(b-a)*progress;
  const x = alongTrack(track.startXY[0],track.endXY[0]);
  const y = alongTrack(track.startXY[1],track.endXY[1]);
  const z = alongTrack(track.startZ,track.endZ);
  camera.position.set(x,y,z);
  uniforms.axisOffset.value.set(x,y);
  uniforms.fieldHeight.value = track.initialFrameHeight*z/track.startZ;
  uniforms.travel.value = travel;
  uniforms.clearance.value = iris.maxRadius*travel;
  uniforms.sweep.value = radians(iris.azimuth + iris.sweep*travel + lead);
  uniforms.keyDir.value.set(Math.cos(key), Math.sin(key));
  uniforms.stripDir.value.set(Math.cos(strip), Math.sin(strip));
  uniforms.firstLight.value = smoothRange(timing.firstLight,irisTime);
  uniforms.glassLight.value = smoothRange(timing.glassReflection,t);
  uniforms.flare.value = smoothRange(timing.grazingFlare,t);
  composite();
}
