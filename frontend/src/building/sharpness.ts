/** Pixels per point for a 3D view. A phone shows few points, so it can afford more pixels for each of them. */
export const sharpness = () => Math.min(devicePixelRatio, Math.max(1.75, Math.sqrt(1.8e6 / (innerWidth * innerHeight * 0.56))));
