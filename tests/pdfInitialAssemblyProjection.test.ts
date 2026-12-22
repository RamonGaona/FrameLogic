import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GeneralPdfController, type GeneralPdfRequest } from "../packages/bim/core/src/drawing/GeneralPdfController";
import { assemblyProjectionSignature, projectAssembly, type AssemblyProjection } from "../packages/bim/core/src/drawing/AssemblyProjectionEngine";

vi.mock("../packages/bim/core/src/drawing/AssemblyProjectionEngine", () => ({
  assemblyProjectionSignature: vi.fn(),
  projectAssembly: vi.fn(),
  projectAssemblySection: vi.fn(),
}));

const a = { instanceId: "p1", topologyId: "a", kind: "VERTEX" as const, x: 0, y: 0 };
const b = { instanceId: "p2", topologyId: "b", kind: "VERTEX" as const, x: 3, y: 1 };
const projection: AssemblyProjection = {
  width: 3, height: 1, offsetX: 0.1, offsetY: 0.2,
  segments: [{ x1: 0, y1: 0, x2: 3, y2: 1 }],
  features: [a, b],
  dimensions: [{ mode: "HORIZONTAL", a, b, offsetX: 0, offsetY: -42 }],
  anchors: [{ instanceId: "p1", x: 0, y: 0 }],
  exactInstances: 2, fallbackInstances: 0, assemblyOcclusionExact: true, warnings: [],
};
const mesh = { width: 4, height: 2, segments: [{ x1: 0, y1: 0, x2: 4, y2: 2 }] };

function fixture() {
  const sheet = { views: [] as Array<Record<string, unknown>> };
  const sheets = new Map([["sheet", sheet]]);
  const layout = { x: 50, y: 60, scaleDenominator: 20 };
  const annotations = [{ kind: "DIMENSION", text: "Manual" }];
  const workspace = { render: vi.fn(), setStatus: vi.fn(), documents: new Map([["sheet", { annotations }]]) };
  const active = vi.fn(() => "sheet");
  const controller: GeneralPdfController = Object.assign(Object.create(GeneralPdfController.prototype), {
    disposed: false,
    designModel: {}, designScene: {},
    production: { sheets },
    professional: { ensureViewLayout: vi.fn(() => layout) },
    workspace,
    initialAssemblyProjections: new WeakSet(),
    getOrderedEntries: () => [{ targetId: "sheet", label: "Hoja" }],
    collectAutomaticViewOrientationPoints: () => [],
    buildPlanGeometry: () => mesh,
    openSheet: vi.fn(() => true),
    getActiveSheetId: active,
  });
  vi.stubGlobal("window", { prompt: vi.fn(() => "1"), alert: vi.fn() });
  const request = {
    assemblyId: "assembly", assemblyName: "Ensamble", instanceIds: ["p1", "p2"],
    workPlane: {
      mode: "WORLD", enabled: true, origin: new THREE.Vector3(),
      xAxis: new THREE.Vector3(1, 0, 0), yAxis: new THREE.Vector3(0, 1, 0),
      normal: new THREE.Vector3(0, 0, 1),
    },
  } as GeneralPdfRequest;
  return { controller, request, sheet, sheets, layout, annotations, workspace, active };
}

function deferred() {
  let resolve!: (value: AssemblyProjection | null) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<AssemblyProjection | null>((yes, no) => { resolve = yes; reject = no; });
  vi.mocked(projectAssembly).mockReturnValueOnce(promise);
  return { resolve, reject };
}

describe("Enviar a PDF: first assembly View", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(assemblyProjectionSignature).mockReturnValue("model-1");
  });
  afterEach(() => vi.unstubAllGlobals());

  it("opens the mesh preview then renders STEP dimensions without changing orientation", async () => {
    const pending = deferred();
    const f = fixture();
    expect(f.controller.sendAssembly(f.request)).toBe(true);
    const view = f.sheet.views[0]!;
    expect(view.width).toBe(mesh.width);
    expect(projectAssembly).toHaveBeenCalledTimes(1);
    expect(vi.mocked(projectAssembly).mock.calls[0]![0].instanceIds).toEqual(["p1", "p2"]);
    const plane = view.workPlane;
    const overrides = { custom: { textOffsetX: 10 } };
    view.dimensionOverrides = overrides;
    const renders = f.workspace.render.mock.calls.length;
    pending.resolve(projection);
    await vi.waitFor(() => expect(view.automaticDimensions).toEqual(projection.dimensions));
    expect(view.workPlane).toBe(plane);
    expect(view.width).toBe(projection.width);
    expect(view.offsetX).toBe(projection.offsetX);
    expect(view.segments).toBe(projection.segments);
    expect(view.automaticAnchors).toEqual(projection.anchors);
    expect(view.geometrySignature).toBe("model-1");
    expect(view.dimensionOverrides).toBe(overrides);
    expect(f.layout).toMatchObject({ x: 50, y: 60, scaleDenominator: 20 });
    expect(f.annotations).toEqual([{ kind: "DIMENSION", text: "Manual" }]);
    expect(f.workspace.render.mock.calls.length).toBeGreaterThan(renders);
    expect(f.sheet.views).toHaveLength(1);
  });

  it("keeps the mesh and reports STEP failure", async () => {
    const pending = deferred();
    const f = fixture();
    f.controller.sendAssembly(f.request);
    const view = f.sheet.views[0]!;
    pending.reject(new Error("HLR failure"));
    await vi.waitFor(() => expect(view.automaticWarnings).toEqual([expect.stringContaining("HLR failure")]));
    expect(view.width).toBe(mesh.width);
    expect(view.automaticDimensions).toBeUndefined();
  });

  it("does not apply a result to a removed or reoriented View", async () => {
    const pending = deferred();
    const f = fixture();
    f.controller.sendAssembly(f.request);
    const view = f.sheet.views[0]!;
    view.workPlane = { ...view.workPlane as object };
    pending.resolve(projection);
    await pendingMicrotasks();
    expect(view.automaticDimensions).toBeUndefined();
    expect(view.width).toBe(mesh.width);

    const next = deferred();
    const g = fixture();
    g.controller.sendAssembly(g.request);
    const removed = g.sheet.views.pop()!;
    next.resolve(projection);
    await pendingMicrotasks();
    expect(removed.automaticDimensions).toBeUndefined();
  });

  it("stores the result on its original sheet even if another sheet is active", async () => {
    const pending = deferred();
    const f = fixture();
    f.controller.sendAssembly(f.request);
    const renders = f.workspace.render.mock.calls.length;
    f.active.mockReturnValue("different-sheet");
    pending.resolve(projection);
    await vi.waitFor(() => expect(f.sheet.views[0]!.automaticDimensions).toEqual(projection.dimensions));
    expect(f.workspace.render.mock.calls.length).toBe(renders);
  });

  it("does not attach stale dimensions if the source model changes", async () => {
    const pending = deferred();
    const f = fixture();
    f.controller.sendAssembly(f.request);
    vi.mocked(assemblyProjectionSignature).mockReturnValue("model-2");
    pending.resolve(projection);
    const view = f.sheet.views[0]!;
    await vi.waitFor(() => expect(view.automaticWarnings).toEqual([expect.stringContaining("Cambió el modelo")]));
    expect(view.automaticDimensions).toBeUndefined();
  });
});

async function pendingMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
}
