/**
 * Camera frame → view mapping for the camera (AR) view, where the mirrored video is
 * shown with `object-fit: cover`. A point in frame coordinates (0..1, already mirrored)
 * lands exactly where it appears in the video on screen.
 */
export function frameToView(
  fx: number,
  fy: number,
  frameAspect: number,
  viewWidth: number,
  viewHeight: number,
): { x: number; y: number } {
  if (!(frameAspect > 0) || viewWidth <= 0 || viewHeight <= 0) return { x: fx, y: fy };
  const viewAspect = viewWidth / viewHeight;
  // Fraction of the frame that stays visible along each axis.
  const visW = frameAspect > viewAspect ? viewAspect / frameAspect : 1;
  const visH = frameAspect > viewAspect ? 1 : frameAspect / viewAspect;
  return { x: (fx - (1 - visW) / 2) / visW, y: (fy - (1 - visH) / 2) / visH };
}
