/** Explicit CAD circle commands; ambiguous location/size uses native CIRCLE. */
type Point = { x: number; y: number; z: number };
export type CirclePlane = "XY" | "XZ" | "YZ";
export type LocalChatCircleCommand =
  | { kind: "start_circle"; hint: string }
  | { kind: "prepare_circle"; center: Point; radius: number; plane: CirclePlane }
  | { kind: "invalid_circle"; message: string };

const PREFIX = /^(?:crea|crear|dibuja|dibujar|traza|trazar)\s+(?:un\s+)?(?:c[ií]rculo|circle)\b/i;
const DECIMAL = "[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)";
const COORDINATES = "(" + DECIMAL + ")\\s*,\\s*(" + DECIMAL + ")\\s*,\\s*(" + DECIMAL + ")";
const SPEC = new RegExp(
  "^\\s*(?:de\\s+)?(radio|r|di[aá]metro|d)\\s+(" + DECIMAL
  + ")\\s*(?:mm|mil[ií]metros?)?\\s+(?:en|centro\\s+en|con\\s+centro\\s+en)\\s+"
  + "(?:\\(\\s*" + COORDINATES + "\\s*\\)|" + COORDINATES + ")"
  + "(?:\\s+(?:plano\\s+)?(XY|XZ|YZ))?\\s*$", "i",
);
const LIMIT_MM = 1_000_000;
const invalid = (message: string): LocalChatCircleCommand => ({ kind: "invalid_circle", message });

/** Defaults to the WORLD XY plane; never guesses the active camera or local piece axes. */
export function parseLocalChatCircleCommand(text: string): LocalChatCircleCommand | null {
  const input = text.trim();
  const match = input.match(PREFIX);
  if (!match) return null;
  if (input.length > 500) return invalid("La instrucción supera 500 caracteres.");
  const specification = input.slice(match[0].length).trim();
  if (!specification) return {
    kind: "start_circle",
    hint: "CIRCLE activado. Selecciona el centro mediante SNAP y escribe el radio o diámetro en el control CAD.",
  };
  const matchSpec = specification.match(SPEC);
  if (!matchSpec) return invalid(
    "Indica radio y centro: «crea circulo de radio 10000 en 0,0,0». "
    + "Opcional: «plano XZ» o «plano YZ». También puedes escribir «crea círculo» para usar CIRCLE.",
  );
  const diameter = /^(?:di[aá]metro|d)$/i.test(matchSpec[1]!);
  const size = Number(matchSpec[2]);
  const radius = diameter ? size / 2 : size;
  const start = matchSpec[3] !== undefined ? 3 : 6;
  const center: Point = {
    x: Number(matchSpec[start]), y: Number(matchSpec[start + 1]), z: Number(matchSpec[start + 2]),
  };
  const plane = (matchSpec[9]?.toUpperCase() ?? "XY") as CirclePlane;
  if (!Number.isFinite(radius) || radius <= 1e-9 || radius > LIMIT_MM
    || ![center.x, center.y, center.z].every(value =>
      Number.isFinite(value) && Math.abs(value) <= LIMIT_MM))
    return invalid("El radio debe estar entre 0 y 1.000.000 mm, y las coordenadas dentro de ±1.000.000 mm.");
  return { kind: "prepare_circle", center, radius, plane };
}
