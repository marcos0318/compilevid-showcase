// AFTER HOURS — dimensions are in a 480 x 270 composition, with +Y up.
const CONFIG = {
  title: 'AFTER HOURS',
  beats: {
    wipe: [0, 3.84],
    lightUp: [0, 3.24],
    polish: [3.22, 4.78],
    dolly: [0, 4.65],
  },
  camera: {
    focalLength: 535,
    start: [-48, 21, 589],
    end: [0, 0, 535],
  },
  mask: { start: -174, end: 293, slope: 0.36, width: 69, ease: 0.14 },
  assembly: {
    risingLead: 0.065, fallingLead: 0.14, duration: 1.04,
    lift: 43, recess: 68, pitch: 0.78, yaw: 0.42, twist: 0.12,
    // Left bearings and entrance directions, in reading order.
    x: [-185.5, -141.4, -114.2, -80.8, -50.0, -3.1, 35.5, 84.7, 122.1, 156.6],
    direction: [-1, 1, -1, 1, -1, 1, -1, 1, -1, 1],
  },
  metal: { cap: 43, depth: 18.5, bevel: 0.67, polishWidth: 32 },
  room: { floor: -96, wall: -239, lamp: [0, 186, 120], seed: 7441 },
  // Display values. The shaders grade directly into the output color space.
  palette: {
    silver: [236, 242, 248],
    steel: [156, 168, 180],
    graphite: [19, 21, 25],
    spot: [125, 134, 142],
    reflection: [133, 140, 147],
    blade: [196, 219, 237],
  },
};

const clamp = x => Math.min(1, Math.max(0, x));
const phase = (t, [a, b]) => clamp((t - a) / (b - a));
const smooth = u => u * u * (3 - 2 * u);
const mix = (a, b, u) => a + (b - a) * u;

function maskPosition(t) {
  const m = CONFIG.mask;
  const u = phase(t, CONFIG.beats.wipe);
  return mix(m.start, m.end, mix(u, smooth(u), m.ease));
}

function cameraPosition(t, v) {
  const { start, end } = CONFIG.camera;
  const u = phase(t, CONFIG.beats.dolly);
  const f = 1 - Math.pow(1 - u, 2.2);
  return v.set(mix(start[0], end[0], smooth(f)), mix(start[1], end[1], f),
               mix(start[2], end[2], f));
}

// Resolve the crossing time before animation. This keeps the stagger in sync
// with the moving matte even when its timing or the lens position is edited.
function crossingTime(x, camera) {
  let [lo, hi] = CONFIG.beats.wipe;
  const point = camera.position.clone();
  for (let i = 0; i < 22; i++) {
    const t = (lo + hi) / 2;
    cameraPosition(t, camera.position);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    point.set(x, 0, 0).project(camera);
    const edge = 135 * (point.x * camera.aspect - CONFIG.mask.slope * point.y);
    if (maskPosition(t) < edge) lo = t;
    else hi = t;
  }
  return (lo + hi) * 0.5;
}

