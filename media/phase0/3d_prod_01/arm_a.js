// Porcelain in raking light. World Y is up, the bore runs along Z.
const CONFIG = {
  beats: {
    lift:   [0.04, 0.48],
    sweep:  [0.12, 2.22],
    key:    [0.98, 2.36],
    powder: [2.04, 3.20],
    settle: [3.36, 4.50],
    move:   [0.00, 3.70]
  },
  camera: {
    fov: 18, yaw: [46, 29], elevation: [11.5, 7],
    distance: [12.65, 12.82], aimHeight: [1.50, 1.49],
    pan: [-0.16, 0.15], exposure: 1.02
  },
  ring: { radius: 1.56, bore: 0.99, halfWidth: 0.485, glazeTexture: 0.0028 },
  strip: { from: 158, to: -34, startSlope: 66, endSlope: 16, power: 9.4 },
  palette: {
    body: '#fff3de', softbox: '#fff6e7', rim: '#ffda9f', fill: '#a7c9ee',
    stone: '#66636b', air: '#454859', powder: '#ffcc88'
  },
  dust: { seed: 77391, plume: 13900, stray: 1850, near: 155, onStone: 2100,
          travel: 3.42, rise: 1.32, brightness: 1.16 },
  finish: { bloom: 0.092, grain: 0.007 }
};

let shot;

function ramp(t, bounds) {
  const x = Math.min(1, Math.max(0, (t - bounds[0]) / (bounds[1] - bounds[0])));
  return x * x * (3 - 2 * x);
}

