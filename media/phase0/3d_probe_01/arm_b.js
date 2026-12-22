// Coordinates on the optical bench are in millimetres, with +y down the frame.
// The camera and glass stay still. One sweep of the light drives all the images
// of its aperture, including the small inverted one inside the prism.
const CONFIG = {
  camera: { width: 400, center: [200, 113.7], height: 460, zoom: 1 },
  timing: {
    duration: 5,
    open: [0.35, 2.75],
    soften: [2.55, 4.95],
    fadeStart: 3.18,
    fadeLength: 1.08,
    glint: [3.3, 4.89],
  },
  prism: {
    ior: 1.517,
    tip: [98, 33.5, 85],
    left: [44.5, 142.5, 54],
    right: [142.5, 162.6, 54],
    shoulder: [154.5, 98.8, 49],
    heel: [27.5, 124, 21],
    back: [202.8, 98.6, 7],
    toe: [165, 226.9, 5],
    foot: [-31, 191, 5],
    bevel: 7.7,
  },
  lamp: {
    from: [25, 96], to: [176, 148],
    radius: [161, 109], spread: [76, 41],
    power: [0.292, 0.487],
    skew: [0.57, 0.8],
  },
  caustic: {
    // Cubic Bezier abscissas of the green focus and its depth on the paper.
    sweep: [232, 241.5, 260, 372],
    depth: [128, 160],
    halfWidth: [5.7, 47.5],
    slope: [1.31, 0.06],
    upperShear: 0.37,
    intensity: 3.85,
  },
  palette: {
    paper: [1.006, 0.98, 1.023],
    sky: [0.51, 0.76, 1.0],
    sun: [1.0, 0.82, 0.62],
    transmission: [0.962, 0.992, 1.0],
    spectrum: [1.07, 0.93, 1.24],
  },
  grain: { seed: 72169, tooth: 0.135, motes: 0.19 },
};

let renderer, scene, camera, uniforms;

const vertex = /* glsl */`
attribute float facet;
varying float vFacet;
varying vec3 vPos;
varying vec3 vNormal;
void main() {
  vFacet = facet;
  vPos = position * vec3(1.,-1.,1.);
  vNormal = normal * vec3(1.,-1.,1.);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
}
`;

const common = /* glsl */`
varying vec3 vPos;
varying vec3 vNormal;
varying float vFacet;
uniform sampler2D uGrain;
uniform vec2 uLamp, uRadius, uFocus;
uniform vec3 uPaper, uSky, uSun, uGlass, uSpectrum;
uniform float uPower, uSkew, uWidth, uSlope, uUpperShear, uFlux;
uniform float uSweep, uOpen, uSoft, uGlint;
uniform float uTooth, uMotes, uIor, uBevel, uPixel;
uniform vec2 A, B, C, D, F, G, H, E;

float sq(float x) { return x*x; }
float bell(float x, float w) { return exp(-sq(x/w)); }
float oval(vec2 q, vec2 r) { q /= r; return exp(-dot(q,q)); }
float ramp(float x, float w) { return smoothstep(-w,w,x); }
float side(vec2 p, vec2 a, vec2 b) {
  vec2 d = normalize(b-a);
  return dot(p-a,vec2(-d.y,d.x));
}
vec4 noise4(vec2 p) {
  return textureLod(uGrain,p/512.,0.) - 0.5;
}

// Paper fibres have a fine, directional relief and a coarser mottled base.
vec3 surface(vec2 p) {
  vec2 q = mat2(.88,.475,-.475,.88) * p;
  vec4 coarse = noise4(q*.22);
  q += coarse.yz*.81;
  vec4 fine = noise4(q*vec2(2.2,1.57));
  vec4 mid = noise4(q*vec2(.97,.39));
  // The back of the sheet lies just outside the plane of sharp focus.
  float focus = smoothstep(20.,156.,p.y);
  return vec3((fine.x + fine.z*.45)*focus + mid.x*(.34+.83*focus) + coarse.x*.66,
              mid.y + fine.y*.41, mid.w + fine.w*.41);
}

float spot(vec2 p) {
  vec2 q = p-uLamp;
  q.x += uSkew*q.y;
  return oval(q,uRadius);
}

// A small spread in the position of the virtual image gives each specular
// line a cool and a warm fringe on opposite sides.
vec3 slit(float d, float width, float spread) {
  vec3 s = (vec3(d) + vec3(spread,0.,-spread))/width;
  return exp(-s*s);
}

vec3 spectralBand(float x, float blur) {
  vec3 w = vec3(.585,.545,.65) + blur;
  vec3 d = (vec3(x) - vec3(.75,-.085,-1.0))/w;
  vec3 energy = exp(-d*d);
  energy.r += .026*bell(x+1.78,.51+blur);
  energy.g += .016*bell(x-1.06,.52+blur);
  return uSpectrum*energy;
}

vec3 glint(vec2 p) {
  vec2 q = p - (F + vec2(-21.,28.) + vec2(-7.,6.)*(1.-uGlint));
  vec2 v = mat2(.77,.638,-.638,.77) * q;
  float core = oval(v,vec2(5.,3.5)) * 8. + oval(v,vec2(11.,7.))*.56;
  float star = oval(v,vec2(21.,1.16)) * 1.35 + oval(v,vec2(.93,13.))*.74;
  float flare = oval(vec2(v.x+.36*v.y,v.y),vec2(1.2,12.));
  vec3 light = vec3(.76,.9,1.) * (core+star+flare+.09*bell(length(q),20.));
  light += uSky*1.3*oval(q-vec2(9.,5.),vec2(2.1,3.7));
  return light*sq(uGlint);
}

void finish(vec3 radiance) {
  gl_FragColor = vec4(max(radiance,vec3(0.)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const paperShader = common + /* glsl */`
