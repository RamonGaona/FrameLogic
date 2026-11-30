import {
  DRAWING_VIEW_SCALE_PRESETS,
  DRAWING_VIEW_CUSTOM_SCALE,
  drawingViewScaleSelection,
  formatDrawingViewScale,
} from "./DrawingViewScale";

/**
 * View-scale UI shared between the selected-View toolbar and each VIEWS tree row.
 * This module owns only DOM controls. The controller retains scale validation,
 * view resolution, geometry layout, persistence and status messages.
 */
export interface DrawingViewScaleEditorOptions {
  readonly fixedViewId?: string;
  readonly getSelectedViewId: () => string | null;
  readonly getViewScaleDenominator: (viewId: string) => number | null;
  readonly onApply: (viewId: string, value: string) => void;
}

export function createDrawingViewScaleEditor(options: DrawingViewScaleEditorOptions): HTMLDivElement {
  const fixedViewId = options.fixedViewId;
  const root = document.createElement("div");
  root.dataset["framelogicViewScaleEditor"] = "true";
  if (fixedViewId) root.dataset["framelogicScaleViewId"] = fixedViewId;
  root.style.cssText = fixedViewId
    ? "display:flex;flex-wrap:wrap;gap:5px;align-items:center;padding:4px 8px 7px 26px;"
    : "display:flex;flex-wrap:wrap;gap:5px;align-items:center;padding-left:7px;border-left:1px solid #547183;";
  const caption = document.createElement("span");
  caption.textContent = fixedViewId ? "Escala" : "Escala de View";
  caption.title = "Escala individual de esta View; no modifica las demás Views ni la escala de la hoja";
  caption.style.cssText = "color:#bcd2dd;font-weight:600;white-space:nowrap;";
  const select = document.createElement("select");
  select.dataset["framelogicViewScale"] = "true";
  select.title = "Escala de la View individual: AUTO, normalizada o personalizada";
  const scaleChoices: Array<readonly [string, string]> = [
    ["AUTO", "AUTO"],
    ...DRAWING_VIEW_SCALE_PRESETS.map((denominator) =>
      [String(denominator), formatDrawingViewScale(denominator)] as const),
    [DRAWING_VIEW_CUSTOM_SCALE, "Personalizada…"],
  ];
  for (const [value, label] of scaleChoices) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    select.append(option);
  }
  select.style.cssText = "padding:4px 5px;max-width:128px;border-radius:4px;"
    + "border:1px solid #5e8496;background:#1b303e;color:#f0f7fa;font:inherit;";
  const input = document.createElement("input");
  input.type = "text";
  input.inputMode = "decimal";
  input.autocomplete = "off";
  input.dataset["framelogicViewScaleCustom"] = "true";
  input.title = "Denominador personalizado: 15, 1:15 o 1:17,5. Pulsa Enter o Aplicar.";
  input.placeholder = "1:15";
  input.setAttribute("aria-label", "Escala personalizada de la View (1:N)");
  input.style.cssText = "display:none;width:68px;min-width:0;padding:4px;"
    + "border-radius:4px;border:1px solid #5e8496;background:#1b303e;color:#f0f7fa;font:inherit;";
  const apply = document.createElement("button");
  apply.type = "button";
  apply.textContent = "Aplicar";
  apply.dataset["framelogicApplyViewScale"] = "true";
  apply.title = "Aplicar únicamente a esta View";
  apply.style.cssText = "display:none;padding:4px 6px;border:1px solid #73a8be;"
    + "border-radius:4px;background:#244f65;color:white;cursor:pointer;font:inherit;";
  const getViewId = (): string | null => fixedViewId ?? options.getSelectedViewId();
  const commit = (value: string): void => {
    const viewId = getViewId();
    if (viewId) options.onApply(viewId, value);
  };
  select.addEventListener("change", () => {
    if (select.value === DRAWING_VIEW_CUSTOM_SCALE) {
      input.style.display = "inline-block";
      apply.style.display = "inline-block";
      if (!input.value.trim() || input.value.trim() === "AUTO") {
        const viewId = getViewId();
        const denominator = viewId ? options.getViewScaleDenominator(viewId) : null;
        input.value = denominator === null ? "1:15" : formatDrawingViewScale(denominator);
      }
      input.focus();
    } else {
      commit(select.value);
    }
  });
  apply.addEventListener("click", () => commit(input.value));
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      commit(input.value);
    }
  });
  root.append(caption, select, input, apply);
  return root;
}

export function syncDrawingViewScaleEditor(
  editor: HTMLDivElement,
  viewId: string,
  scaleDenominator: number | null,
  disabled: boolean,
): void {
  const select = editor.querySelector<HTMLSelectElement>(
    '[data-framelogic-view-scale="true"]')!;
  const input = editor.querySelector<HTMLInputElement>(
    '[data-framelogic-view-scale-custom="true"]')!;
  const apply = editor.querySelector<HTMLButtonElement>(
    '[data-framelogic-apply-view-scale="true"]')!;
  const option = drawingViewScaleSelection(scaleDenominator);
  const selectionChanged = editor.dataset["currentViewId"] !== viewId;
  editor.dataset["currentViewId"] = viewId;
  if (selectionChanged || select.value !== option) select.value = option;
  const isCustom = select.value === DRAWING_VIEW_CUSTOM_SCALE;
  input.style.display = isCustom ? "inline-block" : "none";
  apply.style.display = isCustom ? "inline-block" : "none";
  // Repeated re-renders must never discard an unfinished custom value.
  if (selectionChanged || document.activeElement !== input) {
    const current = scaleDenominator;
    input.value = current === null ? "" : formatDrawingViewScale(current);
  }
  select.disabled = disabled;
  input.disabled = disabled;
  apply.disabled = disabled;
}