// Original geometric capitals. The round strokes extend just past the
// baseline and cap line. Each counter is an actual hole through the billet.
function outline(THREE, letter) {
  const s = new THREE.Shape();
  const hole = new THREE.Path();
  function polygon(path, points) {
    path.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) path.lineTo(points[i], points[i + 1]);
    path.closePath();
  }
  switch (letter) {
    case 'A':
      polygon(s, [0,0, 18.3,43.3, 23.5,43.3, 41.6,0, 32.6,0,
                  29.25,8.25, 12.15,8.25, 8.85,0]);
      polygon(hole, [15.13,15.9, 26.26,15.9, 20.73,29.85]);
      s.holes.push(hole);
      return [s, 41.6];
    case 'F':
      polygon(s, [0,0, 0,43, 24.9,43, 24.9,35, 8.5,35, 8.5,25,
                  23,25, 23,17.1, 8.5,17.1, 8.5,0]);
      return [s, 24.9];
    case 'T':
      polygon(s, [0,35, 0,43, 30.55,43, 30.55,35, 19.55,35,
                  19.55,0, 11,0, 11,35]);
      return [s, 30.55];
    case 'E':
      polygon(s, [0,0, 0,43, 26.5,43, 26.5,35, 8.55,35, 8.55,25.6,
                  24.6,25.6, 24.6,17.85, 8.55,17.85, 8.55,8, 26.65,8, 26.65,0]);
      return [s, 26.65];
    case 'R':
      s.moveTo(0, 0);
      s.lineTo(0, 43);
      s.lineTo(15.28, 43);
      s.bezierCurveTo(24.38, 43, 29.2, 37.08, 29.2, 29.58);
      s.bezierCurveTo(29.2, 23.55, 25.68, 19.04, 20.49, 17.22);
      s.lineTo(32.64, 0);
      s.lineTo(22.38, 0);
      s.lineTo(11.21, 16.14);
      s.lineTo(8.5, 16.14);
      s.lineTo(8.5, 0);
      s.closePath();
      hole.moveTo(8.5, 23.68);
      hole.lineTo(14.64, 23.68);
      hole.bezierCurveTo(18.37, 23.68, 20.52, 26.06, 20.52, 29.51);
      hole.bezierCurveTo(20.52, 32.79, 18.24, 35.02, 14.58, 35.02);
      hole.lineTo(8.5, 35.02);
      hole.closePath();
      s.holes.push(hole);
      return [s, 32.64];
    case 'H':
      polygon(s, [0,0, 0,43, 8.6,43, 8.6,25.65, 25.75,25.65,
                  25.75,43, 34.35,43, 34.35,0, 25.75,0, 25.75,17.6,
                  8.6,17.6, 8.6,0]);
      return [s, 34.35];
    case 'O': {
      const ring = (path, x, y, dir) => {
        const cx = 22.65, cy = 21.5;
        for (let i = 0; i < 96; i++) {
          const a = dir * i * Math.PI / 48;
          const px = cx + x * Math.cos(a), py = cy + y * Math.sin(a);
          if (i === 0) path.moveTo(px, py);
          else path.lineTo(px, py);
        }
        path.closePath();
      };
      ring(s, 22.65, 22.23, -1);
      ring(hole, 13.97, 14.04, 1);
      s.holes.push(hole);
      return [s, 45.3];
    }
    case 'U':
      s.moveTo(0, 43);
      s.lineTo(8.6, 43);
      s.lineTo(8.6, 16.69);
      s.bezierCurveTo(8.6, 10.5, 11.52, 7.57, 16.43, 7.57);
      s.bezierCurveTo(21.33, 7.57, 24.31, 10.5, 24.31, 16.69);
      s.lineTo(24.31, 43);
      s.lineTo(32.91, 43);
      s.lineTo(32.91, 16.17);
      s.bezierCurveTo(32.91, 5.43, 26.71, -0.68, 16.43, -0.68);
      s.bezierCurveTo(6.2, -0.68, 0, 5.43, 0, 16.17);
      s.closePath();
      return [s, 32.91];
    case 'S':
      s.moveTo(28.23, 38.48);
      s.lineTo(22.87, 32.5);
      s.bezierCurveTo(20.62, 34.74, 17.95, 36.01, 14.63, 36.01);
      s.bezierCurveTo(11.5, 36.01, 9.35, 34.3, 9.35, 31.88);
      s.bezierCurveTo(9.35, 24.64, 29.05, 27.59, 29.05, 12.77);
      s.bezierCurveTo(29.05, 4.34, 22.53, -0.73, 14.26, -0.73);
      s.bezierCurveTo(7.79, -0.73, 2.55, 1.7, -0.92, 6.26);
      s.lineTo(4.53, 12.02);
      s.bezierCurveTo(7.18, 8.83, 10.78, 7.06, 14.48, 7.06);
      s.bezierCurveTo(18.09, 7.06, 20.38, 9.02, 20.38, 11.74);
      s.bezierCurveTo(20.38, 19.75, 0.83, 16.38, 0.83, 31.1);
      s.bezierCurveTo(0.83, 38.81, 6.88, 43.74, 14.87, 43.74);
      s.bezierCurveTo(20.36, 43.74, 25.2, 41.65, 28.23, 38.48);
      s.closePath();
      return [s, 29.05];
    default: throw new Error('Missing capital ' + letter);
  }
}

