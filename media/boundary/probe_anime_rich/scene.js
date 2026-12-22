const CONFIG = {
  frameWidth:400, eyeLine:88, motes:42, sun:[350,26], push:0.242, skyPush:0.095,
  wind:[[0,.03],[.42,.32],[.86,1],[1.32,.53],[1.81,.97],[2.22,.6],[2.7,.12],[3.16,.31],[3.62,.56],[4.12,.2],[4.52,.12],[5,.035]],
  blinks:[1.50,3.83], breath:[3.95,4.53],
  // Two cubic centerlines, specified by their handles and free end.
  farTail:[
    [0,106,68,126,120,115,172],[.46,110,68,138,83,144,117],
    [.92,96,67,111,113,147,82],[1.36,97,59,127,62,154,80],
    [1.84,93,68,114,114,147,84],[2.33,94,88,119,135,144,141],
    [2.8,77,100,90,146,109,174],[3.59,78,94,105,141,134,151],
    [4.1,77,107,94,143,119,176],[5,68,108,98,156,103,184]
  ],
  nearTail:[
    [0,56,101,58,138,53,206],[.43,61,103,80,134,75,187],
    [.94,74,108,105,129,134,122],[1.42,72,104,98,122,138,142],
    [1.89,72,112,104,146,139,159],[2.4,60,108,80,152,92,184],
    [2.84,55,108,67,145,66,188],[3.68,56,103,78,147,97,172],
    [4.28,59,107,62,151,64,188],[5,54,112,58,146,57,187]
  ],
  ink:'#291c23', hair:'#2c2323', deep:'#11121e', light:'#835746',
  scarf:'#b53635', fold:'#681e29', coat:'#766038',
  cloud:['#424570','#696388','#a48694','#e6aa92','#ffce9e','#ffe7b9','#fff9d8'],
  seed:827
};
const K=CONFIG, {sin,cos,PI,hypot}=Math;
let c,sky,W,H;
const clamp=x=>Math.max(0,Math.min(1,x)), mix=(a,b,f)=>a+(b-a)*f;
function smooth(a,b,t){let u=clamp((t-a)/(b-a));return u*u*(3-2*u)}
function track(keys,t){
 let i=0;
 while(i<keys.length-2 && t>keys[i+1][0])i++;
 // Cubic Hermite interpolation keeps the cloth moving through each pose.
 const a=keys[i],b=keys[i+1],dt=b[0]-a[0],u=clamp((t-a[0])/dt);
 const prev=keys[i-1]||a,next=keys[i+2]||b;
 return a.slice(1).map((x,j)=>{
  const k=j+1,incoming=(b[k]-prev[k])/(b[0]-prev[0]);
  const outgoing=(next[k]-x)/(next[0]-a[0]);
  return mix(x,b[k],u*u*(3-2*u))+u*(1-u)*dt*((1-u)*incoming-u*outgoing)
 });
}
function path(d,f,s=null,w=.85){
 let p=typeof d==='string'?new Path2D(d):d;
 if(f){c.fillStyle=f;c.fill(p)}
 if(s){c.lineWidth=w;c.strokeStyle=s;c.stroke(p)}
 return p
}
function oval(x,y,a,b,f,s,w){
 let p=new Path2D();p.ellipse(x,y,a,b,0,0,2*PI);return path(p,f,s,w)
}
function grad(y,h,...colors){
 let g=c.createLinearGradient(0,y,0,h);colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g
}
function paintSky(random){
 const plane=document.createElement('canvas'),n=plane.width=1800,m=plane.height=1080;
 const brush=plane.getContext('2d'),im=brush.createImageData(n,m),data=im.data;
 const table=Float32Array.from({length:65536},()=>random()-.5);
 function noise(x,y){
  let i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;
  u*=u*(3-2*u);v*=v*(3-2*v);
  let row=256*(j&255),k=row+(i&255),next=row+((i+1)&255);
  return mix(mix(table[k],table[next],u),mix(table[k+256&65535],table[next+256&65535],u),v)
 }
 function fb(x,y){
  let sum=0,a=1;
  for(let i=0;i<7;i++){
   sum+=a*noise(x,y);let q=1.66*x+1.3*y;y=1.66*y-1.3*x;x=q;a*=.565
  }
  return sum
 }
 const rgb=s=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16));
 const cloud=K.cloud.map(rgb), blue=['#498cc4','#70b0df','#a1bdd6'].map(rgb);
 // Billows are unions of turbulent lobes. Each bank has its own sunlight falloff.
 const banks=[
 [165,76,[[11,217,59],[89,224,54],[167,218,37],[315,239,31],[355,234,35],[402,225,38]]],
 [81,101,[[-8,146,43],[29,130,42],[58,147,42],[95,154,37],[122,154,28],[150,175,32]]],
 [5,136,[[263,90,25],[298,66,43],[322,98,46],[346,38,37],[383,57,55],[425,104,83],[369,119,52],[304,83,36]]],
 [-49,108,[[-17,14,59],[38,2,55],[76,16,38],[111,32,23],[134,35,12]]]
 ];
 for(let j=0;j<m;j++)for(let i=0;i<n;i++){
  const x=i/4-25,y=j/4-21,k=(j*n+i)*4;
  const a=fb(x/32,y/27),b=fb(x/14+67,y/14),e=fb(x/6,y/5+94);
  const X=x+12*b+7*a,Y=y+12*a+3*e;
  let h=clamp((y+20)/264)*1.68,l=h|0;
  let haze=37*Math.exp(-((x-362)**2+(y-53)**2)/7100)+a*5+16*Math.max(0,fb(x/49,(y-.43*x)/3)-.37);
  for(let q=0;q<3;q++)data[k+q]=mix(blue[l][q],blue[l+1][q],h-l)+haze;
  for(let z=0;z<banks.length;z++){
   let [top,span,lobes]=banks[z],d=-100,rim=0;
   for(let r=0;r<lobes.length;r++){
    let [cx,cy,R]=lobes[r],dx=X-cx,dy=Y-cy;
    const depth=(R*R-dx*dx-dy*dy)/(2*R);
    d=Math.max(d,depth);
    // Preserve upward-facing edges where adjacent cloud lobes overlap.
    if(depth>0)rim=Math.max(rim,clamp((.38*dx-dy)/R)*smooth(0,3,depth)*(1-smooth(3,19,depth)))
   }
   if(d<-4)continue;
   let light=(1-(Y-top)/span)*6.45 + a*1.28+b*.75+e*.35+rim*1.16+.48*cos(X*.063+Y*.038+a)+.55*Math.exp(-Math.abs(d)/5);
   if(z===3)light-=1.65;
   light=Math.min(5.999,Math.max(0,light));
   let idx=light|0,alpha=smooth(-4,2,d)*(.74+.26*smooth(0,4,light))*(z===0?.73:1);
   for(let q=0;q<3;q++)data[k+q]=mix(data[k+q],mix(cloud[idx][q],cloud[idx+1][q],light-idx),alpha)
  }
  let grain=(random()-.5)*5;
  for(let q=0;q<3;q++)data[k+q]+=grain;
  data[k+3]=255
 }
 brush.putImageData(im,0,0);return plane
}
export async function setup(ctx){
 W=ctx.width;H=ctx.height;
 const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
 canvas.style.cssText='display:block;width:100%;height:100%';ctx.stage.replaceChildren(canvas);
 c=canvas.getContext('2d'); c.lineJoin=c.lineCap='round';
 sky=paintSky(ctx.seededRandom(K.seed))
}
function ribbon(t,front){
 let [a,b,d,e,x,y]=track(front?K.nearTail:K.farTail,t);
 let A=front?34:45,B=front?68:80;
 function pt(u,v){
  let r=1-u,dx=r*r*(a-A)+2*r*u*(d-a)+u*u*(x-d),dy=r*r*(b-B)+2*r*u*(e-b)+u*u*(y-e);
  let amp=(front?20:17)*(1+.09*sin(u*6-t*5))*v/hypot(dx,dy);
  return [r**3*A+3*r*r*u*a+3*r*u*u*d+u**3*x-dy*amp,r**3*B+3*r*r*u*b+3*r*u*u*e+u**3*y+dx*amp]
 }
 function band(f,g,color,edge){
  let p=new Path2D();
  for(let i=0;i<=64;i++)p.lineTo(...pt(i/64,f(i/64)));
  for(let i=64;i>=0;i--)p.lineTo(...pt(i/64,g(i/64)));
  p.closePath();path(p,color,edge)
 }
 for(let i=0;i<20;i++){
  const v=i/10-.95,[p,q]=pt(1,v),l=20+4*sin(i*64)+2*sin(t*7+i);
  const ang=Math.atan2(y-e,x-d)+v*.28+.16*sin(t*6+v*4);
  const dx=cos(ang)*l,dy=sin(ang)*l,bend=2.5*sin(t*6+v*5);
  const strand='M'+pt(.98,v)+' Q'+[p+dx*.6,q+dy*.6+bend]+' '+[p+dx,q+dy+3+bend];
  path(strand,null,'#511728',1.96);
  path(strand,null,front?'#d5483c':'#bd3936',1.34)
 }
 band(()=>-1,()=>1,front?grad(59,136,'#912536','#c93e35',K.scarf):grad(65,112,'#b63636','#842331'),K.ink);
 band(()=>-.98,u=>front?-.98+.68*(1-smooth(.02,.54,u)):-.43-.46*u,front?K.fold:'#b73835');
 band(()=>-.97,u=>-.97+.084*sin(PI*u),'#ed6450');
 band(()=>.97,u=>.97-(front?.25:.38)*(1-smooth(.1,.83,u)),K.fold);
 band(()=>.74,u=>.68+.06*cos(2*PI*u),'#56112455');
 band(()=>.68,u=>.66+.02*cos(2*PI*u),'#ffbe8866');
 for(let i=0;i<2;i++){
  let p=new Path2D();
  for(let j=0;j<=28;j++)p.lineTo(...pt(.93+i*.032,j/14-1));
  path(p,null,'#ffaf7055',.55)
 }
}
function jacket(){
 const line=K.ink;
 path('M-103 180 Q-98 102 -88 91 L-79 86 Q-81 78 -72 78 L-70 72 L-40 58 L42 56 L72 72 Q85 73 83 82 Q98 85 100 180Z',K.coat,line,1.3);
 path('M-101 173 Q-96 95 -86 91 L-79 86 L-78 80 L-64 74 L-27 58 L14 84 L-2 133 L-45 113 L-60 106 L-54 86 Q-73 77 -86 97 L-84 124 L-70 164Z','#40382c');
 path('M-88 93 Q-80 82 -73 86 Q-72 76 -65 80 M-78 86 Q-76 80 -72 83 M62 77 Q80 73 80 84 Q85 82 90 90 M-17 154 Q-10 128 16 112 M-71 160 L-65 110 L-59 162 M70 112 L79 83',null,line,.85);
 path('M-68 153 L-65 104 L-61 139 L-60 172Z','#332924');
 path('M-25 43 L24 41 L38 78 L0 125 L-44 76Z','#272331',line);
 path('M-41 61 L3 118 L-7 130 Q-22 119 -51 111 L-43 85 L-70 72Z','#947443',line);
 path('M-46 91 L-47 108 Q-19 116 0 128 L-10 113Z','#5b4326');
 path('M51 67 L-15 146 Q-8 121 29 96Z','#654a2a',line);
 path('M-13 144 Q-2 124 22 98 L47 83 L49 121 Q17 125 -13 144Z','#927441',line);
 path('M-47 98 L-48 107 Q-19 116 -8 123 M-8 138 Q8 119 46 115',null,line,.7);
 path('M-8 168 L67 75 Q77 77 79 82 L16 170Z','#783a29',line);
 for(let [x,y] of [[-39,103],[23,111]]){
  oval(x,y,4.6,4.3,'#b49a5a',line,.7);oval(x,y,.98,1.55,line);oval(x-1.3,y-2.4,1.3,.5,'#f7ce7d')
 }
 path('M-20 35 L18 34 L24 67 L-19 69Z','#be7759',line)
}
function collarBack(){
 c.save();c.translate(0,9);
 path('M-49 54 Q-56 32 -40 34 Q3 28 47 35 Q57 36 52 53 Q61 56 65 69 Q63 78 41 89 L10 105 Q-12 115 -31 102 Q-50 85 -60 68 Q-64 59 -49 54Z',K.fold,K.ink,1.15);
 path('M-43 37 Q-19 42 7 53 L-25 64 Q-37 53 -43 37','#92302f');
 path('M-34 47 Q-29 42 -4 56 L-28 63 Q-39 52 -34 47','#cd4338');
 c.restore()
}
function collarFront(){
 c.save();c.translate(0,9);
 path('M53 53 Q63 60 64 70 Q56 80 34 84Z','#a82e30',K.ink);
 path('M-47 65 Q-33 61 -16 57 Q23 50 48 36 Q57 35 51 53 Q57 62 40 82 Q16 106 -5 105 Q-20 105 -36 83 Q-22 88 12 76 Q-12 82 -40 76 Q-49 70 -47 65Z',grad(40,104,'#d54a40','#b83534','#bc3934'),'#511b27',.72);
 path('M-41 75 Q-9 83 28 68 Q-14 91 -35 82 L-22 98 Q-38 87 -41 75 M51 52 Q50 63 42 71 Q49 60 51 52','#681c29');
 path('M-43 65 Q10 57 47 37 Q27 51 -43 65','#fa7960');
 path('M-51 54 Q-45 59 -33 60 M39 83 L53 73 M-37 82 Q-11 91 27 68',null,'#4c1922',.72);
 path('M-38 71 Q12 66 44 45 Q21 66 -38 71 M-25 91 Q12 90 36 71 Q19 89 -25 91','#ff98723b');
 path('M42 39 Q56 30 51 52 Q51 35 42 39 M54 55 Q63 61 64 70 L60 64Z','#ffb370');
 for(let i=0;i<105;i++){
  let x=-37+74*((i*.618034)%1),y=69-.24*x-.002*x*x+5*sin(i*37);
  path('M'+x+' '+y+'l1.1 -.35',null,i%3?'#ffcca032':'#6a15272e',.34)
 }
 c.restore()
}
function eye(side,open,wide){
 c.save();c.scale(side,1);c.translate(21,0);c.scale(.87,.86);
 const h=(6+wide)*open,shut=(1-open)*2.1;
 path('M-11 -11 Q1 '+(-15-wide*2)+' 12 -10 Q2 '+(-18-wide*2)+' -10 -13Z','#582e26');
 path('M-9 -6 Q0 '+(-11.5*open-1)+' 10 -6',null,'#ae6849',.52);
 c.translate(0,shut);
 const lid='M-10 .3 Q-6 '+(-h*1.36+shut)+' 3 '+(-h*1.12+shut*.63)+' Q8 '+(-h+shut*.4)+' 11 -1';
 if(open>.012){
  c.save();
  c.clip(path(lid+' Q8 '+(h*1.41+shut)+' -2 '+(h*1.08+shut*.64)+' Q-8 '+(h*.85+shut)+' -10 .3','#fff2d6'));
  oval(-.32,-.75,5.97,7.45,grad(-6,6,'#30191a','#8c4815','#ffc634'),'#4c2413',.85);
  oval(-.25,-1.2,2.76,4.24,'#321818');
  path('M-4 1 Q-3 6 2 5 Q-3 7 -4 1','#fff18c');
  path('M-11 -10 H12 V-1 Q0 -5 -11 0Z','#572d383a');
  oval(2.95*side,-3.22,1.45,1.34,'#fffcf0');
  oval(-3*side,2.48,.83,.94,'#fff3a4');
  oval(.53,3.8,.63,.48,'#ffe983');
  c.restore()
 }
 path(lid+' L13 -3 L11 -3.2 Q7 '+(-h-3+shut)+' 1 '+(-h*1.12-2.2+shut)+' Q-7 '+(-h*1.29-1.3+shut)+' -10 .3','#341b20','#311c1c',.48);
 if(open>.5)path('M5 '+h+' Q8 '+(.87*h)+' 9 '+(.54*h),null,'#9b513b',.52);
 c.restore()
}
function face(t){
 const wide=smooth(...K.breath,t);
 let open=1;
 for(const at of K.blinks)open*=1-smooth(at-.105,at,t)+smooth(at+.018,at+.17,t);
 for(let s of [-1,1]){
  c.save();c.scale(s,1);path('M32 5 C45 -16 50 13 36 23 L32 22Z',s===1?'#e7a671':'#995850',K.ink);
  path('M38 15 Q44 2 40 5',null,'#994f40',1);c.restore()
 }
 const skin='M-37 -24 Q-35 -59 0 -54 Q41 -53 36 -5 L34 18 Q33 30 22 40 Q12 49 2 53 Q0 54 -4 52 Q-19 44 -30 31 Q-36 24 -37 -24Z';
 c.save();c.clip(path(skin,grad(-36,54,'#e5a476','#ffd39a','#f5c592'),K.ink,1.15));
 path('M-41 -44 L39 -50 L40 36 L28 46 Q35 23 31 -6 L14 -30 L20 -14 L6 -29 L10 -5 Q-1 -19 -6 -35 Q-9 -24 -17 -14 L-13 -32 Q-24 -18 -26 -8 L-26 -17 Q-36 8 -23 36 L-44 22Z','#bc724d99');
 path('M-38 -28 Q-34 14 -27 26 L-12 46 L-34 35Z','#914d46');
 for(let s of [-1,1]){
  let g=c.createRadialGradient(s*25,13,0,s*25,13,12);g.addColorStop(0,'#ff926239');g.addColorStop(1,'#ff996600');oval(s*25,13,13,13,g);
  eye(s,open,wide)
 }
 path('M-2.4 21 l1.3 .8 M2 21.7 l.63 -.53',null,'#9a533c',.66);
 oval(.5,18.7,1,.59,'#fff3c7');
 path('M-7 33 Q0 '+(31.55-wide*.6)+' 7 33 Q0 '+(32.9+wide*1.5)+' -7 33','#a2543c','#874332',.49);
 oval(0,37,2.4,.56,'#cb865e');
 c.restore()
}
function backHair(t,w){
 const k=K.ink;
 path('M-28 44 C-52 31 -58 -40 -31 -60 Q-25 -68 -18 -68 C6 -88 46 -65 49 -23 Q58 23 31 47 L34 38 L25 52 L19 49 L-22 47 L-38 27Z',K.deep,k);
 let sw=3*sin(t*5);
 path(`M-40 -39 Q-48 12 ${-46+sw+w*11} 39 L-40 25 Q-39 38 -29 44 Q-38 19 -33 -29`,K.deep);
 // The higher locks catch the gust first. Lower strands trail the ear.
 for(let i=0;i<7;i++){
  const f=i/6,g=track(K.wind,t-.12+.17*f)[0];
  const flutter=sin(7*t-2.4*i);
  const x=35+12*f+g*(25+22*f+8*sin(i*4))+2*flutter;
  const y=46-11*f-g*(16+28*f)+3*cos(6*t+i*2);
  const dx=4+g*(10+3*flutter),dy=17-10*g+5*sin(i*5+t*6);
  const tone=i<2?K.deep:i<4?'#211c21':K.hair;
  path(`M19 -52 C49 -48 ${x-dx} ${y-dy} ${x} ${y} Q${x-10} ${y-3+3*g} 32 ${8-19*f}Z`,tone,'#181520',.65);
  if(i>=4)path(`M35 -35 Q${x-dx-6} ${y-dy} ${x} ${y} Q${x-15} ${y-6} 35 -35`,'#92533e25')
 }
}
function fringe(t,w){
 let a=w*15+1.7*sin(6*t),b=w*9;
 let hair=grad(-75,25,'#372a25',K.hair,'#191820');
 const cap=`M-19 -67 C2 -85 39 -71 48 -32 Q51 -18 ${53+a*1.85} ${22-a*2.9} Q${44+a} ${16-a*1.6} 39 -9 Q${41+a} 8 ${35+a} ${32-a} Q37 23 33 -3 Q31 -11 ${12+b} -34 L${21+a} ${-14-b*.7} Q${10+b} -22 3 -40 Q${9+b} -26 ${9+a} ${-2-b*1.4} Q${-2+b} -21 -8 -45 Q-9 -29 ${-11+a} -16 L-12 -40 Q-24 -22 ${-27+b} -6 L-26 -21 Q-36 -7 -32 15 L${-27+b} 33 Q-38 23 -39 2 Q-48 -45 -19 -67Z`;
 path(cap,hair,'#19141b',.95);
 c.save();c.clip(new Path2D(cap));
 path('M-31 -54 Q-47 -2 -28 16 L-21 36 L-46 34 L-50 -58Z','#111320');
 path('M6 -60 Q14 -59 24 -59 Q35 -59 32 -67 L53 -50 L55 -38 Q46 -49 34 -49 Q22 -49 13 -54 L10 -58 L8 -56Z',K.light);
 path('M1 -61 Q4 -60 5 -56 Q2 -57 1 -61 M-28 -57 L-32 -48 L-30 -54Z','#a77253');
 path('M27 -47 Q47 -37 55 -26 Q41 -39 27 -47 M-19 -61 Q-36 -44 -37 -16 Q-39 -44 -19 -61','#48332b');
 c.restore();
 path(`M-7 -56 Q-8 -27 ${-4+a*.7} -11 M-16 -45 Q-24 -28 ${-23+b} -14 M0 -50 Q8 -32 ${16+a} ${-17-b} M18 -42 Q35 -20 ${39+a} ${1-b} M-37 -22 Q-39 13 ${-33+b} 28`,null,'#1c161b',.62);
 path(`M-33 -19 Q-39 13 ${-27+b} ${35-b} Q-42 19 -39 -4 Q-38 -16 -33 -19 M35 -16 Q${39+a} 7 ${39+a} ${27-a} Q34 16 35 -16`,'#1b1820');
 let x=43+45*w,y=23-40*w+4*sin(t*6);
 path(`M33 -52 C53 -28 ${x-23} ${y-8} ${x+5} ${y} Q${x-15} ${y+1} 43 -24Z`,'#2d2221');
 path(`M34 -53 Q47 -39 52 -23 Q${x-9} ${y-12} ${x+7} ${y+3} M-34 -54 Q-51 -36 ${-50+sin(t*6)*3} 10`,null,'#231a22',.49);
 path('M-2 -74 Q31 -78 46 -41 Q29 -72 -2 -74','#e99b57aa');
 path(`M34 -51 Q47 -39 52 -23 Q${x-9} ${y-12} ${x+7} ${y+3}`,null,'#ffba7288',.44);
 path(`M-12 -67 Q-38 -52 -44 -9 M29 -56 Q51 -25 ${x+11} ${y+6}`,null,'#492931',.45)
}
function hill(t,w){
 // Distant blue ridges and a windward strip of sunlit grass.
 path('M-12 201 L18 190 L26 192 L54 181 L71 183 L98 174 L185 201 L305 204 L372 189 L416 194 V240 H-12Z','#64639188');
 path('M-12 210 Q55 195 134 214 L265 225 Q368 202 416 207 V240 H-12Z',grad(202,230,'#c49b59','#695241'));
 for(let i=0;i<290;i++){
  const x=i*1.48-8+sin(i*33),y=233+4*sin(i*28);
  const h=22+8*sin(i*73)+5*cos(i*33),dx=.63*h*(.42+.71*w+.25*sin(5*t-x*.09));
  path(`M${x} ${y} q1 ${-.6*h} ${dx} ${-h} q${3-dx} ${.4*h} 2 ${h}`,i%3?'#a9794199':'#f6cb74aa')
 }
}
function sunlight(t,w){
 const [sx,sy]=K.sun,x=sx-4*t,y=sy+2*t;
 const glow=c.createRadialGradient(x,y,0,x,y,198);
 glow.addColorStop(0,'#fff3b7ab');
 glow.addColorStop(.52,'#ffb86740');
 glow.addColorStop(1,'#ff966000');
 c.save();
 c.globalCompositeOperation='screen';
 c.globalAlpha=.4+.13*w;
 oval(x,y,198,198,glow);
 for(let i=0;i<K.motes;i++){
  const phase=i*32.57,depth=.6+.35*cos(i*41);
  const px=(i*168.27+t*(24+28*depth)+6*sin(phase+2*t)+7*w)%440-20;
  const py=246-(i*91.74+t*16*depth)%254-4*sin(phase+t*2)-6*w;
  const fade=smooth(0,15,py)*smooth(230,204,py)*smooth(35,88,Math.abs(px-198));
  c.globalAlpha=fade*(.48+.3*sin(phase+4*t));
  oval(px,py,depth*(1.1+1.7*w),depth*.86,'#fff4b4')
 }
 c.restore()
}
export function renderAt(t){
 const progress=t/5,move=mix(progress,smooth(0,1,progress),.44);
 const z=1+K.push*move,sz=1+K.skyPush*move;
 const w=track(K.wind,t)[0],breathing=sin(3.5*t);
 const scale=W/K.frameWidth;
 c.setTransform(scale,0,0,scale,0,(H-228*scale)/2);
 c.save();
 c.translate(200+2.8*t,110-2*t);c.scale(sz,sz);
 c.drawImage(sky,-225,-131,450,270);c.restore();
 c.save();
 c.save();c.translate(0,22+5*move);hill(t,w);c.restore();
 c.translate(200-7*move,K.eyeLine+4*sin(PI*progress)-4*move);c.scale(z,z);
 c.translate(0,.74*breathing);
 ribbon(t,false);
 c.save();c.translate(0,7);jacket();c.restore();
 collarBack();
 c.save();c.translate(w*1.35,-.55*breathing);c.rotate(-.019*w+.009*sin(2.5*t));
 backHair(t,w);face(t);fringe(t,w);c.restore();
 ribbon(t,true);collarFront();
 c.restore();
 sunlight(t,w);
}
