import type { couchScene } from '../room/room.ts'

type Scene=ReturnType<typeof couchScene>
const {floor,sin,cos,abs}=Math
const owl=[
'##                ##',
'####            ####',
'######  ####  ######',
'####################',
'####################',
'###    ######    ###',
'##      ####      ##',
'##  oo  ####  oo  ##',
'##  oo  ####  oo  ##',
'###    ##  ##    ###',
' ########  ######## ',
'  ################  ',
'  ################  ',
'  ################  ',
'# ################ #',
'##                ##',
'###              ###',
'####################',
' ################## ',
'  ##            ##  ']

export function drawLake(ctx:CanvasRenderingContext2D,t:number,scene:Scene|'logo'){
  function box(x:number,y:number,w:number,h:number,c:string|CanvasGradient){ctx.fillStyle=c;ctx.fillRect(floor(x),floor(y),w,h)}
  function glow(x:number,y:number,r:number,color:string){
   const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');box(x-r,y-r,r*2,r*2,g)
  }
  function gradient(y:number,h:number,colors:string[]){
   const g=ctx.createLinearGradient(0,y,0,y+h)
   colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));box(0,y,264,h,g)
  }
  function star(x:number,y:number,c:string){box(x,y-2,1,5,c);box(x-1,y,3,1,c)}
  let seed=43
  function random(){seed=(seed*16807)%2147483647;return seed/2147483647}
  function pine(x:number,y:number,h:number,color:string){
   box(x,y-h,1,h,color)
   for(let i=2;i<h*.93;i++){
    const w=floor(i*.19*(.72+(i%6)/10))
    box(x-w,y-h+i,1+w*2,1,color)
   }
  }

  function drawLogo(){
   box(110,94,44,3,'#20122e88')
   const blink=t%4.7>4.53
   for(let j=0;j<20;j++)for(let i=0;i<20;i++){
     const x=112+2*i,y=56+j*2
     let c=owl[j][i]==='#'?(j<14?'#84c7ff':'#ac96ff'):'#192351'
     if(owl[j][i]==='o')c='#f6fcff'
     if(j<5&&owl[j][i]===' ')continue
     if(j>=10&&owl[j][i]===' '&&(i<2||i>17)&&j!==15&&j!==16)continue
     if(blink&&j>=5&&j<=9&&i>=2&&i<=17)c=j===8&&(i<8||i>11)?'#192351':'#84c7ff'
     box(x,y,2,2,c)
   }
   box(130,74,4,4,'#ffbe54')
   box(114,54,36,6,'#4987ff');box(118,50,32,5,'#66aaff')
   box(124,48,20,4,'#98efff');box(148,52,6,6,'#66aaff')
   box(110,58,42,6,'#f3fcff');box(112,62,38,2,'#d0e7ff')
   box(152,54,6,10,'#f3fcff');box(150,56,10,6,'#f3fcff')
   star(130,54,'#ffffff')
  }

   gradient(0,81,['#18152e','#2a2152','#593278','#bc548b','#ffab85'])
   glow(177,70,62,'#ff815e70')
   for(let i=0;i<115;i++){
    const x=floor(random()*264),y=floor(12+random()*51)
    if(y<25&&(x<100||x>233))continue
    ctx.globalAlpha=.6+.35*sin(t*1.6+i)
    if(i%15===0&&y<48)star(x,y,'#ffdaaa')
    else box(x,y,1,1,'#ffdfec')
   }
   ctx.globalAlpha=1
   for(const [x,y,w] of [[11,48,57],[33,43,20],[76,54,30],[214,50,59],[150,56,40],[100,39,14]]){
    for(let i=0;i<w;i++){
     const k=sin(i*3.14/w)
     box(x+i,y-floor(k*(3+sin(i*.28)*2)),1,1+floor(k*(3+sin(i*.28)*2)),'#ef89b940')
    }
    box(x+5,y+2,floor(w*.64),1,'#ec92ca44')
   }
   glow(187,35,27,'#ffb49063')
   for(let x=-10;x<=10;x++)for(let y=-10;y<=10;y++)
    if(x*x+y*y<98&&(x-4)**2+(y+4)**2>79)box(187+x,35+y,1,1,'#ffe0a6')
   for(let i=0;i<19;i++){
    const x=101-i+(t%6)*3
    ctx.globalAlpha=(1-i/19)*.9; box(x,28+floor(i*.43)-(t%6),2,1,'#ffe7ef')
   }
   ctx.globalAlpha=1
   for(let x=0;x<264;x++){
    const a=53+17*sin(x*.049+.2)**2+4*sin(x*.23)+random()*1.8
    const b=63+10*sin(x*.041+2)+5*sin(x*.12)+random()*1.6
    box(x,a,1,81-a+1,'#723d80')
    box(x,b,1,81-b+1,'#472e69')
    const shore=80-21*(abs(x-133)/135)**2+3*sin(x*.08)
    box(x,shore,1,82-shore,'#302257')
    if(x%2===0)pine(x,shore+1,3+random()*6,'#302257')
   }
   gradient(78,38,['#dc759e','#93509c','#503379','#2c2150'])
   for(let i=0;i<218;i++){
     const y=floor(random()*36)
     box(random()*264+sin(i+t),78+y,1+floor(random()*9),1,i%2?'#fba6d536':'#43265f57')
   }
   for(let j=0;j<20;j++){
     const w=floor(random()*13)+2
     box(187-w/2+sin(t*1.5+j*3)*6,78+j*2,w,1,j<9?'#ffcd95':'#ffa09b')
   }
   for(let i=0;i<2;i++){
    ctx.save()
    if(i){ctx.translate(264,0);ctx.scale(-1,1)}
    for(let x=0;x<92;x++){
     const y=65+floor(x*.22+sin(x*.08))
     box(x,y,1,floor((91-x)*.26)+1,'#211943')
     if(x%3===0)pine(x,y+3,4+random()*(91-x)*.34,'#211943')
    }
    for(let x=0;x<89;x++){
     const y=83+floor(x*.42+sin(x*.22)*2+random()*3)
     box(x,y,1,40,'#16132e')
     if(x%5===0)pine(x,y+3,6+random()*(85-x)*.68,'#16132e')
    }
    pine(14,101,i?68:59,'#16132e');pine(35,108,i?53:64,'#16132e')
    for(let j=0;j<18;j++){
      const x=random()*66,y=random()*20+95
      box(x,y,2,2,j%2?'#634186':'#b962a4')
      box(x+1,y+2,1,5,'#553c78')
    }
    ctx.restore()
   }
   for(let y=0;y<27;y++){
    const w=61+floor(y*.89)
    box(132-w,91+y,2*w,1,['#925073','#663659','#533051','#3b2242','#211735'][y%5])
    for(let i=0;i<8;i++)box(135-w+random()*(2*w-17),91+y,3+floor(random()*10),1,'#21142e64')
    box(100-y*.8,91+y,2,1,'#241634');box(151+y*.62,91+y,2,1,'#241634')
   }
   for(const x of [72,190]){
    box(x,82,9,23,'#281733');box(x,82,9,2,'#b85c75');box(x+1,84,3,20,'#542a49')
    box(x+1,88,7,2,'#9b5268');box(x+1,91,7,1,'#9b5268')
   }
   glow(132,70,44,'#ff5b985e')
   if(scene==='logo') drawLogo()
   else drawSofa(ctx,t,scene)
   ctx.save()
   if(scene!=='logo') ctx.translate(8,1)
   // Small reading light on the pier
   box(166,84,8,11,'#231834');box(168,81,4,4,'#211733')
   box(169,82,2,2,'#8e566d');box(167,86,6,6,'#ffac53');box(169,87,2,5,'#fff1bd')
   glow(170,90,18+sin(t*4),'#ff984ca6')
   ctx.restore()
   for(let i=0;i<13;i++){
     const x=22+random()*220+sin(t+i)*2,y=63+random()*42+cos(t+i*4)*3
     if(abs(x-132)>(scene==='logo'?29:48)){glow(x,y,5,'#ffb0445e');box(x,y,1,1,'#ffe9a1')}
   }
}

