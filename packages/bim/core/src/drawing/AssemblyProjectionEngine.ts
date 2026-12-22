/**
 * Assembly orthographic projection and exact topology feature extraction.
 * Reuses FrameLogic's OpenCascade STEP documents; no external dependency.
 *
 * When every instance has usable STEP B-Rep with rigid/uniform placement,
 * all parts share one OCCT HLR pass (including inter-part occlusion).
 * Mixed or distorted assemblies fall back to per-part projections and must
 * not be presented as exact manufacturing views.
 */
import * as THREE from "three";
import type { DesignModel } from "@framelogic/domain";
import { getOpenCascadeBrepKernel, OpenCascadeDrawingKernel } from "@framelogic/geometry";
import type { DesignSceneController } from "../design/DesignSceneController";
import { getStepBrepDocumentId } from "../step/StepEngineeringBridge";
import type { CadWorkPlaneState } from "../interaction/CadWorkPlaneController";
import type { AutomaticDimensionPoint } from "./AutoDrawingPlanner";
import { planAssemblyChainDimensions, type EngineeringDimensionInstruction } from "./EngineeringAutoDimensionPlanner";
import { planWorkshopFeatureDimensions } from "./WorkshopFeatureDimensionPlanner";

export interface AssemblyLine {
  readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number;
  readonly hidden?: boolean;
}
export interface AssemblyMarkAnchor {
  readonly instanceId: string; readonly x: number; readonly y: number;
}
export interface AssemblyProjection {
  readonly width: number;
  readonly height: number;
  readonly segments: readonly AssemblyLine[];
  readonly features: readonly AutomaticDimensionPoint[];
  readonly dimensions: readonly EngineeringDimensionInstruction[];
  readonly anchors: readonly AssemblyMarkAnchor[];
  readonly exactInstances: number;
  readonly fallbackInstances: number;
  readonly assemblyOcclusionExact: boolean;
  readonly warnings: readonly string[];
  /** Plane-space origin subtracted before the padded normalized drawing shift. */
  readonly offsetX?: number;
  readonly offsetY?: number;
}
export interface AssemblySectionProjection {
  readonly width: number;
  readonly height: number;
  readonly segments: readonly AssemblyLine[];
  readonly exactInstances: number;
  readonly label: string;
}
export interface AssemblyProjectionSource {
  readonly instanceIds: readonly string[];
  readonly dimensionScope?: "ASSEMBLY" | "PIECE";
  readonly workPlane: CadWorkPlaneState;
  readonly designModel: DesignModel;
  readonly designScene: DesignSceneController;
}
const EPSILON = 1e-10;
const MAX_SEGMENTS = 80000;
const MAX_DIMENSION_FEATURES = 7500;

/** Fingerprints transformations AND mesh revisions; no stale geometry is trusted. */
export function assemblyProjectionSignature(source: Pick<AssemblyProjectionSource, "instanceIds" | "designModel" | "designScene">): string {
  return source.instanceIds.map((instanceId) => {
    const piece = source.designModel.pieceInstances.get(instanceId);
    const object = source.designScene.getInstanceObject(instanceId);
    if (!piece || !object) return instanceId + ":missing";
    object.updateWorldMatrix(true, true);
    const geometries: string[] = [];
    object.traverse((child) => {
      if (child instanceof THREE.Mesh) geometries.push(child.geometry.uuid + ":" + (child.geometry.getAttribute("position")?.version ?? 0));
    });
    return [instanceId, piece.definitionId, getStepBrepDocumentId(piece.definitionId) ?? "",
      object.matrixWorld.elements.map((n) => n.toPrecision(12)).join(","), ...geometries].join(":");
  }).join("|");
}

/** Only genuine B-Rep points and coaxial circles may enter the dimension planner. */
export function planExactAssemblyDimensions(
  points: readonly AutomaticDimensionPoint[],
  limit = 18,
  scope = new Set(points.map((p) => p.instanceId)).size > 1 ? "ASSEMBLY" : "PIECE",
): EngineeringDimensionInstruction[] {
  return scope === "ASSEMBLY" ? planAssemblyChainDimensions(points)
    : planWorkshopFeatureDimensions(points, limit);
}

