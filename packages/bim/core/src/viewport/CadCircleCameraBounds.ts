import { Box3, Vector3 } from "three";
import type { CadCircle } from "../design/CadCircleSceneController";

/** Analytic world bounds of the circle perimeter; not a tessellated approximation. */
export function cadCircleWorldBounds(circle: Pick<CadCircle,
  "center" | "xAxis" | "yAxis" | "radius">): Box3 {
  const { center, xAxis, yAxis, radius } = circle;
  if (!Number.isFinite(radius) || radius <= 0
    || ![center.x, center.y, center.z, xAxis.x, xAxis.y, xAxis.z,
      yAxis.x, yAxis.y, yAxis.z].every(Number.isFinite))
    throw new Error("Cannot frame invalid CAD circle");
  const unitX = new Vector3(xAxis.x, xAxis.y, xAxis.z).normalize();
  const unitY = new Vector3(yAxis.x, yAxis.y, yAxis.z).normalize();
  const half = new Vector3(
    radius * Math.hypot(unitX.x, unitY.x),
    radius * Math.hypot(unitX.y, unitY.y),
    radius * Math.hypot(unitX.z, unitY.z),
  );
  const origin = new Vector3(center.x, center.y, center.z);
  return new Box3(origin.clone().sub(half), origin.clone().add(half));
}
