/**
 * Collision-aware paper placement for automatic STEP workshop dimensions.
 *
 * FrameLogic model coordinates are already millimetres. STEP anchors come from exact 3D
 * topology projected to a view (never mesh extents), and manual text offsets
 * are stored separately so regeneration can retain user adjustments.
 */
import type { EngineeringDimensionInstruction } from "./EngineeringAutoDimensionPlanner";

export interface WorkshopDimensionOverride {
  /** Optional STEP-View-local endpoints chosen by snapping to drawn edges. */
  readonly anchorA?: { readonly x: number; readonly y: number };
  readonly anchorB?: { readonly x: number; readonly y: number };
  readonly dx?: number;
  readonly dy?: number;
  /** Shift the annotation line relative to anchored geometry, not the measured value. */
  readonly lineDx?: number;
  readonly lineDy?: number;
  readonly hidden?: boolean;
}
export interface WorkshopDimensionFrame {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly originX: number;
  readonly originY: number;
  readonly drawnWidth: number;
  readonly drawnHeight: number;
  readonly scale: number;
}
export interface WorkshopLine {
  readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number;
}
export interface WorkshopPlacedDimension {
  readonly key: string;
  /** Drawn witness-line sources. These are the real measured points. */
  readonly anchorA: { readonly x: number; readonly y: number };
  readonly anchorB: { readonly x: number; readonly y: number };
  readonly referenceEdited: boolean;
  readonly label: string;
  readonly labelX: number;
  readonly labelY: number;
  readonly lines: readonly WorkshopLine[];
  readonly mode: EngineeringDimensionInstruction["mode"];
}
export interface WorkshopDimensionLayoutResult {
  readonly placed: readonly WorkshopPlacedDimension[];
  readonly omitted: number;
}
interface Box { x1: number; y1: number; x2: number; y2: number }
const EPS = 1e-9;
const TEXT_SIZE = 8;
const LINE_HEIGHT = 12;

export function workshopMillimetres(millimetres: number): string {
  if (!Number.isFinite(millimetres)) return "—";
  // Do not multiply by 1000: the geometric model is millimetre-native.
  const value = Math.abs(millimetres);
  return Number(value.toFixed(value < 10 ? 2 : 1)).toString();
}

/** IDs remain stable when the STEP topology IDs survive a model refresh. */
export function workshopDimensionKey(d: EngineeringDimensionInstruction): string {
  const a = `${d.a.instanceId}:${d.a.topologyId}`;
  const b = `${d.b.instanceId}:${d.b.topologyId}`;
  // Preserve existing keys unless an independent piece cota shares the overall
  // references: in that case, keep the overall key and give the chain its own.
  return `STEP|${d.mode}|${a}|${b}${d.assemblyLane === "CHAIN" && d.assemblySharesOverall ? "|CHAIN" : ""}`;
}

function labelBox(label: string, x: number, y: number): Box {
  const width = Math.max(10, label.length * TEXT_SIZE * 0.59 + 6);
  return { x1: x - width / 2 - 3, x2: x + width / 2 + 3, y1: y - 10, y2: y + 3 };
}
function collides(a: Box, b: Box): boolean {
  return a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;
}
/** Segment/label clearance interior intersection; tangential contact is allowed. */
function hitsLabel(line: WorkshopLine, box: Box): boolean {
  let from = 0, to = 1;
  for (const [start, delta, min, max] of [
    [line.x1, line.x2 - line.x1, box.x1 + EPS, box.x2 - EPS],
    [line.y1, line.y2 - line.y1, box.y1 + EPS, box.y2 - EPS],
  ] as const) {
    if (Math.abs(delta) <= EPS) {
      if (start < min || start > max) return false;
      continue;
    }
    const a = (min - start) / delta, b = (max - start) / delta;
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
    if (from > to) return false;
  }
  return true;
}
function within(frame: WorkshopDimensionFrame, box: Box): boolean {
  return box.x1 >= frame.x + 3 && box.x2 <= frame.x + frame.width - 3
    && box.y1 >= frame.y + 20 && box.y2 <= frame.y + frame.height - 17;
}
function segment(x1: number, y1: number, x2: number, y2: number): WorkshopLine {
  return { x1, y1, x2, y2 };
}
function getLabel(
  d: EngineeringDimensionInstruction,
  a: { x: number; y: number },
  b: { x: number; y: number },
): string {
  const mode = d.mode;
  const span = mode === "HORIZONTAL" ? Math.abs(b.x - a.x)
    : mode === "VERTICAL" ? Math.abs(b.y - a.y)
      : (d.a.radius ?? 0) * 2;
  return mode === "DIAMETER"
    ? `${(d.quantity ?? 1) > 1 ? d.quantity + "× " : ""}Ø${workshopMillimetres(span)}`
    : workshopMillimetres(span);
}

