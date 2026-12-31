import { ellipsoid, limb, mesh, smax, smin } from './surfaceNets.ts'

/** Head geometry is shared with the face shader, which paints eyes and mouth in these coordinates. */
const headField = (x: number, y: number, z: number) => {
  const ax = Math.abs(x)
  let d = ellipsoid(x, y, z, 0, 0.128, -0.008, 0.077, 0.098, 0.096)
  d = smin(d, ellipsoid(x, y, z, 0, 0.06, 0.024, 0.055, 0.064, 0.062), 0.045)
  d = smin(d, ellipsoid(x, y, z, 0, 0.019, 0.068, 0.02, 0.015, 0.018), 0.026)
  d = smin(d, ellipsoid(ax, y, z, 0.036, 0.083, 0.062, 0.021, 0.02, 0.02), 0.03)
  d = smin(d, ellipsoid(ax, y, z, 0.026, 0.129, 0.078, 0.028, 0.009, 0.014), 0.02)
  d = smax(d, -ellipsoid(ax, y, z, 0.031, 0.111, 0.1, 0.017, 0.012, 0.014), 0.014)
  d = smin(d, limb(x, y, z, [0, 0.12, 0.086], [0, 0.084, 0.103], 0.006, 0.0115), 0.014)
  d = smin(d, ellipsoid(ax, y, z, 0.0095, 0.08, 0.094, 0.008, 0.007, 0.009), 0.008)
  d = smin(d, ellipsoid(x, y, z, 0, 0.0535, 0.083, 0.023, 0.0105, 0.011), 0.012)
  d = smin(d, ellipsoid(ax, y, z, 0.079, 0.103, -0.006, 0.01, 0.027, 0.018), 0.008)
  return smin(d, limb(x, y, z, [0, -0.1, -0.014], [0, 0.05, -0.012], 0.049, 0.05), 0.03)
}
const hairField = (x: number, y: number, z: number) => {
  const lumps = 0.006 * Math.sin(x * 95 + y * 40) * Math.sin(z * 80 + 1) + 0.005 * Math.sin(x * 48 - z * 60 + y * 70)
  let d = ellipsoid(x, y, z, 0.002, 0.15, -0.02, 0.091, 0.103, 0.107)
  d = smin(d, ellipsoid(x, y, z, 0.016, 0.227, 0.032, 0.062, 0.027, 0.055), 0.03)
  d = smin(d, ellipsoid(x, y, z, 0, 0.066, -0.066, 0.079, 0.088, 0.05), 0.03)
  // Open at the face, with a fringe that falls to one side.
  const fringe = 0.158 + 0.02 * Math.sin(x * 30 + 0.6) + x * 0.16
  d = smax(d, -Math.max(-(z - 0.022 - Math.max(0, 0.1 - y) * 0.1), y - fringe), 0.014)
  d = smax(d, -Math.max(-(z + 0.0), y - 0.075, Math.abs(x) - 0.2), 0.012)
  return d + lumps
}

/** The sculpture, piece by piece. Pure numbers, so it can be made off the main thread. */
export const SHAPES = {
  head: () => mesh(headField, [-0.11, -0.12, -0.13, 0.11, 0.25, 0.135], 0.0062),
  hair: () => mesh(hairField, [-0.13, -0.05, -0.16, 0.13, 0.29, 0.12], 0.0085),
  chest: () => mesh((x, y, z) => {
    const ax = Math.abs(x)
    let d = ellipsoid(x, y, z, 0, 0.1, -0.005, 0.166, 0.2, 0.108)
    d = smin(d, limb(ax, y, z, [0.05, 0.236, -0.018], [0.17, 0.2, -0.01], 0.06, 0.063), 0.07)
    // The hood, resting on the shoulders.
    const r = Math.hypot(x * 0.9, z + 0.02)
    d = smin(d, Math.hypot(r - 0.088, (y - 0.265 - z * 0.12) * 0.85) - 0.03, 0.03)
    d = smin(d, ellipsoid(x, y, z, 0, 0.225, -0.115, 0.085, 0.062, 0.042), 0.04)
    return d + 0.0035 * Math.sin(y * 60 + x * 22) * Math.sin(x * 34 + 1)
  }, [-0.28, -0.14, -0.2, 0.28, 0.34, 0.15], 0.0125),
  spine: () => mesh((x, y, z) => ellipsoid(x, y, z, 0, 0.05, 0, 0.15, 0.17, 0.106) + 0.004 * Math.sin(y * 75) * Math.sin(x * 30), [-0.18, -0.15, -0.14, 0.18, 0.24, 0.14], 0.0135),
  hips: () => mesh((x, y, z) => smin(ellipsoid(x, y, z, 0, 0.0, -0.005, 0.152, 0.115, 0.112), ellipsoid(Math.abs(x), y, z, 0.07, -0.03, -0.03, 0.085, 0.09, 0.09), 0.05), [-0.18, -0.15, -0.15, 0.18, 0.14, 0.14], 0.0135),
  arm: () => mesh((x, y, z) => limb(x, y, z, [0, 0, 0], [0, -0.275, 0], 0.063, 0.05) + 0.003 * Math.sin(y * 70 + x * 40), [-0.08, -0.35, -0.08, 0.08, 0.08, 0.08], 0.0115),
  fore: () => mesh((x, y, z) => smin(limb(x, y, z, [0, 0, 0], [0, -0.225, 0], 0.05, 0.039), ellipsoid(x, y, z, 0, -0.222, 0, 0.043, 0.018, 0.043), 0.01) + 0.0025 * Math.sin(y * 90), [-0.07, -0.3, -0.07, 0.07, 0.07, 0.07], 0.0105),
  hand: () => mesh((x, y, z) => {
    let d = ellipsoid(x, y, z, 0, -0.045, 0, 0.022, 0.05, 0.04)
    d = smin(d, limb(x, y, z, [0, -0.08, 0.02], [0.012, -0.142, 0.018], 0.0105, 0.008), 0.012)
    d = smin(d, limb(x, y, z, [0, -0.085, 0.002], [0.014, -0.15, 0.002], 0.0105, 0.008), 0.012)
    d = smin(d, limb(x, y, z, [0, -0.08, -0.018], [0.014, -0.138, -0.016], 0.0105, 0.008), 0.012)
    return smin(d, limb(x, y, z, [0.004, -0.03, 0.03], [0.012, -0.085, 0.054], 0.012, 0.009), 0.012)
  }, [-0.05, -0.18, -0.06, 0.05, 0.03, 0.08], 0.0072),
  thigh: () => mesh((x, y, z) => limb(x, y, z, [0, 0, 0], [0, -0.42, 0], 0.088, 0.062) + 0.003 * Math.sin(y * 45), [-0.11, -0.51, -0.11, 0.11, 0.1, 0.11], 0.0145),
  shin: () => mesh((x, y, z) => smin(limb(x, y, z, [0, 0, 0], [0, -0.38, 0], 0.062, 0.049), ellipsoid(x, y, z, 0, -0.12, -0.018, 0.053, 0.11, 0.052), 0.04), [-0.09, -0.46, -0.09, 0.09, 0.08, 0.09], 0.0135),
  foot: () => mesh((x, y, z) => smax(smin(ellipsoid(x, y, z, 0, -0.035, 0.0, 0.043, 0.05, 0.055), ellipsoid(x, y, z, 0, -0.055, 0.09, 0.046, 0.038, 0.09), 0.04), -(y + 0.078), 0.01), [-0.07, -0.1, -0.08, 0.07, 0.04, 0.2], 0.0115),
}
export type Shape = keyof typeof SHAPES
