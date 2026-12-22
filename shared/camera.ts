export async function attachCamera(sender:Pick<RTCRtpSender,'replaceTrack'>,track:MediaStreamTrack) {
  try {
    await sender.replaceTrack(track)
  } catch (error) {
    track.stop()
    throw error
  }
  return () => {
    track.stop()
    void sender.replaceTrack(null).catch(()=>{}) // Peer may already be closed.
  }
}

// Reserve a video channel during the audio handshake so toggling needs no new offer.
export function cameraLink(pc:RTCPeerConnection,caller:boolean,show:(stream:MediaStream|null)=>void) {
  const channel=pc.createDataChannel('camera',{negotiated:true,id:0})
  if (caller) pc.addTransceiver('video',{direction:'sendrecv'})
  const video=()=>pc.getTransceivers().find(t=>t.receiver.track.kind==='video')
  let release:(()=>void)|undefined
  let closed=false
  function notify() {
    if (channel.readyState==='open') channel.send(release?'on':'off')
  }
  channel.onopen=notify
  channel.onmessage=event=>{
    const track=video()?.receiver.track
    if (!closed) show(event.data==='on' && track ? new MediaStream([track]) : null)
  }
  function stop() {
    release?.()
    release=undefined
    notify()
  }
  return {
    prepareAnswer() {
      const transceiver=video()
      if (transceiver) transceiver.direction='sendrecv'
    },
    async start(track:MediaStreamTrack) {
      const sender=video()?.sender
      if (!sender || closed) {
        track.stop()
        throw Error('Video unavailable')
      }
      const detach=await attachCamera(sender,track)
      if (closed || track.readyState==='ended') {
        detach()
        return false
      }
      release=detach
      notify()
      return true
    },
    stop,
    close() {
      closed=true
      channel.onmessage=null
      channel.onopen=null
      stop()
      channel.close()
    }
  }
}
