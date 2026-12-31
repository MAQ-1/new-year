type CameraResult = { video: HTMLVideoElement } | { error: 'denied' | 'missing' | 'unsupported' }

/** The front camera, only ever switched on by the visitor. Frames go from the lens to this page's own graphics card and nowhere else. */
export class CameraService {
  private stream: MediaStream | null = null
  private video: HTMLVideoElement | null = null
  private wanted = 0

  async start(): Promise<CameraResult> {
    this.stop()
    const id = ++this.wanted
    if (!navigator.mediaDevices?.getUserMedia) return { error: 'unsupported' }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 }, frameRate: { ideal: 30 } } })
      // The visitor may have moved on while the browser was still asking.
      if (id !== this.wanted) {
        stream.getTracks().forEach((t) => t.stop())
        return { error: 'denied' }
      }
      const video = document.createElement('video')
      video.muted = video.playsInline = true
      video.srcObject = stream
      this.stream = stream
      this.video = video
      await video.play()
      if (id !== this.wanted) return { error: 'denied' }
      return { video }
    } catch (e) {
      this.stop()
      const n = (e as DOMException).name
      return { error: n === 'NotAllowedError' || n === 'SecurityError' ? 'denied' : 'missing' }
    }
  }
  stop() {
    this.wanted++
    this.stream?.getTracks().forEach((t) => t.stop())
    if (this.video) this.video.srcObject = null
    this.stream = this.video = null
  }
  get live() { return this.stream?.getVideoTracks().some((t) => t.readyState === 'live') ?? false }
}

/** Reads a chosen picture into a small canvas on this device. Nothing is sent anywhere. */
export const readPhotograph = async (file: File) => {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const k = Math.min(1, 900 / Math.max(image.width, image.height))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(image.width * k))
  c.height = Math.max(1, Math.round(image.height * k))
  c.getContext('2d')!.drawImage(image, 0, 0, c.width, c.height)
  image.close()
  return c
}
