// AFTER HOURS  •  dimensions are in a 400 × 228 layout, independent of output resolution.
const CONFIG = {
  title: 'AFTER HOURS',
  seed: 76193,
  camera: { center: [200, 114], push: 0.0186, duration: 5, focalLength: 139 },
  mask: { startX: 67.55, exitTime: 3.18, acceleration: 0.091, rimWidth: 5.95, footY: 174.5, footTravel: 8.7 },
  type: {
    top: 95.85, depth: 5.35, bevel: 0.29, tilt: 0.51, spread: 1.18,
    // Origin and midpoint of the fold for each letter, in reading order.
    origins: [43.1, 80.35, 102.65, 131.35, 157.7, 197.6, 229.95, 271.5, 303.65, 331.3],
    folds: [1.18, 1.60, 1.81, 1.93, 2.46, 2.78, 3.12, 3.35, 3.48, 3.67],
    foldDuration: 0.91, stagger: 0.19
  },
  stage: { overhead: [199, 7], bounce: [196, 138], floorY: 160, shadowY: 185.7 },
  key: { startX: -62, speed: 98, feather: 81 },
  glint: { x: 130.1, peak: 2.83, halfWidth: 0.96, travel: 2.7 },
  palette: {
    studio: [0.918, 0.99, 1.052], silver: [0.955, 0.987, 1.023],
    rim: [0.92, 0.97, 1.04], sparkle: [0.78, 0.90, 1.0]
  }
};

let shot;

