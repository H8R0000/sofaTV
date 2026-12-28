import { ipcRenderer, webFrame } from 'electron'

function addTitleBar() {
  const bar=document.createElement('div')
  bar.className='sofaTitleBar'
  bar.textContent='SofaTV'
  bar.setAttribute('aria-hidden','true')
  document.body.prepend(bar)
  // Заголовок и отступы поставляются вместе с окном, в том числе для прежних версий сайта.
  webFrame.insertCSS(`
    :root {
      --bar-height:env(titlebar-area-height, 30px);
      --viewer-height:calc(100dvh - var(--bar-height));
      scroll-padding-top:var(--bar-height)
    }
    .sofaTitleBar {
      position:sticky; top:0; z-index:50; height:var(--bar-height);
      display:flex; align-items:center; justify-content:center; gap:6px;
      background:var(--side,#201b2d); color:var(--text,#fff7fd);
      box-shadow:inset 0 -1px var(--line); font:600 13px Plex,sans-serif;
      app-region:drag; user-select:none
    }
    .sofaTitleBar::before {
      content:''; width:17px; height:17px; mask:url(/owl16.svg) center/contain no-repeat;
      background:var(--aurora,var(--accent,#ff7991))
    }
    @media(max-width:400px) {
      .sofaTitleBar { justify-content:flex-start; padding-left:14px }
    }
    :root:is(:fullscreen,:has(:fullscreen)) .sofaTitleBar { display:none }
    .dashboard>.navigation, .dashboard>.navResize, .dashboard>.navShade { top:var(--bar-height) }
    .dashboard>.navigation, :root .dashboard:has(.puppyRun) { height:var(--viewer-height) }
    .navigation .puppyRun { top:calc(var(--bar-height) + 6px) }
    :root:not(:has(:fullscreen)) .callNotice { top:calc(var(--bar-height) + 16px) }
    @media(min-width:981px) {
      .dashboard>.presencePanel { top:var(--bar-height); height:var(--viewer-height) }
      .roomLayout:not(:fullscreen) .roomPanel { top:var(--bar-height); height:max(466px,var(--viewer-height)) }
    }
    html[data-mini] .workspace .roomLayout .stage { top:var(--bar-height); height:var(--viewer-height) }
  `)
}

if (process.isMainFrame) {
  let active:HTMLButtonElement|undefined
  const observer=new MutationObserver(()=>{
    if (active && !active.isConnected) restore()
  })
  function restore() {
    if (!active) return
    observer.disconnect()
    active.title='Поверх окон'
    active.setAttribute('aria-label',active.title)
    active=undefined
    delete document.documentElement.dataset.mini
    ipcRenderer.send('mini-view',false)
  }
  window.addEventListener('DOMContentLoaded',()=>{
    if (process.platform==='win32') addTitleBar()
    document.documentElement.dataset.sofaViewer=''
    document.documentElement.dataset.sofaSettings=''
    const reportTheme=()=>ipcRenderer.send('viewer-theme',document.documentElement.dataset.theme)
    new MutationObserver(reportTheme).observe(document.documentElement,{attributeFilter:['data-theme']})
    reportTheme()
  })
  window.addEventListener('click',async event=>{
    if (!event.isTrusted || !(event.target instanceof Element)) return
    if (event.target.closest('.navigation button[data-settings]')) {
      ipcRenderer.send('open-settings')
      return
    }
    const button=event.target.closest<HTMLButtonElement>('.roomLayout .screen button[data-mini]')
    if (!button) return
    if (active) return restore()
    if (document.fullscreenElement) await document.exitFullscreen()
    if (!button.isConnected) return
    active=button
    button.title='Вернуть в комнату'
    button.setAttribute('aria-label',button.title)
    document.documentElement.dataset.mini=''
    observer.observe(document.body,{childList:true,subtree:true})
    ipcRenderer.send('mini-view',true)
  },true)
  window.addEventListener('keydown',event=>{
    if (event.key==='Escape') restore()
  },true)
  window.addEventListener('hashchange',restore)
}
