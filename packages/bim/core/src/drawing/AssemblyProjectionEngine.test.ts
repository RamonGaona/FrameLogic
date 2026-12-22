import { describe, it, expect } from "vitest";
import type { AutomaticDimensionPoint } from "./AutoDrawingPlanner";
import { planExactAssemblyDimensions } from "./AssemblyProjectionEngine";

const v = (id: string, x: number, y: number): AutomaticDimensionPoint =>
  ({ instanceId: "p1", topologyId: id, kind: "VERTEX", x, y });
const c = (id: string, x: number, y: number, radius: number): AutomaticDimensionPoint =>
  ({ instanceId: "p1", topologyId: id, kind: "CIRCLE", x, y, radius });

describe("assembly workshop dimensions", () => {
  it("uses STEP topology endpoints and centers, never synthetic mesh measurements", () => {
    const planned = planExactAssemblyDimensions([
      v("v0", 0, 0), v("v1", 3, 0), v("v2", 3, 0.5),
      c("hole:1", 0.6, 0.2, 0.04),
    ]);
    expect(planned.some((d) => d.mode === "HORIZONTAL"
      && d.a.topologyId === "v0" && d.b.topologyId === "v1")).toBe(true);
    expect(planned.some((d) => d.mode === "VERTICAL")).toBe(true);
    expect(planned.some((d) => d.mode === "DIAMETER"
      && d.a.topologyId === "hole:1"
      && d.a.radius === 0.04)).toBe(true);
  });
  it("produces no dimension when B-Rep vertices are absent", () => {
    expect(planExactAssemblyDimensions([])).toEqual([]);
    expect(planExactAssemblyDimensions([c("hole", 0, 0, 0.1)])).toEqual([]);
  });
  it("deduplicates coincident circles and respects annotation budget", () => {
    const features = [v("a", 0, 0), v("b", 4, 2),
      c("c0", 1, 1, 0.125), c("c1", 1, 1, 0.125)];
    const planned = planExactAssemblyDimensions(features);
    expect(planned.filter((d) => d.mode === "DIAMETER")).toHaveLength(1);
    expect(planExactAssemblyDimensions(features, 2)).toHaveLength(2);
    expect(planExactAssemblyDimensions(features, -1)).toEqual([]);
  });
  it("caps dense feature output and preserves real topology IDs", () => {
    const features = Array.from({ length: 100 }, (_, i) =>
      v("v" + i, i * 0.1, (i % 4) * 0.05));
    const planned = planExactAssemblyDimensions(features, 10000);
    expect(planned.length).toBeLessThanOrEqual(32);
    expect(planned.every((d) =>
      d.a.topologyId.startsWith("v") && d.b.topologyId.startsWith("v"))).toBe(true);
  });
});

describe("assembly boundary chain", () => {
  it("uses only the outermost projected vertices of each piece and a single overall per axis", () => {
    const point = (instanceId: string, id: string, x: number, y: number) =>
      ({ ...v(id, x, y), instanceId });
    const points = [
      point("a", "start", 0, 0), point("a", "inner", 20, 20), point("a", "end", 100, 80),
      point("b", "start", 100, 0), point("b", "end", 250, 80),
      point("c", "start", 300, 10), point("c", "end", 400, 90),
      c("hole", 25, 25, 5),
    ];
    const dims = planExactAssemblyDimensions(points);
    const h = dims.filter(d => d.mode === "HORIZONTAL");
    expect(h.filter(d => d.assemblyLane === "CHAIN").map(d => [d.a.x, d.b.x]))
      .toEqual([[0, 100], [100, 250], [300, 400]]);
    expect(h.filter(d => d.assemblyLane === "CHAIN").every(d => d.a.instanceId === d.b.instanceId)).toBe(true);
    expect(h.filter(d => d.assemblyLane === "OVERALL").map(d => [d.a.x, d.b.x])).toEqual([[0, 400]]);
    expect(dims.filter(d => d.mode === "VERTICAL" && d.assemblyLane === "OVERALL")).toHaveLength(1);
    expect(dims.every(d => d.a.kind === "VERTEX" && d.b.kind === "VERTEX")).toBe(true);
  });
  it("retains all piece spans, including the last piece, instead of capping the chain", () => {
    const points = Array.from({ length: 200 }, (_, i) => [
      { ...v("a", i * 10, 0), instanceId: String(i) },
      { ...v("b", (i + 1) * 10, 0), instanceId: String(i) },
    ]).flat();
    const dims = planExactAssemblyDimensions(points);
    expect(dims.filter(d => d.assemblyLane === "CHAIN")).toHaveLength(200);
    expect(dims.find(d => d.assemblyLane === "OVERALL")?.b.x).toBe(2000);
  });
  it("does not duplicate an overall span or plan a zero-span dimension", () => {
    const dims = planExactAssemblyDimensions([v("a", 0, 0), v("b", 50, 0)], 18, "ASSEMBLY");
    expect(dims).toHaveLength(1);
    expect(dims[0]?.assemblyLane).toBe("OVERALL");
  });
});

describe("assembly piece spans", () => {
  it("keeps the overlapping lengths 5400 and 135 without splitting at 5290 or 25", () => {
    const points = [
      v("a", 0, 105), v("b", 5400, 395),
      { ...v("a", 5290, 0), instanceId: "p2" },
      { ...v("b", 5425, 500), instanceId: "p2" },
    ];
    const dimensions = planExactAssemblyDimensions(points);
    const h = dimensions.filter(d => d.mode === "HORIZONTAL");
    const y = dimensions.filter(d => d.mode === "VERTICAL");
    expect(h.map(d => [d.assemblyLane, d.a.x, d.b.x])).toEqual([
      ["OVERALL", 0, 5425], ["CHAIN", 0, 5400], ["CHAIN", 5290, 5425],
    ]);
    expect(y.map(d => [d.assemblyLane, d.b.y - d.a.y])).toEqual([
      ["OVERALL", 500], ["CHAIN", 500], ["CHAIN", 290],
    ]);
    expect(y[1]?.assemblySharesOverall).toBe(true);
    expect(dimensions.filter(d => d.assemblyLane === "CHAIN").every(d => d.a.instanceId === d.b.instanceId)).toBe(true);
  });
  it("keeps one dimension for each distinct piece even when their projected spans coincide", () => {
    const points = [
      v("a", 0, 0), v("b", 100, 50),
      { ...v("a", 0, 0), instanceId: "p2" },
      { ...v("b", 100, 50), instanceId: "p2" },
    ];
    const dims = planExactAssemblyDimensions(points).filter(d => d.mode === "HORIZONTAL");
    expect(dims).toHaveLength(3);
    expect(dims.filter(d => d.assemblyLane === "CHAIN").map(d => d.a.instanceId)).toEqual(["p1", "p2"]);
  });
});
