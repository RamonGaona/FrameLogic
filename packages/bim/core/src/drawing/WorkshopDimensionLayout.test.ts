import { describe, expect, it } from "vitest";
import { planAssemblyChainDimensions, type EngineeringDimensionInstruction } from "./EngineeringAutoDimensionPlanner";
import type { AutomaticDimensionPoint } from "./AutoDrawingPlanner";
import {
  layoutWorkshopDimensions, workshopDimensionKey, workshopMillimetres,
} from "./WorkshopDimensionLayout";

const p = (id: string, x: number, y: number): AutomaticDimensionPoint => ({
  instanceId: "i1", topologyId: id, kind: "VERTEX", x, y,
});
const c = (id: string, x: number, y: number, radius: number): AutomaticDimensionPoint => ({
  instanceId: "i1", topologyId: id, kind: "CIRCLE", x, y, radius,
});
const frame = {
  x: 100, y: 100, width: 480, height: 300,
  originX: 130, originY: 175, drawnWidth: 320, drawnHeight: 175,
  scale: 0.1,
};
const dimensions: EngineeringDimensionInstruction[] = [
  { mode: "HORIZONTAL", a: p("a", 0, 0), b: p("b", 3000, 0), offsetX: 0, offsetY: 0 },
  { mode: "VERTICAL", a: p("a", 0, 0), b: p("c", 0, 1500), offsetX: 0, offsetY: 0 },
  { mode: "DIAMETER", a: c("hole1", 1000, 750, 60), b: c("hole1", 1000, 750, 60),
    offsetX: 0, offsetY: 0, quantity: 4 },
];
describe("workshop dimension paper placement", () => {
  it("places horizontal, vertical, and diameter texts in separate paper gutters", () => {
    const result = layoutWorkshopDimensions(dimensions, frame);
    expect(result.omitted).toBe(0);
    expect(result.placed.map((p) => p.mode)).toEqual(["HORIZONTAL", "VERTICAL", "DIAMETER"]);
    expect(result.placed[0]!.label).toBe("3000");
    expect(result.placed[2]!.label).toBe("4× Ø120");
    expect(result.placed[0]!.labelY).toBeLessThan(frame.originY);
    expect(result.placed[1]!.labelX).toBeGreaterThan(frame.originX + frame.drawnWidth);
    expect(result.placed[2]!.labelY).toBeGreaterThan(frame.originY + frame.drawnHeight);
    expect(result.placed.every((p) => p.lines.length >= 1)).toBe(true);
  });
  it("keeps manually moved labels and hides explicitly disabled ones", () => {
    const base = layoutWorkshopDimensions(dimensions, frame);
    const key = workshopDimensionKey(dimensions[0]!);
    const other = workshopDimensionKey(dimensions[1]!);
    const changed = layoutWorkshopDimensions(dimensions, frame, {
      [key]: { dx: 11, dy: 5 },
      [other]: { hidden: true },
    });
    expect(changed.placed.find((p) => p.key === key)!.labelX).toBeCloseTo(
      base.placed.find((p) => p.key === key)!.labelX + 11,
    );
    expect(changed.placed.some((p) => p.key === other)).toBe(false);
    expect(changed.placed.find((p) => p.key === key)!.lines).toHaveLength(4);
  });
  it("shows original STEP reference grips and allows retargeting each end of one cota", () => {
    const before = layoutWorkshopDimensions(dimensions, frame).placed[0]!;
    expect(before.anchorA).toEqual({ x: 130, y: 350 });
    expect(before.anchorB).toEqual({ x: 430, y: 350 });
    expect(before.referenceEdited).toBe(false);
    const key = workshopDimensionKey(dimensions[0]!);
    const adjusted = layoutWorkshopDimensions(dimensions, frame, {
      [key]: { anchorB: { x: 2000, y: 0 } },
    }).placed;
    const picked = adjusted.find((dim) => dim.key === key)!;
    expect(picked.label).toBe("2000");
    expect(picked.referenceEdited).toBe(true);
    expect(picked.anchorA).toEqual(before.anchorA);
    expect(picked.anchorB).toEqual({ x: 330, y: 350 });
    // Changes belong to this View's overrides, never to STEP source dimensions.
    expect(dimensions[0]!.b.x).toBe(3000);
    expect(layoutWorkshopDimensions(dimensions, frame).placed[0]!.label).toBe("3000");
    expect(layoutWorkshopDimensions(dimensions, frame, {
      [key]: { anchorB: { x: 2000, y: 0 }, hidden: true },
    }).placed.find((dim) => dim.key === key)).toBeUndefined();
  });

  it("moves a dimension line without changing its original geometric anchor", () => {
    const original = layoutWorkshopDimensions(dimensions, frame).placed;
    const horizontalKey = workshopDimensionKey(dimensions[0]!);
    const verticalKey = workshopDimensionKey(dimensions[1]!);
    const changed = layoutWorkshopDimensions(dimensions, frame, {
      [horizontalKey]: { lineDy: -12 },
      [verticalKey]: { lineDx: 14 },
    }).placed;
    const originalHorizontal = original.find((d) => d.key === horizontalKey)!;
    const movedHorizontal = changed.find((d) => d.key === horizontalKey)!;
    const originalVertical = original.find((d) => d.key === verticalKey)!;
    const movedVertical = changed.find((d) => d.key === verticalKey)!;
    expect(movedHorizontal.labelY).toBeCloseTo(originalHorizontal.labelY - 12);
    expect(movedVertical.labelX).toBeCloseTo(originalVertical.labelX + 14);
    // Witness lines remain anchored at exact projected STEP points.
    expect(movedHorizontal.lines[0]?.x1).toBe(originalHorizontal.lines[0]?.x1);
    expect(movedHorizontal.lines[0]?.y1).toBe(originalHorizontal.lines[0]?.y1);
    expect(movedVertical.lines[0]?.x1).toBe(originalVertical.lines[0]?.x1);
    expect(movedVertical.lines[0]?.y1).toBe(originalVertical.lines[0]?.y1);
    expect(movedHorizontal.label).toBe("3000");
    expect(movedVertical.label).toBe(originalVertical.label);
  });

  it("omits crowded labels rather than overlapping text in the same gutter", () => {
    const many: EngineeringDimensionInstruction[] = Array.from({ length: 9 }, (_, i) => ({
      mode: "HORIZONTAL" as const,
      a: p("a"+i, 0, 0),
      b: p("b"+i, 3000, 0), offsetX: 0, offsetY: 0,
    }));
    const result = layoutWorkshopDimensions(many, frame);
    expect(result.placed.length).toBeGreaterThan(0);
    expect(result.omitted).toBeGreaterThan(0);
    expect(new Set(result.placed.map((p) => p.labelY)).size).toBe(result.placed.length);
    expect(layoutWorkshopDimensions(many, { ...frame, width: -1 }).placed).toEqual([]);
  });
  it("retains readable metric precision", () => {
    expect(workshopMillimetres(3.75)).toBe("3.75");
    expect(workshopMillimetres(-1234.56)).toBe("1234.6");
  });
});
it("keeps every chain line aligned and the overall dimension exterior", () => {
  const a = p("a", 0, 0), b = p("b", 1500, 750), c = p("c", 3000, 1500);
  const instructions: EngineeringDimensionInstruction[] = [];
  for (const mode of ["HORIZONTAL", "VERTICAL"] as const) {
    instructions.push(
      { mode, a, b, assemblyLane: "CHAIN", offsetX: 0, offsetY: 0 },
      { mode, a: b, b: c, assemblyLane: "CHAIN", offsetX: 0, offsetY: 0 },
      { mode, a, b: c, assemblyLane: "OVERALL", offsetX: 0, offsetY: 0 },
    );
  }
  const result = layoutWorkshopDimensions(instructions, frame);
  expect(result.omitted).toBe(0);
  for (const mode of ["HORIZONTAL", "VERTICAL"] as const) {
    const placed = instructions.filter(d => d.mode === mode)
      .map(d => result.placed.find(item => item.key === workshopDimensionKey(d))!);
    const axis = mode === "HORIZONTAL" ? "y1" : "x1";
    expect(placed[0]!.lines[2]![axis]).toBe(placed[1]!.lines[2]![axis]);
    const outer = placed[2]!.lines[2]![axis];
    const inner = placed[0]!.lines[2]![axis];
    expect(mode === "HORIZONTAL" ? outer < inner : outer > inner).toBe(true);
  }
});