export async function projectAssembly(source: AssemblyProjectionSource,
  ocDrawing = new OpenCascadeDrawingKernel()): Promise<AssemblyProjection | null> {
  const ids = new Set(source.instanceIds);
  const assemblyDimensions = (source.dimensionScope ?? (ids.size > 1 ? "ASSEMBLY" : "PIECE")) === "ASSEMBLY";
  const basis = new THREE.Matrix4().makeBasis(
    source.workPlane.xAxis.clone().normalize(),
    source.workPlane.yAxis.clone().normalize(),
    source.workPlane.normal.clone().normalize(),
  );
  basis.setPosition(source.workPlane.origin);
  const worldToPlane = basis.invert();
  const raw: AssemblyLine[] = [];
  const points: AutomaticDimensionPoint[] = [];
  const anchors: AssemblyMarkAnchor[] = [];
  const warnings: string[] = [];
  let exactInstances = 0;
  let fallbackInstances = 0;
  let assemblyOcclusionExact = false;

  // The exact HLR must see ALL B-Rep objects together: occlusion cannot be
  // reconstructed by joining already-visible lines from individual pieces.
  const entries = [...source.designScene.getInstanceEntries()].filter(([instanceId, object]) => {
    if (!ids.has(instanceId) || !source.designModel.pieceInstances.get(instanceId)) return false;
    object.updateWorldMatrix(true, true);
    return !new THREE.Box3().setFromObject(object).isEmpty();
  });
  if (entries.length >= 2) {
    const placed = entries.map(([instanceId, object]) => {
      const piece = source.designModel.pieceInstances.get(instanceId)!;
      const documentId = getStepBrepDocumentId(piece.definitionId);
      return documentId && getOpenCascadeBrepKernel().getDocument(documentId)
        ? { instanceId, documentId, worldMatrix: [...object.matrixWorld.elements] } : null;
    });
    if (placed.every((item) => item !== null)) {
      const result = await ocDrawing.hiddenLinesAssembly(
        placed.filter((item): item is NonNullable<typeof item> => item !== null),
        { x: -source.workPlane.normal.x, y: -source.workPlane.normal.y,
          z: -source.workPlane.normal.z },
        { x: source.workPlane.yAxis.x, y: source.workPlane.yAxis.y,
          z: source.workPlane.yAxis.z },
      );
      if (result.precision === "BREP_EXACT" && result.visible.length) {
        const appendWorldSegments = (segments: typeof result.visible, hidden: boolean): void => {
          for (const segment of segments) {
            const a = new THREE.Vector3(segment.a.x, segment.a.y, segment.a.z)
              .applyMatrix4(worldToPlane);
            const b = new THREE.Vector3(segment.b.x, segment.b.y, segment.b.z)
              .applyMatrix4(worldToPlane);
            if (a.distanceToSquared(b) > EPSILON) {
              raw.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, hidden });
            }
          }
        };
        appendWorldSegments(result.visible, false);
        appendWorldSegments(result.hidden, true);
        assemblyOcclusionExact = true;
      } else {
        warnings.push("HLR del conjunto no verificado: "
          + (result.reason || "Sin proyección exacta visible."));
      }
    } else {
      warnings.push("HLR entre piezas no disponible: el conjunto contiene geometría sin STEP B-Rep.");
    }
  }

  for (const [instanceId, object] of entries) {
    if (!ids.has(instanceId)) continue;
    const piece = source.designModel.pieceInstances.get(instanceId);
    if (!piece) continue;
    object.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(object);
    if (box.isEmpty()) continue;
    const center = box.getCenter(new THREE.Vector3()).applyMatrix4(worldToPlane);
    anchors.push({ instanceId, x: center.x, y: center.y });
    const docId = getStepBrepDocumentId(piece.definitionId);
    const document = docId ? getOpenCascadeBrepKernel().getDocument(docId) : undefined;
    let projectedExactly = assemblyOcclusionExact;
    if (assemblyOcclusionExact) exactInstances++;

    if (!projectedExactly && docId && document) {
      const inverse = object.matrixWorld.clone().invert();
      const localDirection = source.workPlane.normal.clone()
        .multiplyScalar(-1).transformDirection(inverse).normalize();
      const localUp = source.workPlane.yAxis.clone().transformDirection(inverse).normalize();
      const result = await ocDrawing.hiddenLines(docId, localDirection, localUp);
      if (result.precision === "BREP_EXACT" && result.visible.length > 0) {
        const append = (segments: typeof result.visible, hidden: boolean): void => {
          for (const segment of segments) {
            const a = new THREE.Vector3(segment.a.x, segment.a.y, segment.a.z)
              .applyMatrix4(object.matrixWorld).applyMatrix4(worldToPlane);
            const b = new THREE.Vector3(segment.b.x, segment.b.y, segment.b.z)
              .applyMatrix4(object.matrixWorld).applyMatrix4(worldToPlane);
            if (a.distanceToSquared(b) < EPSILON) continue;
            raw.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, hidden });
          }
        };
        append(result.visible, false);
        append(result.hidden, true);
        projectedExactly = true;
        exactInstances++;
      } else if (result.reason) {
        warnings.push(instanceId.slice(0, 8) + ": " + result.reason);
      }
    }

    if (!projectedExactly) {
      fallbackInstances++;
      object.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        const edges = new THREE.EdgesGeometry(child.geometry, 28);
        const positions = edges.getAttribute("position");
        for (let i = 0; i + 1 < positions.count; i += 2) {
          const a = new THREE.Vector3().fromBufferAttribute(positions, i)
            .applyMatrix4(child.matrixWorld).applyMatrix4(worldToPlane);
          const b = new THREE.Vector3().fromBufferAttribute(positions, i + 1)
            .applyMatrix4(child.matrixWorld).applyMatrix4(worldToPlane);
          if (a.distanceToSquared(b) <= EPSILON) continue;
          raw.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
        }
        edges.dispose();
      });
    }
    if (raw.length > MAX_SEGMENTS) {
      throw new Error("La vista excede el límite de " + MAX_SEGMENTS
        + " segmentos. Divide el ensamble o crea vistas por subensamble.");
    }

    // Source geometry and vertex IDs remain exact even when HLR has a fallback.
    if (!document || (!assemblyDimensions && points.length >= MAX_DIMENSION_FEATURES)) continue;
    const toPlane = (p: { x: number; y: number; z: number }) =>
      new THREE.Vector3(p.x, p.y, p.z).multiplyScalar(document.modelScale)
        .applyMatrix4(object.matrixWorld).applyMatrix4(worldToPlane);
    if (assemblyDimensions) {
      // Keep the four projected extrema of every piece, without a global vertex cap.
      const extremes: AutomaticDimensionPoint[] = [];
      for (const vertex of document.vertices) {
        const p = toPlane(vertex.point);
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
        const point: AutomaticDimensionPoint = { instanceId, topologyId: vertex.id, kind: "VERTEX", x: p.x, y: p.y };
        if (!extremes.length) extremes.push(point, point, point, point);
        if (point.x < extremes[0]!.x) extremes[0] = point;
        if (point.x > extremes[1]!.x) extremes[1] = point;
        if (point.y < extremes[2]!.y) extremes[2] = point;
        if (point.y > extremes[3]!.y) extremes[3] = point;
      }
      points.push(...new Set(extremes));
      continue;
    }
    for (const vertex of document.vertices) {
      if (points.length >= MAX_DIMENSION_FEATURES) break;
      const p = toPlane(vertex.point);
      points.push({ instanceId, topologyId: vertex.id, kind: "VERTEX", x: p.x, y: p.y });
    }
    const scale = new THREE.Vector3();
    object.getWorldScale(scale);
    const isUniform = Math.max(Math.abs(scale.x - scale.y), Math.abs(scale.y - scale.z))
      <= Math.max(Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z), 1e-9) * 1e-5;
    if (!isUniform) continue; // distorted circles would be ellipses, not Ø annotations
    const normalTransform = new THREE.Matrix3().getNormalMatrix(object.matrixWorld);
    const viewNormal = source.workPlane.normal.clone().normalize();
    for (const edge of document.edges) {
      if (!edge.circle || points.length >= MAX_DIMENSION_FEATURES) continue;
      const normal = new THREE.Vector3(edge.circle.normal.x, edge.circle.normal.y, edge.circle.normal.z)
        .applyMatrix3(normalTransform).normalize();
      if (Math.abs(normal.dot(viewNormal)) < 0.995) continue;
      const center = toPlane(edge.circle.center);
      points.push({
        instanceId, topologyId: edge.id + ":center", kind: "CIRCLE",
        x: center.x, y: center.y,
        radius: edge.circle.radius * document.modelScale * Math.abs(scale.x),
      });
    }
  }
  if (!raw.length) return null;
  let minX = Number.POSITIVE_INFINITY, maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY, maxY = Number.NEGATIVE_INFINITY;
  for (const segment of raw) {
    minX = Math.min(minX, segment.x1, segment.x2);
    maxX = Math.max(maxX, segment.x1, segment.x2);
    minY = Math.min(minY, segment.y1, segment.y2);
    maxY = Math.max(maxY, segment.y1, segment.y2);
  }
  const padding = Math.max(maxX - minX, maxY - minY, 0.001) * 0.04;
  const dx = -minX + padding, dy = -minY + padding;
  const shift = (p: AutomaticDimensionPoint): AutomaticDimensionPoint =>
    ({ ...p, x: p.x + dx, y: p.y + dy });
  const features = points.map(shift);
  const complete = !assemblyDimensions || new Set(features.map((p) => p.instanceId)).size === ids.size;
  if (!complete) warnings.push("Cotas de conjunto omitidas: faltan vértices STEP de alguna pieza.");
  // Isometric dimensions are deliberately not generated by the caller.
  return {
    width: Math.max(0.001, maxX - minX) + padding * 2,
    height: Math.max(0.001, maxY - minY) + padding * 2,
    segments: raw.map((s) => ({ ...s,
      x1: s.x1 + dx, x2: s.x2 + dx, y1: s.y1 + dy, y2: s.y2 + dy })),
    features, dimensions: complete ? planExactAssemblyDimensions(features, 18, assemblyDimensions ? "ASSEMBLY" : "PIECE") : [],
    anchors: anchors.map((a) => ({ ...a, x: a.x + dx, y: a.y + dy })),
    exactInstances, fallbackInstances, assemblyOcclusionExact, warnings,
    offsetX: minX - padding, offsetY: minY - padding,
  };
}