// Each face has a reflection level, a closed outline, and optionally a starting
// rotation (XYZ in radians) and phase. A final offset can delay a single fold.
// Matching edges weld together when the prisms turn to face the camera.
function lettering() {
  const arc = (x, y, rx, ry, a, b) => {
    const count = Math.ceil(Math.abs(b - a) / 5);
    return Array.from({ length: count + 1 }, (_, i) => {
      const angle = (a + (b - a) * i / count) * Math.PI / 180;
      return [x + rx * Math.cos(angle), y + ry * Math.sin(angle)];
    });
  };
  function curve(p, a, b, q) {
    return Array.from({ length: 13 }, (_, i) => {
      const t = i / 12, s = 1 - t;
      return [0, 1].map(k => s*s*s*p[k] + 3*s*s*t*a[k] + 3*s*t*t*b[k] + t*t*t*q[k]);
    });
  }
  const A = [
    [239, [[13.9,0],[21.1,0],[26,12.7],[17.5,10.6]], [-0.39,-0.33,0.14,0.52]],
    [26, [[13.9,0],[17.5,10.6],[12.8,23.4],[8,15.7]], [0.22,0.14,-0.04,4.3]],
    [24, [[8,15.7],[12.8,23.4],[2.2,31.1]], [0.04,-0.08,0.02,4.8]],
    [91, [[2.2,31.1],[12.8,23.4],[22.2,23.4],[10.4,30.1]], [-0.11,-0.04,-0.04,2.1]],
    [10, [[10.4,30.1],[22.2,23.4],[24.6,30.1]]],
    [58, [[2.2,31.1],[10.4,30.1],[7.9,36.6],[0,36.6]], [0.14,0.04,0.02,1.2]],
    [7, [[17.5,10.6],[26,12.7],[22.2,23.4]]],
    [39, [[22.2,23.4],[26,12.7],[35.2,36.6]], [0.17,-0.13,-0.08,0.8]],
    [11, [[22.2,23.4],[35.2,36.6],[27.1,36.6],[24.6,30.1]]]
  ];
  const F = [
    [258, [[4.5,0],[20.7,0],[7.3,6.9],[4.5,10.2]], [-0.14,0.18,0.15,4.9]],
    [14, [[20.7,0],[20.7,6.9],[7.3,6.9]], [-0.42,0.31,0.11,5.3], 0.22],
    [8, [[0,0],[4.5,0],[4.5,10.2],[7.3,6.9],[7.3,14.6],[0,13]]],
    [38, [[0,13],[7.3,14.6],[19.2,14.6],[19.2,21.4],[7.3,21.4]], [-0.33,0.14,0.16,4.6]],
    [4, [[0,13],[7.3,21.4],[0,36.6]]],
    [12, [[0,36.6],[7.3,21.4],[7.3,36.6]]]
  ];
  const T = [
    [14, [[0,0],[16,0],[9.6,7],[0,7]]],
    [8, [[16,0],[26.7,0],[17.1,7],[9.6,7]]],
    [26, [[26.7,0],[26.7,7],[17.1,7]]],
    [13, [[9.6,7],[17.1,7],[9.6,22]], [-0.46,0.38,0.34,2.7]],
    [55, [[17.1,7],[17.1,26],[9.6,22]], [0.48,-0.4,-0.35,5.5]],
    [6, [[9.6,22],[17.1,26],[9.6,36.6]]],
    [24, [[9.6,36.6],[17.1,26],[17.1,36.6]]]
  ];
  const E = [
    [19, [[0,0],[23.1,0],[7.4,6.8]], [-0.35,-0.31,0.24,1.1], 0.23],
    [9, [[23.1,0],[23.1,6.8],[7.4,6.8]], [0.19,-0.31,0.05,4.7], 0.18],
    [54, [[0,0],[7.4,6.8],[7.4,14.5],[0,13.9]], [0.2,0.17,-0.03,3.2]],
    [174, [[0,13.9],[7.4,14.5],[21.4,14.5],[21.4,21.1]], [-0.26,0.18,0.02,3.8]],
    [84, [[0,13.9],[21.4,21.1],[7.4,21.1],[0,28.3]], [-0.13,0.2,0.03,3.7], -0.09],
    [98, [[0,28.3],[7.4,21.1],[7.4,29.8]], [0.09,0.14,0.03,3.5], -0.20],
    [111, [[0,28.3],[7.4,29.8],[23.7,29.8],[0,36.6]]],
    [146, [[0,36.6],[23.7,29.8],[23.7,36.6]]]
  ];
  // Only the first R catches the strip across its upper curve.
  const R = (highlight, leg) => [
    [16, [[0,0],[8,0],[7.4,6.8],[0,15]]],
    [highlight, [[8,0], ...curve([13.7,0],[18,0],[21.3,1.2],[23.5,3.6]),[13.4,6.8],[7.4,6.8]], [-0.22,0.15,0.25,3.1]],
    [12, [...curve([23.5,3.6],[25.4,5.5],[26.3,8],[26.3,11.3]),
      ...curve([18.5,11.4],[18.5,8.4],[16.6,6.8],[13.4,6.8])]],
    [37, [...curve([26.3,11.3],[26.3,16.4],[23.7,20],[19,21.6]),
      ...curve([13.4,16.1],[16.6,16.1],[18.5,14.3],[18.5,11.4])]],
    [7, [[0,15],[7.4,6.8],[7.4,16.1]]],
    [24, [[0,15],[7.4,16.1],[13.4,16.1],[19,21.6],[10.8,22.7],[7.4,22.7]], [-0.18,0.28,0.06,5.2]],
    [9, [[0,15],[7.4,22.7],[0,36.6]]],
    [20, [[7.4,22.7],[7.4,36.6],[0,36.6]]],
    [6, [[10.8,22.7],[19,21.6],[28.7,36.6]]],
    [leg, [[10.8,22.7],[28.7,36.6],[19.6,36.6]], [0.19,-0.24,0.05,3.65]]
  ];
  const H = [
    [265, [[0,0],[7.5,0],[0,15]], [-0.22,0.18,0.06,1.25]],
    [5, [[0,15],[7.5,0],[7.5,14.4]]],
    [18, [[0,15],[7.5,14.4],[7.5,21.5],[0,36.6]]],
    [5, [[7.5,21.5],[7.5,36.6],[0,36.6]]],
    [302, [[7.5,14.4],[21,14.4],[7.5,21.5]], [-0.15,0.16,-0.08,1.75]],
    [14, [[7.5,21.5],[21,14.4],[21,21.5]], [-0.25,0.14,0.05,4.25]],
    [265, [[21,0],[28.5,0],[21,14.4]], [-0.2,0.16,-0.08,1.6]],
    [6, [[21,14.4],[28.5,0],[28.5,22]]],
    [29, [[21,14.4],[28.5,22],[21,36.6],[21,21.5]]],
    [6, [[21,36.6],[28.5,22],[28.5,36.6]]]
  ];
  const O = [];
  const outer = [-92,-51,-8,17,72,107,153,191,226,268];
  const inner = [-112,-32,-16,39,60,126,135,205,217,248];
  const reflections = [18,19,5,151,14,6,12,8,6];
  const turns = [
    [0.48,-0.44,0.63,4.7], [-0.27,0.42,0.23,2.6], [-0.35,0.48,0.16,0.2],
    [-0.55,-0.36,-0.38,1.1], [-0.5,0.26,-0.24,2.8], [0.26,0.46,0.2,3.2],
    [-0.46,-0.3,-0.23,3.1], [0.12,-0.05,0.04,2.5], [0.12,-0.05,0.04,2.5]
  ];
  for (let i = 0; i < outer.length-1; i++) {
    O.push([reflections[i], [
      ...arc(19.1,18.3,19.1,18.95,outer[i],outer[i+1]),
      ...arc(19.1,18.3,11.2,11.65,inner[i+1],inner[i])
    ], turns[i]]);
  }
  const leftBend = arc(14.3,21.8,14.3,15.45,165,180);
  const U = [
    [237, [[0,0],[7.5,0], ...leftBend], [0.06,0.47,-0.14,3.0]],
    [7, [[7.5,0],[7.5,21.8],leftBend[0]], [0.16,0.12,0.03,5.2]],
    [36, [...arc(14.3,21.8,14.3,15.45,165,139),[7.5,21.8]]],
    [8, [...arc(14.3,21.8,14.3,15.45,139,72), ...arc(14.3,21.8,6.8,8.15,110,180)]],
    [74, [...arc(14.3,21.8,14.3,15.45,72,36), ...arc(14.3,21.8,6.8,8.15,49,110)]],
    [9, [...arc(14.3,21.8,14.3,15.45,36,0),[28.6,15.6], ...arc(14.3,21.8,6.8,8.15,0,49)]],
    [21, [[21.1,21.8],[28.6,15.6],[28.6,0]], [0.32,0.15,0.11,5.35]],
    [249, [[21.1,21.8],[28.6,0],[21.1,0]], [0.02,0.51,-0.10,2.38]]
  ];
  const waist = curve([11.3,21.4],[16.1,22.9],[17.9,24.2],[17.9,26.4]);
  const S = [
    [248, [...curve([1.2,10.3],[1.2,3.7],[6.5,-0.65],[14,-0.65]),
      ...curve([13.5,6.35],[10.3,6.35],[8.9,7.9],[8.9,10])], [-0.32,-0.43,0.11,2.7]],
    [33, [...curve([14,-0.65],[18.3,-0.65],[22.4,1.1],[25.4,4.2]),
      ...curve([20.3,9.5],[18.5,7.6],[16.2,6.35],[13.5,6.35])]],
    [6, [...curve([1.2,10.3],[1.2,16.1],[5.2,19.5],[11.3,21.4]),
      ...curve([15,14.2],[10.4,12.8],[8.9,11.9],[8.9,10])]],
    [19, [...curve([15,14.2],[22,16.4],[25.6,19.1],[25.6,25.6]),...waist.slice(6).reverse()]],
    [5, [...waist.slice(0,7),[15,14.2]]],
    [21, [...curve([25.6,25.6],[25.6,32.7],[20.3,37.25],[12.6,37.25]),
      ...curve([12.5,30.15],[15.8,30.15],[17.9,28.9],[17.9,26.4])]],
    [13, [...curve([12.6,37.25],[7.5,37.25],[2.6,35.1],[-0.7,31.1]),
      ...curve([4.6,26],[6.9,28.6],[9.3,30.15],[12.5,30.15])]]
  ];
  return { A, F, T, E, R: R(273,104), H, O, U, S, shadedR: R(12,29) };
}

