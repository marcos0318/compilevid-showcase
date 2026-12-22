// The vaulted walk | coordinates in an 800 x 456 layout
const CONFIG = {
  view: [800,456], vanishingPoint:[393,303], seed:3701,
  crestMargin:12,
  brake:1.41, plant:1.80, rise:2.61, settle:4.95,
  ink:'#101520', crimson:'#850d2d', scarlet:'#ed3046', wine:'#380e22',
  light:'#ffedbb', gold:'#dba34c',
  // time, collar x/y, apparent scale, foot baseline, stance half-width
  blocking:[
    [0,402,234,.42,364,18],[.45,408,221,.49,380,18],
    [.9,414,201,.59,402,19],[1.15,409,187,.64,418,22],
    [1.35,413,170,.75,435,24],[1.49,410,160,.84,444,29],
    [1.63,399,174,.91,448,47],[1.8,393,176,.96,448,62],
    [1.94,392,154,.985,448,62],[2.25,402,127,1,448,61],
    [2.7,401,106,1,448,60],[3.15,387,99,1,448,60],
    [3.6,378,97,1,448,60],[4.05,378,98,1,448,60],
    [4.5,386,95,1,448,60],[5,390,98,1,448,60]],
  // Each wing has a shoulder, crest, outside corner, hem tip, return and fold root.
  // x is measured outward on either side of the collar.
  wings:[
    [0, 50,20,89,95,124,218,130,246,76,262,49,135, 49,17,92,88,115,183,128,221,83,251,56,128],
    [.45, 54,20,99,82,117,173,119,242,61,249,55,121, 48,18,85,91,137,191,126,232,83,249,53,117],
    [.9, 61,14,122,71,188,123,181,204,103,240,46,127, 55,18,116,74,148,146,145,211,83,228,53,123],
    [1.35, 56,16,108,83,189,152,135,267,80,224,48,111, 52,15,106,98,169,212,96,250,65,222,47,119],
    [1.52, 61,5,103,40,153,114,114,212,63,182,54,91, 59,9,126,47,178,152,121,204,72,172,53,94],
    [1.8, 62,-84,82,-157,107,-58,102,29,62,23,40,7, 93,-202,220,-113,269,-27,242,22,184,-8,75,13],
    [2.02, 65,-140,138,-88,195,-7,171,55,85,34,41,9, 97,-210,228,-150,263,-74,213,1,127,15,58,35],
    [2.25, 72,-153,151,-60,222,23,211,52,125,48,46,21, 77,-162,233,-105,223,-30,146,14,64,61,40,27],
    [2.7, 96,-146,175,-39,238,55,247,114,143,75,46,25, 105,-100,207,-66,223,9,210,108,116,175,57,86],
    [3.15, 79,-81,138,-41,193,112,196,213,128,143,53,44, 105,-55,201,-4,216,54,190,124,99,220,47,97],
    [3.6, 79,-9,147,56,155,156,129,222,78,251,56,68, 84,13,184,65,207,110,147,202,8,250,50,106],
    [4.05, 55,24,116,117,159,211,144,249,32,261,55,93, 60,22,118,124,163,200,169,262,-16,251,39,123],
    [4.5, 53,22,108,161,148,261,142,308,26,256,51,112, 57,29,99,145,125,232,131,301,-4,257,46,144],
    [4.77, 53,24,101,163,143,262,138,279,29,298,52,112, 54,27,92,131,122,240,126,289,24,301,46,139],
    [5, 54,26,99,161,139,263,136,273,28,293,51,111, 53,25,91,139,124,247,129,282,31,295,45,123]
  ]
}
let c, canvas, background, particles
const {ink,crimson,scarlet,wine,light,gold}=CONFIG
const {sin,cos,PI}=Math
const clamp=x=>Math.min(1,Math.max(0,x)), mix=(a,b,f)=>a+(b-a)*f
function ease(a,b,t){let f=clamp((t-a)/(b-a));return f*f*(3-2*f)}
function sample(keys,t){
 let i=0
 while(i<keys.length-2 && t>keys[i+1][0])i++
 const a=keys[i],b=keys[i+1],p=keys[i-1]||a,q=keys[i+2]||b
 let f=clamp((t-a[0])/(b[0]-a[0]))
 return a.map((v,j)=>mix(v,b[j],f*f*(3-2*f))+.5*f*(1-f)*((1-f)*(b[j]-p[j])-f*(q[j]-v)))
}
function group(x,y,angle,sx,sy,draw){
 c.save();c.translate(x,y);c.rotate(angle);c.scale(sx,sy);draw();c.restore()
}
function path(d,fill,stroke,w=2){
 let p=typeof d==='string'?new Path2D(d):d
 if(fill){c.fillStyle=fill;c.fill(p)}
 if(stroke){c.strokeStyle=stroke;c.lineWidth=w;c.stroke(p)}
 return p
}
function line(d,color,w=2){path(d,null,color,w)}
function poly(a,...style){return path('M'+a.join(' ')+'Z',...style)}
function box(x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h)}
function oval(x,y,rx,ry,...style){let p=new Path2D();p.ellipse(x,y,rx,ry,0,0,PI*2);return path(p,...style)}
function gradient(x,y,X,Y,...colors){
 let g=c.createLinearGradient(x,y,X,Y)
 colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g
}
function clipped(p,fn){c.save();c.clip(p);fn();c.restore()}
function stonework(rand){
 const [vx,vy]=CONFIG.vanishingPoint
 box(0,0,800,456,gradient(0,0,0,370,'#171a22','#493e38','#213039'))
 // Receding barrel and lancet ribs
 function depth(s,fn){group(vx,vy,0,s,s,()=>{c.translate(-vx,-vy);fn()})}
 function vault(x,y,top){
 let h=y-top, r=vx-x
 return 'M'+x+' 450V'+y+'C'+x+' '+(y-h*.52)+' '+(vx-r*.65)+' '+(top+h*.19)+' '+vx+' '+top+' C'+(vx+r*.65)+' '+(top+h*.19)+' '+(786-x)+' '+(y-h*.52)+' '+(786-x)+' '+y+'V450'
 }
 for(let s of [1.39,.93,.69,.55,.46]){
  depth(s,()=>{
   const a=vault(137,108,-156)
   line(a,'#191921',42);line(a,'#56483b',35);line(a,'#302d2b',24)
   line(a,'#887056',11);line(a,'#3d3832',8)
   line(vault(155,110,-131),'#171b20',6)
   line(vault(159,110,-126),'#ae8a59',1.7)
   for(let side of [-1,1]){
    group(vx,0,0,side,1,()=>{
     line('M0 -155Q162 -53 239 110 M0 -74Q154 -53 252 114','#1c1c21',10)
     line('M0 -74Q154 -53 252 114','#786247',3)
     for(let j=0;j<9;j++)group(256*cos(j*.14),108-264*sin(j*.14),-j*.14,1,1,()=>line('M-14 0h30','#1c1b20',2))
    })
   }
  })
 }
 clipped(path(vault(282,218,100)+'Z',gradient(0,98,0,356,'#201f22','#524b40','#1d3037')),()=>{
  for(let j=0;j<20;j++)for(let i=0;i<6;i++)
   box(243+i*48+(j%2)*24,97+j*15,47,14,rand()>.5?'#16192430':'#ebbd780b')
 })
 // Nested reveals in the far wall keep the passage receding behind the runner.
 for(let [x,y,top] of [[313,247,150],[325,255,175],[337,263,200]]){
  let arch=vault(x,y,top)
  path(arch,gradient(0,top,0,346,'#181c25','#374148','#72807a'),'#161a21',10)
  line(arch,'#645745',5)
  line(arch,'#26262a',3)
 }
 // masonry on the two flanks
 const bays=[.46,.55,.69,.93,1.39,2.18]
 for(let side of [-1,1])group(vx,vy,0,side,1,()=>{
   const wall=poly([111,-137,480,-612,480,196,111,46],gradient(110,0,420,0,'#292a2b',side<0?'#53432f':'#746854','#444344'))
   clipped(wall,()=>{
    for(let j=-17;j<6;j++){
     let x=100-(j%2)*8
     while(x<490){
      let X=x*(1.15+rand()*.22),a=j*.081,b=a+.081
      poly([x,a*x,X,a*X,X,b*X,x,b*x],rand()<.5?'#ffe8ad0b':'#111a2521','#1b1c233d',1)
      line('M'+x+' '+(a*x+1)+'L'+X+' '+(a*X+1),'#ffdb9824',1)
      x=X
     }
    }
   })
   // Springing arches join each clustered pier to the ceiling.
   for(let s of bays.slice(0,-1)){
    group(0,0,0,s,s,()=>{
     if(s===bays[0]){
      box(238,-185,32,283,gradient(238,0,270,0,'#27252a','#81674a','#35302a'))
      for(let y of [-184,-174,83,92]){
       box(232,y,44,9,'#252326');box(232,y,44,3,'#967955')
      }
     }
     const rib='M254 -183 C254 -298 175 -402 0 -458'
     line(rib,'#17181c',46)
     line(rib,'#594a38',36)
     line(rib,'#302c28',26)
     line(rib,side<0?'#967448':'#67533e',12)
     line(rib,'#39332d',7)
     line('M233 -183 C233 -298 149 -390 0 -436','#b895605e',3)
     for(let k=0;k<9;k++){
      let u=k*.15
      line('M'+235*cos(u)+' '+(-183-252*sin(u))+'l'+38*cos(u)+' '+(-38*sin(u)),'#1d191974',2)
     }
    })
   }
   for(let j=1;j<bays.length;j++){
    let s=bays[j],a=254*bays[j-1],b=254*s,w=b-a
    if(side<0){
     let win=path('M'+a+' '+(-a*.13)+'L'+a+' '+(-a*.89)+'Q'+(a+w*.34)+' '+(-b*1.58)+' '+b+' '+(-b*1.12)+'V'+(-b*.13)+'Z',gradient(a,0,b,0,'#a58459','#ffe8ae','#fffde5'),'#2b2522',5*s)
     clipped(win,()=>{
      for(let k of [.37,.46])group(a+w*k,-(a+w*k)*.13,0,s,s,()=>{
       box(-6,-460,12,462,gradient(-6,0,6,0,'#8b6846','#d8bb85','#fff6cc'))
       for(let y of [-4,-9,-174,-180]) box(-9,y,18,4,'#b08d61')
      })
     })
     line('M'+a+' '+(-a*.89)+'Q'+(a+w*.34)+' '+(-b*1.58)+' '+b+' '+(-b*1.12),'#bb996b',3*s)
     poly([a,-a*.13,b,-b*.13,b,-b*.095,a,-a*.095],'#9d7953','#28262a',2)
     line('M'+a+' '+(-a*.13)+'L'+b+' '+(-b*.13),light,2)
    }
    if(j<5)group(b,0,0,s,s,()=>{
     poly([-25,-193,-39,-166,-42,86,-24,100],'#11151c77')
     box(-25,-202,51,309,gradient(-25,0,25,0,'#242429','#65503d','#a18359','#43392f'))
     for(let k=-4;k<3;k++)line('M-24 '+k*42+'h48','#241f2088',1.7)
     for(let k of [-18,-4,9]){
      box(k-6,-194,12,293,gradient(k-6,0,k+6,0,'#302c2b','#907351',side<0?'#f9d992':'#706451'))
      path('M'+(k-6)+' -169l-6 -20h24l-6 20Z','#917651','#302a24')
     }
     for(let [y,w] of [[-194,33],[-187,29],[-171,21],[80,21],[88,24],[101,30]]){
      box(-w,y,w*2,7,'#302c2a');box(-w,y,w*2,3,side<0?'#ceaa74':'#887557')
     }
    })
   }
   if(side>0){
    for(let [x,s] of [[176,.39],[228,.52],[302,.99],[363,1.22]]){
     group(x,x*.411,0,s,s,()=>{
      // Skewed lancet projections broken by tracery and mortar.
      const cast=path('M-21 5L-16 -133Q-16 -176 3 -211Q21 -182 19 -139L17 18Z',gradient(0,-212,0,5,'#f8d79b99','#ffeab9','#fffde7'))
      clipped(cast,()=>{
       line('M-17 -168Q16 -144 19 -99M20 -163Q-15 -132 -17 -108M0 -136L-4 18','#695339a6',5)
       for(let k=0;k<6;k++)line('M-27 '+(-14-k*36)+'l56 -8','#785a4259',1.7)
      })
     })
    }
   }
 })
 // Carved bosses cover the joints at the crown.
 for(let s of bays.slice(0,-1))group(vx,vy-458*s,0,s,s,()=>{
  path('M-21 -11L0 -24L21 -11L16 13L0 25L-16 13Z','#453a30','#17171b',4)
  path('M-16 -8L0 -18L-6 5L0 19L-13 10Z','#8c714b')
  oval(0,0,8,10,'#282526','#736047',2)
 })
 // flagstones and projected bands of light
 let floor=poly([0,456,266,349,511,349,800,455,800,465,0,465],gradient(0,349,0,456,'#222b34','#40505a','#635c54'))
 clipped(floor,()=>{
  for(let [y,h] of [[366,5],[382,9],[404,15],[434,23]]){
   poly([254,y-4,800,y+(y-335)*.46,800,y+h+(y-335)*.46,269,y+h-4],gradient(254,0,660,0,'#c6b99f00','#fff0c7','#fffbe5'))
  }
  let last=349
  for(let j=0;j<8;j++){
   let y=303+(last-303)*1.205
   for(let i=-8;i<8;i++){
    let m=(i+j%2*.5)*1.08
    let x=vx+m*(last-303),X=vx+m*(y-303)
    poly([x,last,x+(last-303)*1.08,last,X+(y-303)*1.08,y,X,y],rand()>.5?'#13182715':'#fbe2b80a','#13192588',1.2)
    line('M'+X+' '+(y-1)+'h'+(y-303)*.93,'#ffefca40',.9)
   }
   last=y
  }
 })
 for(let i=0;i<2200;i++){
  let x=rand()*800,y=rand()*456
  box(x,y,rand()*4+.4,rand()*1.6,rand()>.5?'#ffe8ab19':'#0b152028')
 }
 // Warm window light against the cool shade of the arcade.
 let shade=gradient(0,0,0,456,'#090e176b','#12152315','#10233544','#0d162000')
 box(0,0,800,456,shade)
 for(let i of [0,1,2]){
  let x=54+i*89,y=223+21*i
  poly([x,y-116+i*28,x,y,472+i*45,456,647+i*34,456],gradient(x,y,503,411,'#ffe7a640','#ffdf951d','#ffe7ae00'))
 }
 for(let [x,y,r] of [[98,163,144],[550,424,180],[712,355,172]]){
  let glow=c.createRadialGradient(x,y,0,x,y,r)
  glow.addColorStop(0,'#fff0b943');glow.addColorStop(1,'#ffe7a500')
  box(x-r,y-r,2*r,2*r,glow)
 }
 let g=c.createRadialGradient(406,243,110,400,234,485)
 g.addColorStop(0,'#0c142000');g.addColorStop(.62,'#060c1712');g.addColorStop(1,'#060c1778');box(0,0,800,456,g)
}
// Joint-to-joint drawing keeps the boots on their marks during the crouch.
function bone(x,y,X,Y,length,draw){
 group(x,y,Math.atan2(x-X,Y-y),1,Math.hypot(X-x,Y-y)/length,draw)
}
function leg(side,phase,run,ground,stance,squat,offset){
 let swing=sin(phase)*side, high=Math.max(0,swing)
 // The trailing heel recovers before the knee comes through.
 let tuck=Math.max(0,-side*cos(phase))**2
 let hip=side*24, ky=mix(215-39*squat,213-78*high+10*swing,run)
 let kx=side*mix(46+24*squat,19+10*high,run)
 let foot=side*stance+run*9*sin(phase+.8)+offset
 kx+=offset*.48
 let fy=ground-run*(87*tuck+105*high*high+7*(1-Math.abs(swing)))
 let ankle=foot-side*3, ay=fy-19
 let near=run*swing
 bone(hip,121,kx,ky,98,()=>{
  group(0,0,0,side*(1+.13*near),1,()=>{
   path('M-24 -4L19 -11Q31 14 23 50L17 79L21 90L13 106L-13 106L-19 87L-20 51Z','#1f2b32',ink,4)
   path('M-21 6L19 10L7 31L-2 70L13 82L-9 79L8 92L-13 96Z','#111b25')
   path('M22 13L22 47L14 71L16 36Z','#405056')
   if(side<0)line('M21 0Q30 19 22 50L17 76L21 87',light,3)
  })
 })
 bone(kx,ky,ankle,ay,106,()=>{
  group(0,0,0,side,1,()=>{
   path('M-16 -8L-4 -16L16 -9L19 15L12 33H-13Z','#202c34',ink,3)
   path('M-15 2L3 8L16 0L11 9L-4 15Z','#0e1721')
   path('M-20 15L19 14L17 55L12 84L15 93L11 108L-13 108L-17 95L-13 84L-18 53Z','#50312a',ink,4)
   path('M-19 24L6 25L-4 63L9 60L-6 73L8 76L-9 88L8 93L-13 98Z','#261e24')
   path('M14 31L8 70L4 62L9 36Z','#956041')
   path('M-20 13L19 11L22 33L-22 37Z','#71402b',ink,3)
   line('M-18 18L17 16M-18 41L15 37M-13 81L11 85M-13 94L11 98','#ad7544',2)
   path('M-16 19h10v12h-10Z','#302228',gold,2.6)
   if(side<0)line('M17 10L21 32L17 35L12 83L15 94',light,3)
  })
 })
 group(foot,fy,-side*run*tuck*.32,side*(1+.16*near),1,()=>{
  path('M-15 -23L11 -24Q12 -15 25 -12Q35 -10 32 -2L28 1H-15Z','#402923',ink,3.6)
  path('M0 -15L16 -15L28 -9L10 -10Z','#955f3a')
  line('M-14 -4H31','#17161d',4)
  if(side<0)line('M11 -23Q12 -15 25 -12L31 -8',light,2.6)
 })
}
function sleeve(x,y,X,Y,lit){
 bone(x,y,X,Y,68,()=>{
  path('M-17 1Q-14 -16 7 -13Q19 -8 17 16L13 41L16 48L12 71Q2 79 -12 69L-17 50L-13 41Z','#253340',ink,3.6)
  path('M-14 0L7 10L-3 37L10 31L-2 49L10 58L-10 54Z','#111d29')
  line('M-12 44L7 50M-9 27L8 32','#506062',2)
  if(lit)line('M15 4L12 38L16 47L12 64','#ffe7ac',3)
 })
}
function glove(x,y,angle){
 group(x,y,angle,1,1,()=>{
  path('M-10 -5L8 -5L13 7L9 19L0 22L-9 18L-6 10L-13 13Z','#b16a52',ink,3)
  path('M-6 13L2 9L9 12L7 18L0 19Z','#713d3c')
  line('M-6 15L1 12M0 18L5 15','#392432',1.6)
 })
}
function body(phase,run,flare){
 let push=-sin(phase)*run
 let ex=65-9*push+flare*15,ey=68-10*push
 let hx=68-24*push+flare*19,hy=122-78*Math.max(push,0)-flare*18
 sleeve(41,19,ex,ey,false);sleeve(ex,ey,hx,hy,false)
 glove(hx,hy,.28+push*.4)
 path('M-41 81L39 82L51 140L9 137L1 122L-6 144L-52 135Z','#c2a678',ink,4)
 path('M-36 93L-20 99L-31 132L-43 130ZM7 103L38 106L46 137L18 126Z','#806049')
 line('M-47 117L-52 134L-35 139',light,3)
 path('M-18 -7L-50 6L-44 53L-35 86L-39 107L-4 122L38 105L34 86L48 17L21 -5Z','#2b4147',ink,4)
 path('M-44 12L-10 35L-11 76L-3 118L-37 103L-33 87ZM10 31L45 15L32 90L37 105L0 117Z','#14232e')
 path('M-34 67L-11 76L1 103L-25 88Z','#405659')
 line('M-5 8L-3 112M-30 88L-7 97','#637570',1.6)
 for(let y=22;y<103;y+=11)oval(-6,y,1.6,1.6,gold)
 path('M-39 95L39 73L42 86L-37 110Z','#603d2f',ink,3)
 path('M10 83L25 79L28 92L13 96Z','#352b2a',gold,2.3)
 // Brass dispatch tube
 group(-3,51,-.70,1,1,()=>{
  path('M-13 -53H13V54Q0 61 -13 54Z',gradient(-13,0,13,0,'#503524','#c08b3e','#ffe199','#b17535','#553426'),ink,3.6)
  for(let y of [-53,-43,42,51]){
   path('M-15 '+y+'q15 5 30 0v6q-15 5 -30 0Z','#926235',ink,2)
   line('M-13 '+(y+1)+'q12 4 24 1',light,1.7)
  }
  line('M-7 -34V34','#ffecad',1.6)
 })
 let elbow=-66-4*push
 sleeve(-39,18,elbow,57+4*push,true)
 sleeve(elbow,57+4*push,-29,46,true)
 path('M-47 40L-35 36L-25 57L-40 64Z','#684034',ink,3)
 line('M-45 42L-38 62',gold,2)
 path('M-34 39L-30 28Q-25 23 -25 29L-24 36L-9 26Q-4 25 -5 30L-14 38L-3 33Q2 34 -2 39L-12 46L-4 44Q0 47 -5 50L-19 57L-29 55Z','#dc9070',ink,2.7)
 path('M-30 46L-21 49L-8 46L-19 55L-27 53Z','#9e5145')
 line('M-31 35L-28 28M-22 36L-10 28','#ffe3ac',2)
}
function face(t,run,phase){
 let tilt=.07*sin(t*4)+.08*run*sin(phase), lift=ease(3.48,4.24,t)
 group(0,run*6-lift*3,tilt,.86,.85,()=>{
  path('M-13 -33L-14 -8L-22 -2L0 16L20 -3L12 -12L11 -36Z','#91483c',ink,3)
  path('M-9 -24L10 -23L9 -7L1 4L-7 -9Z','#502b32')
  path('M-24 -51L-30 -49Q-32 -37 -22 -35L-18 -24L-5 -14L4 -14L18 -25L21 -36Q29 -36 27 -48L22 -50L20 -68L-19 -68Z','#e59670',ink,3)
  path('M-18 -62L2 -56L9 -46L8 -39L16 -34L10 -23L-2 -15L5 -15L19 -26L23 -52L16 -66Z','#a85247')
  path('M-20 -43L-8 -39L-15 -35Z M-4 -29L6 -29L2 -25Z','#ffbc88')
  line('M-23 -51L-20 -34L-17 -25L-7 -17','#ffefbf',2.6)
  for(let s of [-1,1]) group(s*10,-44-3*lift,0,s,1,()=>{
   path('M-6 0Q0 -6 7 -2Q3 4 -5 2Z','#ffe6c9',ink,1.5)
   oval(-.6,-.5,2.6,3,ink);oval(-1.3,-1.6,.85,.85,'#fff')
   line('M-6 -5L4 -9L9 -8',ink,2.7)
  })
  line('M-1 -42L-4 -34L1 -33','#763b33',1.8)
  let open=(1-run)*(.75+.25*cos(t*9))*(1-.88*ease(3.25,4.7,t))
  oval(0,-26-2*lift,4.8,1+3.4*open,'#401e2b',ink,1.2)
  line('M-3 -27L3 -27','#ffe3c0',1)
  let bounce=run*3*sin(phase*2)+1.7*sin(t*6)
  group(0,-53,0,1,1+bounce*.026,()=>{
   path('M-24 12L-29 -2L-35 -9L-29 -9Q-34 -22 -19 -25L-23 -30Q-9 -29 -5 -33L-8 -37L7 -33Q27 -34 29 -19L34 -12L29 -13L27 1L21 11L17 -6L12 -15L9 -3L6 -10Q3 -3 4 5L-6 -10L-11 -14L-12 -5L-16 -8L-22 1Z','#1c1925','#0e121c',3)
   path('M-30 -13Q-26 -26 -9 -26L-17 -21L-2 -26L10 -25L-1 -21L-12 -18L-10 -12L-21 -17L-26 -9Z','#503840')
   path('M4 -28L17 -27L24 -17L16 -21L16 -16Z','#362634')
   line('M-29 -5L-32 -12L-28 -12Q-27 -23 -18 -24L-20 -28L-9 -28','#ffda8e',2.6)
  })
 })
}
function through(points,tension=.15){
 let d='M'+points[0]
 for(let i=1;i<points.length;i++){
  let a=points[i-2]||points[0],b=points[i-1],e=points[i],f=points[i+1]||e
  d+=' C'+b.map((x,j)=>x+(e[j]-a[j])*tension)+' '+e.map((x,j)=>x-(f[j]-b[j])*tension)+' '+e
 }
 return d
}
function tween(a,b,f){return a.map((x,j)=>mix(x,b[j],f))}
function wing(data,side,t,lining){
 const [ax,ay,bx,by,cx,cy,dx,dy,ex,ey,fx,fy]=data
 let A=[ax,ay],B=[bx,by],C=[cx,cy],D=[dx,dy],E=[ex,ey],F=[fx,fy]
 let start=[13,-5],neck=[17,6]
 // A delayed wave travels down each free edge, dying out under gravity.
 let wave=(1-ease(3.25,5,t))*(5+9*ease(1.4,1.9,t))
 let crest=tween(B,C,.55)
 crest[0]+=wave*sin(9*t+side)
 crest[1]-=wave*cos(7*t+side)
 let contour=[start,A,B,crest,C]
 let outer=through([...contour,D],.16)
 let reveal=ease(1.42,1.86,t)*(1-ease(4.1,4.9,t))
 let curl=side>0?reveal*(.43+.57*ease(1.9,2.8,t)):.36*reveal
 let back=tween(D,E,.48)
 back[1]+=13+curl*17
 let roll=tween(C,E,.35)
 roll[1]-=curl*28
 let scallop=tween(back,E,.36)
 scallop[1]-=9+wave*.6
 let hem=' Q'+back+' '+scallop+' Q'+tween(back,E,.78)+' '+E
 let edge=through([E,F,neck],.12)
 let full=outer+hem+edge.slice(edge.indexOf(' C'))+'Z'
 if(lining){
  let p=path(full,gradient(E[0],E[1],D[0],D[1],'#513023','#c28736','#f4ca6f','#63351f'),ink,4)
  clipped(p,()=>{
   for(let f of [.12,.31,.62,.86]){
    let pt=tween(E,D,f)
    poly([30,6,pt[0]-18,pt[1]+60,pt[0]+9,pt[1]+42],'#47182977')
   }
  })
  return
 }
 let turn=tween(back,roll,.08+.73*curl)
 // A rolling lip moves continuously between the face and lining.
 let lip=tween(D,C,curl*.58)
 let fold=tween(turn,E,.45)
 fold[1]-=8+wave*.65
 let border=' Q'+lip+' '+turn+' Q'+fold+' '+E
 let cloth=through(contour,.16)+border+edge.slice(edge.indexOf(' C'))+'Z'
 let surface=path(cloth,gradient(24,0,cx,cy,wine,crimson,side<0?'#a01536':'#710d29'),ink,3.8)
 clipped(surface,()=>{
   let origin=[26,3]
   function strip(a,b,color,bend){
    let u=tween(E,C,a),v=tween(E,C,b)
    u=tween(origin,u,1.55);v=tween(origin,v,1.55)
    let ctrl=tween(F,A,.46)
    ctrl[0]+=bend;ctrl[1]+=bend*.4
    let mid=tween(u,ctrl,.60)
    path('M'+origin+' Q'+ctrl+' '+u+'L'+v+' Q'+mid+' '+origin+'Z',color)
   }
   strip(-.6,.16,'#450e27',-17)
   strip(.16,.28,'#731032',-4)
   strip(.36,.56,'#b71336',8)
   strip(.64,.88,'#720c2c',18)
   strip(.92,1.34,side<0?'#ec2944':'#ca163a',19)
   // A narrow ridge turns above the dark crease at the hem.
   let ridge=tween(turn,E,.38),knee=tween(F,ridge,.5)
   path('M'+neck+' Q'+F+' '+ridge+' Q'+knee+' '+tween(A,F,.72)+'Z','#300b21a6')
   line('M'+ridge+' Q'+knee+' '+tween(F,neck,.42),'#ff59604a',2)
   // Echo the outer edge with a tapered fold and a narrow line of piping.
   let seam=contour.map((pt,i)=>tween(pt,[22,6],i===1?.13:.055))
   line(through(seam,.16),side<0?'#ffae777d':'#ff635663',1.8)
   let notch=tween(crest,F,.29)
   path('M'+tween(B,F,.14)+' Q'+notch+' '+tween(C,F,.23)+' Q'+tween(notch,F,.33)+' '+tween(B,F,.14),'#530b2677')
   let glint=tween(B,C,.47)
   path('M'+start+'Q'+A+' '+glint+'Q'+tween(A,F,.33)+' '+start,side<0?'#ff4056':'#a51230')
   line(through(contour,.16),side<0?'#ff7872':'#db2342',8)
   line('M'+C+border,'#ff775466',5)
   line(edge,'#300e21',6)
   path('M'+neck+' Q'+tween(A,F,.47)+' '+tween(B,F,.5)+' Q'+tween(F,neck,.52)+' '+neck,'#3c0d23')
 })
 line(through(contour,.16),side<0?'#ffcd99':'#480e26',side<0?2.8:2)
}
function mantle(t,w,front,ceiling){
 let flight=ease(1.37,1.83,t)*(1-ease(2.79,3.78,t))
 if(!front){
  let low=sample([[0,236],[.9,233],[1.4,264],[1.8,32],[2.6,23],[3.18,116],[3.8,238],[4.45,317],[4.8,335],[5,330]],t)[1]
  let span=77-23*flight
  let p=path('M-30 1Q-66 12 '+(-span)+' '+low+'Q-21 '+(low-18)+' 6 '+(low+3)+'Q36 '+(low+13)+' '+span+' '+(low-6)+'Q67 21 29 1Z',gradient(-span,0,span,0,'#460e22','#92602f','#291925','#694222','#380e23'),ink,4)
  clipped(p,()=>{
   for(let k=-3;k<=3;k++)poly([0,12,k*25-15,low+14,k*25+3,low+14],'#170e1e80')
   line('M-93 '+(low-12)+'Q-30 '+(low-28)+' 8 '+(low-3)+'T95 '+(low-16),gold,3)
  })
  if(flight>0){
   group(0,5,0,1,1,()=>{
    let peak=sample([[1.37,-82],[1.8,-177],[2.24,-137],[2.7,-86],[3.15,-93],[3.8,-58]],t)[1]
    let a=w.slice(1,13),b=w.slice(13)
    // Pull the crown into the collar while the two hems keep swinging.
    peak=mix(10,Math.max(ceiling,peak),flight)
    let L=tween([-25,12],[-a[2],Math.min(0,a[3])],flight)
    let R=tween([25,12],[b[2],Math.min(0,b[3])],flight)
    let roof=through([[-44,19],L,[-68*flight,peak+35*flight],[25,peak+8*flight],[111*flight,peak+18*flight],R,[54,35]],.14)+'Z'
    let billow=path(roof,gradient(-110,peak,120,0,'#e51e40','#940e2e','#4c0a24','#820b29'),ink,4)
    clipped(billow,()=>{
     path('M-38 8Q-92 -77 20 '+peak+'Q-48 -69 -15 9Z','#58081f')
     path('M-24 3Q-51 -66 63 '+(peak-3)+'Q-12 -78 -24 3Z','#bd1433')
     path('M4 -2Q-7 -57 97 '+peak+'Q40 -63 4 -2Z','#430d22')
     path('M22 10Q37 -120 209 -228Q83 -122 75 -37L196 -98Q81 -19 22 10','#360c21')
     path('M-57 9Q-154 -111 -63 -210Q-103 -73 -57 9','#f53049')
     line(roof,'#ff6860',6)
    })
   })
  }
 }
 for(let s of [-1,1]){
  let values=w.slice(s<0?1:13,s<0?13:25)
  group(0,0,0,s,1,()=>wing(values,s,t,!front))
 }
}
function clasp(){
 for(let s of [-1,1])group(0,0,0,s,1,()=>{
   path('M5 -4Q26 -15 47 5L58 27Q38 11 29 16L11 9Z',crimson,ink,3)
   path('M18 0Q34 -6 46 9L26 4L44 14L29 11Z',scarlet)
   oval(11,2,10,8,'#778486',ink,2.4)
   oval(11,2,6,5,'#30404a',light,1.6)
   oval(10,1,2,2,'#fae7ab')
 })
 path('M0 -3L5 2L0 9L-5 2Z',gold,ink,1.6)
}
function dust(t,front){
 let dt=t-CONFIG.plant+.19
 if(dt<0)return
 for(const [a,b,d,e,h] of particles){
  if((h>.68)!==front)continue
  let age=dt-d*.15-(a<.5?.105:0)
  if(age<0)continue
  let s=a>.5?1:-1
  let x=393+s*(55+128*b*(1-Math.exp(-age*3)))-age*(25+68*d)
  let y=447-(6+e*43)*Math.sqrt(age)-age*12+12*b
  let r=(4+11*d)*(1+age*.52)*ease(0,.16,age)
  c.globalAlpha=(1-ease(.12,1.64+e*.65,age))*(front?.105:.16)
  let haze=c.createRadialGradient(x,y,0,x,y,r*2)
  haze.addColorStop(0,'#ffedc6');haze.addColorStop(1,'#e8d5be00')
  oval(x,y,r*2,r*1.38,haze)
  c.globalAlpha=1
  if(age<.71){
   let f=age/.71
   c.globalAlpha=(1-f)*.89
   poly([x,y-144*f*(1-f)*b,x+5,y-144*f*(1-f)*b-3,x+3,y-144*f*(1-f)*b+1],light)
   c.globalAlpha=1
  }
 }
}
export async function setup(ctx){
 const rand=ctx.seededRandom(CONFIG.seed)
 function layer(){
  let el=document.createElement('canvas')
  el.width=ctx.width;el.height=ctx.height
  c=el.getContext('2d')
  c.scale(ctx.width/CONFIG.view[0],ctx.height/CONFIG.view[1])
  c.lineCap='round';c.lineJoin='round'
  return el
 }
 background=layer();stonework(rand)
 particles=Array.from({length:74},()=>Array.from({length:5},()=>rand()))
 canvas=layer();canvas.style.cssText='width:100%;height:100%;display:block'
 ctx.stage.replaceChildren(canvas)
}
export function renderAt(t){
 c.drawImage(background,0,0,...CONFIG.view)
 let [,x,y,size,base,stance]=sample(CONFIG.blocking,t)
 let phase=2*PI*(1.86*t-.105*t*t)+.42
 let run=1-ease(CONFIG.brake,CONFIG.plant,t)
 let squat=ease(1.47,CONFIG.plant,t)*(1-ease(CONFIG.plant,CONFIG.rise,t))
 x+=run*4*sin(phase)
 y-=run*size*7*cos(2*phase)
 let ground=(base-y)/size
 // Decelerate into the last pose without snapping to a frozen hem.
 let progress=clamp((t-CONFIG.rise)/(CONFIG.settle-CONFIG.rise))
 let clothTime=t<CONFIG.rise?t:mix(CONFIG.rise,5,progress+progress**8*(1-progress))
 let wings=sample(CONFIG.wings,clothTime)
 // Compress the lifted fabric smoothly near the frame edge.
 let ceiling=(CONFIG.crestMargin-y)/size
 for(let i of [2,4,6,8,10,14,16,18,20,22]){
  let h=wings[i]
  if(h<0)wings[i]=ceiling*Math.tanh(h/ceiling)
 }
 group(mix(393,x,run),base-4,0,size,size,()=>{
  oval(34,0,116,9,'#10131c61')
  poly([-stance-15,0,stance+14,0,258,-19,128,-27,36,-15],'#1017246b')
 })
 dust(t,false)
 group(x,y,0,size,size,()=>{
  mantle(t,wings,false,ceiling)
  let near=sin(phase)>0?1:-1
  // Once planted the feet stay fixed as weight transfers across the hips.
  let offset=(393-x)*(1-run)/size
  stance=mix(60/size,stance,run)
  leg(-near,phase,run,ground,stance,squat,offset)
  leg(near,phase,run,ground,stance,squat,offset)
  // Switch depth while the hem is clear of both elbows.
  if(t<CONFIG.plant)mantle(t,wings,true,ceiling)
  group(0,0,.07*run*sin(phase),1,1,()=>{
   body(phase,run,squat)
   face(t,run,phase)
  })
  if(t>=CONFIG.plant)mantle(t,wings,true,ceiling)
  clasp()
 })
 dust(t,true)
 // Light-catching motes in the window shafts
 for(const [a,b,d,e] of particles){
  let px=30+310*a+9*sin(t+d*7),py=184+239*b-5*t*e
  c.globalAlpha=(.14+.33*d)*(.6+.4*sin(t*3+a*120))
  oval(px,py,.5+e,.45+e*.65,light)
 }
 c.globalAlpha=1
}
