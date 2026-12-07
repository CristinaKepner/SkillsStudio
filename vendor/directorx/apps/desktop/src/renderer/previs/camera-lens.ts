/** Full-frame-equivalent lens display. FOV remains the canonical scene value.
 * Matches PerspectiveCamera.getFilmHeight/getFocalLength with filmGauge = 36 mm. */
export const CAMERA_FILM_GAUGE_MM = 36;
export const CAMERA_FOV_MIN = 5;
export const CAMERA_FOV_MAX = 150;

function filmHeight(aspect: number): number {
  if (!Number.isFinite(aspect) || aspect <= 0) throw new Error("Invalid camera aspect");
  return CAMERA_FILM_GAUGE_MM / Math.max(aspect, 1);
}

export function fovToFocalLength(fov: number, aspect: number): number {
  if (!Number.isFinite(fov) || fov <= 0 || fov >= 180) throw new Error("Invalid camera FOV");
  return filmHeight(aspect) / (2 * Math.tan(fov * Math.PI / 360));
}

export function focalLengthToFov(mm: number, aspect: number): number {
  if (!Number.isFinite(mm) || mm <= 0) throw new Error("Invalid camera focal length");
  return 360 / Math.PI * Math.atan(filmHeight(aspect) / (2 * mm));
}
