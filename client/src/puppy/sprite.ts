import type { pose } from './behavior.ts'

const fur:Record<string,string>={
  '#':'#2c130b', k:'#402933', d:'#564550', g:'#68535f', p:'#ff9988', a:'#ed9144',
  w:'#fff8f1', s:'#e3cec7', r:'#d82134', R:'#ec343f', y:'#f6b21f', Y:'#ffcf35'
}

// Сетка из пятого эскиза при размере 80 px. Голова, корпус и хвост двигаются отдельно.
const head=[
  '.......k###kk',
  '.......######',
  '.....##kkkkk####',
  '.....##ddddd####',
  '.....##ddddddddk##',
  '.....##dddppdddd##',
  '.....##dddppkkdddd##...............#########',
  '.....##dddpp##dddd##...............#########',
  '.....##dddppppkkdddk#...........###kkdddddd######',
  '.....##ddpppppppkkdk###.........###ddddddddd######',
  '.....##dkppppppp##ddd##...########kddkkdddddddddk##',
  '...##ddddppppppppp#kdk####ssssdddkdkk##ddddddddddd###',
  '...##ddddpppppppppkkdk####wwwwddddddk##dddddddddddd##',
  '...##ddddppppp######kkddwwwwwwwddddddkk##dddddddddddk##',
  '...##ddddppppp######kdddwwwwwwwdddddddd##dddddddddddd##',
  '...##ddddppppppp##ddddddwwwwwwwwwddddddk#dddddddddddd##',
  '...##kdddpppdddd#kddddddwwwwwwwwwddddddk#kkdddddddddd##',
  '...###kddppp####ddddddddwwwwwwwwwddaaaadd##dddddddddd##',
  '.....##dkppp##ddddddddddddwwwwwwwddaaaadd##kkdddddddd##',
  '.....##ddppp##ddddddddddddwwwwwwwddaaaddd##kkdddddddk##',
  '...###kddpk#ddddddddaaadddwwwwwwwdddaaddddd##kkddddkk##',
  '...##ddkkpk#ddddddddaaaaddwwwwwwwdddddddddd####kkddkk##',
  '...##kkkk#kddddddddaaaaaddddwwwwwdddd####dddk##kkdd##',
  '....###kkkdddddddddddaadddddwwwwwdddk####kkddkk######',
  '....###kdddddkdddddddaadddddwwwwwddd#ww####ddkk######',
  '...##ddddddd##dddddddddddddddwwwwwdd#ww##dw##dd##',
  '...##ddddddd##ddddddd#####dddwwwwwwd#####kw##dd##',
  '###kdddddddd##ddddddk#####dddwwwwwws######w##dddd####',
  '##kkdkdddddd##ddddd#####ww#ddwwwwwww#####kw##dddd####',
  '######dddddd##dddd######ww##dwwwwwwww#####wddddddd#',
  '...##ddddddd##dddd#ww#######wwwwwwwwww###swaaaaaddk##',
  '...##ddddddd##dddd#ww#######wwwwww####kwwwaaaaaaadd##',
  '.##kkddddddd##dddd#ww#######wwwww######wwwwaaaaaaaddd##',
  '.##kdddddddd##dddd#ww#######wwwww######wwwwwwaaaaaddd##',
  '.##dd#kdddd##ddddddwwws####wwwwwww####wwwwwwwaaaaaakk##',
  '.####kddddd#kdddddddkwwwwwwwwwwwwwww#www#wwwwaaaaaa####',
  '.####kdddk##kdddddddkwwwwwwwwwwwwwww####kwwwwaaa##a##',
  '....#kkkk#kkddddddaaaaaaawwwww#wwww#####wwwwwaaa#ka##',
  '...#######kdddddaaaaaaaaawwwww######wwwwwwwwwaaa#####',
  '...######kddddddaaaaaaaawwwwwww####wwwwwwwwwsaaa##',
  '.......##kkkddaaaaaaaaaawwwwwwwwwwwwwwwwwwwaaa###',
  '.......#####ddaaaaaaaawwwwwwwwwwwwwwwwwwww#aaa##',
  '.......#####ddaaa#aaaawwwwwwwwwwwwwwwwwwww####',
  '..........##ddaa##aaaaaawwwwwwwwwwwwwwss######',
  '..........##kd####aaaaaassssswwwwwwwsss####',
  '............######aaaa#####sssssssss####',
  '............######aaa################',
  '................######'
]

