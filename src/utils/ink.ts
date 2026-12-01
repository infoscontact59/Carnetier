import { StrokePath, StrokePoint } from '../types';

export function buildSmoothPath(points: StrokePoint[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0];
    return `M${p.x} ${p.y} L${(p.x + 0.2).toFixed(1)} ${(p.y + 0.2).toFixed(1)}`;
  }
  if (points.length === 2) {
    return `M${points[0].x} ${points[0].y} L${points[1].x} ${points[1].y}`;
  }
  let d = `M${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const midX = Math.round(((points[i].x + points[i + 1].x) / 2) * 10) / 10;
    const midY = Math.round(((points[i].y + points[i + 1].y) / 2) * 10) / 10;
    d += ` Q${points[i].x} ${points[i].y} ${midX} ${midY}`;
  }
  const last = points[points.length - 1];
  d += ` L${last.x} ${last.y}`;
  return d;
}

function distToSegmentSquared(
  p: StrokePoint,
  v: StrokePoint,
  w: StrokePoint
): number {
  const l2 = (v.x - w.x) ** 2 + (v.y - w.y) ** 2;
  if (l2 === 0) return (p.x - v.x) ** 2 + (p.y - v.y) ** 2;
  let t = ((p.x - v.x) * (w.x - v.x) + (p.y - v.y) * (w.y - v.y)) / l2;
  t = Math.max(0, Math.min(1, t));
  const projX = v.x + t * (w.x - v.x);
  const projY = v.y + t * (w.y - v.y);
  return (p.x - projX) ** 2 + (p.y - projY) ** 2;
}

function extractPointsFromPathD(d: string): StrokePoint[] {
  const nums = d.match(/-?\d+(\.\d+)?/g);
  if (!nums || nums.length < 2) return [];
  const pts: StrokePoint[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const x = parseFloat(nums[i]);
    const y = parseFloat(nums[i + 1]);
    if (!Number.isNaN(x) && !Number.isNaN(y)) {
      pts.push({ x, y });
    }
  }
  return pts;
}

export function isPointNearStroke(
  point: StrokePoint,
  stroke: StrokePath,
  radius: number
): boolean {
  const pts =
    stroke.points && stroke.points.length > 0
      ? stroke.points
      : extractPointsFromPathD(stroke.d);

  if (pts.length === 0) return false;
  const r2 = radius * radius;
  if (pts.length === 1) {
    const dx = point.x - pts[0].x;
    const dy = point.y - pts[0].y;
    return dx * dx + dy * dy <= r2;
  }
  for (let i = 0; i < pts.length - 1; i++) {
    if (distToSegmentSquared(point, pts[i], pts[i + 1]) <= r2) {
      return true;
    }
  }
  return false;
}

export function getNormalizedPointerCoords(
  clientX: number,
  clientY: number,
  el: Element,
  viewWidth: number,
  viewHeight: number
): StrokePoint {
  const rect = el.getBoundingClientRect();
  const safeW = rect.width || 1;
  const safeH = rect.height || 1;
  const x = Math.max(
    0,
    Math.min(viewWidth, ((clientX - rect.left) / safeW) * viewWidth)
  );
  const y = Math.max(
    0,
    Math.min(viewHeight, ((clientY - rect.top) / safeH) * viewHeight)
  );
  return {
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
  };
}
