type Room = Pick<Element,'requestFullscreen'>

type Target={
  closest(selector:string):Room|null
  ownerDocument:{fullscreenElement:Room|null,exitFullscreen():Promise<void>}
}

export function videoClicks() {
  let timer:ReturnType<typeof setTimeout>|undefined
  function cancel() { clearTimeout(timer) }
  return {
    cancel,
    single(toggle:()=>void) {
      cancel()
      timer=setTimeout(toggle,350)
    },
    double(target:Target) {
      cancel()
      return toggleRoomFullscreen(target)
    }
  }
}

export async function toggleRoomFullscreen(target:Target) {
  const room=target.closest('.roomLayout')
  if (!room) return
  const doc=target.ownerDocument
  if (doc.fullscreenElement===room) await doc.exitFullscreen()
  else await room.requestFullscreen()
}
