import { describe, expect, it } from "vitest";
import { parseLocalChatCircleCommand } from "./localChatCircleCommand";

describe("local CAD CIRCLE chat commands", () => {
  it("parses the exact requested phrase, using world XY and native millimetres", () => {
    expect(parseLocalChatCircleCommand("crea circulo de radio 10000 en 0,0,0"))
      .toEqual({ kind: "prepare_circle", center: { x: 0, y: 0, z: 0 },
        radius: 10000, plane: "XY" });
    expect(parseLocalChatCircleCommand("Crea un círculo de radio 10000 mm en (0,0,0)"))
      .toEqual({ kind: "prepare_circle", center: { x: 0, y: 0, z: 0 },
        radius: 10000, plane: "XY" });
  });

  it("supports positive diameter, decimal center and explicit global planes", () => {
    expect(parseLocalChatCircleCommand("dibuja círculo de diámetro 2000 en (2.5,-3,7) plano XZ"))
      .toEqual({ kind: "prepare_circle", center: { x: 2.5, y: -3, z: 7 },
        radius: 1000, plane: "XZ" });
    expect(parseLocalChatCircleCommand("traza un circulo de radio 30 en 2,3,4 plano YZ"))
      .toEqual({ kind: "prepare_circle", center: { x: 2, y: 3, z: 4 },
        radius: 30, plane: "YZ" });
  });

  it("uses the native interactive CIRCLE for instructions without geometry", () => {
    expect(parseLocalChatCircleCommand("crea círculo")).toMatchObject({ kind: "start_circle" });
  });

  it("rejects ambiguous, invalid, huge or negative radii or centers", () => {
    for (const command of [
      "crea circulo de radio 10000",
      "crea circulo de radio 0 en 0,0,0",
      "crea círculo de radio -5 en 0,0,0",
      "crea círculo de radio 1000001 en 0,0,0",
      "crea círculo de radio 20 en 2000000,0,0",
      "crea círculo de radio x en 0,0,0",
      "crea círculo de radio 100 en 0,0,0 plano ZW",
    ]) {
      expect(parseLocalChatCircleCommand(command)).toMatchObject({ kind: "invalid_circle" });
    }
  });

  it("does not capture existing LINE or piece commands", () => {
    expect(parseLocalChatCircleCommand("dibuja una línea desde (0,0,0) hasta (2000,0,0)"))
      .toBeNull();
    expect(parseLocalChatCircleCommand("mueve la pieza 100 en X")).toBeNull();
  });
});