// Cubic sections leave a nearly flat face, a softly domed exterior and a
// smaller roll into the bore. Use the profile derivative for seamless normals.
function porcelain(T, {radius, bore, halfWidth}) {
  const curves = [
    [[1,0], [1,.57], [.952,.86], [.82,.95]],
    [[.82,.95], [.76,.991], [.65,1], [.49,1]],
    [[.49,1], [.22,1], [.105,.984], [.046,.86]],
    [[.046,.86], [.004,.772], [0,.50], [0,0]]
  ];
  const profile = [];
  for (const [a,b,c,d] of curves) {
    for (let i=0; i<16; i++) {
      const t=i/16, s=1-t;
      const at = k => s*s*s*a[k]+3*s*s*t*b[k]+3*s*t*t*c[k]+t*t*t*d[k];
      const tangent = k => s*s*(b[k]-a[k])+2*s*t*(c[k]-b[k])+t*t*(d[k]-c[k]);
      const dr=tangent(0)*(radius-bore), dz=tangent(1)*halfWidth;
      const len=Math.hypot(dr,dz);
      profile.push([bore+at(0)*(radius-bore), at(1)*halfWidth, dz/len, -dr/len]);
    }
  }
  profile.push([bore,0,-1,0]);
  for (let i=profile.length-2; i>0; --i) {
    const [r,z,nr,nz]=profile[i];
    profile.push([r,-z,nr,-nz]);
  }
  const positions=[], normals=[], indices=[];
  const sides=384, n=profile.length;
  for (let i=0; i<sides; ++i) {
    const a=2*Math.PI*i/sides, x=Math.cos(a), y=Math.sin(a);
    for (let j=0; j<n; ++j) {
      const [r,z,nr,nz]=profile[j];
      positions.push(x*r, radius+y*r, z);
      normals.push(x*nr, y*nr, nz);
      const k=(i+1)%sides, l=(j+1)%n;
      indices.push(i*n+j,k*n+j,i*n+l, i*n+l,k*n+j,k*n+l);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  g.setIndex(indices);
  return g;
}

const noise = /* glsl */`
  float hash21(vec2 p) {
    vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float valueNoise(vec2 p) {
    vec2 a=floor(p), b=fract(p);
    b=b*b*(3.-2.*b);
    return mix(mix(hash21(a),hash21(a+vec2(1,0)),b.x),
               mix(hash21(a+vec2(0,1)),hash21(a+1.),b.x),b.y);
  }
  float sq(float x) {return x*x;}
`;

const studio = /* glsl */`
  uniform float radius, bore, halfWidth, key, lift, pulse, flow, settle, clockTime;
  uniform vec3 body, softbox, rim, fill, stone, air, powder;
  float dustFront(float x) {
    return smoothstep(-1.4,.8,flow*7.-x-2.15);
  }
`;

const ringVertex = /* glsl */`
  centroid varying vec3 P, N;
  varying vec3 eye;
  void main() {
    P=position;
    N=normal;
    eye=cameraPosition;
    eye.y*=modelMatrix[1][1];
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }
`;

const ringFragment = /* glsl */`
  ${studio}
  ${noise}
  uniform float sweepAngle, sweepSlope, stripPower, glaze;
  centroid varying vec3 P, N;
  varying vec3 eye;

  // Visibility of a soft source through the two ends of the bore.
  float aperture(vec3 p, vec3 l, float inside) {
    float dist=(halfWidth-sign(l.z)*p.z)/max(.035,abs(l.z));
    float edge=length(p.xy+dist*l.xy)-bore;
    float width=.05+.44*dist;
    return 1.-inside*smoothstep(-width,width,edge);
  }
  float panel(vec3 r, vec3 aim, vec3 up, vec2 size, float edge) {
    vec3 a=normalize(aim), u=normalize(cross(a,up)), v=cross(u,a);
    vec2 xy=abs(vec2(dot(r,u),dot(r,v)));
    vec2 m=1.-smoothstep(size-edge,size+edge,xy);
    return m.x*m.y*smoothstep(.05,.48,dot(r,a));
  }
  void main() {
    vec3 p=P-vec3(0.,radius,0.);
    vec3 radial=normalize(vec3(p.xy,0.));
    vec3 v=normalize(eye-P), n=normalize(N);
    float inside=smoothstep(.04,.9,-dot(radial,n));
    float cavity=inside*(1.-.52*sq(clamp(p.z/halfWidth,-1.,1.)));
    vec2 uv=vec2(atan(p.y,p.x)*radius,p.z+length(p.xy)*.64);
    vec3 grit=vec3(valueNoise(uv*73.),valueNoise(uv*96.+12.),valueNoise(uv*57.3))-.5;
    n=normalize(n+glaze*grit);
    float nv=clamp(dot(n,v),0.,1.);
    vec3 r=reflect(-v,n);
    float F=.045+.955*pow(1.-nv,5.);
    // Keep partial samples at the floor in range before the HDR blur.
    float height=max(0.,P.y);
    float contact=.035+.965*(1.-exp(-height*8.));
    float ao=contact*(1.-.66*cavity);

    // Large diffusers, negative fill at camera right, and warm floor return.
    vec3 a=normalize(vec3(-.78,.88,.62));
    vec3 b=normalize(vec3(.88,.26,.32));
    vec3 c=normalize(vec3(-.52,.61,-.84));
    float mainLight=pow(max(0.,(dot(n,a)+.22)/1.22),1.44)*aperture(p,a,inside);
    float sideLight=max(.0,dot(n,b))*aperture(p,b,inside);
    float backLight=max(.0,dot(n,c))*aperture(p,c,inside);
    vec3 bounce=mix(vec3(.047,.029,.019),vec3(.083,.105,.148),.5+.5*n.y);
    float wash=smoothstep(-1.55,1.45,.90*p.y-.54*p.x);
    vec3 diffuse=bounce*(.46+.49*key)+softbox*mainLight*(.20+.86*key)*(.24+1.10*wash)
                +fill*sideLight*(.036+.069*key)+rim*backLight*(.33+.39*pulse);
    diffuse+=rim*(.018+.092*key)*inside*(.65-.35*radial.x);
    diffuse+=powder*pulse*(.28*inside+.06)*max(0.,.54*n.x+.68*n.y-.22*n.z);
    diffuse*=body*(1.+.011*grit.x)*(1.-.65*F)*ao;

    // Reflection of the stationary studio cards in the fired glaze.
    float wide=panel(r,vec3(-.95,.68,.12),vec3(0,1,0),vec2(.37,.78),.14);
    float edge=panel(r,vec3(-.24,.50,-.86),vec3(0,1,0),vec2(.21,.52),.17);
    float cool=panel(r,vec3(.92,.32,-.48),vec3(0,1,0),vec2(.17,.74),.14);
    float ceiling=panel(r,vec3(-.1,1.,-.16),vec3(0,0,1),vec2(.86,.25),.12);
    float silk=panel(r,vec3(-.22,.07,.98),vec3(0,1,0),vec2(.10,.60),.106);
    float strip=panel(r,vec3(.22,.86,.58),vec3(1,0,0),vec2(.065,.68),.057);
    // A curved catchlight follows the rolled edge above the satin face.
    float crown=exp(-sq((n.z-.92)/.056))*smoothstep(.52,.98,.83*radial.y-.55*radial.x)
                *smoothstep(.04,.35,dot(n,radial));
    vec3 spec=wide*softbox*(.64+1.9*key)+edge*rim*(1.7+1.4*pulse)
             +cool*fill*(1.25+2.4*key)+ceiling*softbox*(.58+2.1*key)
             +silk*softbox*(.48+5.2*key)+strip*softbox*(.64+7.7*key)
             +crown*softbox*(2.8+24.*key);
    spec+=softbox*.44*pow(max(r.y,0.),3.)+.035;
    float flag=smoothstep(.025,.39,height+.26*min(r.y,0.));
    spec*=F*ao*aperture(p,r,inside)*flag*(1.-.42*inside);
    // A tall rear diffuser rounds out the shaded side of the cylinder.
    float kicker=exp(-sq(nv/.24))*smoothstep(.05,.48,n.x);
    spec+=kicker*flag*(fill*.20+rim*(.23+.67*pulse))*smoothstep(.28,1.65,height);

    // Moving strip. Its half-vector follows the crown from the upper left
    // over the top and down the exposed outer wall.
    vec3 axis=vec3(cos(sweepAngle),sin(sweepAngle),0.);
    vec3 h=axis*cos(sweepSlope)+vec3(0.,0.,sin(sweepSlope));
    vec3 tangent=vec3(-axis.y,axis.x,0.);
    vec3 across=cross(h,tangent);
    float dx=dot(radial,tangent), dy=dot(n,across);
    float arc=dot(radial,axis);
    float mask=smoothstep(.45,.92,dot(n,h))*smoothstep(.20,.78,arc);
    float line=exp(-sq(dx/.31)-sq(dy/.068));
    float wrap=exp(-sq(dx/.48)-sq(dy/.21));
    float flare=stripPower*lift*contact;
    spec+=flare*mask*(softbox*line*(.92+1.6*F)+rim*.16*wrap);
    // The same strip catches the opposite lip as it crosses the opening.
    spec+=softbox*flare*inside*smoothstep(.72,.98,dot(n,h))*(.12*line+.035*wrap)*ao;
    diffuse+=rim*body*flare*.052*exp(-7.2*(1.-arc))*max(0.,dot(n,h))*ao;
    gl_FragColor=vec4(clamp(diffuse+spec,0.,12.),1.);
  }
`;

const quadVertex = /* glsl */`
  varying vec2 vUv;
  void main(){
    vUv=uv;
    gl_Position=vec4(position.xy,1.,1.);
  }
`;

const setFragment = /* glsl */`
  ${studio}
  ${noise}
  varying vec2 vUv;
  uniform sampler2D mirrorMap;
  uniform vec2 viewScale;
  uniform float travel, rise;
  void main() {
    vec2 screen=(vUv-.5)*2.;
    vec3 d=normalize(vec3(screen*viewScale,-1.)*mat3(viewMatrix));
    vec3 cam=cameraPosition;
    // Coordinates on a scrim behind the product.
    float along=(cam.z+1.5)/max(.16,-d.z);
    vec3 hit=cam+along*d;
    vec2 q=vec2(.866*hit.x-.5*hit.z,hit.y);
    float x=q.x, y=q.y;
    float drift=flow*travel;
    vec2 w=vec2(x-drift, y-flow*rise+.23*settle);
    w.y-=1.28+.36*w.x+.27*sin(2.1*w.x+1.4*flow);
    float haze=valueNoise(w*1.07)*.6+valueNoise(w*2.7)*.28+valueNoise(w*5.7)*.12;
    float beam=dustFront(x)*exp(-sq((w.y+.33-haze*.66)/.61)-sq((x-.18)/3.1));
    float halo=exp(-sq((x+1.15)/2.8)-sq((y-1.6)/2.1));
    vec3 bg=air*(.047+.30*halo)+fill*.009*exp(-sq((x-2.1)/1.9));
    bg+=rim*halo*(.011+.015*key);
    bg+=powder*pulse*(.028+.38*sq(haze))*beam;
    if(d.y<-.001) {
      float dist=-cam.y/d.y;
      vec3 p=cam+d*dist;
      float depth=dist-length(cam);
      float floorMix=1.-smoothstep(.75,7.7,depth);
      if(floorMix>.001) {
        vec2 st=p.xz;
        // Filter the stone's fine relief as its vertical projection contracts.
        float sharp=exp(-.74*sq(depth+.25));
        float m=valueNoise(st*6.4)*.4+valueNoise(st*24.)*.6;
        vec2 grainUV=vec2(dot(st,vec2(.76,-.65)),dot(st,vec2(.65,.76)));
        float grit=valueNoise(grainUV*vec2(108.,27.));
        float textureAmt=(m-.5)*(.09+.21*sharp)+sharp*(grit-.5)*.22;
        float spot=exp(-sq((p.x+1.)/3.35)-sq((p.z+.62)/2.6));
        float streak=exp(-sq((p.x+.62*p.z+1.6)/1.12)-sq((p.z+1.)/3.));
        vec3 base=stone*(.046+.32*spot+.18*streak)*(.72+.32*key);
        base+=rim*(.035+.07*pulse)*streak;
        base*=1.+textureAmt;
        // The contact shadow widens as the circular underside lifts off the floor.
        float gap=max(0.,abs(p.z)-halfWidth*.73);
        float contact=exp(-sq(p.x/.66)-sq(gap/(.13+.25*abs(p.x))));
        float shade=exp(-sq((p.x-.26)/1.42)-sq((p.z+.16)/.88));
        float castShade=exp(-sq((p.x-1.17)/1.85)-sq((p.z+.39)/1.28));
        base*=(1.-.96*contact)*(1.-.81*shade)*(1.-.55*castShade);
        base+=vec3(.0014,.0012,.001);
        // Explicit roughness avoids unstable mip selection in the warped reflection.
        vec2 uv=vUv+vec2(m-.5,grit-.5)*vec2(.007,.011);
        float lod=log2(max(1.,float(textureSize(mirrorMap,0).y)/80.))+1.12*abs(depth);
        vec3 reflected=textureLod(mirrorMap,uv,lod).rgb;
        base+=reflected*(.14+.04*grit)*exp(-sq(depth/1.85))*(1.-contact);
        bg=mix(bg,base,floorMix);
      }
    }
    gl_FragColor=vec4(bg,1.);
  }
`;

// Each seed is a position in the breeze at the start of the reveal.
// Layers 0..3 are the curled plume, ambient dust, near lens and resting grains.
function makeDust(T, random) {
  const {plume,stray,near,onStone}=CONFIG.dust;
  const points=[], data=[];
  const normal=()=>Math.sqrt(-2*Math.log(1-random()))*Math.cos(2*Math.PI*random());
  for(let layer=0; layer<4; layer++) {
    const count=[plume,stray,near,onStone][layer];
    for(let i=0; i<count; i++) {
      let u,y,z;
      if(layer===0) {
        u=-1.87+normal()*1.72;
        const lane=Math.floor(random()*4);
        const curl=.29*Math.sin(2.1*u+lane*.88)+.13*Math.sin(3.55*u-lane*1.55);
        y=1.28+.36*u+curl+normal()*(.055+.043*lane*lane);
        z=-.60-.39*lane-1.12*random();
      } else if(layer===1) {
        u=random()*10.-5.35;
        y=random()*5.;
        z=-.58-4.*random();
      } else if(layer===2) {
        u=7.5*random()-4.5;
        y=4.6*random();
        z=1.05+4.15*random();
      } else {
        u=8*random()-4;
        z=3*random()-1.55;
        y=.004;
      }
      points.push(u,y,z);
      data.push(layer,random(),random(),random());
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  g.setAttribute('seed',new T.Float32BufferAttribute(data,4));
  return g;
}

const moteVertex = /* glsl */`
  ${studio}
  uniform float focalPx, focusDist, travel, rise, brightness;
  attribute vec4 seed;
  varying vec3 tint;
  varying float blur;
  void main(){
    float layer=seed.x, phi=seed.y*6.2831853;
    float u=position.x, y=position.y, z=position.z;
    float size=.004+.012*pow(seed.z,3.);
    float light=.0;
    float strength=.33+2.75*pow(seed.w,4.);
    if (layer<.5) {
      float gust=flow*(.87+.26*seed.w);
      float turn=2.7*u+2.1*y+.51*z;
      float spin=turn-3.4*gust;
      u+=travel*gust+.24*(cos(spin)-cos(turn))+.075*sin(phi+clockTime*1.75);
      y+=rise*gust+.23*(sin(spin)-sin(turn))+.07*cos(1.4*clockTime+phi);
      y-=settle*(.11+.22*seed.z);
      z-=.13*(1.+cos(phi+flow*3.));
      float sheet=exp(-pow(abs((y-1.34-.36*u)/.84),2.));
      light=pulse*dustFront(u)*(.12+1.31*sheet)*strength*(.78+.22*sin(phi+clockTime*3.3));
      size*=1.18;
    } else if (layer<2.5) {
      u+=clockTime*(.06+.12*seed.w)+flow*.23+.10*cos(clockTime+phi);
      y+=.10*sin(1.2*clockTime+phi)+(.32-seed.z)*clockTime*.076+flow*.28;
      float sheet=exp(-pow(abs((y-1.58-.33*u)/1.25),2.));
      light=pulse*(.09+.71*sheet)*strength*(.28+.72*dustFront(u));
      size*=1.23;
      if (layer>1.5) {
        size*=2.05;
        light*=.66;
      }
    } else {
      size*=.83;
      light=(.023+.29*pulse)*strength*smoothstep(.64,1.46,length(vec2(u,z)));
    }
    vec3 p=vec3((u+.5*z)/.8660254,y,z);
    vec4 eyePos=modelViewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*eyePos;
    float dist=max(1.,-eyePos.z);
    float diameter=size*focalPx/dist;
    float defocus=abs(1.-focusDist/dist)*focalPx*.008;
    if (layer>1.5 && layer<2.5) defocus*=1.48;
    float disc=sqrt(diameter*diameter+defocus*defocus+2.6);
    gl_PointSize=disc;
    blur=defocus/disc;
    float coverage=diameter*diameter/(disc*disc);
    float fade=layer>2.5?1.:smoothstep(.04,.43,p.y);
    tint=mix(powder,softbox,.5*seed.y)*light*brightness*coverage*fade;
  }
`;

const moteFragment = /* glsl */`
  varying vec3 tint;
  varying float blur;
  void main(){
    vec2 delta=2.*gl_PointCoord-1.;
    float d=dot(delta,delta);
    float shape=mix(exp(-3.8*d),.36+.12*d,blur*blur);
    gl_FragColor=vec4(tint*shape*(1.-smoothstep(.58,1.,d)),1.);
  }
`;

// Work in linear HDR right up to the final lens pass.
const blurFragment = /* glsl */`
  varying vec2 vUv;
  uniform sampler2D source;
  uniform vec2 stepUV, prefilter;
  // Average the full footprint on the first 4:1 reduction so a moving
  // highlight contributes smoothly even when narrower than a glow texel.
  vec3 tap(vec2 uv) {
    if(prefilter.x==0.) return texture2D(source,uv).rgb;
    vec2 a=prefilter, b=vec2(a.x,-a.y);
    return .25*(texture2D(source,uv+a).rgb+texture2D(source,uv-a).rgb
               +texture2D(source,uv+b).rgb+texture2D(source,uv-b).rgb);
  }
  void main() {
    vec3 sum=tap(vUv)*.227027;
    vec2 a=stepUV*1.384615, b=stepUV*3.230769;
    sum+=(tap(vUv+a)+tap(vUv-a))*.316216;
    sum+=(tap(vUv+b)+tap(vUv-b))*.070270;
    gl_FragColor=vec4(sum,1.);
  }
`;
const finishFragment = /* glsl */`
  ${noise}
  varying vec2 vUv;
  uniform sampler2D imageMap, glowMap, haloMap;
  uniform float bloom, grain;
  void main() {
    vec3 c=texture2D(imageMap,vUv).rgb;
    vec3 g=texture2D(glowMap,vUv).rgb;
    vec3 h=texture2D(haloMap,vUv).rgb;
    c+=bloom*(g*.52+h*.66);
    vec2 corner=(vUv-.5)*vec2(1.22,1.);
    c*=1.-.53*dot(corner,corner);
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb+=grain*(hash21(gl_FragCoord.xy)-.5);
  }
`;

export async function setup(ctx) {
  const THREE=ctx.THREE;
  const {width,height}=ctx;
  const renderer=new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(ctx.width, ctx.height, false);
  Object.assign(renderer.domElement.style,{ width:'100%', height:'100%', display:'block' });
  ctx.stage.appendChild(renderer.domElement);
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=CONFIG.camera.exposure;
  renderer.setClearColor(0x000000,1);
  const camera=new THREE.PerspectiveCamera(CONFIG.camera.fov,width/height,.1,60);
  const scene=new THREE.Scene(), reflected=new THREE.Scene();
  const target=(factor,depthBuffer=false,samples=0,mips=false)=>new THREE.WebGLRenderTarget(
    Math.ceil(width/factor),Math.ceil(height/factor),{
      type:THREE.HalfFloatType, depthBuffer, samples,
      minFilter:mips?THREE.LinearMipmapLinearFilter:THREE.LinearFilter,
      generateMipmaps:mips
    });
  const mirrorMap=target(2,true,0,true), frame=target(1,true,4);
  const temp=target(4), glow=target(4), halo=target(4);
  const {ring,strip,dust,finish}=CONFIG;
  const scale=Math.tan(THREE.MathUtils.degToRad(CONFIG.camera.fov*.5));
  const uniforms={};
  const values={
    radius:ring.radius,bore:ring.bore,halfWidth:ring.halfWidth,glaze:ring.glazeTexture,
    sweepAngle:0,sweepSlope:0,stripPower:strip.power,
    lift:0,key:0,pulse:0,flow:0,settle:0,clockTime:0,focusDist:0,
    travel:dust.travel,rise:dust.rise,brightness:dust.brightness,
    focalPx:height/(2*scale),viewScale:new THREE.Vector2(scale*camera.aspect,scale),
    mirrorMap:mirrorMap.texture, imageMap:frame.texture,glowMap:glow.texture,haloMap:halo.texture,
    source:frame.texture,stepUV:new THREE.Vector2(),prefilter:new THREE.Vector2(),...finish
  };
  for(const [name,color] of Object.entries(CONFIG.palette)) values[name]=new THREE.Color(color);
  for(const [name,value] of Object.entries(values)) uniforms[name]={value};
  const material=(vertexShader,fragmentShader,options={})=>new THREE.ShaderMaterial({
    vertexShader,fragmentShader,uniforms,...options
  });
  const plane=new THREE.PlaneGeometry(2,2);
  function quad(fragment) {
    const mesh=new THREE.Mesh(plane,material(quadVertex,fragment,{depthTest:false,depthWrite:false}));
    mesh.frustumCulled=false;
    return mesh;
  }
  const backdrop=quad(setFragment);
  backdrop.renderOrder=-1;
  scene.add(backdrop);
  const band=new THREE.Mesh(porcelain(THREE,ring),material(ringVertex,ringFragment));
  scene.add(band);
  const reflection=band.clone();
  reflection.scale.y=-1;
  reflected.add(reflection);
  const motes=new THREE.Points(makeDust(THREE,ctx.seededRandom(dust.seed)),
    material(moteVertex,moteFragment,{
      transparent:true,blending:THREE.AdditiveBlending,depthTest:true,depthWrite:false
    }));
  motes.frustumCulled=false;
  scene.add(motes);
  const blurQuad=quad(blurFragment), finalQuad=quad(finishFragment);
  function draw(object,destination) {
    renderer.setRenderTarget(destination);
    renderer.render(object,camera);
  }
  function blur(input,output,spread) {
    uniforms.source.value=input.texture;
    if(input===frame) uniforms.prefilter.value.set(1/width,1/height);
    uniforms.stepUV.value.set(spread/temp.width,0);
    draw(blurQuad,temp);
    uniforms.prefilter.value.set(0,0);
    uniforms.source.value=temp.texture;
    uniforms.stepUV.value.set(0,spread/temp.height);
    draw(blurQuad,output);
  }
  shot={camera,uniforms,draw,blur,scene,reflected,mirrorMap,frame,glow,halo,finalQuad};
}

export function renderAt(t) {
  const {camera,uniforms:u,draw,blur,scene,reflected,mirrorMap,frame,glow,halo,finalQuad}=shot;
  const {camera:cam,beats,strip}=CONFIG;
  const rad=Math.PI/180;
  const move=ramp(t,beats.move);
  const track=([start,end])=>start+(end-start)*move;
  const yaw=track(cam.yaw)*rad, pitch=track(cam.elevation)*rad;
  const dist=track(cam.distance);
  const x=track(cam.pan)*Math.cos(yaw), z=-track(cam.pan)*Math.sin(yaw);
  const y=track(cam.aimHeight);
  camera.position.set(x+dist*Math.sin(yaw)*Math.cos(pitch), y+dist*Math.sin(pitch),
                      z+dist*Math.cos(yaw)*Math.cos(pitch));
  camera.lookAt(x,y,z);
  const sweep=ramp(t,beats.sweep);
  const settle=ramp(t,beats.settle);
  u.clockTime.value=t;
  u.focusDist.value=dist-.42;
  u.key.value=ramp(t,beats.key);
  u.sweepAngle.value=rad*(strip.from+(strip.to-strip.from)*sweep);
  u.sweepSlope.value=rad*(strip.startSlope+(strip.endSlope-strip.startSlope)*sweep);
  u.lift.value=ramp(t,beats.lift)*(1-ramp(sweep,[.73,1]));
  u.settle.value=settle;
  u.pulse.value=ramp(t,beats.powder)*(1-.65*settle);
  u.flow.value=.78*ramp(t,[beats.powder[0]-.30,beats.powder[1]+.46])
              +.22*ramp(t,[beats.powder[0],5.35]);
  draw(reflected,mirrorMap);
  draw(scene,frame);
  blur(frame,glow,1.18);
  blur(glow,halo,3.15);
  draw(finalQuad,null);
}
