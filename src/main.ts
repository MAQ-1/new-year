/** WebGL2 with a working shader compiler, or the quieter version of the same story. */
const capable = () => {
  try {
    const c = document.createElement('canvas'), g = c.getContext('webgl2')
    if (!g) return false
    const ok = !!(g.getExtension('EXT_color_buffer_float') ?? g.getExtension('EXT_color_buffer_half_float'))
    g.getExtension('WEBGL_lose_context')?.loseContext()
    return ok
  } catch { return false }
}

const begin = async () => {
  // Characters are drawn from the real typeface, so it has to be here first. A slow font must not stop the show.
  const fonts = Promise.all([300, 400, 500, 700].map((w) => document.fonts.load(`${w} 20px "IBM Plex Mono"`)))
  await Promise.race([fonts, new Promise((r) => setTimeout(r, 3500))])
  if (!capable()) return (await import('./fallback.ts')).simple()
  try {
    const { Application } = await import('./core/Application.ts')
    await new Application().start()
  } catch (e) {
    console.error(e)
    document.getElementById('stage')!.replaceChildren()
    ;(await import('./fallback.ts')).simple()
  }
}
void begin()