const sofaColors={
  lake:{
    ink:'#24132f',shadow:'#89315a',fold:'#a13667',fabric:'#c74a74',trim:'#ec6487',shine:'#ff93a3',
    back:['#a03963','#ac3866','#da577c'],seat:['#cb4269','#ec597e','#ff99a2','#b83c6a'],
    arm:['#cc416d','#ed5c7e','#ffacaa','#ff8995','#bd365d'],
    left:['#77284f','#ba406b','#fa7695','#ffb3bd','#ffe3cc'],
    right:['#512d69','#764998','#af82d9','#e1b5ff','#f8e1ff']
  },
  aurora:{
    ink:'#151130',shadow:'#302063',fold:'#473291',fabric:'#5d49bc',trim:'#8166e7',shine:'#bcabff',
    back:['#473291','#473291','#8166e7'],seat:['#5d49bc','#8166e7','#bcabff','#473291'],
    arm:['#5d49bc','#8166e7','#bcabff','#bcabff','#473291'],
    left:['#492f82','#7551bc','#b498ff','#ead1ff','#fff3df'],
    right:['#263c82','#4163b9','#77baff','#bef6ff','#ebfaff']
  }
}

// Время отсчитывается от смены состава, независимо от непрерывного движения неба.
export function sofaPose(previous:Scene,scene:Scene,seconds:number) {
  function ease(start:number,duration:number) {
    const u=Math.max(0,Math.min(1,(seconds-start)/duration))
    return u*u*(3-2*u)
  }
  const greeting=previous==='solo' && (scene==='pair' || scene==='call')
  const enteringCall=scene==='call' && previous!=='call'
  const delay=greeting?1.15:0
  const hop=greeting?Math.min(1,seconds/.68):0
  const wave=greeting && seconds<1.6
    ? ease(.06,.3)*(1-ease(1.25,.35))*(.84+.16*sin(seconds*14)) : 0
  const close=enteringCall ? ease(delay,.6) : scene==='call' ? 1 :
    previous==='call' && scene==='pair' ? 1-ease(0,.5) : 0
  const heart=enteringCall ? ease(delay+.3,.7) : Number(scene==='call')
  return {wave,jump:Math.round(32*hop*(1-hop)),close,heart}
}