// Find the exterior of the complete glyph before cutting the bevel. This keeps
// a continuous polished lip on the letter, even where several facets meet.
function partsOfGlyph(THREE, faces, x0, y0) {
  const vertices = new Map();
  const edges = new Map();
  const parts = faces.map(([reflection, points, startTurn, delay = 0]) => {
    const loop = points.map(([x, y]) => {
      const key = Math.round(x * 1e5) + ',' + Math.round(y * 1e5);
      if (!vertices.has(key)) {
        vertices.set(key, { id: vertices.size, p: new THREE.Vector2(x + x0, y + y0), normals: [] });
      }
      return vertices.get(key);
    });
    if (THREE.ShapeUtils.isClockWise(loop.map(v => v.p))) loop.reverse();
    const rim = loop.map((v, j) => {
      const w = loop[(j + 1) % loop.length];
      const n = new THREE.Vector2(w.p.y - v.p.y, v.p.x - w.p.x).normalize();
      const key = Math.min(v.id,w.id) + '/' + Math.max(v.id,w.id);
      const edge = { v, w, n, exposed: true };
      if (edges.has(key)) edge.exposed = edges.get(key).exposed = false;
      else edges.set(key, edge);
      return edge;
    });
    return { loop, rim, reflection, startTurn, delay };
  });
  for (const { exposed, v, w, n } of edges.values()) {
    if (exposed) { v.normals.push(n); w.normals.push(n); }
  }
  for (const v of vertices.values()) {
    const offset = new THREE.Vector2();
    for (const n of v.normals) offset.add(n);
    if (v.normals.length) {
      offset.normalize();
      offset.multiplyScalar(CONFIG.type.bevel / Math.max(0.53, offset.dot(v.normals[0])));
    }
    v.front = [v.p.x, v.p.y, 0];
    v.lip = [v.p.x + offset.x, v.p.y + offset.y, -CONFIG.type.bevel];
    v.back = [v.lip[0], v.lip[1], -CONFIG.type.depth];
  }
  return parts;
}

