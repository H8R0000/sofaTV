import test from 'node:test'
import assert from 'node:assert/strict'
import { sofaPose } from '../app/lake.ts'
import { owlReaction } from './livingRoom.ts'
import { dialTargets, pageFor, autoJoin, micMuted, callAction, callPing, paneSize, dragPanes, signalBars, canJoinCall, presenceLabel, roomPeople, catalogTab, sidebarWidth, couchScene, navigationMax, withNicknames } from './room.ts'

test('личное имя различает тёзок в списке, звонке и чате и не меняет исходные данные',()=>{
  const state={
    self:'one',profileId:'a',members:['one','two','three'],names:['Я','Соня','Соня'],
    presence:[{id:'a',name:'Я',status:'room' as const},{id:'b',name:'Соня',status:'call' as const,callId:'two'},
      {id:'c',name:'Соня',status:'library' as const}],
    chat:[{id:1,author:'old',name:'Соня',text:'Привет',profileId:'b'},{id:2,author:'three',name:'Соня',text:'Привет'}]
  }
  const result=withNicknames(state,id=>id==='b'?'Солнышко':id==='a'?'Нельзя':null)
  assert.deepEqual(result.presence?.map(p=>p.name),['Я','Солнышко','Соня'])
  assert.deepEqual(result.names,['Я','Солнышко','Соня'])
  assert.deepEqual(result.chat.map(line=>line.name),['Солнышко','Соня'])
  assert.deepEqual(withNicknames(state,()=>null),state)
  assert.equal(state.presence[1].name,'Соня')
  assert.equal(state.chat[0].name,'Соня')
})

test('совушка радуется после полёта попкорна, при уменьшении движения сразу видна поза',()=>{
  assert.equal(owlReaction('feed',.3)?.happy,false)
  assert.equal(owlReaction('feed',.9)?.happy,true)
  assert.equal(owlReaction('pet',.3)?.happy,true)
  assert.ok(owlReaction('pet',.3)!.hop>0)
  assert.equal(owlReaction('pet',2),undefined)
  assert.equal(owlReaction('feed',2),undefined)
  assert.equal(owlReaction('feed',Infinity)?.hop,0)
  assert.equal(owlReaction('feed',Infinity)?.happy,true)
})

test('приветствие только при появлении второго зрителя, затем сближение в звонке',()=>{
  assert.ok(sofaPose('solo','pair',.5).wave>0)
  assert.ok(sofaPose('solo','pair',.5).jump>0)
  assert.equal(sofaPose('pair','pair',.5).wave,0)
  assert.equal(sofaPose('solo','pair',2).wave,0)
  assert.equal(sofaPose('pair','call',0).close,0)
  assert.equal(sofaPose('pair','call',1).close,1)
  assert.equal(sofaPose('call','pair',0).close,1)
  assert.equal(sofaPose('call','pair',1).close,0)
  assert.equal(sofaPose('solo','call',.5).heart,0)
  assert.equal(sofaPose('solo','call',3).heart,1)
  for (const scene of ['solo','pair','call'] as const) {
    assert.deepEqual(sofaPose('solo',scene,Infinity),sofaPose(scene,scene,0))
  }
})

test('главная и логотип ведут в комнату, каталог и история открываются отдельно',()=>{
  for (const hash of ['', '#/', '#/room/main', '#/old']) assert.equal(pageFor(hash),'room')
  for (const tab of ['library','downloads','history','settings']) assert.equal(pageFor('#/'+tab),tab)
})

test('на главной можно вызвать только доступный профиль, а к разговору присоединяются без вызова',()=>{
  const me={id:'a',name:'А',status:'room' as const}
  const friend={id:'b',name:'Б',status:'library' as const}
  const profile={id:'c',name:'В',status:'offline' as const}
  const room={voice:[] as string[],self:'tab',profileId:'a',presence:[me,friend,profile],invitation:null}
  assert.deepEqual(dialTargets(room),[friend])
  assert.deepEqual(dialTargets({...room,voice:['tab']}),[friend])
  assert.deepEqual(dialTargets({...room,voice:['other']}),[])
  assert.deepEqual(dialTargets({...room,reserved:true}),[])
  assert.deepEqual(dialTargets({...room,invitation:undefined}),[])
  assert.deepEqual(dialTargets({...room,presence:[me,profile]}),[])
  const extra={...profile,status:'online' as const}
  assert.deepEqual(dialTargets({...room,presence:[me,friend,extra]}),[friend,extra])
})

test('диван показывает профили в сети, совместный звонок и просмотр',()=>{
  const first={id:'a',name:'А',status:'call' as const,callId:'1'}
  const second={id:'b',name:'Б',status:'online' as const}
  assert.equal(couchScene([]),'empty')
  assert.equal(couchScene([first,{...second,status:'offline'}]),'solo')
  assert.equal(couchScene([first,second]),'pair')
  assert.equal(couchScene([first,{...second,callId:'2'}]),'call')
  assert.equal(couchScene([first,{...second,callId:'2',watching:true}]),'sleep')
  assert.equal(couchScene([{...first,watching:true}]),'soloSleep')
})