// The two limbs of a fold caustic meet at a rounded cusp. Moving the
// aperture off axis increases both its spectral footprint and its penumbra.
vec3 caustic(vec2 p, vec2 fibre, out float spectralWeight) {
  vec2 q = p-uFocus;
  float y = q.y;
  float a = abs(y);
  float bottom = ramp(y,6.);
  float bend = 2.3 + 5.*uSweep + 43.*uSweep*uSweep*uSweep;
  float arc = sqrt(y*y + bend*bend)-bend;
  float curvature = mix(.0045-.00085*bottom*uOpen,.0018,uSoft);
  float slope = uSlope + curvature*mix(a,72.,smoothstep(57.,87.,a));
  float axis = arc*slope + y*(.042+.4*uSoft);
  axis += bottom*(1.-uSoft)*7.*(1.-exp(-a/32.));
  // The far limb foreshortens as the light sweeps across the exit face.
  axis -= uUpperShear*(1.-bottom)*a*a/(a+5.);
  float waist = bell(y,8.+.48*uWidth);
  float w = uWidth * mix(.84+.16*uOpen,1.,waist);
  w *= 1. - .14*uOpen*(1.-uSoft)*smoothstep(12.,70.,a);
  float dx = q.x - axis;
  float x = (dx + dot(fibre,vec2(.48,.26))*(.86+.083*w))/w;
  // The crest stays compact. The diffuse skirts grow independently on the
  // two sides so the transmitted ray can dissipate before the frame edge.
  float reach = mix(18.+18.*uOpen,16.+4.*uOpen,bottom);
  reach += mix(20.,7.,bottom)*uSoft-6.*bell(uSweep-.71,.16);
  float core = bell(y,reach);
  float spread = mix(49.,80.,uOpen)-8.*bell(uSweep-.34,.1);
  float tail = mix(.014,.032,bottom) + mix(.05,.074,bottom)*sq(uOpen);
  tail *= 1.-.64*smoothstep(.54,.75,uSweep);
  tail += .025*bell(uSweep-.19,.12)*bottom;
  // The lower ray grazes the sheet and holds its colour farther from focus.
  tail += .094*bottom*bell(uSweep-.36,.15)*bell(y-43.,23.);
  float ribbon = core + tail*bell(y,spread);
  float causticLines = .56*bell(y-3.,1.2+.024*w)+.27*bell(y+2.,.91+.033*w);
  ribbon *= 1.+causticLines*(1.-.83*uSoft);
  float skirts = 1.-bell(y,9.+30.*uOpen);
  float narrow = (1.-uOpen)*skirts;
  float diffusion = .005+.047*uSoft+.14*(1.+bottom*uOpen)*skirts;
  vec3 spectral = spectralBand(x,diffusion);
  spectral.g = mix(spectral.g,uSpectrum.g*bell(x-.04,.75+.14*skirts),.85*sq(uSoft));
  spectral.b *= (1.-.992*narrow)*(1.-.45*skirts);
  spectral.b *= 1.-.78*(1.-bottom)*smoothstep(13.,48.,a)*uOpen*(1.-uSoft);
  spectral.g *= 1.-.38*narrow-.16*uOpen*(1.-uSoft);
  // Red is less tightly focused than blue at the outer edge of the fold.
  spectral.r += .14*bell(x-1.28,.59)*uOpen*(1.-uSoft);
  spectral += vec3(.02,.043,.011)*bell(x-.55,1.02)*skirts*uOpen;
  vec3 light = spectral*uFlux*ribbon;
  // Soft scatter around the fold, and a white-hot overlap near first focus.
  light += uFlux * (vec3(.018,.004,.004) * bell(x-.3,2.3)
                  + vec3(.002,.005,.018) * bell(x+1.,1.64))*bell(y,reach*1.8);
  light += uFlux*.018*bell(y,spread)*spectralBand(x,.54)*uOpen;
  light += vec3(.023,.041,.109)*oval(q-vec2(-59.,23.),vec2(70.,41.))*sq(uSoft);
  light += vec3(.07,2.15,2.64)*causticLines*bell(x+.63,.48)*uOpen*(1.-uSoft);
  light += uSky*.35*oval(q,vec2(6.4,3.1))*(1.-uOpen);
  vec2 echo = q+vec2(14.,-1.6);
  echo.y += .19*echo.x;
  light += vec3(.15,.29,1.32)*oval(echo,vec2(9.,4.2))*(1.-uOpen);
  light += uSun*.088*oval(q-vec2(12.,1.),vec2(11.,6.))*(1.-uOpen);
  spectralWeight = smoothstep(.015,.38,max(light.r,max(light.g,light.b)));
  return light;
}