function noiseMap(T, random) {
  const size = 512;
  const bytes = new Uint8Array(size * size * 4);
  for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(random() * 256);
  const tex = new T.DataTexture(bytes, size, size, T.RGBAFormat);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

const grainGLSL = `
  uniform sampler2D grit;
  float bell(float x) { return exp(-x*x); }
  float grain(vec2 p) { return texture2D(grit, p / 512.0).r - 0.5; }
`;

const metalVertex = `
  varying vec3 world;
  varying vec3 surface;
  varying vec3 localP;
  varying vec3 localN;
  void main() {
    world = (modelMatrix * vec4(position, 1.0)).xyz;
    surface = mat3(modelMatrix) * normal;
    localP = position;
    localN = normal;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

const metalFragment = grainGLSL + `
  varying vec3 world;
  varying vec3 surface;
  varying vec3 localP;
  varying vec3 localN;
  uniform vec3 silver, steel;
  uniform float shineX, shineWidth, exposure, thickness, edge, slope;
  void main() {
    vec3 n = normalize(surface);
    vec3 v = normalize(cameraPosition - world);
    vec3 r = reflect(-v, n);
    float x = world.x;
    float y = world.y;
    float brush = grain(localP.xy * vec2(0.19, 2.8)) * 0.039
                + grain(localP.xy * vec2(1.45, 1.8)) * 0.036;
    float band = (x - shineX - slope * y + n.x * 65.0) / shineWidth;
    float sweep = 0.17 * bell(band) + 0.24 * bell(4.6 * band)
                - 0.29 * bell((band - 1.19) * 1.48);
    // The bright edge of the moving shutter reflects in the turning faces.
    float rim = bell((edge - x + slope * y - 24.0) / 16.0);

    // Large softbox in front, black flag below, and a narrow strip light
    // reflected along the lower edge of the brushed faces.
    float h = y + 53.0 * n.y + 0.018 * x;
    float face = 0.824 + 0.15 * smoothstep(-19.0, 13.0, h)
               - 0.041 * bell((h + 10.0) / 4.8)
               + 0.047 * bell((h + 18.0) / 5.0);
    face -= 0.073 * pow(abs(x / 188.0), 2.0)
          + 0.46 * smoothstep(66.0, 215.0, x - 0.62 * y);
    face += 0.035 * bell((x + 122.0) / 63.0) * bell(h / 13.0);
    face += 0.042 * bell((x + 28.0 + y * 0.85) / 63.0);
    face -= 0.117 * bell((h + 7.0) / 5.5) * smoothstep(140.0, 181.0, x);
    face *= 0.36 + 0.64 * smoothstep(0.38, 0.99, n.z);
    face += 0.16 * bell((abs(r.y) - 0.54) / 0.16);
    face = min(face, 0.99) + sweep + rim * (0.14 - 0.095 * smoothstep(0.85, 1.0, n.z));
    // Roll off the softbox reflection before adding the fine brushed grain.
    float highlight = max(face - 0.95, 0.0);
    face = min(face, 0.95) + highlight / (1.0 + 9.0 * highlight) + brush;

    // The side walls reflect the room and two long kicker lights.
    float depth = clamp(0.5 + localP.z / thickness, 0.0, 1.0);
    float key = max(0.0, dot(n, normalize(vec3(-0.68, 0.84, 0.13))));
    float side = 0.15 + 0.18 * key + 0.145 * depth
               + 0.28 * bell((r.x + 0.75) / 0.15)
               + 0.56 * bell((r.y - 0.24) / 0.12)
               + 0.65 * bell((r.y + 0.27) / 0.08)
               + 0.23 * bell((depth - 0.92) / 0.075)
               + 0.52 * max(sweep, 0.0) + 0.21 * rim
               + 0.042 * grain(vec2(localP.z * 4.0, y * 0.11));
    side *= 0.75 + 0.25 * smoothstep(-24.0, 14.0, y);
    float bevelLight = 0.30 + 0.69 * key + 0.20 * n.z
                     + 0.36 * bell((r.y - 0.74) / 0.17)
                     + 0.27 * bell((r.x + 0.68) / 0.16)
                     + 1.32 * sweep + 0.42 * rim;
    vec3 color = mix(steel * side, silver * bevelLight, smoothstep(0.01,0.41,abs(localN.z)));
    color = mix(color, silver * face, smoothstep(0.95,0.999,localN.z));
    gl_FragColor = vec4(color * exposure, 1.0);
  }
`;

// A point projection onto the floor preserves the perspective and the
// counters in the shadows. Test the matte at the source, before projection.
const shadowVertex = `
  uniform vec3 lamp;
  uniform float floorY;
  varying vec3 source;
  void main() {
    vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
    vec4 clip = projectionMatrix * viewMatrix * vec4(p, 1.0);
    source = clip.xyw;
    // Preserve the projector's homogeneous weight so the interpolated
    // source stays aligned with the blade across each triangle.
    float w = lamp.y - p.y;
    vec3 ground = lamp * w + (p - lamp) * (lamp.y - floorY);
    gl_Position = projectionMatrix * viewMatrix * vec4(ground, w);
  }
`;
const shadowFragment = `
  uniform float edge, slope;
  uniform vec2 frame;
  varying vec3 source;
  void main() {
    vec2 p = 0.5 * frame * source.xy / source.z;
    if (p.x - slope * p.y > edge) discard;
    gl_FragColor = vec4(1.0);
  }
`;

const roomVertex = `
  varying vec2 st;
  void main() {
    st = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const roomFragment = grainGLSL + `
  varying vec2 st;
  uniform sampler2D lettering, shadowMapRT;
  uniform vec2 frame;
  uniform mat3 basis;
  uniform vec3 eye, graphite, spot, reflection, blade;
  uniform float focal, floorY, wallZ, edge, slope, bladeWidth;
  uniform float shineX, ignition, pixel;

  vec3 plaster(vec2 q) {
    // Micro-pitting in the pool of overhead light.
    vec3 coarse = texture2D(grit, q * (0.34 / 512.0)).rgb - 0.5;
    vec3 fine = texture2D(grit, q * (1.27 / 512.0)).rgb - 0.5;
    float rough = grain(q * 0.081) * 0.19 + coarse.r * 0.23
                + fine.g * 0.38 + grain(q * 2.52) * 0.23;
    float pits = max(0.0, fine.r + 0.49 * coarse.b - 0.286);
    // A little spill follows the opening, then the overhead pool centers.
    float x = q.x + 28.0 * (1.0 - ignition);
    float y = q.y;
    float cone = bell(x / (78.0 - 0.23 * y)) * bell((y - 124.0) / 44.0);
    float haze = bell(x / 103.0) * bell((y - 79.0) / 80.0);
    float bounce = bell((x + 8.0) / 58.0) * bell((y + 28.0) / 11.5);
    float aura = bell(x / 137.0) * bell((y + 20.0) / 44.0);
    float spill = bell((q.x - edge + 32.0) / 46.0) * bell(y / 65.0)
                * (1.0 - smoothstep(190.0, 274.0, edge));
    float textureLight = 1.0 + rough + 3.4 * pits;
    vec3 base = graphite * (0.50 + 0.30 * bell(x / 148.0)) * (1.0 + 0.56 * rough);
    vec3 light = spot * (0.135 * spill + (0.377 * cone + 0.114 * haze) * (0.45 + 0.55 * ignition)
                      + (0.365 * bounce + 0.101 * aura) * (0.14 + 0.86 * ignition));
    return base + light * textureLight;
  }

  vec3 groundColor(vec3 pos, vec2 p) {
    float nearAmount = clamp((pos.z - wallZ) / 398.0, 0.0, 1.0);
    float w = 61.0 - nearAmount * 5.0;
    vec2 uv = pos.xz;
    float gritA = grain(uv * vec2(0.16, 0.35));
    float gritB = grain(uv * vec2(0.38, 0.85));
    float rough = gritA * 0.175 + gritB * 0.236 + grain(uv * vec2(0.046, 0.127)) * 0.121;
    float pool = bell((pos.x + 6.0 - 8.0 * gritA) / w);
    float soft = bell(pos.x / 155.0);
    float spec = (0.17 + 0.48 * nearAmount) * pool + soft * (0.11 + 0.048 * nearAmount);
    spec += 0.16 * bell((p.x - shineX) / 40.0) * smoothstep(0.12, 0.78, nearAmount)
          * (1.0 - smoothstep(186.0, 254.0, abs(shineX)));
    vec3 color = graphite * (0.83 + 0.54 * nearAmount)
               + reflection * spec * (0.37 + 0.63 * ignition);
    color *= 1.0 + rough;
    // Two penumbra widths keep the narrow letter shadows grounded.
    vec2 sampleAt = st + vec2(gritA, gritB) * vec2(1.55, 0.85) / frame;
    float lod = log2(max(1.0, 1.45 / pixel));
    vec2 blur = vec2(2.0 / frame.x, 0.0);
    float shade = 0.40 * textureLod(shadowMapRT, sampleAt, lod).r
                + 0.20 * textureLod(shadowMapRT, sampleAt - blur, lod).r
                + 0.20 * textureLod(shadowMapRT, sampleAt + blur, lod).r
                + 0.20 * textureLod(shadowMapRT, sampleAt, lod + 1.46).r;
    // Keep the projected shadow inside the opening, even near the far edge.
    shade *= 1.0 - smoothstep(0.0, 0.62 * bladeWidth, p.x - slope * p.y - edge);
    return color * (1.0 - 0.96 * shade);
  }

  vec3 studio(vec2 p) {
    vec3 ray = basis * vec3(p, -focal);
    vec3 atWall = eye + ray * ((wallZ - eye.z) / ray.z);
    vec2 q = atWall.xy * (focal / (focal - wallZ));
    vec3 color = plaster(q);
    if (atWall.y < floorY + 16.0) {
      vec3 ground = eye + ray * ((floorY - eye.y) / ray.y);
      color = mix(color, groundColor(ground, p), smoothstep(-132.0, 117.0, ground.z - wallZ));
    }
    float vignette = 1.0 - 0.85 * smoothstep(106.0, 274.0, length(p * vec2(1.0, 0.92)));
    vignette *= 1.0 - 0.54 * smoothstep(138.0, 247.0, abs(p.x));
    vignette = mix(vignette, 0.32 + 0.68 * vignette, smoothstep(24.0, 86.0, -p.y));
    return color * vignette;
  }

  // The shutter is in front of the type. Its bevel catches a thin silver
  // line while the broader unlit portion merges into the room on the right.
  vec3 shutter(vec3 under, vec2 p, float d) {
    float a = d / bladeWidth;
    float hot = bell((p.y - 0.135 * edge) / 66.0);
    float glint = bell((p.y + edge * 0.42) / 22.0);
    float lip = bell((d - 0.32) / max(0.46, pixel * 0.78));
    vec3 metal = graphite * (0.20 + 0.37 * smoothstep(0.0, 0.88, a));
    metal += blade * (0.12 * bell((d - 1.9) / 1.3)
                    + 0.055 * bell((a - 0.29) / 0.24)) * (0.25 + 0.75 * hot);
    metal += blade * glint * (0.15 * bell((d - 2.1) / 2.0) + 0.063 * bell(d / 10.0));
    metal += blade * (0.011 * grain(vec2(d * 3.6, p.y * 0.04)));
    vec3 col = mix(under, metal, smoothstep(-pixel, pixel, d) * (1.0 - smoothstep(0.68, 1.0, a)));
    col += blade * (lip * (0.14 + 0.56 * hot + 0.46 * glint)
                 + bell(d / 2.1) * (0.055 + 0.08 * glint)
                 + bell(d / 12.0) * 0.039 * hot);
    return col;
  }

  void main() {
    vec2 p = (st - 0.5) * frame;
    float d = p.x - p.y * slope - edge;
    vec3 col = studio(p);
    if (d < pixel) {
      vec4 ink = texture2D(lettering, st);
      float lod = log2(max(1.0, 4.0 / pixel));
      vec3 halation = textureLod(lettering, st, lod).rgb * 0.049
                    + textureLod(lettering, st, lod + 1.7).rgb * 0.052;
      // The blade shades the first sliver of each incoming letter.
      float reveal = 0.48 + 0.52 * smoothstep(0.0, 13.0, -d);
      float glint = bell((p.x - shineX - slope * p.y) / 16.0);
      halation *= (1.0 + 3.7 * glint) * (1.0 - 0.86 * ink.a);
      col = col * (1.0 - ink.a) + reveal * (ink.rgb + halation);
    }
    if (d > -32.0 && d < bladeWidth) col = shutter(col, p, d);
    float film = texture2D(grit, gl_FragCoord.xy / 512.0).a - 0.5;
    col += film * (0.006 + 0.018 * min(col.g, 0.4));
    gl_FragColor = vec4(col, 1.0);
  }
`;

let state;

export async function setup(ctx) {
  const { THREE: T, width, height, stage } = ctx;
  const { metal, room, mask, camera: lens, assembly } = CONFIG;
  const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  const canvas = renderer.domElement;
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.setAttribute('aria-label', CONFIG.title);
  stage.appendChild(canvas);
  renderer.setClearColor(0x000000, 0);

  const frame = new T.Vector2(270 * width / height, 270);
  const fov = 360 / Math.PI * Math.atan(frame.y / (2 * lens.focalLength));
  const camera = new T.PerspectiveCamera(fov, width / height, 1, 1600);
  const title = new T.Scene();
  const composite = new T.Scene();
  const screenCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2);

  const options = { generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter };
  const typeTarget = new T.WebGLRenderTarget(width, height, { ...options, samples: 4 });
  const shadeTarget = new T.WebGLRenderTarget(width, height, { ...options, depthBuffer: false });

  const uniforms = {
    grit: { value: noiseMap(T, ctx.seededRandom(room.seed)) },
    lettering: { value: typeTarget.texture },
    shadowMapRT: { value: shadeTarget.texture },
    frame: { value: frame },
    pixel: { value: frame.y / height },
    lamp: { value: new T.Vector3(...room.lamp) },
    wallZ: { value: room.wall },
    floorY: { value: room.floor },
    basis: { value: new T.Matrix3() },
    eye: { value: camera.position },
    focal: { value: lens.focalLength },
    slope: { value: mask.slope },
    bladeWidth: { value: mask.width },
    thickness: { value: metal.depth },
    shineWidth: { value: metal.polishWidth },
    edge: { value: 0 },
    shineX: { value: 0 },
    ignition: { value: 0 },
    exposure: { value: 1 },
  };
  for (const [name, rgb] of Object.entries(CONFIG.palette)) {
    uniforms[name] = { value: new T.Vector3(...rgb).multiplyScalar(1 / 255) };
  }
  const finish = new T.ShaderMaterial({
    uniforms, vertexShader: metalVertex, fragmentShader: metalFragment,
  });
  const shadow = new T.ShaderMaterial({
    uniforms, vertexShader: shadowVertex, fragmentShader: shadowFragment,
    side: T.DoubleSide, depthTest: false, depthWrite: false,
  });
  const grade = new T.ShaderMaterial({
    uniforms, vertexShader: roomVertex, fragmentShader: roomFragment,
    depthTest: false, depthWrite: false,
  });

  const glyphs = [...CONFIG.title.replaceAll(' ', '')].map((letter, i) => {
    const [shape, advance] = outline(T, letter);
    const b = metal.bevel;
    const geometry = new T.ExtrudeGeometry(shape, {
      depth: metal.depth - 2 * b, curveSegments: 22,
      bevelEnabled: true, bevelSize: b, bevelOffset: -b,
      bevelThickness: b, bevelSegments: 3,
    });
    geometry.translate(-advance * 0.5, -metal.cap * 0.5, b - metal.depth * 0.5);
    const mesh = new T.Mesh(geometry, finish);
    mesh.name = letter;
    title.add(mesh);
    const x = assembly.x[i] + advance * 0.5;
    return { mesh, x, dir: assembly.direction[i], crossing: crossingTime(x, camera) };
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), grade);
  quad.frustumCulled = false;
  composite.add(quad);

  state = { renderer, camera, screenCamera, uniforms, title, composite,
            typeTarget, shadeTarget, shadow, glyphs };
}

export function renderAt(t) {
  const { renderer, camera, screenCamera, uniforms, title, composite,
          typeTarget, shadeTarget, shadow, glyphs } = state;
  const { beats, assembly: a, metal, mask } = CONFIG;
  const eye = cameraPosition(t, camera.position);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  uniforms.basis.value.setFromMatrix4(camera.matrixWorld);
  uniforms.edge.value = maskPosition(t);
  const power = smooth(phase(t, beats.lightUp));
  uniforms.ignition.value = power;
  uniforms.exposure.value = 0.81 + 0.19 * Math.sin(power * Math.PI / 2);
  const shine = phase(t, beats.polish);
  uniforms.shineX.value = mix(-258, 258, mix(shine, smooth(shine), 0.24));

  for (const { mesh, x, dir, crossing } of glyphs) {
    // The upper edge opens first. Delay the rise so it is still visible
    // when the lower part of the blade clears each letter.
    const lead = dir < 0 ? a.risingLead : a.fallingLead;
    const u = clamp((t - crossing + lead) / a.duration);
    // The sinusoidal correction produces a small, velocity-continuous
    // overshoot. Every transform is a function of the requested time.
    const travel = 1 - smooth(u) - 0.216 * (0.4 + 1.65 * u) * Math.sin(Math.PI * u) ** 2;
    const y = dir * a.lift * travel;
    const back = a.recess * travel;
    const parallax = back * (x - eye.x) / eye.z;
    // Leave lateral clearance between adjacent strokes as they rotate.
    const drift = 0.44 * mask.slope * y + 10 * travel;
    mesh.position.set(x + parallax + drift, y, -metal.depth / 2 - back);
    mesh.rotation.set(dir * a.pitch * travel, -a.yaw * travel, dir * a.twist * travel, 'YXZ');
  }

  title.overrideMaterial = shadow;
  renderer.setRenderTarget(shadeTarget);
  renderer.render(title, camera);
  title.overrideMaterial = null;
  renderer.setRenderTarget(typeTarget);
  renderer.render(title, camera);
  renderer.setRenderTarget(null);
  renderer.render(composite, screenCamera);
}
