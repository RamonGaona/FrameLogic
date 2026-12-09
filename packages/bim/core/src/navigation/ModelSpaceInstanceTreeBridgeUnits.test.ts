import { describe, expect, it } from "vitest";
import { formatStandaloneCadLineLengthMm } from "./ModelSpaceInstanceTreeBridgeController";

describe("standalone CAD LINE units in INSTANCIAS", () => {
  it("labels 2000 native model units as 2000 mm, not 2000 m", () => {
    expect(formatStandaloneCadLineLengthMm({
      start: { x: 0, y: 0, z: 0 },
      end: { x: 2000, y: 0, z: 0 },
    })).toBe("2000 mm");
  });

  it("measures physical length in 3D millimetres and rounds to 0.001 mm", () => {
    expect(formatStandaloneCadLineLengthMm({
      start: { x: 1, y: -3, z: 10 },
      end: { x: 4, y: 1, z: 10 },
    })).toBe("5 mm");
    expect(formatStandaloneCadLineLengthMm({
      start: { x: 0, y: 0, z: 0 },
      end: { x: 0.123456, y: 0, z: 0 },
    })).toBe("0.123 mm");
  });
});