vec3 secondary(vec2 p) {
  vec2 r = p-vec2(231.+14.*uSweep,126.5);
  float fade = 1.-.92*smoothstep(.06,.66,uSweep);
  float d = r.y+.28*r.x-.00098*r.x*r.x;
  vec3 light = slit(d,1.1+.022*abs(r.x),.75) * uSun*uSun
               * (.066*bell(r.x,63.)+.009*bell(r.x-103.,61.));
  light += uSky*.19*oval(vec2(r.x+11.,d),vec2(12.,3.));
  float h = r.x+.81*r.y-.0025*r.y*r.y+12.*uSweep;
  light += slit(h,1.26,.94) * .6*bell(r.y-28.,11.)*ramp(r.y,6.);
  light += uSun*.108*oval(vec2(h,r.y-23.),vec2(5.,20.));
  float fork = r.x+.26*r.y-.006*r.y*r.y;
  light += slit(fork,1.85,.57)*.18*bell(r.y,23.);
  light += uSky*.12*oval(vec2(fork,r.y),vec2(6.,28.));
  light += uSun*.22*slit(r.x+.71*r.y,1.71,-.81)*bell(r.y+12.,10.);
  light += vec3(.19,.127,.061)*oval(r-vec2(4.,16.),vec2(6.8,5.));
  light += slit(r.y-19.-.5*r.x,1.3,-.99)*.16*bell(r.x-3.,3.2);
  light += .21*slit(r.y-.44*r.x-34.,1.36,-1.15)*bell(r.x-3.,4.6)*bell(uSweep-.26,.14);
  // Grazing light just outside the glass persists as the slit moves away.
  vec3 rim = slit(p.x-210.-.11*(p.y-149.),2.2,.92)*.16*bell(p.y-166.,43.);
  vec3 haze = uSun*.037*oval(r-vec2(3.,27.),vec2(21.,23.));
  return light*fade + rim*uSoft + (haze+slit(h,1.3,1.23)*.17*bell(r.y-29.,10.))*bell(uSweep-.42,.21);
}

vec3 footImage(vec2 p, float gap) {
  // The lower bevel projects two narrow, skewed images onto the support.
  float s = p.x;
  float d = p.y-220.+.31*(s-74.+46.*uSweep);
  float x = s-34.+30.*uSweep-1.09*(p.y-212.);
  float wedge = (1.-ramp(d,2.3))*smoothstep(1.,5.,gap);
  vec3 c = vec3(.041+.21*uSweep)*wedge*(.65+.35*bell(gap,16.));
  c += slit(d,1.03,.29)*(.12+.23*uOpen)*bell(gap-8.,10.);
  c += slit(x,1.3+uOpen,-1.43)*(.18+.91*uOpen)*wedge*bell(gap-9.,7.+6.*uOpen);
  c += slit(s-41.+26.*uSweep-.17*(p.y-211.),1.42,.75)*(.12+.76*uOpen)*wedge*bell(gap-9.,7.+6.*uOpen);
  c += .45*slit(gap-1.,.57,.25)*bell(s-95.+22.*uSweep,16.);
  return c;
}

