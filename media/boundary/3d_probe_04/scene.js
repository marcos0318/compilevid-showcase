// Macro lens coordinates are measured in a 400 unit wide film gate, Y down.
const CONFIG = {
  timing: { lift: 2.36, turn: 1.19, stretch: 1.32, steady: 2.55, push: 5 },
  camera: { open: [191,71], raised: [191,47], finish: [175,55],
            startAngle: 23.5, finalAngle: 20, magnification: 1.32 },
  bottle: { radius: 63, flare: .00149, foreshortening: .184, band: 43 },
  pour: { initialLevel: 81, flowingLevel: 42, finalLevel: 19,
          bend: 28, ribbonRadius: 8.1, acceleration: 76 },
  palette: { backdrop: 0x23262d, shadow: 0x050508, amber: 0xa74700,
             gold: 0xffb409, softbox: 0xfff5dc, glass: 0xe4ebff }
};

let draw;
export async function setup(ctx) {
  const THREE = ctx.THREE;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(ctx.width, ctx.height, false);
  Object.assign(renderer.domElement.style, {width:'100%',height:'100%',display:'block'});
  ctx.stage.appendChild(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.Camera();
  const {camera:c,bottle:b,pour:p,timing:k,palette} = CONFIG;
  const uniforms = {};
  const set = (name,value) => uniforms[name] = {value};
  for (const [key,value] of Object.entries(palette))
    set(key,new THREE.Color(value).convertLinearToSRGB());
  set('gate',new THREE.Vector2(ctx.width,ctx.height));
  set('shape',new THREE.Vector4(b.radius,b.flare,b.foreshortening,b.band));
  set('pose',new THREE.Vector4());
  set('flow',new THREE.Vector4());
  set('clockTime',0);
  set('thinRadius',p.ribbonRadius);
  const material = new THREE.ShaderMaterial({
    uniforms, depthTest:false, depthWrite:false,
    vertexShader:`void main(){gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: optics
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(2,2),material);
  plane.frustumCulled=false;
  scene.add(plane);
  const smooth = x => { x=Math.min(1,Math.max(0,x)); return x*x*(3-2*x); };
  draw = t => {
    const push = smooth(t/k.push);
    const lift = 1-Math.pow(Math.max(0,1-t/k.lift),2);
    const move = i => c.open[i]+(c.raised[i]-c.open[i])*lift+(c.finish[i]-c.raised[i])*push;
    const zoom = 1+(c.magnification-1)*push;
    const tilt = c.startAngle+(c.finalAngle-c.startAngle)*lift;
    uniforms.pose.value.set(move(0),move(1),tilt*Math.PI/180,zoom);
    const level = p.initialLevel+(p.flowingLevel-p.initialLevel)*lift+(p.finalLevel-p.flowingLevel)*push;
    const fall = Math.max(0,t-k.turn);
    const length = 69*fall+p.acceleration*fall*fall;
    uniforms.flow.value.set(level,p.bend*zoom, t<k.turn ? -.64*(1-t/k.turn) : length,
      smooth((t-k.stretch)/(k.steady-k.stretch)));
    uniforms.clockTime.value=t;
    renderer.render(scene,camera);
  };
}
export function renderAt(t) { draw(t); }

// Analytic orthographic surfaces. The exit pupil sees the near wall of the
// bottle over the bent jet, with the far wall visible through the opening.
// All light ramps below are authored directly in display space.
const optics = `
uniform vec2 gate;
uniform vec4 pose,shape,flow;
uniform float clockTime,thinRadius;
uniform vec3 backdrop,shadow,amber,gold,softbox,glass;
float sat(float a){return clamp(a,0.,1.);}
float S(float a,float b,float x){return smoothstep(0.,1.,(x-a)/(b-a));}
float band(float a,float b,float w,float x){return S(a-w,a+w,x)*S(b+w,b-w,x);}
float bell(float x,float w){x/=w;return exp(-x*x);}
float hash(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float levelAt(float x){
  return flow.x+(.048+.013*flow.w)*x+7.*bell(x+4.,22.)+1.5*sin(.026*x-clockTime*1.7)
         +2.*bell(x-pose.x,19.);
}
// Air inclusions, with dark refracted centers and two opposing glints.
vec3 beads(vec3 col,vec2 p,float cell,float size,float density){
  vec2 grid=p/cell, id=floor(grid);
  float r=hash(id+13.);
  vec2 v=(fract(grid)-.24-.52*vec2(hash(id),hash(id+42.)))*cell;
  float rad=size*(.28+.72*r*r);
  float d=length(v);
  float a=S(rad+.23,rad-.16,d)*step(hash(id-17.),density);
  float h=dot(v,vec2(.36,.93))/rad;
  vec3 bead=mix(col*.49,softbox,.08+.72*S(.05,.67,abs(h)));
  bead+=vec3(.44)*bell(length(v+vec2(.22,.4)*rad),rad*.42);
  return mix(col,bead,a*.78);
}
vec3 syrup(vec2 q,float u,float h,float x,float ring,float grain){

  float heat=sat(.25+.003*x+.38*u+.085*grain);
  vec3 col=mix(amber*.67,gold,heat*.76);
  col+=vec3(.13,-.011,0.)*S(-100.,-208.,q.x);
  float stripe=u+.00012*(q.x+90.)+.035*ring+.007*grain;
  float lamp=S(-168.,-160.,q.x+u*6.)*band(.36,.84,.055,stripe);
  col=mix(col,mix(gold,softbox,S(-173.,-66.,q.x)*.77+.14*u),lamp);
  col+=vec3(.13,.09,.012)*bell(stripe-.37,.21)*S(-182.,-90.,q.x);
  col*=1.-.36*bell(u-.95,.052);
  col+=gold*.19*bell(u-.975,.024);
  col=mix(col,vec3(.48,.235,.03),.4*bell(h-1.2,1.25));
  col+=softbox*(.48*bell(h,.54)+.14*bell(h-2.4,.48));
  vec2 bp=vec2(x-6.*clockTime-8.*sin(.03*h+clockTime),h+clockTime*2.);
  if(h>1.){
    col=beads(col,bp,4.45,.94,.42);
    col=beads(col,bp*vec2(.78,.91)+vec2(-6.*clockTime,20.),7.1,1.43,.44);
    col=beads(col,bp*1.55,3.8,.54,.23);
  }
  float rr=3.35-2.1*S(47.,128.,x);
  vec2 foam=vec2(x-11.*clockTime,h-rr*1.12);
  float dx=mod(foam.x,8.)-4.;
  float seed=hash(vec2(floor(foam.x/8.),7.));
  float dist=length(vec2(dx+1.3*seed-.65,foam.y-1.6*seed))/(rr*(.49+.49*seed));
  float crown=(foam.y-1.6*seed)/(rr*(.49+.49*seed));
  vec3 foamColor=mix(col*.54,glass,.94*bell(crown+.62,.31)+.51*bell(crown-.75,.27));
  foamColor+=softbox*.42*bell(dist-.85,.16);
  col=mix(col,foamColor,S(1.13,.81,dist)*(.12+.82*seed));
  return col;
}
// Bent tube with a spherical leading cap. s is arc length from the
// vertical tangent, d is the signed transverse coordinate.
vec3 jet(vec3 bg,vec2 p){
  float R=flow.y, T=clockTime;
  float feed=S(.65,2.2,T);
  vec2 center=vec2(pose.x-5.+9.*S(0.,.85,T)+28.*(pose.w-1.),0.);
  center.y=levelAt(center.x)+R+13.*pose.w+16.*feed+14.*flow.w;
  vec2 v=p-center;
  // The surface slopes down from the lip into the vertical tangent.
  float run=max(0.,1.-v.x/R);
  v.y+=R*run*run/(.62+.38*run*run)*(.18+.26*feed);
  float theta=atan(min(-.0001,v.y),max(.0001,v.x));
  float s=v.y>0.?v.y:R*theta;
  float d=v.y>0.?v.x-R:length(v)-R;
  if(v.x<0.){
    s=-1.570796*R+v.x;
    d=-v.y-R;
  }
  float endS=flow.z<0.?flow.z*R:flow.z;
  float bend=S(-R*1.3,0.,s);
  float w=mix(10.*pose.w+3.*feed,9.+6.3*feed+4.4*flow.w,bend);
  float tail=S(0.,53.,s);
  w=mix(w,thinRadius*pose.w+.94*sin(2.05*T+.012*s),sqrt(tail));
  w+=9.6*bell(min(0.,s-endS),30.)*S(1.28,1.8,T);
  d+=max(0.,s)*(.047+.023*sin(T*2.4))+.85*sin(s*.055-T*3.)*tail;
  // Broaden the contact patch on the inside of the turn.
  d+=min(0.,d)*(-.245*feed*bell(s+4.,23.));
  float along=max(0.,s-endS);
  float radial=length(vec2(d,along))/w;
  float mask=S(1.+.68/w,1.-.68/w,radial)*S(-R*1.57-37.,-R*1.57-19.,s);
  mask*=S(2.,5.,p.y-levelAt(p.x)-.26*(p.x-pose.x));
  if(mask<.001)return bg;
  float x=d/w;
  float nz=sqrt(max(.0,1.-radial*radial));
  float cap=along/w;
  float rip=noise(vec2(x*3.,s*.077-T*4.));
  float line=s-8.*pose.w-3.*x+6.*(1.-nz)+1.4*rip;
  // Curved caustic where the far lip is refracted through the elbow.
  float fold=length(vec2((x+.89)*.84,(s+8.+5.*x)/w))+.08*rip;
  float clear=max(S(-3.,3.,line),S(1.12,1.48,T)*S(14.,1.,endS-s));
  vec3 honey=mix(amber,vec3(1.,.79,.18),.43+.19*sin(nz*5.+s*.083)+.20*rip);
  honey=mix(honey,softbox,.27*bell(x-.68,.12)+.08*bell(x+.63,.09));
  honey=mix(honey,glass,.51*bell(x-.58,.135)*S(4.,-21.,s));
  honey+=softbox*.16*bell(x-.39+.075*sin(s*.27),.07)*S(6.,-11.,s);
  honey*=1.-.21*bell(fold-.55,.17);
  honey+=softbox*(.19*bell(fold-.66,.068)+.11*bell(fold-.39,.09)+.23*bell(line+4.,1.5));
  vec3 transparent=mix(vec3(.07,.084,.10),vec3(.44,.38,.24),.17+.21*rip+.49*bell(line,20.));
  transparent+=glass*(.29*bell(x-.31,.28)+.25*cap);
  vec3 col=mix(honey,transparent,clear);
  col=beads(col,vec2(d,s-57.*T-12.*T*T),4.8,1.06,.54*mix(.28,1.,clear));
  col+=glass*(.79*bell(radial-.80,.105)+.43*bell(radial-.94,.056))*(.16+.84*clear);
  col+=softbox*(.48*bell(line,1.26)+.39*bell(x+.56,.075)*clear+.29*bell(cap-.78,.13));
  col=mix(col,softbox,(.21+.15*x)*S(.91,1.,radial));
  return mix(bg,col,mask);
}
// Revolved neck profile. The raised retaining band and rolled mouth
// redirect the strip lights and displace the visible liquid boundary.
float profile(float x){
  float dx=min(0.,x+66.);
  return shape.x+shape.y*dx*dx+12.*band(-shape.w-12.,-shape.w+11.,7.,x)
         +3.2*band(-34.,-.5,4.,x);
}
vec3 neck(vec3 bg,vec2 p,vec2 q){
  float x=q.x;
  for(int i=0;i<3;i++){
    float r=profile(x);
    x=q.x+shape.z*sqrt(max(0.,r*r-q.y*q.y));
  }
  float r=profile(x);
  float u=clamp(q.y/r,-1.,1.);
  float z=sqrt(max(0.,1.-u*u));
  float rim=q.x+shape.z*65.*sqrt(max(0.,1.-pow(clamp(abs(q.y)/65.,0.,1.),2.)));
  float cover=S(.74,-.74,abs(q.y)-r)*S(.75,-.75,rim);
  if(cover<.001)return bg;
  float slope=(profile(x+.4)-profile(x-.4))*1.25;
  vec3 n=normalize(vec3(-slope,u,z));
  vec3 ray=reflect(vec3(0.,0.,-1.),n);
  float ring=band(-shape.w-11.,-shape.w+10.,4.,x);
  float lip=S(-37.,-28.,x);
  float molded=max(lip,ring);
  float g=noise(q*.074)+.38*noise(q*.42)+.17*noise(q*1.3)-.775;
  float y=u+g*(.012+.092*molded)+.04*ray.x;
  float h=p.y-levelAt(p.x)+ring*2.6+ray.x*3.6
          -lip*(.39*x+4.)+g*(.41+1.2*molded);
  float wet=S(-.65,.7,h);
  float panel=band(-.97,-.728,.032,y);
  vec3 dry=mix(backdrop*.54,vec3(.38,.36,.39),S(-.21,-.88,y));
  dry=mix(dry,glass,.85*panel);
  dry+=glass*(.34*bell(y+.79,.025)+.32*bell(y+.665,.023));
  dry+=vec3(.29,.22,.18)*bell(y+.40,.08)*molded;
  dry=mix(dry,glass,.41*bell(h+6.,6.));
  dry+=glass*(.46*bell(h+2.,1.25)+.39*bell(h+.7,.45));
  vec3 liquid=syrup(q,u,h,p.x/pose.w,ring,g);
  vec3 col=mix(dry,liquid,wet);
  // Transmitted image of the flags and warm floor in the heavy glass.
  vec3 base=mix(vec3(.25,.14,.045),gold,.39+.33*ring+.23*g);
  base=mix(base,softbox,S(.28,.81,y)*(.78-.57*ring));
  base=mix(base,vec3(.24,.17,.10),.93*bell(y-.914,.074));
  base+=glass*.76*bell(y-.968,.024);
  col=mix(col,base,wet*molded*(.53+.44*S(.12,.71,y)));
  col*=1.-.42*abs(ray.x)*(.36+.64*wet);
  float shine=bell(y-.723,.12)*(.38+.37*sin(x*.39+g*1.9+1.8*flow.w));
  col+=glass*molded*(shine*.37+.067*bell(y-.57,.26));
  float rough=g*molded;
  // Fine variations in the rolled glass scatter the softbox reflection.
  float fleck=noise(q*vec2(.95,.56)+ray.xy*3.)-.5;
  col+=glass*molded*(.066*fleck+.047*g)*(.42+.58*abs(y));
  col+=softbox*molded*wet*.19*bell(y-.77+.055*g,.031);
  float spec=bell(ray.x-.82,.13)+.74*bell(ray.x+.84,.12);
  col+=glass*spec*(.06+.22*(1.-wet)+.20*abs(u));
  col+=glass*(.28+.42*rough)*bell(y+.57,.038)*molded*(1.-wet);
  col+=glass*molded*(1.-wet)*(.08+.33*rough)*S(-.25,-.95,y);
  float seam=x+shape.w;
  col+=glass*(bell(seam+11.,.77)+bell(seam-10.,.88))*(.15+.45*(1.-wet));
  col+=softbox*(.41*bell(seam+8.,.52)+.23*bell(seam-6.,.57))*abs(y);
  col=mix(col,glass,.41*bell(rim+2.,1.24));
  col+=softbox*.46*bell(rim+.69,.61);
  col+=glass*(.45-.29*wet)*bell(abs(q.y)-r+1.,.82);
  return mix(bg,col,cover);
}
void main(){
  vec2 p=(vec2(gl_FragCoord.x,gate.y-gl_FragCoord.y)-gate*.5)*(400./gate.x)+vec2(200.,112.5);
  float grain=hash(gl_FragCoord.xy)-.5;
  float l=sat(1.04-p.x*.00183-p.y*.0025+.24*noise(p*.014)+.12*noise(p*.033));
  vec3 col=mix(shadow,backdrop,l);
  col+=vec3(.015,.001,.009)*bell(p.x-213.,104.)*bell(p.y,86.);
  float a=pose.z;
  vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*(p-pose.xy)/pose.w;
  // Far side of the elliptical opening.
  float arc=shape.z*65.*sqrt(max(0.,1.-pow(min(1.,abs(q.y)/65.),2.)));
  float edge=q.x-arc;
  float rear=S(.45,-.45,edge)*S(65.4,64.6,abs(q.y))*S(-16.,-13.,q.x);
  vec3 inside=col*.65+vec3(.039,.036,.033);
  inside+=mix(vec3(.52,.29,.11),glass,S(-63.,-25.,q.y))*
          (.58*bell(edge+1.9,1.72)+.24*bell(edge+4.,2.1));
  inside+=glass*.22*bell(edge+.63,.5);
  float pool=p.y-levelAt(p.x)-4.-.67*(q.x+arc);
  vec3 farLiquid=mix(amber,gold,.45+.13*sin(.21*q.y+.36*q.x)+.14*noise(q*.13));
  farLiquid+=glass*(.27*bell(edge+2.,2.)+.56*bell(pool,2.));
  inside=mix(inside,farLiquid,S(-2.,2.,pool));
  col=mix(col,inside,rear);
  col=jet(col,p);
  col=neck(col,p,q);
  gl_FragColor=vec4(clamp(col+.012*grain,0.,1.),1.);
}
`;