const body=[
  '......#########################r##',
  '......######################rrrr####',
  '.......######rrrr##########rrrr#dk##',
  '.....##kkkkkk##rrRRRRRRr#Y#rr###sdd##',
  '.....##kkkkkkss#rRRRrRRr#y#rk##sskkk#',
  '...##kdddd##swss########YYd#ssswwwkdd##',
  '...##ddddd#swwwwsssss##yYYyyk#wwwww####',
  '...##dddk#wwwwwwwwwww##YYYYY##wwwww###',
  '...####dk#wwswwwwwwww##YYYYY##wwwwww##',
  '.####kkdk#ww#wwwwwwww##yYYyk##wwwwww##',
  '.##kkdddk####wwwwwwwwkkyYyy#kkwww##w##',
  '.##dddddd####wwwwwwwwww####swwwww##k##',
  '.##kkddddddd#wwwwwswwwwwwwwwwwwww#####',
  '.###dddddddd#wwwsdsswwwwwwwwww#dw###',
  '###dddddddddk##w##ddwwwwwwwwww######',
  '###ddkk###ddd###kkkkwsswwwwwww#kkk##',
  '##kddkk###dddkk#ddkkw##wwwww#k#dd#####',
  '##dddddddd##ddddddkk###wwwww###dk##k##',
  '#kdddddddd##ddddddaaa##wwwss##ddk#kkk###',
  '#ddddddddak##dddddaaa##sswd#daddk#aakk##',
  '#dddddddaaaa#dddaaaaa####wd#aaadk#aaaa##',
  '#ddddddaaaaa#aaaaaaasww##s##aaaad#aaaa##',
  '#ddddddaaaaa#aaaaaswwww###dswsass#aaaa##',
  '###ddaaaa######wwwwwwww###dwwwwws#aa####',
  '###ddaa########wwwwwwww###dwwwwws#######',
  'k##kaaasswwwwdd#wwwwwwwww#dwwwwwww##wwwk#',
  'k##kaaawwwwwwww#wwwwwwwww#dwwwwwww##wswk#',
  'k##kaaawwswwsww#wwsswwsww#dwsswssw##wswk#',
  '#######wwswwsww#wwsswwsww#dwsswssw######',
  '.....###################################',
  '......#########.#########..########'
]

const tail=[
  '.......#####',
  '.......#####',
  '......#sww##',
  '....##kwww##',
  '...k##wwww##',
  '..##wwwwww##',
  '..##wwwwww##',
  '..##wwwwww##kkk##',
  '##wwwwwwwwwskkk##',
  '##wwwwwwwwwskkk##',
  '##wwwwwwdwwskkk##',
  '##wwwwwwdddkkkk##',
  '###swwwwdddkkkk##',
  '###swwwwwddkkkk##',
  '##ssswssddkkkkk##',
  '##ssssssdddkkkk##',
  '..#dssssdddkkkk##',
  '..##ssssdkkkkkk##',
  '....#####kkkkkk##',
  '....#####kkkkkk##',
  '........#kkkkkk##',
  '........####kkk##'
]

const haunch=[
  '..........###########',
  '.......###gggggdddddd###',
  '.....##gggdddddddddddddd##',
  '...##gggdddddddddddddddddd###',
  '..#gggddddddddddddddddddddddd###',
  '.#ggdddddddddddddddddddddddddddd#',
  '.#gdddddddddddddddddddddddddddddd#',
  '#gdddddddddddddddddddddddddddddddd#',
  '#gdddddddddddddddddddddddddddddddk#',
  '#dddddddddddddddddddddddddddddddkk#',
  '#dddddddddddddddddddddddddddddkkkk#',
  '#ddddddddddddddddddddddddddkkkkkk#',
  '#dddddddddddddddddddddddkkkkkkkk#',
  '#kdddddddddddddddddddddkkkkkkk##',
  '.#kdddddddddddddddddddkkkkkk##',
  '.#kkddddddddddddddkkkkkkkk##',
  '..##kkkddddddkkkkkkkkkkk##',
  '....###kkkkkkkkkkkkk####',
  '.......#############'
]
const toes=[
  '...########',
  '.##swwwwwww##',
  '#swwwwwwwwwww#',
  '#wwwwwwwwwwww#',
  '#wwwwswwwswww#',
  '#swwwswwwswws#',
  '.##sswssswss#',
  '...#########'
]
const shortTail=[
  '..####',
  '.#ggdd##',
  '#gdddddk#',
  '#dddddddk##',
  '#kddddddddd###',
  '#kkddddddddddd####ss####',
  '.#kdddddddddddddswwwwwww##',
  '.##kkdddddddddddswwwwwwww#',
  '..##kkkkdddddddswwwwwww##',
  '....###kkkkkkkksswww###',
  '.......#############'
]
const leg=[
  '.#ddddddddd#',
  '.#ddddddddd#',
  '.#dddddddak#',
  '.#ddddddaaa#',
  '.#dddaaaaaa#',
  '.#daaaaaaaa#',
  '.#aaaaaaaww#',
  '.#aaaawwwww#',
  '.#aawwwwwww##',
  '.#swwwwwwwww#',
  '.#wwwwwwwwww#',
  '.#wwswwwswww#',
  '.#swswwwswws#',
  '..##sswssw##',
  '....######'
]
const farLeg=[
  '.#kkkkkkk#',
  '.#kkkdddk#',
  '.#kdddaak#',
  '.#ddaaaaa#',
  '.#aaaaass#',
  '.#aasssss##',
  '.#ssssssss#',
  '.#sswsswss#',
  '..#ssssss#',
  '...######'
]
const hangingTail=[
  '.........#####',
  '.......##dddd##',
  '......#ddddkk#',
  '.....#ddddkk#',
  '....#ddddkk#',
  '...#ddddkk#',
  '..#ddddkk#',
  '.#dddskk#',
  '.#dwsskk#',
  '#swwwss#',
  '#wwwws#',
  '#wwwss#',
  '.#wws#',
  '..###'
]
const chest=body.slice(0,15).map(row=>row.slice(9)).concat([
  '...###kkkkwsswwwwwww##',
  '........#kkw##wwwww##',
  '..........###swwww##',
  '............##sww##',
  '.............##s#',
  '..............##'
])
const raisedTail=tail.slice(0,16).concat([
  '..#dssssdddkkkk###',
  '..##ssssdkkkkkkkk###',
  '....#####kkkkkkkkkk##',
  '....#####kkkkkkkkkkk#',
  '........#kkkkkkkkkkk#',
  '........############'
])