void main() {
  vec2 p = vPos.xy;
  vec3 fibres = surface(p);
  float relief = 1.+.63*smoothstep(114.,218.,p.y);
  float tooth = 1.+uTooth*(fibres.x*1.13+fibres.y*.52)*relief;
  float key = uPower*spot(p);
  vec3 base = uPaper*(.007 + .008*uOpen + key);
  base += uSky*.038*bell(p.x-8.,75.)*(1.-uSweep);
  base *= 1.-(.24+.15*uSoft)*oval(p,vec2(120.,53.));
  // Soft fill above the glass, with falloff at the far edge of the beam.
  float fill = .022*bell(uSweep,.18)+.031*bell(uSweep-.62,.22);
  base += uPaper*fill*oval(p-vec2(177.,12.),vec2(99.,49.));
  base *= 1.-.31*smoothstep(305.,409.,p.x)*uSoft*(1.-smoothstep(86.,171.,p.y));
  base *= 1.-.17*smoothstep(155.,245.,p.y)*smoothstep(215.,290.,p.x);
  base += uSun*(.002+.042*uSoft)*smoothstep(288.,400.,p.x)*smoothstep(135.,215.,p.y);
  base += uPaper*.015*bell(uSweep-.54,.19)*oval(p-vec2(272.,194.),vec2(53.,59.));
  base += uSky*.019*bell(uSweep-.64,.18)*oval(p-vec2(29.,72.),vec2(72.,42.));
  float gap = side(p,D,C);
  float edge = side(p,C,B);
  if (gap > -1. && p.x < C.x+10.) {
    base *= mix(1.,.061, (1.-ramp(p.x-C.x,8.))*ramp(gap,1.));
    base += footImage(p,gap);
  }
  float contact = bell(edge-1.,4.7)*smoothstep(B.y-4.,B.y+7.,p.y);
  base *= 1.-.53*contact;
  base *= 1.-.1*oval(p-vec2(198.,201.),vec2(35.,42.));
  base += uSun*.045*bell(edge-5.7,4.6)*bell(p.y-163.,47.)*(1.-uSweep);
  base += glint(p);
  vec3 light = vec3(0.);
  float weight = 0.;
  if (p.x>180.) {
    vec2 grain = fibres.yz;
    light = caustic(p,grain,weight)*smoothstep(180.,198.,p.x);
    base += secondary(p+.73*grain)*smoothstep(184.,212.,p.x);
  }
  vec3 hdr = max(vec3(0.),(base+light)*tooth);
  // Roll off highly saturated wavelengths independently to preserve their
  // chroma through the shoulder of the film curve.
  vec3 mapped = toneMapping(hdr);
  vec3 rgb = saturate(RRTAndODTFit(hdr * (toneMappingExposure/.6)));
  // Suppress the opposing channel in the bright cyan and amber regions.
  // Weight by local light so the dim ends blend back into paper grain.
  vec3 peak = vec3(max(rgb.r,max(rgb.g,rgb.b)));
  float cyan = sqrt(light.g*light.b);
  float amber = sqrt(light.g*light.r);
  rgb -= vec3((.421+.1*uSoft)*cyan/(cyan+.93),.005*weight,.36*amber/(amber+.98));
  rgb += (rgb-peak)*vec3(.025,.076,.042)*(1.-.4*uSoft)*weight;
  rgb.rb += .072*weight*rgb.rb*rgb.rb;
  gl_FragColor = vec4(mix(mapped,saturate(rgb),weight),1.);
  #include <colorspace_fragment>
}
`;

const glassShader = common + /* glsl */`
// Direction to the virtual image of the paper below this polished plane.
vec3 transmitted(vec3 point, vec3 n, out float fresnel) {
  float f0 = sq((uIor-1.)/(uIor+1.));
  fresnel = f0 + (1.-f0)*pow(1.-clamp(n.z,0.,1.),5.);
  vec3 ray = refract(vec3(0.,0.,-1.),n,1./uIor);
  vec3 hit = point-ray*(point.z/ray.z);
  return hit;
}

vec3 inclusions(vec2 p) {
  vec2 cell = floor(p/3.1);
  vec4 rnd = noise4(cell+vec2(.5))+.5;
  vec2 delta = p-3.1*(cell+.08+.84*rnd.xy);
  float size = .072+.155*rnd.z*rnd.z;
  float spark = bell(length(delta),max(uPixel*.56,size));
  return mix(uSky,uSun,rnd.z)*spark*step(1.-uMotes,rnd.w)*(.02+.13*rnd.z);
}

// The large clear triangular face and the internally reflected view of it
// share the same crossed pair of images of the entrance slit.
vec3 tableFace(vec2 p, vec2 hit) {
  float x = p.x-F.x;
  float down = p.y-F.y+.381*x+1.+11.6*uSweep+2.5*uOpen;
  down -= .00084*sq(x-26.)*(1.-uOpen);
  float u = p.x-63.;
  float up = p.y-103.1-.4*u-.0037*u*u+5.1*uSweep;
  float line = .84+.68*uOpen+1.92*uSoft;
  float lower = ramp(down,2.);
  float day = 1.-sq(1.-uSweep);
  float energy = .156 + .111*day + .11*uOpen;
  energy -= .018*bell(uSweep-.42,.18);
  energy -= (.052-.082*uOpen+.03*bell(uSweep-.41,.16))*lower;
  energy -= (.08+.07*bell(p.x-81.,37.))*uSoft*(1.-smoothstep(50.,142.,p.y));
  energy += .035*(spot(hit)-.75)+.00046*(p.x-92.);
  energy += .068*bell(p.y-106.,16.)*(1.-lower)*(1.-.78*uOpen);
  energy += .046*bell(p.x-119.,24.)*bell(p.y-139.,28.)*lower;
  vec3 c = vec3(1.025,.985,1.005)*energy;
  float first = (1.04+.76*uOpen)*(1.-.94*uSoft)*bell(x-54.,58.);
  c += first*(slit(down,line,-.87)+.16*slit(down,3.2*line,-.79))*mix(vec3(1.),uSun,uSoft);
  c += vec3(.34,.14,.035)*bell(down-1.4,.56+line)*bell(x-45.,54.);
  float second = (.36+.28*uOpen)*(1.-.86*uSoft);
  c += second*(slit(up,1.23+.76*uOpen,.57)+.22*slit(up,5.4,.82))*
       (.62+.48*bell(p.x-122.,22.))*(1.-.62*uOpen*bell(p.x-64.,30.));
  c += uSky*.026*bell(up+4.,6.);
  // A razor-thin reversed image along the back of the table.
  float kick = side(p,G-vec2(12.+15.*uSweep,2.4),G-vec2(0.,11.+6.*uSweep));
  float fold = ramp(kick,.39)*smoothstep(109.,124.,p.x);
  c = mix(c,vec3(.048+.029*uOpen),fold);
  c += slit(kick,.54,-.51)*.43*fold;
  return c;
}