describe("short assembly chain intervals", () => {
  it("renders both piece lengths (5290 and 135) plus 5425 overall at reduced paper scale", () => {
    const features = [
      p("start", 0, 0), p("end", 5290, 290),
      { ...p("start", 5290, 0), instanceId: "i2" },
      { ...p("end", 5425, 500), instanceId: "i2" },
    ];
    const paper = { ...frame, scale: 0.05, drawnWidth: 271.25, drawnHeight: 25 };
    const dims = planAssemblyChainDimensions(features).filter(d => d.mode === "HORIZONTAL");
    const result = layoutWorkshopDimensions(dims, paper);
    expect(result.omitted).toBe(0);
    expect(result.placed.map(d => d.label)).toEqual(["5425", "5290", "135"]);
    const [overall, first, second] = result.placed;
    expect(first!.lines[2]!.y1).toBe(second!.lines[2]!.y1);
    expect(overall!.lines[2]!.y1).toBeLessThan(first!.lines[2]!.y1);
    expect(Math.abs(second!.lines[2]!.x2 - second!.lines[2]!.x1)).toBeCloseTo(6.75);
  });
  it("retains a short vertical chain and moves colliding text, not its line", () => {
    const a = p("start", 0, 0), b = p("join", 0, 100), c = p("end", 0, 200);
    const chain: EngineeringDimensionInstruction[] = [
      { mode: "VERTICAL", a, b, assemblyLane: "CHAIN", offsetX: 0, offsetY: 0 },
      { mode: "VERTICAL", a: b, b: c, assemblyLane: "CHAIN", offsetX: 0, offsetY: 0 },
      { mode: "VERTICAL", a, b: c, assemblyLane: "OVERALL", offsetX: 0, offsetY: 0 },
    ];
    const result = layoutWorkshopDimensions(chain, { ...frame, scale: 0.05, drawnHeight: 10 });
    expect(result.omitted).toBe(0);
    const first = result.placed.find(d => d.key === workshopDimensionKey(chain[0]!))!;
    const second = result.placed.find(d => d.key === workshopDimensionKey(chain[1]!))!;
    expect(first.lines[2]!.x1).toBe(second.lines[2]!.x1);
    expect(first.label).toBe("100");
    expect(second.label).toBe("100");
    expect(Math.abs(first.labelY - second.labelY)).toBeGreaterThanOrEqual(13);
    expect(second.lines).toHaveLength(4);
    const guide = second.lines[3]!;
    const labelLeft = second.labelX - (second.label.length * 8 * 0.59 + 6) / 2 - 3;
    expect(guide.x2).toBeLessThan(labelLeft);
    const hidden = layoutWorkshopDimensions(chain, { ...frame, scale: 0.05, drawnHeight: 10 }, {
      [workshopDimensionKey(chain[1]!)]: { hidden: true },
    });
    expect(hidden.placed.map(d => d.key)).not.toContain(workshopDimensionKey(chain[1]!));
  });
  it("keeps legacy short piece dimensions subject to their original threshold", () => {
    const short: EngineeringDimensionInstruction = {
      mode: "HORIZONTAL", a: p("start", 0, 0), b: p("end", 135, 0), offsetX: 0, offsetY: 0,
    };
    expect(layoutWorkshopDimensions([short], frame).omitted).toBe(1);
  });
});

