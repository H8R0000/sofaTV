import { ipcRenderer } from 'electron'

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