vec3 leftFace(vec2 p) {
  float x = p.x;
  float d = p.y-82.8-.41*(x-61.)+11.8*uSweep;
  float low = ramp(d,1.);
  float fill = smoothstep(.0,.87,uSweep);
  float lum = mix(.007+.011*uOpen,.075+.39*fill,low);
  lum += (.041+.24*fill)*bell(d-6.,12.);
  float bar = 2.4+5.2*uOpen;
  vec3 c = vec3(1.018,.985,.98)*lum;
  c += (.66-.57*uSoft)*slit(d,bar,.78);
  c += uSun*.31*bell(d+bar,.86);
  c += uSky*.27*bell(d-bar,.87);
  c += .22*uSun*bell(d+1.,2.2)*uOpen;
  c += uSun*.18*bell(d-4.,1.57);
  float stripe = p.y-48.+.41*(x-86.)+3.*uSweep;
  c += .088*slit(stripe,1.43,.38);
  c += .086*slit(stripe+9.4,.75,-.33);
  float edge = abs(side(p,A,E));
  c += .085*bell(edge,1.2) + uSky*.05*bell(edge-.68,.34);
  c += uSky*.26*bell(side(p,E,F),.81)*uSweep;
  return c;
}

vec3 crown(vec2 p) {
  vec2 q = p-H;
  float ridge = q.x+.143*q.y-1.;
  float fan = ramp(ridge,1.1);
  float back = .008+.041*uSweep+.016*bell(q.x+30.,12.);
  float sideLight = .011+.073*uSweep+.014*bell(q.x-19.,15.);
  vec3 c = vec3(mix(back,sideLight,fan));
  c += uSky*.036*bell(q.x+33.,8.);
  c += uSun*.047*bell(q.x+38.,4.2);
  c += slit(ridge,1.35+.037*abs(q.y),.73)*(.027+.143*uOpen);
  c += uSky*.097*bell(ridge+3.7,1.32)*bell(q.y+11.,15.);
  c += uSun*.054*bell(ridge+9.,2.25)*bell(q.y+16.,14.);
  c += .016*bell(q.y+.64*q.x,1.4)*ramp(q.x,2.);
  c += .021*bell(q.y+.13*q.x,1.43)*ramp(q.x,2.);
  vec2 sparkle = vec2(ridge+.57, q.y+18.2+22.*uOpen);
  c += vec3(.42,1.94,1.14)*spectralBand((sparkle.x-.34*sparkle.y)/1.93,.29)*bell(sparkle.y,3.1);
  c += .49*spectralBand((sparkle.x-9.+.39*sparkle.y)/1.42,.14)*bell(sparkle.y-7.8,1.57);
  float bevel = side(p,A,B);
  float tip = side(p,A+vec2(9.,16.),A+vec2(26.,12.));
  c += uSky*.25*bell(p.x-117.,6.3)*bell(tip-1.,2.3);
  c += uSun*.062*bell(side(p,A,H)-1.45,.68)*bell(q.x+9.,12.)*uOpen;
  c *= 1.-.77*bell(q.x+35.,11.)*uOpen*ramp(tip,1.);
  c += vec3(.071+.37*uOpen)*(1.-ramp(tip,.79));
  c += .6*bell(bevel-2.,.96)*bell(p.x-171.,5.1)*bell(uSweep-.36,.09)*sq(sin(1.1*p.x));
  return c;
}