function buildTitle(THREE, random) {
  const glyphs = lettering(), type = CONFIG.type;
  const data = { position: [], normal: [], facet: [], turn: [] };
  const parts = [];
  [...CONFIG.title.replace(/ /g, '')].forEach((char, i) => {
    const faces = char === 'R' && i > 4 ? glyphs.shadedR : glyphs[char];
    const group = partsOfGlyph(THREE, faces, type.origins[i], type.top);
    for (const part of group) {
      const { loop, rim, reflection } = part;
      const points = loop.map(v => v.p);
      const center = new THREE.Box2().setFromPoints(points).getCenter(new THREE.Vector2());
      const middle = type.folds[i] + part.delay + type.stagger * (random() - 0.5)
        + 0.005 * (center.y - type.top - 18);
      const phase = random() * 6.283185;
      const angle = type.tilt * (0.6 + 0.55 * random());
      const seededTurn = [angle * Math.cos(phase), angle * Math.sin(phase),
        (random()-0.5) * 0.24, random() * 6.283185];
      const turn = part.startTurn || seededTurn;
      const tri = (a,b,c,n) => {
        for (const point of [a,b,c]) {
          data.position.push(...point);
          data.normal.push(...n);
          data.facet.push(center.x,center.y,reflection,middle);
          data.turn.push(...turn);
        }
      };
      const quad = (a,b,c,d,n) => { tri(a,b,c,n); tri(a,c,d,n); };
      for (const [a,b,c] of THREE.ShapeUtils.triangulateShape(points, [])) {
        tri(loop[a].front,loop[b].front,loop[c].front,[0,0,1]);
        tri(loop[c].back,loop[b].back,loop[a].back,[0,0,-1]);
      }
      for (const {v,w,n,exposed} of rim) {
        const side = [n.x,n.y,0];
        const lip = exposed ? [0.707*n.x,0.707*n.y,0.707] : side;
        quad(v.front,w.front,w.lip,v.lip,lip);
        quad(v.lip,w.lip,w.back,v.back,side);
      }
      parts.push(points);
    }
  });
  const geometry = new THREE.BufferGeometry();
  for (const [name, values] of Object.entries(data)) {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(values,
      name === 'position' || name === 'normal' ? 3 : 4));
  }
  return { geometry, parts };
}

// Project the type onto a narrow band of floor, with the upper edges cast
// farther forward. A finite light source gives the projection its penumbra.
function shadowTexture(THREE, parts) {
  const surface = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1600;
    canvas.height = 128;
    return canvas;
  };
  const source = surface(), result = surface();
  const g = source.getContext('2d');
  // A wider horizontal stroke joins the projection of neighbouring prisms.
  const stretch = 1.8;
  g.scale(4/stretch,4);
  g.lineJoin = 'round';
  g.lineWidth = 1.95;
  g.strokeStyle = g.fillStyle = 'white';
  for (const points of parts) {
    g.beginPath();
    for (const p of points) {
      const h = (CONFIG.type.top + 36.6 - p.y) / 36.6;
      const x = 200 + (p.x - 200) * (1.11 + 0.56*h) + 5.6*h;
      const y = 13.55 + h*5.35 + Math.abs(x-200)*0.004;
      g.lineTo(x*stretch,y);
    }
    g.closePath();
    g.fill();
    g.stroke();
  }
  const ctx = result.getContext('2d');
  ctx.filter = 'blur(2.8px)';
  ctx.drawImage(source, 0, 0);
  const map = new THREE.CanvasTexture(result);
  map.flipY = false;
  return map;
}