it("renders both overlapping pieces and the exterior on each axis, including shared references", () => {
  const features = [
    p("a", 0, 105), p("b", 5400, 395),
    { ...p("a", 5290, 0), instanceId: "i2" },
    { ...p("b", 5425, 500), instanceId: "i2" },
  ];
  const dims = planAssemblyChainDimensions(features);
  const paper = { ...frame, scale: 0.05, drawnWidth: 271.25, drawnHeight: 25 };
  const result = layoutWorkshopDimensions(dims, paper);
  expect(result.omitted).toBe(0);
  expect(result.placed.filter(d => d.mode === "HORIZONTAL").map(d => d.label)).toEqual(["5425", "5400", "135"]);
  expect(result.placed.filter(d => d.mode === "VERTICAL").map(d => d.label)).toEqual(["500", "500", "290"]);
  expect(new Set(result.placed.map(d => d.key)).size).toBe(6);
  for (const mode of ["HORIZONTAL", "VERTICAL"] as const) {
    const chain = dims.filter(d => d.mode === mode && d.assemblyLane === "CHAIN");
    const overall = dims.find(d => d.mode === mode && d.assemblyLane === "OVERALL")!;
    const lines = chain.map(d => result.placed.find(item => item.key === workshopDimensionKey(d))!.lines[2]!);
    const outer = result.placed.find(item => item.key === workshopDimensionKey(overall))!.lines[2]!;
    if (mode === "HORIZONTAL") {
      expect(lines[0]!.y1).toBe(lines[1]!.y1);
      expect(outer.y1).toBeLessThan(lines[0]!.y1);
    } else {
      expect(lines[0]!.x1).toBe(lines[1]!.x1);
      expect(outer.x1).toBeGreaterThan(lines[0]!.x1);
    }
  }
  const same = dims.find(d => d.assemblySharesOverall)!;
  const general = dims.find(d => d.mode === same.mode && d.assemblyLane === "OVERALL")!;
  expect(workshopDimensionKey(same)).not.toBe(workshopDimensionKey(general));
  const hidden = layoutWorkshopDimensions(dims, paper, {
    [workshopDimensionKey(same)]: { hidden: true },
  });
  expect(hidden.placed.some(d => d.key === workshopDimensionKey(general))).toBe(true);
  expect(hidden.placed.some(d => d.key === workshopDimensionKey(same))).toBe(false);
});

