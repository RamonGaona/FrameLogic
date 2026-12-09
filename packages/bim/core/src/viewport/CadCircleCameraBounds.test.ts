import { describe, expect, it } from "vitest";
import { cadCircleWorldBounds } from "./CadCircleCameraBounds";

describe("CAD circle analytic world bounds", () => {
  it("frames the 10000 mm XY circle around global origin", () => {
    const box = cadCircleWorldBounds({ center: { x: 0, y: 0, z: 0 },
      radius: 10000, xAxis: { x: 1, y: 0, z: 0 }, yAxis: { x: 0, y: 1, z: 0 } });
    expect(box.min.x).toBe(-10000);
    expect(box.max.x).toBe(10000);
    expect(box.min.y).toBe(-10000);
    expect(box.max.y).toBe(10000);
    expect(box.min.z).toBe(0);
    expect(box.max.z).toBe(0);
  });

  it("computes accurate bounds for a displaced XZ circle", () => {
    const box = cadCircleWorldBounds({ center: { x: 100, y: -7, z: 5 },
      radius: 500, xAxis: { x: 1, y: 0, z: 0 }, yAxis: { x: 0, y: 0, z: 1 } });
    expect(box.min.toArray()).toEqual([-400, -7, -495]);
    expect(box.max.toArray()).toEqual([600, -7, 505]);
  });

  it("rejects invalid circle parameters instead of framing a corrupt object", () => {
    expect(() => cadCircleWorldBounds({ center: { x: 0, y: 0, z: 0 },
      radius: Infinity, xAxis: { x: 1, y: 0, z: 0 }, yAxis: { x: 0, y: 1, z: 0 } }))
      .toThrow();
  });
});
