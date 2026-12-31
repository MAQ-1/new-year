type Spot = { lat: number; lon: number }

/** Rounded to about ten kilometres the moment it arrives. It stays in memory, and is never stored or sent. */
export const locate = () => new Promise<Spot | null>((done) => {
  if (!navigator.geolocation) return done(null)
  // Some embedded browsers never answer at all, so there is a limit on how long we wait.
  const limit = setTimeout(() => done(null), 14000)
  const end = (s: Spot | null) => { clearTimeout(limit); done(s) }
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => end({ lat: Math.max(-84, Math.min(84, Math.round(coords.latitude * 10) / 10)), lon: Math.round(coords.longitude * 10) / 10 }),
    () => end(null),
    { enableHighAccuracy: false, timeout: 12000, maximumAge: 3600000 },
  )
})