it("keeps the automatic guide of the overlapping 290/500 vertical cotas outside the text", () => {
  const features = [
    p("a", 0, 105), p("b", 5400, 395),
    { ...p("a", 5290, 0), instanceId: "i2" },
    { ...p("b", 5425, 500), instanceId: "i2" },
  ];
  const paper = { ...frame, scale: 0.05, drawnWidth: 271.25, drawnHeight: 25 };
  const dims = planAssemblyChainDimensions(features).filter(d => d.mode === "VERTICAL");
  const result = layoutWorkshopDimensions(dims, paper);
  expect(result.omitted).toBe(0);
  const dim290 = result.placed.find(d => d.label === "290")!;
  const inner500 = result.placed.find(d => d.key === workshopDimensionKey(dims.find(d => d.assemblySharesOverall)!))!;
  expect(dim290.lines[2]!.x1).toBe(inner500.lines[2]!.x1);
  expect(dim290.lines).toHaveLength(4);
  const guide = dim290.lines[3]!;
  // Three-digit labels have the same clearance width: guide stays left
  // of both labels throughout its length, including the destination.
  for (const d of [dim290, inner500]) {
    const left = d.labelX - (d.label.length * 8 * 0.59 + 6) / 2 - 3;
    expect(Math.max(guide.x1, guide.x2)).toBeLessThan(left);
  }
});
it("approaches a displaced horizontal label below its clearance box", () => {
  const a = p("a", 0, 0), b = p("b", 100, 0), c = p("c", 200, 0);
  const chain: EngineeringDimensionInstruction[] = [
    { mode: "HORIZONTAL", a, b, assemblyLane: "CHAIN", offsetX: 0, offsetY: 0 },
    { mode: "HORIZONTAL", a: b, b: c, assemblyLane: "CHAIN", offsetX: 0, offsetY: 0 },
  ];
  const paper = { ...frame, originX: 200, scale: 0.05, drawnWidth: 10 };
  const result = layoutWorkshopDimensions(chain, paper);
  expect(result.omitted).toBe(0);
  const moved = result.placed.find(d => d.lines.length === 4)!;
  expect(moved.lines[3]!.y2).toBeGreaterThan(moved.labelY + 3);
  expect(moved.lines[2]!.y1).toBe(result.placed[0]!.lines[2]!.y1);
});