vec3 exitFace(vec2 p) {
  vec2 q = p-H;
  float edge = side(p,B,C);
  float rib = side(p,H,B+vec2(0.,7.3));
  float spine = side(p,H,H+vec2(26.,46.));
  float interior = side(p,H,C);
  float lit = .64*uOpen+.36*uSweep;
  float field = .009+.057*sq(uSweep)+.02*uOpen+.00026*(p.x-167.);
  float dark = 1.-.73*ramp(interior,1.35)*(1.-uOpen*.75-uSweep*.25);
  vec3 c = vec3(1.,.98,1.085)*max(.002,field*dark);
  c += (.003+.008*uOpen)*uSky*bell(spine-3.,9.);
  c += (.023+.041*uSweep)*slit(spine,1.,.34)*bell(q.y-21.,38.);
  c += .021*bell(spine,2.6)*uSun*bell(q.y-26.,35.);
  c += (.104+.29*lit)*slit(rib,2.23+.46*uOpen,-.19);
  c += .037*uSun*bell(rib+1.84,.77);
  c += .056*bell(length(q),7.);
  // The return path reverses the order of the colours on this face.
  float dy = p.y-(139.+30.*uSweep+19.*sq(uSweep));
  float bend = sqrt(dy*dy+sq(3.+uSweep*8.));
  float dx = 188.-23.*uSweep-25.*sq(uSweep) - .42*bend-.066*dy-p.x;
  float w = 2.4+5.*uSweep+9.*sq(uSweep);
  float intensity = (.062+.25*bell(uSweep-.4,.28))*(1.-.97*uSoft);
  vec3 reflected = spectralBand(dx/w,.16)*vec3(.23,.91,1.28);
  reflected *= mix(.18,1.,ramp(dy+6.,12.));
  c += reflected*intensity*bell(dy,16.+21.*uSweep);
  c += uSky*intensity*.13*bell(dx,1.88*w)*bell(dy,9.);
  c += uSun*intensity*.11*bell(dy+.18*dx,2.3)*bell(dx-7.,10.);
  float streak = q.y-.36*q.x-43.-13.*uSweep;
  c += vec3(.043,.13,.51)*bell(streak,.96)*bell(q.x+2.,14.)*uSoft;
  c += uSky*.082*bell(streak-1.,.54)*bell(q.x-2.,12.)*uSoft;
  c += uSky*.074*bell(q.x-3.-.17*streak,.87)*bell(streak-9.,6.)*uSoft;
  c += uSky*.036*bell(edge-6.9,1.96);
  c = mix(c,vec3(.036+.09*lit)*(.74+.26*bell(q.y-45.,29.)),
          .82*(1.-ramp(edge-5.6,1.1)));
  c += slit(edge-5.7,.38,-.32)*.042;
  c += uSky*(.062*bell(edge-.61,.31)+.017*bell(edge,1.94));
  c += slit(edge-2.,.54,.5)*.16*bell(q.y-103.,4.);
  return c;
}

vec3 returnFace(vec2 p, vec2 hit) {
  vec2 J = mix(A,G,.806);
  float diagonal = side(p,H,J);
  if (diagonal < 0.) return exitFace(p);
  float ridge = side(p,A,G);
  float shelf = side(p,H-vec2(36.,3.4+10.6*uSweep),H);
  float band = side(p,H,H+vec2(-28.,20.8-9.*uSweep));
  vec3 c = tableFace(p,hit)*vec3(1.025,1.005,.995);
  vec3 inside = vec3(.021+.023*uSweep)+.048*vec3(bell(length(p-H),11.));
  inside += .018*uSky*bell(shelf-2.,2.);
  vec3 second = vec3(.051+.263*(uSweep+.30*uOpen)) + uSky*.017;
  inside = mix(inside,second,ramp(-band,.53));
  inside += slit(band,1.12,-.62)*.28;
  inside += .21*uSun*bell(band+1.,1.47);
  inside += .17*uSky*bell(shelf,1.2);
  c = mix(c,inside,ramp(shelf,1.19));
  c += .031*bell(ridge,.72)*uSun;
  c += .054*bell(diagonal,.59)*uSun;
  return c;
}

vec3 lowerLeft(vec2 p) {
  float line = side(p,D,F);
  float split = side(p,E,D);
  float diag = side(p,F,E);
  float light = .007+.009*uSweep;
  vec3 c = vec3(.85,.95,1.)*light*(.64+.61*bell(p.x-32.,11.));
  c += .031*uSky*bell(diag-1.,.36);
  c += uSun*.055*bell(split-3.,2.1);
  c += uSky*.019*bell(split-1.,.75);
  c += (.08+.11*uSweep)*slit(line+1.6,3.36,.2);
  c += (.02+.12*uSweep)*slit(line+1.1,1.16,.25);
  c += .031*bell(line+7.,2.)*uSky;
  c += spectralBand((p.x-14.+.73*(p.y-148.))/4.1,.29)*.16*bell(p.y-148.,4.1);
  c += uSky*.11*sq(uSweep)*oval(p-vec2(14.,149.),vec2(10.,6.));
  c += uSky*.035*bell(p.y-155.+.76*p.x,1.33);
  return c;
}