/**
 * Uses upper (horizontal), right (vertical), and lower (diameter) gutters.
 * Assembly chain lines retain their fixed lane even for short spans; labels
 * may move along that lane with a leader when the centered text collides.
 * Other overcrowded annotations retain the existing omission behavior.
 * User overrides are never overwritten here.
 */
export function layoutWorkshopDimensions(
  instructions: readonly EngineeringDimensionInstruction[],
  frame: WorkshopDimensionFrame,
  overrides: Readonly<Record<string, WorkshopDimensionOverride>> = {},
): WorkshopDimensionLayoutResult {
  if (![frame.x, frame.y, frame.width, frame.height, frame.originX,
    frame.originY, frame.drawnWidth, frame.drawnHeight, frame.scale].every(Number.isFinite)
    || frame.width <= 0 || frame.height <= 0 || frame.scale <= 0) {
    return { placed: [], omitted: instructions.length };
  }
  const occupied: Box[] = [];
  const automaticGuides: WorkshopLine[] = [];
  const placed: WorkshopPlacedDimension[] = [];
  let omitted = 0;
  const pending = new Set<string>();
  // Give exterior dimensions priority; chain intervals must share one lane.
  const ordered = [...instructions].sort((a, b) => Number(b.assemblyLane === "OVERALL") - Number(a.assemblyLane === "OVERALL"));
  for (const d of ordered) {
    const key = workshopDimensionKey(d);
    if (pending.has(key)) { omitted++; continue; }
    pending.add(key);
    if (overrides[key]?.hidden) continue;
    const candidateA = overrides[key]?.anchorA;
    const candidateB = overrides[key]?.anchorB;
    const valid = (point: typeof candidateA): point is { x: number; y: number } =>
      Boolean(point && Number.isFinite(point.x) && Number.isFinite(point.y));
    const a = valid(candidateA) ? candidateA : d.a;
    const b = valid(candidateB) ? candidateB : d.b;
    const ax = frame.originX + a.x * frame.scale;
    const bx = frame.originX + b.x * frame.scale;
    const ay = frame.originY + frame.drawnHeight - a.y * frame.scale;
    const by = frame.originY + frame.drawnHeight - b.y * frame.scale;
    const label = getLabel(d, a, b);
    if (![ax, bx, ay, by].every(Number.isFinite)) { omitted++; continue; }
    const moveX = Number.isFinite(overrides[key]?.dx) ? overrides[key]!.dx! : 0;
    const moveY = Number.isFinite(overrides[key]?.dy) ? overrides[key]!.dy! : 0;
    const lineDx = Number.isFinite(overrides[key]?.lineDx) ? overrides[key]!.lineDx! : 0;
    const lineDy = Number.isFinite(overrides[key]?.lineDy) ? overrides[key]!.lineDy! : 0;
    let found: WorkshopPlacedDimension | null = null;
    const proposed = (x: number, y: number, lines: WorkshopLine[], guide?: WorkshopLine): boolean => {
      if (!Number.isFinite(x + moveX) || !Number.isFinite(y + moveY)) return false;
      const box = labelBox(label, x + moveX, y + moveY);
      if (!within(frame, box) || occupied.some((other) => collides(box, other))
        || (moveX === 0 && moveY === 0 && automaticGuides.some((line) => hitsLabel(line, box)))) return false;
      if (guide && (hitsLabel(guide, box) || occupied.some((other) => hitsLabel(guide, other)))) return false;
      if (guide) { lines.push(guide); automaticGuides.push(guide); }
      if (Math.abs(moveX) > 0.5 || Math.abs(moveY) > 0.5)
        lines.push(segment(x, y, x + moveX, y + moveY));
      found = { key, mode: d.mode, label,
        anchorA: { x: ax, y: ay }, anchorB: { x: bx, y: by },
        referenceEdited: (valid(candidateA) || valid(candidateB)) && d.mode !== "DIAMETER",
        labelX: x + moveX, labelY: y + moveY, lines };
      occupied.push(box);
      return true;
    };
    // A positive model span is meaningful even if its paper length is below
    // 20 units. For an assembly, try to place the label without moving the
    // dimension line or inventing a new measured endpoint.
    const placeLinear = (x: number, y: number, lines: WorkshopLine[],
      axis: "x" | "y", leaderX: number, leaderY: number): void => {
      if (proposed(x, y, lines)) return;
      if (!d.assemblyLane || moveX !== 0 || moveY !== 0) return;
      const stride = 14;
      const limit = Math.ceil((axis === "x" ? frame.width : frame.height) / stride);
      for (let i = 1; i <= limit && !found; i++) {
        for (const sign of [1, -1]) {
          let nx = x + (axis === "x" ? sign * i * stride : 0);
          const ny = y + (axis === "y" ? sign * i * stride : 0);
          // End before the clearance box, never at the center of the text.
          // Vertical labels stay to the right of the common dimension line;
          // horizontal labels are approached from below their baseline.
          if (axis === "y") {
            const left = labelBox(label, nx, ny).x1;
            nx += Math.max(0, leaderX + 3 - left);
          }
          const box = labelBox(label, nx, ny);
          const guide = axis === "y"
            ? segment(leaderX, leaderY, box.x1 - 1, ny - 3)
            : segment(leaderX, leaderY, nx, box.y2 + 1);
          if (proposed(nx, ny, [...lines], guide)) break;
        }
      }
    };
    const startLane = d.assemblyLane === "OVERALL" ? 1 : 0;
    const endLane = d.assemblyLane ? startLane + 1 : 5;
    if (d.mode === "HORIZONTAL") {
      if ((d.assemblyLane || Math.abs(ax - bx) >= 20) && Math.abs(a.x - b.x) > EPS) {
        for (let lane = startLane; lane < endLane && !found; lane++) {
          const y = frame.originY - 15 - lane * (d.assemblyLane ? 18 : LINE_HEIGHT) + lineDy;
          if (y < frame.y + 31) break;
          placeLinear((ax + bx) / 2, y - 3,
            [segment(ax, ay, ax, y), segment(bx, by, bx, y), segment(ax, y, bx, y)],
            "x", (ax + bx) / 2, y);
        }
      }
    } else if (d.mode === "VERTICAL") {
      if ((d.assemblyLane || Math.abs(ay - by) >= 20) && Math.abs(a.y - b.y) > EPS) {
        for (let lane = startLane; lane < endLane && !found; lane++) {
          const x = frame.originX + frame.drawnWidth + 12 + lane * (d.assemblyLane ? 40 : 13) + lineDx;
          if (x > frame.x + frame.width - 23) break;
          // Text is centered above the leader's midpoint on the right.
          placeLinear(x + 18, (ay + by) / 2,
            [segment(ax, ay, x, ay), segment(bx, by, x, by), segment(x, ay, x, by)],
            "y", x, (ay + by) / 2);
        }
      }
    } else if (d.mode === "DIAMETER" && (d.a.radius ?? 0) > EPS) {
      const bottom = frame.originY + frame.drawnHeight;
      for (let lane = 0; lane < 3 && !found; lane++) {
        const y = frame.y + frame.height - 26 - lane * LINE_HEIGHT + lineDy;
        if (y <= bottom + 8) break;
        for (let column = 0; column < 3 && !found; column++) {
          const center = frame.x + 38 + column * Math.max(1, (frame.width - 76) / 2);
          const x = Math.min(frame.x + frame.width - 38, center) + lineDx;
          proposed(x, y, [segment(ax, ay, x, y - 3)]);
        }
      }
    }
    if (found) placed.push(found);
    else omitted++;
  }
  return { placed, omitted };
}