/**
 * Physical intersection of placed STEP shapes by a world-space cutting plane.
 * This is NOT an HLR view of material behind the cut: only real B-Rep section
 * curves are returned. If a piece is missing STEP or has distorted placement,
 * no partial section is released for the drawing.
 */
export async function projectAssemblySection(
  source: AssemblyProjectionSource,
  label: string,
  ocDrawing = new OpenCascadeDrawingKernel(),
): Promise<AssemblySectionProjection | null> {
  if (!source.instanceIds.length || source.instanceIds.length > 128) return null;
  const ids = new Set(source.instanceIds);
  const worldBasis = new THREE.Matrix4().makeBasis(
    source.workPlane.xAxis.clone().normalize(),
    source.workPlane.yAxis.clone().normalize(),
    source.workPlane.normal.clone().normalize(),
  );
  worldBasis.setPosition(source.workPlane.origin);
  const worldToCut = worldBasis.invert();
  const raw: AssemblyLine[] = [];
  let sections = 0;
  const found = new Set<string>();
  for (const [instanceId, object] of source.designScene.getInstanceEntries()) {
    if (!ids.has(instanceId)) continue;
    const piece = source.designModel.pieceInstances.get(instanceId);
    if (!piece) return null;
    const documentId = getStepBrepDocumentId(piece.definitionId);
    if (!documentId) return null;
    const document = getOpenCascadeBrepKernel().getDocument(documentId);
    if (!document) return null;
    object.updateWorldMatrix(true, true);
    const world = object.matrixWorld;
    const axes = [
      new THREE.Vector3().setFromMatrixColumn(world, 0),
      new THREE.Vector3().setFromMatrixColumn(world, 1),
      new THREE.Vector3().setFromMatrixColumn(world, 2),
    ];
    const lengths = axes.map((axis) => axis.length());
    const size = lengths.reduce((a, b) => a + b, 0) / 3;
    if (!(size > 1e-12) || lengths.some((v) => Math.abs(v - size) > size * 1e-6)
      || Math.abs(axes[0]!.dot(axes[1]!)) > size * size * 1e-6
      || Math.abs(axes[0]!.dot(axes[2]!)) > size * size * 1e-6
      || Math.abs(axes[1]!.dot(axes[2]!)) > size * size * 1e-6) return null;
    // The world AABB is conservative for exclusion only; never declare
    // actual contact or a section from a bounding-box overlap.
    const box = new THREE.Box3().setFromObject(object);
    if (box.isEmpty()) return null;
    const center = box.getCenter(new THREE.Vector3());
    const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const normal = source.workPlane.normal.clone().normalize();
    const signedDistance = center.sub(source.workPlane.origin).dot(normal);
    const radius = Math.abs(normal.x) * half.x
      + Math.abs(normal.y) * half.y + Math.abs(normal.z) * half.z;
    if (Math.abs(signedDistance) > radius + 1e-9) {
      found.add(instanceId); // Definitely outside the physical cutting plane.
      continue;
    }
    const inverse = world.clone().invert();
    const localOrigin = source.workPlane.origin.clone().applyMatrix4(inverse);
    const localNormal = source.workPlane.normal.clone().transformDirection(inverse);
    const result = await ocDrawing.sectionByPlane(documentId, localOrigin, localNormal);
    if (result.precision !== "BREP_EXACT") return null;
    found.add(instanceId);
    if (!result.segments.length) continue; // Valid no-intersection for this piece.
    sections++;
    for (const segment of result.segments) {
      const a = new THREE.Vector3(segment.a.x, segment.a.y, segment.a.z)
        .applyMatrix4(world).applyMatrix4(worldToCut);
      const b = new THREE.Vector3(segment.b.x, segment.b.y, segment.b.z)
        .applyMatrix4(world).applyMatrix4(worldToCut);
      if (a.distanceToSquared(b) <= EPSILON) continue;
      raw.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
      if (raw.length > MAX_SEGMENTS) return null;
    }
  }
  if (found.size !== ids.size || !sections || !raw.length) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of raw) {
    minX = Math.min(minX, s.x1, s.x2); minY = Math.min(minY, s.y1, s.y2);
    maxX = Math.max(maxX, s.x1, s.x2); maxY = Math.max(maxY, s.y1, s.y2);
  }
  if (![minX, maxX, minY, maxY].every(Number.isFinite)) return null;
  const pad = Math.max(maxX - minX, maxY - minY, 0.001) * 0.06;
  return {
    label, exactInstances: sections,
    width: Math.max(0.001, maxX - minX) + pad * 2,
    height: Math.max(0.001, maxY - minY) + pad * 2,
    segments: raw.map((s) => ({
      x1: s.x1 - minX + pad, y1: s.y1 - minY + pad,
      x2: s.x2 - minX + pad, y2: s.y2 - minY + pad,
    })),
  };
}