// The large front plane reflects a black flag by total internal reflection.
// The short path through its left end catches a moving image of the source.
vec3 frontFace(vec2 p) {
  float gap = side(p,C,D);
  float left = p.x-F.x-.068*(p.y-F.y);
  float crownLine = side(p,F,G);
  float end = side(p,G,C);
  float seam = side(p,D,F);
  float lit = .63*uOpen+.37*uSweep;
  vec3 c = uSky*(.001+.009*bell(left-4.,14.)*uGlint);
  c += uSky*.012*bell(end-1.6,.56);
  c += .008*uSun*bell(end-5.,2.4);
  c += .006*uSky*bell(gap-9.,2.3);
  c += .021*uSun*bell(gap-9.,2.)*bell(p.x-139.,40.)*uOpen;
  if (left<2.) {
    float fan = (.005+.071*sq(uSweep))*(.53+.47*bell(p.y-176.,16.));
    vec3 corner = fan*vec3(.33,.72,1.14);
    corner += .018*bell(left+6.,6.)*uSky;
    corner += (.023+.098*lit)*slit(left+1.,.77,.42);
    corner += (.018+.026*uSweep)*slit(left+8.6,.61,-.23);
    float d = p.y+.81*p.x-181.;
    corner += (.018+.79*sq(uGlint))*slit(d,1.74,.5);
    corner += (.012+.075*uSweep)*slit(d-6.8,1.06,-.22);
    corner += .022*lit*slit(d-11.,.51,.29);
    corner += .029*lit*uSky*bell(left+14.,1.);
    corner += (.099+.12*uSweep)*slit(seam-.7,3.35,-.19);
    corner += (.015+.033*uSweep)*slit(seam-5.9,.58,.45);
    corner += inclusions(p-16.)*lit*3.;
    corner += uSky*(.015+.25*sq(uSweep))*bell(left+4.,2.4)*bell(p.y-184.,13.);
    corner += uSky*.21*sq(uSweep)*bell(d-12.+.18*left,1.21);
    corner += vec3(.15,.52,1.)*sq(uSweep)*oval(p-vec2(9.,188.),vec2(13.,6.));
    c = mix(corner,c,ramp(left-.22,.53));
  }
  float bevel = gap-uBevel;
  vec3 edge = vec3(.05+.113*lit)+uSky*.043*bell(p.x-21.,58.);
  edge += uSun*(.07+.24*lit)*bell(p.x-64.,57.);
  edge *= 1.-.81*smoothstep(68.,143.,p.x);
  edge += (.041+.16*uOpen)*slit(gap-.95,.48,-.22)*bell(p.x-41.,68.);
  edge += uSun*bell(p.x-91.+14.*uSweep,6.3)*bell(gap-1.9,1.61)*(.28+1.38*lit);
  edge += .071*slit(gap-5.,.75,.42)*bell(p.x-36.,56.);
  edge += uSky*.067*bell(p.x-158.,1.4);
  c = mix(edge,c,ramp(bevel,.92));
  c += .032*slit(bevel,.45,.29)*bell(p.x-44.,71.);
  c += .075*slit(crownLine-.26,.36,.46)*bell(p.x-88.,46.);
  return c;
}

