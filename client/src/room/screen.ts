export function cancelledCapture(error:unknown) {
  // Electron 45 reports callback(null) from the display picker as AbortError.
  return error instanceof DOMException && (error.name==='NotAllowedError' ||
    (error.name==='AbortError' && error.message==='Invalid capture constraints'))
}

// Both peers negotiate microphone and camera first, then screen video and audio.
export function screenChannels(all:RTCRtpTransceiver[]) {
  const video=all.filter(t=>t.receiver.track.kind==='video')[1]
  const audio=all.filter(t=>t.receiver.track.kind==='audio')[1]
  return video && audio ? {video,audio} : null
}

export type ScreenChannels=NonNullable<ReturnType<typeof screenChannels>>

export function sendScreen(channels:ScreenChannels,stream:MediaStream|null) {
  return Promise.all([
    channels.video.sender.replaceTrack(stream?.getVideoTracks()[0] ?? null),
    channels.audio.sender.replaceTrack(stream?.getAudioTracks()[0] ?? null)
  ])
}