function grainTexture(THREE, random) {
  const size = 512;
  const pixels = new Uint8Array(size * size * 4);
  for (let i=0; i<pixels.length; ++i) pixels[i] = Math.floor(random()*256);
  const tex = new THREE.DataTexture(pixels, size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// All shaders work in the same composition space and output display-referred RGB.
const common = /* glsl */`
  uniform float uTime, uZoom, uGate, uFoot, uRimWidth;
  uniform vec2 uCenter;
  uniform vec3 uSpark, uRimColor, uGlint;
  uniform sampler2D uGrain;
  float bell(float x) { return exp(-x*x); }
  float pool(vec2 d, vec2 r) { vec2 v = d/r; return exp(-dot(v,v)); }

  // A small specular star travelling along the upper bevel of T and E.
  vec3 sparkle(vec2 q) {
    vec2 d = q - uSpark.xy;
    float v = 1.05 * pool(d,vec2(2.25,2.0)) + 0.24 * pool(d,vec2(4.7));
    v += 0.09 * pool(d,vec2(0.65,4.0)) + 0.13 * pool(d,vec2(6.8,0.52));
    return uSpark.z * v * uGlint;
  }
  // The black panel sits in front of the type. Its edge catches a grazing
  // strip light, falling to an almost black mirrored edge below the foot.
  vec3 panel(vec2 q, vec3 color) {
    float dx = q.x-uGate;
    float w = max(0.001, fwidth(dx));
    float y = q.y-uFoot;
    float aboveFoot = 1.0-smoothstep(-0.4,0.4,y);
    float panelAlpha = smoothstep(-0.5*w,0.5*w,dx) * aboveFoot;
    float x = max(0.0,dx);
    float key = 0.90 + 0.08*bell((q.y-60.0)/56.0) - 0.71*smoothstep(114.0,185.0,q.y);
    key += 0.044*bell((uGate-237.0)/80.0);
    float roll = 0.88*exp(-x/uRimWidth) + 0.11*exp(-x/(uRimWidth*2.1))
               + 0.06*exp(-x*2.2);
    float shadow = 0.18*bell((dx+0.24)/0.58)*aboveFoot;
    return mix(color*(1.0-shadow), uRimColor*key*roll, panelAlpha);
  }
`;

const stageVertex = /* glsl */`
  varying vec2 vScreen;
  void main() {
    vScreen = vec2((position.x+1.0)*200.0,(1.0-position.y)*114.0);
    gl_Position = vec4(position.xy,0.99,1.0);
  }
`;
const stageFragment = common + /* glsl */`
  uniform sampler2D uShadow;
  uniform vec2 uOverhead, uBounce;
  uniform float uFloorY, uShadowY;
  uniform vec3 uStudio;
  varying vec2 vScreen;

  // A few flecks drift through the light. Their positions depend only on time.
  float dust(vec2 p) {
    vec2 grid = (p + vec2(-1.4, 5.2)*uTime)/10.0;
    vec4 seed = texture2D(uGrain,(floor(grid)+0.5)/512.0,-10.0);
    vec2 offset = 10.0*(fract(grid)-0.2-0.6*seed.xy);
    offset.x += 0.75*sin(1.7*uTime+6.28*seed.z);
    float radius = 0.41+0.46*seed.z;
    return smoothstep(0.68,0.97,seed.w)*pool(offset,vec2(radius,1.2*radius));
  }

  void main() {
    vec2 q = vScreen;
    vec2 p = (q-uCenter)/mix(1.0,uZoom,0.54)+uCenter;
    float x = p.x - uCenter.x;
    float y = p.y;
    float floorMix = smoothstep(uFloorY-1.0,uFloorY+12.0,y);

    // A fixed fine aggregate on the cyclorama becomes foreshortened on the floor.
    float depth = max(0.0,y-uFloorY);
    vec3 grit = texture2D(uGrain,p/313.0).rgb - 0.5;
    vec3 fleck = texture2D(uGrain,p/605.0).rgb - 0.5;
    vec3 mottle = texture2D(uGrain,p/2220.0).rgb - 0.5;
    float stone = grit.r*0.27 + fleck.r*0.25 + mottle.g*0.21;
    float overhead = pool(p-uOverhead,vec2(44.0,36.0));
    float bounce = pool(p-uBounce,vec2(48.0,10.9));
    float haze = pool(p-uOverhead-vec2(-7.0,36.0),vec2(85.0,54.0));
    float wall = (1.6 + 7.2*smoothstep(62.0,170.0,y)) * (1.0-0.75*bell(y/47.0));
    wall += 15.4 * bell(x/116.0) + 21.0*haze + 1.65*pool(p-uOverhead-vec2(0.0,66.0),vec2(61.0,36.0));
    wall += 43.0*overhead + 45.0*bounce + 10.0*pool(p-uBounce,vec2(102.0,16.0));
    wall *= 1.0 + stone*(0.65+0.46*overhead+0.31*bounce);
    float chips = smoothstep(0.30,0.68,grit.g+0.88*fleck.g+0.36*mottle.r);
    wall += (99.0*chips+6.0)*overhead*overhead*overhead + 22.0*chips*bounce;
    wall += 49.0*dust(p)*(overhead+0.34*haze+0.63*bounce);
    wall *= 1.0-0.42*smoothstep(125.0,218.0,abs(x));

    // Polished floor with an elongated return from the overhead softbox.
    vec2 st = vec2(x/(1.0+depth*0.019), 187.0*log(1.0+depth*0.033));
    vec3 ridges = texture2D(uGrain,st/830.0).rgb-0.5;
    vec3 patches = texture2D(uGrain,st/2270.0).rgb-0.5;
    float roughness = 0.54*ridges.g + 0.38*patches.r + 0.12*grit.b;
    float light = 1.0-exp(-depth*depth/936.0);
    float reflected = bell((x+5.6+10.0*roughness)/(63.0+8.0*patches.g));
    float floorLight = 8.0 + bell(x/133.0)*(18.0+21.0*light)
                     + 89.0*light*reflected;
    floorLight += 9.0*bell((depth-29.0)/6.5)*bell(x/94.0);
    floorLight += light*(13.0*bell((x+131.0)/21.0) + 9.0*bell((x-122.0)/29.0));
    floorLight *= 1.0 + roughness*0.32 + patches.b*0.075;
    floorLight *= 1.0-0.22*smoothstep(140.0,200.0,abs(x));

    // The contact shadow moves towards the viewer with the camera push.
    vec2 s = (q-uCenter)/uZoom+uCenter;
    s.y += 23.0*(1.0-uZoom); // ground plane has stronger parallax than the type
    float dy = s.y-uShadowY + 0.48*roughness;
    vec2 shadowUV = vec2(s.x/400.0,0.5+dy/32.0);
    // The far edge stays crisp. The near edge softens across both axes.
    float penumbra = smoothstep(-3.0,4.0,dy);
    vec2 blur = vec2((1.3+1.6*penumbra)/400.0,1.56*penumbra/32.0);
    float umbra = 0.36*texture2D(uShadow,shadowUV).a;
    umbra += 0.16*(texture2D(uShadow,shadowUV-blur).a + texture2D(uShadow,shadowUV+blur).a);
    blur.x = -blur.x;
    umbra += 0.16*(texture2D(uShadow,shadowUV-blur).a + texture2D(uShadow,shadowUV+blur).a);
    floorLight = max(0.0,floorLight*(1.0-0.81*umbra)-4.0*umbra);

    // The gate casts a fan of shade across the near floor. Its direction
    // changes as it passes the hidden light source behind the lettering.
    float drop = q.y-uFoot;
    float shadeSlope = clamp((uGate-190.0)/31.0,-1.65,1.87);
    float limit = uGate + max(0.0,drop)*shadeSlope;
    float softness = 2.6+max(0.0,drop)*0.84;
    float open = 1.0-smoothstep(-softness,softness,q.x-limit);
    float spill = smoothstep(83.0,210.0,uGate);
    float lowLight = mix(1.0,open,smoothstep(-0.5,0.0,drop));
    lowLight *= mix(1.0,spill,smoothstep(0.0,14.0,drop));
    lowLight *= 1.0-0.42*light*smoothstep(0.0,118.0,q.x)*(1.0-smoothstep(150.0,211.0,uGate));
    lowLight *= 1.0-0.35*light*smoothstep(218.0,324.0,q.x)*(1.0-smoothstep(380.0,580.0,uGate));
    float value = mix(wall,floorLight,floorMix)*lowLight;
    value += smoothstep(-0.4,1.0,drop)*bell((q.x-uGate)/(3.1+max(0.0,drop)*0.085))
           * (3.1+4.8*exp(-max(0.0,drop)*0.1));
    vec3 color = uStudio * value + vec3(0.45,0.2,2.55)*smoothstep(0.5,14.0,value);
    color += grit.b*smoothstep(0.0,7.0,value);
    gl_FragColor = vec4(panel(q, color/255.0 + sparkle(q)),1.0);
  }
`;

const metalVertex = /* glsl */`
  uniform float uTime, uZoom, uFocal, uFoldDuration, uSpread;
  uniform vec2 uCenter;
  attribute vec4 facet, turn;
  varying vec2 vScreen, vLayout;
  varying vec3 vNormal;
  varying vec4 vMetal;
  varying float vDepth;

  mat2 rotate2(float a) {
    float c = cos(a), s = sin(a);
    return mat2(c,s,-s,c);
  }
  vec3 spin(vec3 p, vec3 angles) {
    p.yz = rotate2(angles.x)*p.yz;
    p.xz = rotate2(angles.y)*p.xz;
    p.xy = rotate2(angles.z)*p.xy;
    return p;
  }
  void main() {
    float halfBeat = 0.5*uFoldDuration;
    float arrival = smoothstep(facet.w-halfBeat,facet.w+halfBeat,uTime);
    float folded = 1.0-smoothstep(0.0,0.98,arrival);
    float phase = turn.w + 1.85*(uTime-facet.w);
    vec3 angles = folded * (turn.xyz + vec3(0.11*sin(phase),0.10*cos(phase),0.075*sin(phase)));
    vec3 p = position;
    if (folded > 0.0) {
      vec3 local = position-vec3(facet.xy,0.0);
      local.z *= 1.0-0.61*folded;
      p = spin(local,angles) + vec3(facet.xy,0.0);
      p += uSpread*folded*vec3(cos(turn.w),sin(turn.w)+0.27*cos(phase),1.35*sin(phase));
    }
    float scale = uZoom/(1.0-uZoom*p.z/uFocal);
    vScreen = (p.xy-uCenter) * scale + uCenter;
    vLayout = position.xy;
    vNormal = spin(normal,angles);
    float catchLight = smoothstep(facet.w-1.1,facet.w-0.54,uTime);
    vMetal = vec4(facet.z*mix(0.26,1.04,catchLight),arrival,normal.z,phase);
    vDepth = -position.z;
    gl_Position = vec4(vScreen.x/200.0-1.0,1.0-vScreen.y/114.0,-p.z/32.0,1.0);
  }
`;

const metalFragment = common + /* glsl */`
  uniform vec3 uSilver;
  uniform vec2 uKey;
  uniform vec2 uRingCenter;
  uniform float uTop;
  varying vec2 vScreen, vLayout;
  varying vec3 vNormal;
  varying vec4 vMetal;
  varying float vDepth;

  void main() {
    float x = vLayout.x;
    float y = (vLayout.y-uTop)/36.6;
    float flatness = vMetal.y;
    float phase = vMetal.w;
    vec3 n = normalize(vNormal);
    vec3 noiseRGB = texture2D(uGrain,vLayout*vec2(0.0012,0.004)).rgb-0.5;

    // Two soft boxes are reflected across the milled front. The falloff
    // at the right end leaves the last two letters a deeper gunmetal.
    float band = (x-0.23*(vLayout.y-uTop) - 152.0);
    float face = 214.0 + 32.0*bell(band/101.0) + 13.0*bell((x-241.0)/53.0);
    face -= 53.0*smoothstep(252.0,373.0,x);
    face -= 39.0*y + 7.0*smoothstep(0.79,1.04,y);
    face += 6.5*bell((y-0.38-0.0006*band)/0.22) + 4.0*bell((x-137.0)/23.0);
    face += 4.0*cos(x*0.093 + 0.74*y + 0.52*uTime) + 14.0*noiseRGB.y;
    face += 7.0*bell((x-49.0-51.0*uTime)/38.0);
    face += 23.0*bell((x-21.0-25.0*uTime)/14.0)*bell((uTime-1.8)/0.61);
    face += 12.0*bell((x-53.0)/24.0)*y;
    face += (18.0-47.0*y)*smoothstep(318.0,360.0,x);

    // The broad key trails the fold, bringing up the rightmost letters
    // gradually while their edges still reflect the overhead strip.
    float lit = smoothstep(-uKey.y,uKey.y,uKey.x-x-8.0*(y-0.5));
    face *= mix(1.0,0.085+0.915*lit,smoothstep(150.0,184.0,x));
    face += 15.0*bell((x-uKey.x)/29.0);

    // During the fold a facet sees either the black studio or a narrow
    // rectangular light. Small changes in angle move its reflection.
    float strip = vMetal.x * (0.96 + 0.06*cos(phase) - 0.16*(y-0.30));
    strip += 9.0*max(0.0,n.x-n.y) + 5.0*noiseRGB.x;
    strip += 78.0*bell((n.y+0.31+0.068*y)/0.072)*smoothstep(0.10,0.4,abs(n.x));
    // Grazing reflection on the outside of the O as its curved pieces turn.
    vec2 ring = vLayout-uRingCenter;
    strip += 282.0*bell((length(ring)-18.5)/1.55)*pool(ring+vec2(14.0,12.5),vec2(9.0));
    float brightness = mix(strip,face,flatness);
    brightness += 46.0*bell((n.y+0.19)/0.08)*flatness*(1.0-flatness);
    if (vMetal.z < -0.5) {
      brightness = 5.0;
    } else if (vMetal.z < 0.2) {
      float grazing = abs(n.y);
      float side = 37.0+55.0*abs(n.x) - 29.0*y + 17.0*cos(vDepth*0.75);
      side *= 0.69+0.31*smoothstep(30.0,118.0,abs(x-200.0));
      side += 58.0*bell((n.y+0.40)/0.19);
      side *= 1.0-0.59*grazing;
      float edgeLight = 179.0*bell((n.y+0.64)/0.22)*smoothstep(296.0,325.0,x);
      side += edgeLight;
      float mirror = 5.0 + 13.0*abs(n.x) + 58.0*bell((n.z-0.2)/0.085);
      mirror += 70.0*bell((n.y+0.77)/0.12) + edgeLight;
      brightness = mix(mirror, side, flatness);
    } else if (vMetal.z < 0.9) {
      float bevel = 148.0 - 132.0*n.y - 28.0*n.x - 18.0*y;
      bevel *= mix(1.0,0.24+0.76*lit,smoothstep(147.0,171.0,x));
      float rim = 30.0 + 192.0*bell((n.y+0.55)/0.33) + 65.0*bell(n.z/0.42);
      brightness = mix(rim,bevel,flatness);
    }
    // As the panel uncovers the softbox its shadow recedes from the type.
    float shade = 1.0-smoothstep(0.0,38.0,uGate-vScreen.x);
    brightness *= 1.0 - 0.96*shade*(1.0-smoothstep(70.0,129.0,uGate));
    vec3 tint = mix(uSilver,vec3(1.0),0.35*smoothstep(216.0,264.0,brightness));
    vec3 color = tint*max(0.0,brightness)/255.0 + sparkle(vScreen);
    gl_FragColor = vec4(panel(vScreen,color),1.0);
  }
`;

export async function setup(ctx) {
  const { THREE, width, height, stage } = ctx;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  Object.assign(renderer.domElement.style, { width: '100%', height: '100%' });
  renderer.domElement.setAttribute('aria-label',CONFIG.title);
  stage.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1,1,1,-1,0.1,100);
  camera.position.z = 10;
  const random = ctx.seededRandom(CONFIG.seed);
  const title = buildTitle(THREE,random);
  const uniform = value => ({ value });
  const { type, stage: set, palette } = CONFIG;
  const uniforms = {
    uTime: uniform(0), uZoom: uniform(1), uGate: uniform(0), uFoot: uniform(0),
    uCenter: uniform(new THREE.Vector2(...CONFIG.camera.center)),
    uFocal: uniform(CONFIG.camera.focalLength),
    uSpark: uniform(new THREE.Vector3()),
    uKey: uniform(new THREE.Vector2(0,CONFIG.key.feather)),
    uRingCenter: uniform(new THREE.Vector2(type.origins[6]+19.1,type.top+18.3)),
    uGrain: uniform(grainTexture(THREE,random)),
    uShadow: uniform(shadowTexture(THREE,title.parts)),
    uOverhead: uniform(new THREE.Vector2(...set.overhead)),
    uBounce: uniform(new THREE.Vector2(...set.bounce)),
    uFloorY: uniform(set.floorY), uShadowY: uniform(set.shadowY),
    uFoldDuration: uniform(type.foldDuration), uSpread: uniform(type.spread),
    uTop: uniform(type.top), uRimWidth: uniform(CONFIG.mask.rimWidth),
    uRimColor: uniform(new THREE.Vector3(...palette.rim)),
    uSilver: uniform(new THREE.Vector3(...palette.silver)),
    uStudio: uniform(new THREE.Vector3(...palette.studio)),
    uGlint: uniform(new THREE.Vector3(...palette.sparkle))
  };
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2,2), new THREE.ShaderMaterial({
    uniforms, vertexShader: stageVertex, fragmentShader: stageFragment,
    depthWrite: false, depthTest: false
  }));
  const letters = new THREE.Mesh(title.geometry, new THREE.ShaderMaterial({
    uniforms, vertexShader: metalVertex, fragmentShader: metalFragment, side: THREE.DoubleSide
  }));
  letters.name = CONFIG.title;
  backdrop.frustumCulled = letters.frustumCulled = false;
  backdrop.renderOrder = 0;
  letters.renderOrder = 1;
  scene.add(backdrop, letters);
  shot = { renderer, scene, camera, uniforms, ease: ctx.ease };
}

export function renderAt(t) {
  const { renderer, scene, camera, uniforms: u, ease } = shot;
  const { camera: lens, mask, glint, type, key } = CONFIG;
  const zoom = 1 / (1 + lens.push * (lens.duration - t));
  const progress = t/mask.exitTime;
  const gate = mask.startX + (400-mask.startX)*progress*(1 + mask.acceleration*(progress-1));
  u.uTime.value = t;
  u.uZoom.value = zoom;
  u.uGate.value = gate;
  u.uFoot.value = mask.footY + mask.footTravel*zoom*t/lens.duration;
  u.uKey.value.x = key.startX + key.speed*t;
  const pulse = 1 - ease.smoothstep(0.08, glint.halfWidth, Math.abs(t-glint.peak));
  u.uSpark.value.set(
    lens.center[0] + (glint.x + glint.travel*(t-glint.peak) - lens.center[0])*zoom,
    lens.center[1] + (type.top - 0.45 - lens.center[1])*zoom,
    pulse
  );
  renderer.render(scene,camera);
}