void main() {
  vec2 p = vPos.xy;
  float fresnel;
  vec3 n = normalize(vNormal);
  vec3 hit = transmitted(vPos,n,fresnel);
  vec3 grit = surface(p);
  // Fine imperfections perturb the reflected image within each fixed facet.
  p += grit.yz*.43;
  vec3 c;
  float tooth = .35;
  if (vFacet<.5) {
    c = tableFace(p,hit.xy);
    tooth = 1.24;
    c += .04*slit(side(p,F,A),.47,.21);
    c += .07*slit(side(p,G,F),.52,.47);
    c += .032*slit(side(p,A,G),.47,.29);
  } else if (vFacet<1.5) {
    c = returnFace(p,hit.xy);
    tooth = 1.02;
  } else if (vFacet<2.5) {
    c = leftFace(p);
    tooth = 1.16;
  } else if (vFacet<3.5) {
    c = crown(p);
  } else if (vFacet<4.5) {
    c = exitFace(p);
  } else if (vFacet<5.5) {
    c = lowerLeft(p);
  } else {
    c = frontFace(p);
  }
  // Surface scatter, path absorption, and the narrow flashes at polished tips.
  c *= 1. + surface(hit.xy).x*uTooth*tooth;
  c *= pow(uGlass,vec3(length(hit-vPos)*.007));
  c += fresnel*uSky*.039*spot(hit.xy);
  // Scattered light is strongest at the short paths through the two ends.
  float scatter = bell(p.x-32.,25.)*bell(p.y-169.,24.)
                + .55*bell(p.x-172.,15.)*bell(p.y-169.,33.);
  c += inclusions(p)*(.21+scatter*(1.2+5.*uSweep));
  c += inclusions(p*1.61)*scatter*(.44+2.6*uSweep);
  c += uSky*.14*scatter*sq(grit.z)*(.25+uSweep);
  c *= 1.+scatter*.75*grit.x;
  c += glint(p)*(1.+.83*grit.y);
  c += uSun*.19*bell(length(p-F),1.06);
  c += uSky*.087*bell(length(p-H),1.96);
  c += uSun*.24*bell(length(p-G),.92);
  c += uSky*.24*bell(length(p-C),3.1);
  // The ground tip catches a small, reversed image of the bright edge.
  vec2 tip = p-A;
  float tipEdge = tip.y-4.1-.2*tip.x;
  c = mix(c,vec3(.017)+uSky*.19*bell(tip.x-1.,1.45),1.-ramp(tipEdge,.85));
  c += uSun*.19*bell(tipEdge,.58)*bell(tip.x+1.4,3.);
  finish(c);
}
`;

function makeGrain(ctx) {
  const T = ctx.THREE;
  const rand = ctx.seededRandom(CONFIG.grain.seed);
  const data = new Uint8Array(512 * 512 * 4);
  for (let i = 0; i < data.length; i++) data[i] = Math.floor(256 * rand());
  const texture = new T.DataTexture(data, 512, 512, T.RGBAFormat);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.magFilter = texture.minFilter = T.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

function makeCut(T, facets) {
  const coords = [], ids = [];
  for (const [id, a, b, c] of facets) {
    // Choose the winding after converting bench coordinates to world space.
    const area = (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0]);
    for (const [x, y, z] of (area < 0 ? [a,b,c] : [a,c,b])) {
      coords.push(x, -y, z);
      ids.push(id);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
  geometry.setAttribute('facet', new T.Float32BufferAttribute(ids, 1));
  geometry.computeVertexNormals();
  return geometry;
}

export async function setup(ctx) {
  const THREE = ctx.THREE;
  const {camera: shot, palette, prism, grain, lamp} = CONFIG;
  renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(ctx.width, ctx.height, false);
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  ctx.stage.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  const w = shot.width, h = w * ctx.height / ctx.width;
  camera = new THREE.OrthographicCamera(-w/2, w/2, h/2, -h/2, .1, 1000);
  camera.position.set(shot.center[0], -shot.center[1], shot.height);
  camera.zoom = shot.zoom;
  camera.updateProjectionMatrix();

  const {tip:A, back:B, toe:C, foot:D, heel:E, left:F, right:G, shoulder:H} = prism;
  const rim = [E[0]+11, E[1]-20, E[2]-12];
  const lip = [E[0]+1, E[1]-14, rim[2]];
  const values = {
    uGrain: makeGrain(ctx),
    uLamp: new THREE.Vector2(), uRadius: new THREE.Vector2(...lamp.radius),
    uFocus: new THREE.Vector2(), uPixel: w/(ctx.width*shot.zoom),
    uIor: prism.ior, uBevel: prism.bevel,
    uSky: new THREE.Vector3(...palette.sky), uSun: new THREE.Vector3(...palette.sun),
    uPaper: new THREE.Vector3(...palette.paper), uGlass: new THREE.Vector3(...palette.transmission),
    uSpectrum: new THREE.Vector3(...palette.spectrum),
    uTooth: grain.tooth, uMotes: grain.motes,
    uPower: 0, uSkew: 0, uWidth: 0, uSlope: 0, uUpperShear: 0, uFlux: 0,
    uSweep: 0, uOpen: 0, uSoft: 0, uGlint: 0,
  };
  for (const [name, point] of Object.entries({A,B,C,D,E,F,G,H})) {
    values[name] = new THREE.Vector2(point[0], point[1]);
  }
  uniforms = Object.fromEntries(Object.entries(values).map(([k, value]) => [k, {value}]));
  function addSurface(name, faces, fragmentShader) {
    const material = new THREE.ShaderMaterial({ uniforms, vertexShader: vertex, fragmentShader });
    const mesh = new THREE.Mesh(makeCut(THREE, faces), material);
    mesh.name = name;
    scene.add(mesh);
  }

  const tl = [-500,-500,0], tr = [900,-500,0], bl = [-500,725,0], br = [900,725,0];
  addSurface('Matte receiver', [[0,tl,tr,br],[0,tl,br,bl]], paperShader);
  addSurface('Optical glass', [
    [0,A,F,G], [1,A,G,H], [2,A,E,F], [3,A,H,B],
    [4,H,B,C], [4,H,C,G], [5,E,F,D], [5,rim,E,lip], [5,lip,E,D],
    [6,F,G,C], [6,F,C,D],
  ], glassShader);
}

const mix = (a,b,t) => a + (b-a)*t;
function ease([a,b], t) {
  const x = Math.max(0, Math.min(1, (t-a)/(b-a)));
  return x*x*(3-2*x);
}
function bezier([a,b,c,d], t) {
  const s = 1-t;
  return s*s*s*a + 3*s*s*t*b + 3*s*t*t*c + t*t*t*d;
}

export function renderAt(t) {
  const {timing, lamp, caustic} = CONFIG;
  const s = Math.max(0, Math.min(1, t/timing.duration));
  const open = ease(timing.open,t), soft = ease(timing.soften,t);
  const defocus = Math.max(0, (t-timing.fadeStart)/timing.fadeLength);
  const u = uniforms;
  u.uSweep.value = s;
  u.uOpen.value = open;
  u.uSoft.value = soft;
  u.uGlint.value = ease(timing.glint,t);

  u.uLamp.value.set(mix(lamp.from[0],lamp.to[0],s), mix(lamp.from[1],lamp.to[1],s));
  const offAxis = (s-.46)**2;
  u.uRadius.value.set(lamp.radius[0]+lamp.spread[0]*offAxis, lamp.radius[1]+lamp.spread[1]*offAxis);
  u.uPower.value = mix(...lamp.power, s*(1.38-.38*s));
  u.uSkew.value = mix(...lamp.skew,s*s*s);
  u.uFocus.value.set(bezier(caustic.sweep,s), mix(...caustic.depth,.05*s+.95*s**4));
  u.uWidth.value = mix(...caustic.halfWidth,s*(.22+.78*s));
  u.uSlope.value = mix(...caustic.slope,s*(1.13-.13*s));
  u.uUpperShear.value = caustic.upperShear * open * (1-soft);
  u.uFlux.value = caustic.intensity*Math.exp(-Math.pow(defocus,1.78));
  renderer.render(scene,camera);
}
