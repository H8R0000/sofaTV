const ctx=document.querySelector('canvas').getContext('2d')
const {floor,sin,cos,abs}=Math
function box(x,y,w,h,c){ctx.fillStyle=c;ctx.fillRect(floor(x),floor(y),w,h)}
function glow(x,y,r,color){
 const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');box(x-r,y-r,r*2,r*2,g)
}
function gradient(y,h,colors){
 const g=ctx.createLinearGradient(0,y,0,y+h)
 colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));box(0,y,264,h,g)
}
function star(x,y,c){box(x,y-2,1,5,c);box(x-1,y,3,1,c)}
let seed
function random(){seed=(seed*16807)%2147483647;return seed/2147483647}
function pine(x,y,h,color){
 box(x,y-h,1,h,color)
 for(let i=2;i<h*.93;i++){
  const w=floor(i*.19*(.72+(i%6)/10))
  box(x-w,y-h+i,1+w*2,1,color)
 }
}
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
function draw(t){
 seed=43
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
 box(110,94,44,3,'#20122e88')
 const blink=t%4.7>4.53
 for(let j=0;j<20;j++)for(let i=0;i<20;i++){
   const x=112+2*i,y=56+j*2
   let c=owl[j][i]==='#'?(j<5?'#ff95ac':j<15?'#ff7999':'#fb5e87'):'#271735'
   if(j===0||j===1)c='#ffafbd'
   if(owl[j][i]==='o')c='#ff9cb0'
   if(j<5&&owl[j][i]===' ')continue
   if(j>=10&&owl[j][i]===' '&&(i<2||i>17)&&j!==15&&j!==16)continue
   if(blink&&j>=5&&j<=9&&i>=2&&i<=17)c=j===8&&(i<8||i>11)?'#291831':'#ff7999'
   box(x,y,2,2,c)
 }
 // Small reading light on the pier
 box(166,84,8,11,'#231834');box(168,81,4,4,'#211733')
 box(169,82,2,2,'#8e566d');box(167,86,6,6,'#ffac53');box(169,87,2,5,'#fff1bd')
 glow(170,90,18+sin(t*4),'#ff984ca6')
 for(let i=0;i<13;i++){
   const x=22+random()*220+sin(t+i)*2,y=63+random()*42+cos(t+i*4)*3
   if(abs(x-132)>29){glow(x,y,5,'#ffb0445e');box(x,y,1,1,'#ffe9a1')}
 }
}
