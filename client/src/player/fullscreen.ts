type Room = Pick<Element,'requestFullscreen'>

export async function toggleRoomFullscreen(button:{
  closest(selector:string):Room|null
  ownerDocument:{fullscreenElement:Room|null,exitFullscreen():Promise<void>}
}) {
  const room=button.closest('.roomLayout')
  if (!room) return
  const doc=button.ownerDocument
  if (doc.fullscreenElement===room) await doc.exitFullscreen()
  else await room.requestFullscreen()
}
