import { drawSofa, sofaPose } from '../app/lake.ts'
import type { couchScene } from './room.ts'
import { initialAmbience } from '../../../shared/ambience.ts'

type Scene=ReturnType<typeof couchScene>
const {sin,cos,floor,round,PI,abs}=Math
const ink='#100e29',night='#211b44',wood='#523657',oak='#93586a',gold='#ffd894'
const skyLeft=34,skyRight=174

export type OwlAction='feed'|'pet'
export type OwlEvent={kind:OwlAction,second:boolean,start:number}
const flightTime={feed:.65,pet:0}
const happyTime=1.15
export function reactionDuration(action:OwlAction) {
  return flightTime[action]+happyTime
}
export function owlReaction(action:OwlAction,seconds:number,second=false) {
  const flight=flightTime[action]
  const age=seconds===Infinity ? .6 : seconds-flight
  if(age>=happyTime)return
  const happy=age>=0
  const hop=happy && age<.5 ? round((flight?3:5)*sin(PI*age/.5)) : 0
  return {happy,hop,second,progress:age/happyTime,flight:happy?1:seconds/flight}
}

// Один шаг сетки соответствует одному пикселю исходной иллюстрации.
export function drawLivingRoom(ctx:CanvasRenderingContext2D,t:number,scene:Scene,elapsed=Infinity,previous:Scene=scene,
  ambience=initialAmbience,action?:OwlEvent,winter=false) {
  const phase=t*PI/6
  const screen=.5+.3*sin(phase*4)+.2*sin(phase*7)
  const pair=scene==='pair' || scene==='call'
  const {lamp,weather,garland}=ambience
  const reaction=action && (!action.second || pair)
    ? owlReaction(action.kind,elapsed===Infinity?Infinity:t-action.start,action.second) : undefined
  const pose=sofaPose(previous,scene,elapsed)
  function box(x:number,y:number,w:number,h:number,color:string|CanvasGradient) {
    ctx.fillStyle=color
    ctx.fillRect(floor(x),floor(y),w,h)
  }
  function glow(x:number,y:number,r:number,color:string) {
    const g=ctx.createRadialGradient(x,y,0,x,y,r)
    g.addColorStop(0,color)
    g.addColorStop(1,color.slice(0,7)+'00')
    box(x-r,y-r,2*r,2*r,g)
  }
  function star(x:number,y:number,c:string) {
    box(x-1,y,3,1,c)
    box(x,y-2,1,5,c)
  }

  function skyline() {
    ctx.save()
    ctx.beginPath()
    ctx.rect(skyLeft,9,skyRight-skyLeft,64)
    ctx.clip()
    const sky=ctx.createLinearGradient(0,9,0,66)
    sky.addColorStop(0,'#100e36')
    sky.addColorStop(.4,'#27216b')
    sky.addColorStop(.75,'#6453b8')
    sky.addColorStop(1,'#e397be')
    box(34,9,140,64,sky)
    // Два слоя света. Высота, яркость и волны меняются с разной скоростью.
    ctx.globalCompositeOperation='lighter'
    for(let layer=0;layer<2;layer++) {
      const p=layer?-phase:phase
      for(let x=skyLeft;x<skyRight;x++) {
        const u=(x-34)/140
        const wave=sin(u*7+p)*6+cos(u*14-p)*3+sin(u*25+2*p)*1.5
        const edge=(layer?48-10*u:30+10*u)+wave
        const height=21+7*sin(u*16+p)+4*cos(u*34-2*p)
        const beam=ctx.createLinearGradient(x,edge-height,x,edge+5)
        beam.addColorStop(0,'#28117000')
        beam.addColorStop(.48,layer?'#1262c258':'#5525e582')
        beam.addColorStop(.7,layer?'#168defac':'#863affb0')
        beam.addColorStop(.79,layer?'#46c9ffcb':'#b37affd8')
        beam.addColorStop(.85,layer?'#156cc694':'#6226c688')
        beam.addColorStop(1,'#14154400')
        const rays=.81+.11*sin(x*1.9+p)+.08*cos(x*.67-p)
        ctx.globalAlpha=rays*(.77+.22*sin(u*9+p+layer))
        box(x,edge-height,1,Math.ceil(height)+6,beam)
      }
    }
    ctx.globalCompositeOperation='source-over'
    for(let i=0;i<94;i++) {
      const x=35+i*89%138,y=10+(i*53+floor(i/6)*7)%36
      ctx.globalAlpha=.6+.34*sin(phase*(2+i%4)+i*1.7)
      if(i%19===1)star(x,y,'#fffada')
      else box(x,y,1,1,i%3?'#d8dcff':'#8cbcff')
    }
    ctx.globalAlpha=1
    const meteor=t%36-3.6
    if(meteor>=0 && meteor<1.6) {
      for(let j=0;j<20;j++) {
        const x=55+meteor*44-j
        ctx.globalAlpha=(1-j/20)*sin(PI*meteor/1.6)
        box(x,12+(x-55)*.34,2,1,'#f8f6ff')
      }
      ctx.globalAlpha=1
    }
    glow(132,25,20,'#ffc48870')
    for(let j=-8;j<=8;j++)for(let i=-8;i<=8;i++){
      if (i*i+j*j<=64 && (i-3)**2+(j+3)**2>52) box(132+i,25+j,1,1,'#ffecbc')
    }
    // Силуэты на горизонте и ближние башни с разными ритмами окон.
    for(let i=0;i<36;i++) {
      const y=49+i*17%12
      box(34+i*4,y,5,74-y,'#493879')
    }
    let seed=341
    function random(n:number) {seed=seed*16807%2147483647;return floor(seed*n/2147483647)}
    for(let x=34;x<174;) {
      const w=6+random(7)
      const y=41+random(20)
      box(x,y,w,73-y,random(2)?'#211b4c':'#2d2864')
      box(x,y,2,73-y,'#41387b')
      box(x,y,w,1,winter?'#8ba4ee':'#9382e1')
      if(winter) {
        box(x,y-1,w,1,'#d7eaff')
        box(x+1,y-2,w-3,1,'#f3fcff')
      }
      if(w>8) {
        box(x+2,y-2,w-5,2,'#262058')
        box(x+4,y-6,1,5,night)
        box(x+4,y-6,1,1,'#ff9b72')
        if(winter)box(x+2,y-3,w-5,1,'#f1faff')
      }
      for(let yy=y+3;yy<72;yy+=4)for(let xx=x+2;xx<x+w-1;xx+=3){
        const n=random(10)
        if(n<4)continue
        ctx.globalAlpha=n===9?.5+.48*sin(phase+xx*yy):.85
        box(xx,yy,1+random(2),2,n>7?'#ffc392':n>5?'#8597ff':'#524593')
      }
      x+=w+1
    }
    ctx.globalAlpha=1
    if(weather!=='clear' || winter) {
      const snow=weather!=='rain'
      const light=weather==='clear'
      box(34,9,140,64,light?'#6a99ff1c':snow?'#899feb36':'#09133970')
      // Два плана осадков. Координаты повторяются за краями оконной рамы.
      for(let i=0;i<(light?48:96);i++){
        const near=i%3===0
        const speed=light?(near?7:4):snow?(near?13:7):(near?64:42)
        const y=(i*37.31+t*speed)%72
        const x=34+(i*83.73+(snow?4*sin(t+i):18-y*.23))%140
        if(snow) {
          if(winter && i%15===0) {
            box(x-1,5+y,3,1,'#eefaff')
            box(x,4+y,1,3,'#eefaff')
          } else box(x,5+y,near?2:1,near?2:1,near?'#f2faffdb':'#d6eeff99')
        }else{
          box(x,5+y,1,near?4:2,near?'#a1cfff83':'#a1cfff4a')
          if(near)box(x-1,9+y,1,2,'#b1daff61')
        }
      }
    }
    for(let y=10;y<68;y++){
      const x=93-floor(y*.47)
      box(x,y,6,1,'#c7daff12')
      box(x+8,y,2,1,'#c7daff12')
      box(x+69,y,3,1,'#ffe5f412')
    }
    if(winter) {
      for(let x=34;x<174;x++){
        const h=round(2.4+sin(x*.35)+.7*cos(x*.82))
        box(x,72-h,1,h,'#95adee')
        box(x,71-h,1,2,'#deefff')
        if(x%7<3)box(x,71-h,1,1,'#ffffff')
      }
      for(const side of [1,-1]){
        const edge=side===1?49:158
        for(let i=0;i<14;i++){
          const tint=i<7?'#daeaffda':'#accdff98'
          box(edge+i*side,16,1,1+(i*5%3),tint)
          box(edge,16+i,1+(i*7%3),1,tint)
          if(i>9)continue
          const x=edge+i*side
          box(x,16+i,1,1,'#f4fcff')
          if(i%3===0) {
            box(x-1,13+i,3,1,tint)
            box(x+3*side,15+i,1,3,tint)
          }
        }
      }
    }
    ctx.restore()
  }

  function windowFrame() {
    box(29,6,150,76,ink)
    box(31,7,146,69,'#514785')
    skyline()
    for(const x of [70,140]) {
      box(x-1,8,4,66,ink)
      box(x-1,10,1,61,'#8071c1')
      box(x+2,10,1,61,'#473677')
    }
    box(27,72,154,6,ink)
    box(26,72,156,2,'#a08ded')
    box(28,74,152,2,'#574394')
    for(const side of [0,1]) {
      ctx.save()
      if(side){ctx.translate(208,0);ctx.scale(-1,1)}
      for(let y=7;y<86;y++){
        const wave=round(1.3*sin(phase+side+y*.06)*y/84)
        const x=24+wave+floor(sin(y*.048)*5)
        const w=round(9+15*(1+cos((y-7)*.069))/2)
        box(x,y,w,1,night)
        box(x+2,y,w-3,1,'#382871')
        box(x+4,y,2,1,'#57439b')
        box(x+w-4,y,3,1,'#6950c3')
        box(x+w-1,y,1,1,'#b398ff')
        if(w>15)box(x+9,y,3,1,'#251d53')
      }
      box(26,51,13,3,'#b37a77');box(28,51,11,1,gold)
      ctx.restore()
    }
    box(20,5,168,3,ink)
    box(22,5,164,1,'#755882')
    const bulbs={
      warm:['#ff923fbd','#ffaf55','#ffce87','#fffde0'],
      ice:['#318affed','#69baff','#85f6ff','#f2ffff'],
      violet:['#924affed','#ac92ff','#f495ff','#fff3ff']
    }[garland]
    for(let i=0;i<=168;i++) {
      const x=20+i,y=4+floor(7*sin(PI*(i%84)/84))
      box(x,y,1,2,ink)
      if(i%12!==0) continue
      box(x-1,y+1,3,3,ink)
      ctx.globalAlpha=.8+.19*sin(phase*3+i)
      glow(x,y+5,9,bulbs[0])
      box(x-1,y+4,3,4,i%24?bulbs[1]:bulbs[2])
      box(x,y+4,1,3,bulbs[3])
      ctx.globalAlpha=1
    }
  }

  function floorAndRug() {
    for(let y=0;y<21;y++){
      const w=round(99-32*(y/20)**2)
      box(104-w,95+y,2*w,1,['#211839','#493054','#352345','#2f203f'][y%4])
      for(let x=12+(y%4)*19;x<194;x+=55)box(x,95+y,5,1,'#100f292e')
    }
    for(let j=-9;j<=9;j++){
      const w=round(73*Math.sqrt(1-(j/10)**2))
      box(104-w,109+j,2*w,1,ink)
      box(108-w,109+j,2*w-8,1,abs(j)===8?'#9381dc':'#594b9d')
      box(114-w,109+j,2*w-20,1,abs(j)===6?'#9983d0':'#382e70')
    }
    for(let i=0;i<10;i++)for(let j=-3;j<=3;j++) {
      const x=45+i*13
      box(x+abs(j),109+j,7-abs(j)*2,1,abs(j)===3?'#a385ce':'#7261a7')
    }
  }

  function books(x:number,y:number,n:number) {
    for(let i=0;i<n;i++) {
      const h=7+i*7%5
      box(x+i*4,y-h,3,h,['#9d78db','#cd795c','#668ec6','#d49c6f','#6850bd'][i%5])
      box(x+i*4,y-h+2,3,1,'#eed0a6')
      box(x+i*4,y-2,3,1,'#17143866')
    }
  }

  function plant(x:number,y:number) {
    for(const [dx,dy] of [[-11,-13],[9,-14],[-7,-23],[6,-26],[-1,-32],[13,-20],[-2,-16]]){
      const offset=round(sin(phase+x+dy))
      const h=-dy
      for(let j=0;j<h;j++)box(x+(dx+offset)*j/h,y-j,1,1,'#609aa7')
      for(let j=-5;j<=5;j++){
        const w=round(4-abs(j)*.7),a=x+dx+offset-round(j*dx/22)
        box(a-w,y+dy+j,w*2+1,1,'#28446d')
        box(a-w,y+dy+j,w+1,1,'#5086ae')
        box(a,y+dy+j,1,1,'#81c3c4')
      }
    }
    box(x-8,y,17,13,ink)
    box(x-7,y+1,15,11,'#97556c')
    box(x-6,y+1,8,10,'#da856e')
    box(x-9,y,19,4,ink);box(x-8,y+1,17,2,'#ffb779')
    box(x-4,y+6,8,1,'#ffc586')
  }

  function tree(x:number) {
    // Ветки нижнего яруса уходят под следующий. Снег лежит на каждой лапе.
    glow(x,45,33,'#6684ff52')
    box(x-8,61,17,11,ink)
    box(x-7,62,15,9,'#895173')
    box(x-6,64,10,6,'#cb796a')
    box(x-9,61,19,4,ink)
    box(x-8,62,17,2,'#ffb97a')
    box(x-2,56,5,6,wood)
    for(const [tip,radius] of [[40,20],[34,16],[29,12],[23,8]]) {
      for(let dx=-radius;dx<=radius;dx++){
        const d=abs(dx),a=x+dx
        const y=tip+floor(d*.82)
        const scallop=round(1.3*cos(d*.88))
        const end=tip+round(radius*.78)+4+scallop
        box(a,y,1,end-y+1,ink)
        if(d===radius)continue
        box(a,y+1,1,end-y-1,dx<0?'#344d94':'#243463')
        const depth=2+round(d*.32)+scallop
        box(a,y+2,1,Math.min(depth,end-y-2),dx<0?'#577ada':'#4657a6')
        const drift=Math.min(end-1,y+3+round(d*.06)+(d%5===2?2:0))
        box(a,y+1,1,drift-y,dx<0?'#a1c9ff':'#8c9bef')
        box(a,y+1,1,drift-y-1,dx<0?'#f2fcff':'#cfdeff')
      }
    }
    for(const [dx,y] of [[-3,33],[6,39],[-8,45],[1,49],[11,54],[-12,56]]) {
      const a=x+dx
      box(a,y-3,1,2,gold)
      box(a-2,y-1,5,3,'#5745b9')
      box(a-1,y-2,3,5,'#8e73e4')
      box(a-2,y-1,4,2,'#c7acff')
      box(a-1,y-1,1,1,'#ffffff')
    }
    for(const [dx,y] of [[2,30],[-5,37],[1,40],[-11,49],[8,46],[-4,53],[5,56],[16,57],[-16,58]]) {
      ctx.globalAlpha=.82+.17*sin(phase*3+dx)
      glow(x+dx,y,6,'#ffa646cf')
      box(x+dx-1,y-1,2,2,'#ffcf74')
      box(x+dx,y-1,1,1,'#fffada')
    }
    ctx.globalAlpha=1
    glow(x,21,11,'#ffac4bc9')
    for(let i=-5;i<=5;i++){
      const w=[5,3,2,1,0,0][abs(i)]
      box(x-w,21+i,2*w+1,1,'#ffbd50')
    }
    star(x,21,'#fffce4')
    box(x-3,21,7,1,'#fff5b4')
  }

  function furniture() {
    // Книжный шкаф, рамка со снимком и свеча.
    box(9,53,31,46,ink);box(11,55,27,42,wood)
    for(const y of [57,71,85]){
      box(13,y,23,11,'#1c1738');box(11,y+11,27,1,oak)
    }
    books(15,68,5);books(15,96,3)
    box(28,88,7,8,'#5e4d95');box(29,90,5,2,'#978bcc')
    for(let i=0;i<3;i++) {
      box(15+i,79-3*i,14,3,['#5649af','#c77965','#6382bd'][i])
      box(16+i,80-3*i,12,1,'#ffe2b2')
    }
    box(31,74,4,8,'#b0758a')
    box(7,52,35,3,ink);box(8,52,33,1,'#d39079')
    box(20,36,17,16,ink);box(21,37,15,14,oak);box(22,38,13,12,'#e5bfab')
    box(23,39,11,9,'#524398')
    for(const x of [24,29]){
      box(x,42,4,5,x===24?'#ccadff':'#83caff')
      box(x,41,1,2,'#eaeaff');box(x+3,41,1,2,'#eaeaff')
      box(x+1,44,2,1,night)
    }
    box(11,45,6,7,'#db9470');box(12,45,3,6,'#ffe4a8')
    glow(14,42,12,'#ff9b2999')
    box(13,40+round(sin(phase*7)),2,5,'#ffac49');box(13,42,1,3,'#ffffb3')

    // Торшер.
    box(40,97,20,3,ink);box(42,96,16,2,oak);box(44,96,10,1,gold)
    box(48,57,4,39,ink);box(49,58,1,38,lamp?'#ffbd77':'#a58fe2')
    box(58,62,1,15,'#bc7863');box(57,76,3,3,gold)
    if(lamp)glow(50,65,41,'#ff823888')
    for(let j=0;j<20;j++){
      const w=9+floor(j/3)
      box(50-w,45+j,2*w,1,ink)
      if(!j || j===19)continue
      box(51-w,45+j,2*w-2,1,lamp?(j<16?'#ff8e4f':'#ffc45c'):'#503976')
      box(54-w,45+j,w+1,1,lamp?(j<16?'#ffb857':'#ffeba0'):'#76598e')
      box(48,45+j,2,1,lamp?'#ffd680':'#926d9a')
    }
    box(40,64,20,1,lamp?'#ffe694':'#baa8dd')
    if(lamp)glow(50,65,19,'#ffb8449c')

    // Тумба у окна.
    box(163,73,34,26,ink);box(165,76,30,20,wood)
    box(167,78,26,12,night);books(169,90,6)
    box(166,91,28,5,oak);box(178,92,6,1,gold)
    box(161,72,38,3,ink);box(162,72,36,1,'#d49178')
    if(winter)tree(181)
    else plant(182,59)
    for(let i=0;i<3;i++) {
      box(150+i,70-i*3,15,2,['#7b6dc7','#da9867','#527cb0'][i])
      box(151+i,70-i*3,12,1,'#d8cbff')
    }
  }

  function sofa() {
    box(65,99,79,4,'#0b092596')
    ctx.save()
    ctx.translate(-28,3)
    drawSofa(ctx,t,scene,pose,reaction,winter)
    ctx.restore()
    // Подлокотник с вязаным пледом и бахромой.
    for(let x=69;x<=81;x++){
      const y=82+floor((x-69)/5)
      const h=15+(x%4===0?2:0)
      box(x,y,1,h,x%4===0?'#423677':'#6991d6')
      box(x,y,1,2,'#c7c1ff')
      box(x,y+5+abs(2-x%4),1,2,'#d4e5ff')
      box(x,y+12,1,1,'#bbceff')
    }
    ctx.globalAlpha=.4+screen*.5
    glow(128,87,31,'#6eb6ff5a')
    box(128,89,6,1,'#afd6ff')
    box(131,83,4,1,'#b8d7ff')
    ctx.globalAlpha=1
  }

  function mug(x:number,y:number,blue:boolean) {
    const color=blue?'#89caff':'#ccb0ff'
    box(x+7,y+1,5,6,ink);box(x+8,y+2,3,4,color);box(x+8,y+3,2,2,wood)
    box(x-1,y,10,9,ink);box(x,y+1,8,7,color)
    box(x+6,y+2,2,6,blue?'#4773ae':'#8666bf')
    box(x+1,y+1,6,1,'#703b4c');box(x+1,y+3,1,3,'#f8f2ff')
    for(let j=0;j<10;j++) {
      ctx.globalAlpha=(1-j/10)*(.36+.2*cos(phase*4-j*.6))
      box(x+3+sin(j*.75-phase*4+x)*1.6,y-1-j,2,1,'#f6efff')
    }
    ctx.globalAlpha=1
  }

  function snacks() {
    box(74,114,61,2,'#161028aa')
    for(const x of [80,125]){box(x,107,4,8,ink);box(x,108,2,6,wood)}
    box(75,101,58,9,ink);box(77,99,54,10,ink)
    box(76,102,56,4,oak);box(78,100,52,4,'#aa6c72')
    box(77,106,54,2,wood);box(78,105,52,1,'#f69d7f')
    box(100,101,11,4,night);box(101,101,2,1,'#ff8975')
    for(let j=0;j<3;j++)box(104+j*2,102,1,2,'#918ad3')
    mug(85,94,false)
    if(pair)mug(114,94,true)
    box(50,111,24,2,ink)
    for(const [x,y] of [[53,93],[57,90],[62,89],[66,92],[51,95],[60,93],[64,95],[56,95],[68,94]]){
      box(x,y,4,3,'#ea9136');box(x+1,y-1,2,4,'#ffd267')
      box(x,y,3,2,'#fff0aa');box(x+1,y-1,2,1,'#fff9ce')
    }
    for(let j=0;j<15;j++){
      const w=10-floor(j/5)
      box(61-w,96+j,2*w,1,ink)
      box(62-w,96+j,2*w-2,1,j<3?'#fff1d2':'#7652bf')
      for(const x of [55,60,65])box(x,96+j,2,1,'#ffe5c7')
    }
    for(const x of [43,48,72,78]){
      box(x,108+x%5,3,2,'#f9b35d');box(x+1,107+x%5,2,2,'#ffecaf')
    }
    if(reaction && !reaction.happy) {
      const u=reaction.flight
      const gap=pair?1-round(2*pose.close):0
      const target=reaction.second?117+gap:91-gap
      const x=round(63+(target-63)*u)
      const y=round(89-14*u-108*u*(1-u)-(reaction.second?pose.jump*u:0))
      glow(x,y,7,'#ffbe5866')
      box(x-2,y-2,5,4,'#ed9038');box(x-1,y-3,3,5,'#ffcf68')
      box(x-2,y-2,3,3,'#fff5b0');box(x+1,y-1,2,2,'#fffad1')
    }
  }

  function television() {
    ctx.globalAlpha=.58+.4*screen
    glow(142,92,28,'#779dffbf')
    ctx.globalAlpha=1
    for(let i=0;i<12;i++){
      box(154-i,85-i,2,2,ink);box(155+i,85-i,2,2,ink)
      box(154-i,85-i,1,1,'#7164b7');box(155+i,85-i,1,1,'#9886d0')
    }
    box(131,112,48,3,ink)
    for(const x of [138,168])box(x,109,5,5,ink)
    box(135,85,40,26,ink);box(133,87,44,22,ink)
    box(135,87,40,21,'#54457d');box(136,86,37,2,'#9487da')
    box(135,88,3,19,'#a8c9ff');box(139,89,2,17,'#7967b2')
    box(143,90,29,16,night);box(145,91,26,13,'#392c5c')
    for(let i=0;i<8;i++)box(147+i*3,93,1,6,ink)
    box(149,101,8,2,ink);box(166,102,2,1,'#80e3ff')
    for(let i=0;i<16;i++)box(172+i,104+round(sin(i*.23)*5),2,2,ink)
    box(186,102,4,3,ink);box(190,102,2,1,'#b59282');box(190,104,2,1,'#b59282')
  }

  ctx.clearRect(0,0,208,124)
  windowFrame()
  floorAndRug()
  furniture()
  sofa()
  snacks()
  television()
  if(!lamp) {
    ctx.save()
    ctx.globalCompositeOperation='source-atop'
    const shade=ctx.createLinearGradient(0,40,0,105)
    shade.addColorStop(0,'#100d3800')
    shade.addColorStop(1,'#100d387c')
    box(0,40,208,84,shade)
    glow(103,64,46,'#755cff28')
    ctx.globalAlpha=.6+.35*screen
    glow(128,96,39,'#70b5ff79')
    ctx.restore()
  }
}
