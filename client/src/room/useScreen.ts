import { useEffect, useRef, useState } from 'react'
import { sendScreen, type ScreenChannels } from './screen.ts'

function release(stream:MediaStream|null) {
  stream?.getTracks().forEach(track=>track.stop())
}

export function useScreen(joined:boolean,local:boolean,occupied:boolean,channels:ScreenChannels|null,
  send:(message:object)=>void,setError:(error:string)=>void) {
  const [capture,setCapture]=useState<MediaStream|null>(null)
  const [choosing,setChoosing]=useState(false)
  const request=useRef(0)
  const active=useRef<MediaStream|null>(null)

  function stop() {
    request.current++
    setChoosing(false)
    if (active.current) {
      release(active.current)
      active.current=null
      setCapture(null)
      send({type:'screen',enabled:false})
    }
  }
  useEffect(()=>()=>{
    request.current++
    release(active.current)
    active.current=null
  },[])
  useEffect(()=>{
    if (!joined || (occupied && !local)) stop()
  },[joined,occupied,local])

  async function start() {
    if (!navigator.mediaDevices?.getDisplayMedia) return setError('Показ экрана недоступен в этом браузере')
    const token=++request.current
    setChoosing(true)
    setError('')
    try {
      const stream=await navigator.mediaDevices.getDisplayMedia({
        video:{width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:30,max:30}},audio:true
      })
      const video=stream.getVideoTracks()[0]
      if (token!==request.current || !video || video.readyState==='ended') return release(stream)
      active.current=stream
      video.onended=()=>{if (active.current===stream) stop()}
      setCapture(stream)
      send({type:'screen',enabled:true})
    } catch (error) {
      if (token===request.current && !(error instanceof DOMException && error.name==='NotAllowedError'))
        setError('Не удалось начать показ')
    } finally {
      if (token===request.current) setChoosing(false)
    }
  }
  useEffect(()=>{
    if (!capture) return
    if (local) {
      location.hash='/room/main'
      return
    }
    const timer=setTimeout(()=>{
      if (active.current===capture) {
        stop()
        setError('Сервер не подтвердил показ')
      }
    },8000)
    return ()=>clearTimeout(timer)
  },[capture,local])

  useEffect(()=>{
    if (!channels || !local || !capture) return
    let current=true
    void sendScreen(channels,capture).catch(()=>{
      if (current && active.current===capture) {
        stop()
        setError('Не удалось передать экран')
      }
    })
    return ()=>{
      current=false
      void sendScreen(channels,null).catch(()=>{})
    }
  },[channels,local,capture])
  return {start,stop,capture,busy:choosing || (!!capture && !local)}
}
