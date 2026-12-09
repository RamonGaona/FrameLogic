/** Commands for CAD LINE. A point is required for direct geometry creation;
 * otherwise the existing interactive LINE tool asks for the first point. */
type Vec = { x: number; y: number; z: number };
export type LocalChatLineCommand =
  | { kind: "start_line"; hint: string }
  | { kind: "prepare_line"; start: Vec; end: Vec }
  | { kind: "invalid_line"; message: string };

const DRAW_LINE = /^(?:dibuja|dibujar|traza|trazar|crea|crear)\s+(?:una?\s+)?(?:l[ií]nea|line)\b/i;
const DECIMAL = "[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)";
const TUPLE = "\\(\\s*(" + DECIMAL + ")\\s*,\\s*(" + DECIMAL + ")\\s*,\\s*(" + DECIMAL + ")\\s*\\)";
const ENDPOINTS = new RegExp("^\\s*desde\\s+" + TUPLE + "\\s+hasta\\s+" + TUPLE + "\\s*$", "i");
const START_TUPLE = new RegExp("\\bdesde\\s+" + TUPLE, "i");
const LENGTH_AXIS = new RegExp("\\b(?:de\\s+)?(" + DECIMAL + ")\\s*(?:mm|mil[ií]metros?)\\s+(?:en|hacia)\\s+(?:el\\s+)?(?:eje\\s+)?([+-]?[xyz])\\b", "i");
const MAX_COORDINATE_MM = 1_000_000;

function point(matches: RegExpMatchArray, offset: number): Vec {
  return {
    x: Number(matches[offset]),
    y: Number(matches[offset + 1]),
    z: Number(matches[offset + 2]),
  };
}
function isValid(start: Vec, end: Vec): boolean {
  const values = [start.x, start.y, start.z, end.x, end.y, end.z];
  return values.every(value => Number.isFinite(value) && Math.abs(value) <= MAX_COORDINATE_MM)
    && Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z) > 1e-6;
}
const invalid = (message: string): LocalChatLineCommand => ({ kind: "invalid_line", message });

export function parseLocalChatLineCommand(input: string): LocalChatLineCommand | null {
  const raw = input.trim();
  const verb = raw.match(DRAW_LINE);
  if (!verb) return null;
  if (raw.length > 500) return invalid("La instrucción supera 500 caracteres.");
  const specification = raw.slice(verb[0].length).trim();
  const endpoints = specification.match(ENDPOINTS);
  if (endpoints) {
    const start = point(endpoints, 1);
    const end = point(endpoints, 4);
    return isValid(start, end)
      ? { kind: "prepare_line", start, end }
      : invalid("Usa coordenadas finitas (máximo ±1.000.000 mm) y dos puntos distintos.");
  }

  const origin = /\bdesde\s+(?:el\s+)?origen\b/i.test(specification);
  const tuple = specification.match(START_TUPLE);
  const lengthAxis = specification.match(LENGTH_AXIS);
  if (origin || tuple) {
    if (!lengthAxis)
      return invalid("Indica la distancia y el eje: «dibuja una línea de 2000 mm en X desde el origen», o usa «desde (0,0,0) hasta (2000,0,0)».");
    const start = tuple ? point(tuple, 1) : { x: 0, y: 0, z: 0 };
    const length = Number(lengthAxis[1]);
    const axisText = lengthAxis[2]!.toLowerCase();
    const axis = axisText.replace(/^[+-]/, "") as keyof Vec;
    if (!Number.isFinite(length) || length <= 0)
      return invalid("La longitud debe ser positiva y expresarse en milímetros.");
    const end = { ...start };
    end[axis] += (axisText.startsWith("-") ? -1 : 1) * length;
    return isValid(start, end)
      ? { kind: "prepare_line", start, end }
      : invalid("La línea excede los límites de coordenadas o tiene longitud nula.");
  }

  // Never invent a start position for a bare distance. Arm the native CAD
  // command so the user can choose the first point with exact SNAP.
  if (!specification || lengthAxis) return {
    kind: "start_line",
    hint: lengthAxis
      ? "LINE activado. Selecciona el primer punto con SNAP y establece la longitud en el campo inferior. Para crearla directamente con coordenadas, añade «desde el origen» o «desde (x,y,z)»."
      : "LINE activado. Haz clic en el punto inicial y después en el final, o introduce la distancia exacta en el cuadro inferior.",
  };
  return invalid("Formato de línea no reconocido. Usa «dibuja una línea», «dibuja una línea de 2000 mm en X desde el origen» o «dibuja una línea desde (0,0,0) hasta (2000,0,0)».");
}