export function frame(action:ReturnType<typeof pose>,tick:number,look=0) {
  const pixels:string[][]=Array.from({length:80},()=>Array(80).fill(''))
  function stamp(x:number,y:number,rows:string[]) {
    rows.forEach((row,j)=>{
      for(let i=0;i<row.length;i++) if (row[i]!=='.') pixels[y+j][x+i]=fur[row[i]]
    })
  }
  const happy=action==='happy', sleeping=action==='sleep', walking=action==='walk', carried=action==='carry'
  const cycle=[0,1,2,1,0,-1,-2,-1]
  const stride=cycle[tick%8]
  const breath=tick%24<12?0:1
  const wag=cycle[(happy?tick*2:tick)%8]
  const x=walking?6:sleeping?9:look
  const y=sleeping?23:walking?1+Math.abs(stride):happy?1:carried?0:breath

  if (sleeping) {
    stamp(9,51+breath,haunch)
    stamp(9,56,haunch)
    stamp(7,66,shortTail)
    stamp(36,70,toes)
    stamp(51,70,toes)
  } else if (walking) {
    const lift=cycle[(tick+2)%8]
    // Пары лап по диагонали двигаются вместе.
    stamp(27-stride,64+Math.min(0,lift),farLeg)
    stamp(50+stride,65-Math.max(0,lift),farLeg)
    stamp(4,40-wag,raisedTail)
    stamp(17,48+y,haunch)
    stamp(18+stride,63-Math.min(3,Math.max(0,lift*2)),leg)
    stamp(37-stride,63+Math.max(-3,Math.min(0,lift*2)),leg)
    stamp(35,47+y,chest)
  } else if (carried) {
    stamp(15+stride,53,hangingTail)
    stamp(24+stride,60,farLeg)
    stamp(46+stride,60,farLeg)
    stamp(23,48,haunch)
    stamp(27+stride,64+Math.min(0,stride),leg)
    stamp(42+stride,64-Math.max(0,stride),leg)
    stamp(29,47,chest)
  } else {
    stamp(8-wag,54+wag,tail)
    stamp(20,47,body)
  }
  stamp(x+11,y+2,head)

  if (happy || sleeping || tick%37===34) {
    stamp(x+29,y+28,[
      'dddddddddd','dddddddddd','dddddddddd','dddddddddd','dddddddddw',
      'ddddddddww','dddddddwww','ddddddwwww','ddddwwwwww','ddwwwwwwww','ddwwwwwwww'
    ])
    stamp(x+47,y+24,[
      'ddddddddd','ddddddddd','ddddddddd','ddddddddd','ddddddddd',
      'wdddddddd','wwddddddd','wwwdddddd','wwwwwwwaa'
    ])
    const eye=happy?['..####..','.######.','##....##']:['##....##','.######.','..####..']
    stamp(x+30,y+32,eye)
    stamp(x+47,y+28,eye)
    if (happy) stamp(x+43,y+40,['#######','#RpppR#','#RpppR#','.#####'])
  }
  if (carried) {
    stamp(41,37,[
      'wwwwwwwwwwww',
      'wwwwwwwwwwww',
      'wwww####wwww',
      'www######www',
      'www##pp##www',
      'wwww####wwww',
      'wwwwwwwwwwww'
    ])
    stamp(30,38,['pppp','pppp'])
    stamp(55,34,['pppp','pppp'])
  }
  return pixels
}
