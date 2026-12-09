import { describe, expect, it } from "vitest";
import { parseLocalChatLineCommand } from "./localChatLineCommand";

describe("local CAD LINE chat commands", () => {
  it("restores interactive LINE activation for an instruction without a starting point", () => {
    expect(parseLocalChatLineCommand("dibuja una línea")).toMatchObject({ kind: "start_line" });
    expect(parseLocalChatLineCommand("dibuja una linea de 2000 mm en X")).toMatchObject({
      kind: "start_line",
    });
    expect(parseLocalChatLineCommand("traza una línea")).toMatchObject({ kind: "start_line" });
  });

  it("prepares exact world XYZ endpoints instead of directly mutating the model", () => {
    expect(parseLocalChatLineCommand("dibuja una línea desde (0,0,0) hasta (2000,0,0)"))
      .toEqual({ kind: "prepare_line",
        start: { x: 0, y: 0, z: 0 }, end: { x: 2000, y: 0, z: 0 } });
    expect(parseLocalChatLineCommand("traza una línea desde (-100.5,2,3) hasta (200,2,3)"))
      .toEqual({ kind: "prepare_line",
        start: { x: -100.5, y: 2, z: 3 }, end: { x: 200, y: 2, z: 3 } });
  });

  it("accepts a length along a signed world axis only with a specified origin", () => {
    expect(parseLocalChatLineCommand("dibuja una linea de 2000 mm en X desde el origen"))
      .toEqual({ kind: "prepare_line",
        start: { x: 0, y: 0, z: 0 }, end: { x: 2000, y: 0, z: 0 } });
    expect(parseLocalChatLineCommand("crea una línea desde (10,20,30) de 250 mm en -Y"))
      .toEqual({ kind: "prepare_line",
        start: { x: 10, y: 20, z: 30 }, end: { x: 10, y: -230, z: 30 } });
  });

  it("rejects degenerate, overflowed, negative or ambiguous coordinate instructions", () => {
    for (const instruction of [
      "dibuja una línea desde (0,0,0) hasta (0,0,0)",
      "dibuja una línea desde (0,0,0) hasta (2000000,0,0)",
      "dibuja una línea de -200 mm en X desde el origen",
      "dibuja una línea desde (0,0,0) hasta (x,2,3)",
      "dibuja una línea desde el origen",
    ]) {
      expect(parseLocalChatLineCommand(instruction)).toMatchObject({ kind: "invalid_line" });
    }
  });
  it("leaves other existing chat commands untouched", () => {
    expect(parseLocalChatLineCommand("mueve esta pieza 200 mm en X")).toBeNull();
    expect(parseLocalChatLineCommand("lista las piezas")).toBeNull();
  });
});