test('в гостиной видны только зрители комнаты, даже если статус занят звонком',()=>{
  const me={id:'a',name:'А',status:'call' as const,callId:'1',inRoom:true}
  const friend={id:'b',name:'Б',status:'call' as const,callId:'2'}
  assert.equal(couchScene([me,friend],'room'),'solo')
  assert.equal(couchScene([me,{...friend,inRoom:true}],'room'),'call')
  assert.equal(couchScene([me,{...friend,inRoom:true,status:'away',callId:undefined}],'room'),'pair')
  assert.equal(couchScene([{...me,status:'room'},{...friend,status:'room',callId:undefined}],'room'),'pair')
  assert.equal(couchScene([],'room'),'solo')
})

test('catalog and room share the responsive sidebar width and the saved override',()=>{
  assert.equal(sidebarWidth(1400,0),322)
  assert.equal(sidebarWidth(1400,420),420)
  assert.equal(sidebarWidth(940,420),380)
  assert.equal(sidebarWidth(1000,210,true),210)
  assert.equal(sidebarWidth(740,420,true),260)
  assert.equal(sidebarWidth(1000,0,true),260)
})

test('empty room has its own stage and remote playback leaves other tabs intact',()=>{
  assert.equal(catalogTab('room'),null)
  assert.equal(catalogTab('settings'),null)
  for (const tab of ['library','history','downloads']) assert.equal(catalogTab(tab),tab)
})

test('room lists only online profiles once, keeping the call connection for its controls',()=>{
  const people=roomPeople([
    {id:'a',name:'Кот',status:'library'},
    {id:'b',name:'Кот',status:'call',callId:'tab'},
    {id:'c',name:'Кот',status:'offline'}
  ])
  assert.deepEqual(people.online.map(p=>p.id),['a'])
  assert.deepEqual(people.calls,['tab'])
  assert.equal(people.count,2)
})

test('only active playback shows the movie and calls can overlap playback',()=>{
  assert.equal(presenceLabel('room',false,'Луна'),'В комнате')
  assert.equal(presenceLabel('watching',true,'Луна'),'Смотрит «Луна»')
  assert.equal(presenceLabel('call',true,'Луна'),'В звонке · Смотрит «Луна»')
  assert.equal(presenceLabel('call',false,'Луна'),'В звонке')
})

test('room click respects explicit hangup, pending calls and microphone preference',()=>{
  assert.equal(micMuted(null),true)
  assert.equal(micMuted('0'),true)
  assert.equal(micMuted('1'),false)
  assert.equal(autoJoin(false,false),true)
  assert.equal(autoJoin(true,false),false)
  assert.equal(autoJoin(false,true),false)
})

test('room shortcut and join button only allow a fresh call entry',()=>{
  assert.deepEqual(callAction(1,true),{label:'Вы уже в звонке',disabled:true})
  assert.equal(canJoinCall(['first'],'second',false,true),false)
  assert.equal(canJoinCall([],'me',false),true)
  assert.equal(canJoinCall(['friend'],'me',false),true)
  assert.equal(canJoinCall([],'me',true),false)
  assert.equal(canJoinCall(['me'],'me',false),false)
  assert.equal(canJoinCall(['a','b'],'me',false),false)
})

test('call signal has no invented bars and decreases as latency rises',()=>{
  assert.deepEqual([null,0,80,81,150,151,250,251].map(signalBars),[0,4,4,3,3,2,2,1])
})

test('call ping uses the selected WebRTC route and never invents missing measurements',()=>{
  const stats=new Map([
    ['old',{type:'candidate-pair',currentRoundTripTime:0.31}],
    ['active',{type:'candidate-pair',currentRoundTripTime:0.0327}],
    ['transport',{type:'transport',selectedCandidatePairId:'active'}]
  ])
  assert.equal(callPing(stats),33)
  stats.delete('active')
  assert.equal(callPing(stats),null)
  stats.delete('transport')
  assert.equal(callPing(stats),null)
})

test('dragging a seam moves only that axis, the junction moves both',()=>{
  const start={sidebar:320,chat:200}
  assert.deepEqual(dragPanes(start,'sidebar',-25,30),{sidebar:345})
  assert.deepEqual(dragPanes(start,'chat',-25,30),{chat:170})
  assert.deepEqual(dragPanes(start,'corner',-25,30),{sidebar:345,chat:170})
})

test('splitters keep the movie, participants and chat usable',()=>{
  assert.equal(paneSize('sidebar',10,1200),260)
  assert.equal(paneSize('sidebar',900,940),380)
  assert.equal(paneSize('chat',0,640),226)
  assert.equal(paneSize('chat',150,900),226)
  assert.equal(paneSize('chat',900,466),226)
  assert.equal(paneSize('chat',500,640),380)
  assert.equal(paneSize('sidebar',329,1200),329)
})

test('expanded panels preserve at least 480px of workspace near the desktop breakpoint',()=>{
  for (const width of [981,1000,1024,1130,1366,1920]) {
    const available=width-navigationMax(width,true)
    for (const library of [true,false]) {
      assert.ok(available-sidebarWidth(available,560,library)-1>=480)
    }
  }
  assert.equal(navigationMax(1440,true),420)
  assert.ok(navigationMax(930,false)>250)
})

test('voice distinguishes empty room, outgoing and incoming calls',()=>{
  assert.deepEqual(callAction(0),{label:'Войти в звонок',disabled:false})
  assert.deepEqual(callAction(1),{label:'Присоединиться',disabled:false})
  assert.equal(callAction(2).disabled,true)
})