export function drawSofa(ctx:CanvasRenderingContext2D,t:number,scene:Scene,pose?:ReturnType<typeof sofaPose>,
  reaction?:{second:boolean,happy:boolean,hop:number,progress:number},winter=false) {
  const style=pose?'aurora':'lake'
  function box(x:number,y:number,w:number,h:number,c:string){ctx.fillStyle=c;ctx.fillRect(floor(x),floor(y),w,h)}
  const {ink,shadow,fold,fabric,trim,shine,back,seat,arm,left,right}=sofaColors[style]
  function couch(w:number,front:boolean){
   const x=132-w/2,end=x+w
   if(!front){
    box(x-1,98,w+2,2,'#1c102ca8')
    for(const a of [x+6,end-11]){box(a,93,5,6,ink);box(a+1,95,3,3,'#9b4860')}
    box(x+5,68,w-10,27,ink);box(x+8,66,w-16,3,ink)
    box(x+7,69,w-14,23,fold);box(x+9,67,w-18,2,shine)
    for (const a of [x+8,133]){
      const b=w/2-9
      box(a,70,b,16,fabric); box(a+1,69,b-2,2,trim)
      box(a,81,b,4,back[0]); box(a+3,75,2,2,back[1]);box(a+4,77,2,1,back[2])
    }
    box(x+4,85,w-8,8,ink)
    return
   }
   box(x+3,88,w-6,9,ink);box(x+5,91,w-10,5,shadow)
   box(x+6,91,w-12,2,seat[0])
   for(const a of [x+7,132]){
     box(a,87,w/2-7,4,seat[1]);box(a+1,86,w/2-9,2,seat[2])
     box(a,90,w/2-7,1,seat[3])
   }
   for (const a of [x,end-10]){
     box(a,81,10,13,ink);box(a+2,79,6,17,ink)
     box(a+1,82,8,11,arm[0]);box(a+2,81,6,13,arm[1])
     box(a+2,80,6,2,arm[2]);box(a+1,82,2,4,arm[3])
     box(a+2,91,6,3,arm[4])
   }
  }
  function winterHat(second:boolean) {
    ctx.save()
    // Помпоны направлены наружу, даже когда совушки сидят вплотную.
    if(second)ctx.scale(-1,1)
    const rim=second?'#6958bb':'#4357a8'
    const wool=second?'#a48af5':'#779fff'
    const highlight=second?'#c9b5ff':'#a3d4ff'
    for(let j=0;j<10;j++) {
      const w=[4,7,9,10,11,12,12,13,13,13][j]
      const a=Math.min(0,j-6)
      box(a-w,j-36,2*w,1,ink)
      if(j===0)continue
      box(a-w+1,j-36,2*w-2,1,rim)
      box(a-w+2,j-36,w+3,1,wool)
      if(j<6)box(a-w+3,j-36,w-1,1,highlight)
    }
    for(let i=-12;i<12;i++){
      const y=-28+Math.floor(Math.abs(i)*.16)
      box(i,y,1,5,ink)
      box(i,y+1,1,3,i%4===0?'#c1d5ff':'#eef7ff')
      box(i,y+1,1,1,'#fff')
    }
    box(-17,-31,6,5,ink);box(-16,-32,4,7,ink)
    box(-16,-30,4,4,'#c9daff');box(-15,-31,3,4,'#fff')
    ctx.restore()
  }
  function bird(x:number,y:number,second:boolean,look:number,sleep:boolean){
   const [edge,dark,base,light,cream]=second?right:left
   const joy=reaction?.second===second && reaction.happy ? reaction : undefined
   ctx.save();ctx.translate(x,y-(joy?.hop ?? 0))
   const r=box
   function disk(a:number,b:number,w:number,h:number,c:string){
    r(a+3,b,w-6,h,c);r(a+1,b+2,w-2,h-4,c);r(a,b+4,w,h-8,c);r(a+2,b+1,w-4,h-2,c)
   }
   disk(-12,-19,24,19,ink);disk(-11,-18,22,17,dark)
   disk(-8,-13,16,12,cream)
   if(!second && pose?.wave){
    // Рисуем крыло от плеча до кончиков перьев, сохраняя целые пиксели.
    const angle=pose.wave*2.5
    const dx=sin(angle),dy=cos(angle)
    for(const outline of [1,0])for(let i=0;i<12;i++){
      const a=-12-Math.round(i*dx),b=-10+Math.round(i*dy)
      const w=(i<9?2:1)+outline
      r(a-w,b-w,2*w+1,2*w+1,outline?ink:i<5?dark:base)
      if(!outline && i>=9)r(a-1,b-1,2,2,light)
    }
   }
   for(const d of [-1,1]){
    const a=d<0?-13:8
    disk(a,-15,6,12,ink);r(a+1,-13,4,8,dark);r(a+2,-12,2,4,base)
    r(d*5-3,-2,6,3,ink);r(d*5-2,-2,4,2,'#ffad60')
    r(d*3-1,-5,2,1,light)
   }
   const bob=sleep?2:Math.round(.6*sin(2*t+(second?1:0)))
   ctx.translate(0,bob)
   disk(-14,-26,28,19,ink)
   if(!winter)for(let row=0; row<8;row++){
    r(-14,-30+row,2+row*2,1,ink);r(12-row*2,-30+row,2+row*2,1,ink)
   }
   disk(-13,-25,26,17,base)
   if(!winter)for(let row=0;row<6;row++){
    r(-13,-28+row,1+row*2,1,base);r(12-row*2,-28+row,1+row*2,1,base)
    r(-13,-28+row,2,1,light);r(11,-28+row,2,1,light)
   }
   r(-6,-25,12,1,light)
   for(const d of [-1,1]){
    const a=d*6
    disk(a-6,-21,12,12,cream)
    if(joy){
      r(a-3,-17,6,2,ink);r(a-4,-16,2,3,ink);r(a+2,-16,2,3,ink)
    }else if(sleep || (t+(second?2:0))%4.5>4.31){
      r(a-3,-16,6,2,ink);r(a-4,-17,2,2,ink);r(a+2,-17,2,2,ink)
    }else{
      const eye=a+look
      r(eye-3,-20,6,9,ink);r(eye-4,-19,8,7,ink);r(eye-2,-13,4,2,edge)
      r(eye-2,-19,2,3,'#fff7ef');r(eye+1,-15,1,2,light)
    }
    r(a+d*3-2,-12,4,2,second?'#f499b1':'#ff9194')
   }
   r(-2,-15,4,3,'#9f4843');r(-2,-15,4,2,'#ffbc5f');r(-1,-13,2,2,'#ff974f')
   if(winter)winterHat(second)
   else if(second){
    r(7,-26,2,5,'#ffcc6d');r(5,-24,6,1,'#fff0a7');r(7,-25,2,3,'#fff1ae')
   }
   if(joy){
     const side=second?1:-1
     const h=(winter?-43:-36)-Math.round(joy.progress*14)
     ctx.globalAlpha=Math.min(1,(1-joy.progress)*3.5)
     heart(side*8-4,h)
     for(const d of [-1,1]){
       const a=side*8+d*8,b=h+3+d*2
       r(a-1,b,3,1,'#ffecbc');r(a,b-1,1,3,'#fff4d8')
     }
   }
   ctx.restore()
  }
  function heart(x:number,y:number){
   ;['01100110','11111111','11111111','01111110','00111100','00011000'].forEach((row,j)=>[...row].forEach((v,i)=>{if(v==='1')box(x+i,y+j,1,1,i===2&&j===1?'#fff5d5':'#ffd0c6')}))
  }
  function characters(){
   const w=68
   const sleep=scene==='sleep'||scene==='soloSleep'
   const solo=scene==='solo'||scene==='soloSleep'
   couch(w,false)
   if(solo){
    const a=147
    box(a-7,74,14,12,ink);box(a-6,75,12,10,'#7959a2');box(a-5,75,10,2,'#c791d0');box(a-5,83,10,2,'#52386e')
    heart(a-4,77)
   }
   if(scene!=='empty'){
    const glance=pose && (pose.wave>0 || (pose.close>0 && pose.heart<1) || (t%12>6 && t%12<8.5))
    const gap=pose && !solo ? 1-Math.round(2*pose.close) : 0
    const look=solo ? (glance?-1:1) : glance?1:0
    const snack=reaction && !reaction.happy
    bird(119-gap,86,false,snack?-1:look,sleep)
    if(!solo)bird(145+gap,86-(pose?.jump ?? 0),true,snack || (!sleep && (!pose || glance))?-1:0,sleep)
   }
   couch(w,true)
   if(scene==='call'){
     const rise=pose?.heart ?? 1
     const y=(winter?39:44)+Math.round(9*(1-rise)+sin(t*2))
     ctx.save()
     ctx.globalAlpha=rise
     heart(128,y)
     if(rise>0 && rise<1)for(const d of [-1,1]){
       const x=132+d*Math.round(5+6*rise)
       ctx.globalAlpha=sin(Math.PI*rise)
       box(x-1,y+2,3,1,'#ffecb9');box(x,y,1,5,'#fff6d8')
     }
     ctx.restore()
   }
   if(sleep){
    for(let i=0;i<3;i++){
     const a=(solo?126:152)+i*6,b=52-i*6+Math.round(sin(t*2+i))
     box(a,b,4,1,'#ffebc5');box(a+2,b+1,1,1,'#ffebc5');box(a+1,b+2,1,1,'#ffebc5');box(a,b+3,4,1,'#ffebc5')
    }
   }
  }
  characters()
}

export function animateLake(canvas:HTMLCanvasElement,scene:Scene) {
  return animateScene(canvas,scene,drawLake)
}

export function animateScene(canvas:HTMLCanvasElement,scene:Scene,
  draw:(ctx:CanvasRenderingContext2D,t:number,scene:Scene,elapsed:number,previous:Scene)=>void,previous:Scene=scene){
  const ctx=canvas.getContext('2d')!
  const motion=matchMedia('(prefers-reduced-motion: reduce)')
  const start=performance.now()/1000
  let visible=false
  let timer:number|undefined
  function frame(){
    const now=performance.now()/1000
    draw(ctx,motion.matches?1:now,scene,motion.matches?Infinity:now-start,previous)
  }
  function update(){
    clearInterval(timer)
    if(!visible || document.hidden)return
    frame()
    if(!motion.matches)timer=window.setInterval(frame,1000/12)
  }
  const observer=new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting
    update()
  })
  frame()
  observer.observe(canvas)
  document.addEventListener('visibilitychange',update)
  motion.addEventListener('change',update)
  return ()=>{
    observer.disconnect()
    clearInterval(timer)
    document.removeEventListener('visibilitychange',update)
    motion.removeEventListener('change',update)
  }
}
