import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createDrawingViewScaleEditor,
  syncDrawingViewScaleEditor,
} from "./DrawingViewScaleEditor";

type FakeEvent = {
  key?: string;
  preventDefault?: () => void;
  stopPropagation?: () => void;
};

class FakeElement {
  readonly dataset: Record<string, string> = {};
  readonly style: Record<string, string> = {};
  readonly children: FakeElement[] = [];
  private readonly listeners = new Map<string, Array<(event: FakeEvent) => void>>();
  value = "";
  textContent = "";
  type = "";
  title = "";
  placeholder = "";
  inputMode = "";
  autocomplete = "";
  disabled = false;

  append(...children: FakeElement[]): void {
    this.children.push(...children);
  }
  setAttribute(_name: string, _value: string): void {}
  addEventListener(type: string, listener: (event: FakeEvent) => void): void {
    const listeners = this.listeners.get(type) ?? [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }
  fire(type: string, event: FakeEvent = {}): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
  focus(): void {
    fakeDocument.activeElement = this;
  }
  querySelector<T>(_selector: string): T | null {
    const datasetKey = _selector.includes("apply-view-scale")
      ? "framelogicApplyViewScale"
      : _selector.includes("view-scale-custom")
        ? "framelogicViewScaleCustom"
        : "framelogicViewScale";
    return (this.children.find((child) => child.dataset[datasetKey] === "true") ?? null) as T | null;
  }
}

const fakeDocument: {
  activeElement: FakeElement | null;
  createElement: (tag: string) => FakeElement;
} = {
  activeElement: null,
  createElement: (_tag) => new FakeElement(),
};

afterEach(() => {
  fakeDocument.activeElement = null;
  vi.unstubAllGlobals();
});

describe("extracted per-View PDF scale editor", () => {
  it("uses the selected View for standard and custom scale commits", () => {
    vi.stubGlobal("document", fakeDocument);
    const apply = vi.fn();
    const root = createDrawingViewScaleEditor({
      getSelectedViewId: () => "selected-view",
      getViewScaleDenominator: () => 17.5,
      onApply: apply,
    }) as unknown as FakeElement;

    expect(root.dataset["framelogicViewScaleEditor"]).toBe("true");
    const [, select, input, button] = root.children;
    expect(select).toBeDefined();
    expect(input).toBeDefined();
    expect(button).toBeDefined();
    select!.value = "20";
    select!.fire("change");
    expect(apply).toHaveBeenCalledWith("selected-view", "20");

    select!.value = "CUSTOM";
    select!.fire("change");
    expect(input!.value).toBe("1:17.5");
    expect(input!.style["display"]).toBe("inline-block");
    expect(button!.style["display"]).toBe("inline-block");
    input!.value = "1:42";
    const preventDefault = vi.fn();
    const stopPropagation = vi.fn();
    input!.fire("keydown", { key: "Enter", preventDefault, stopPropagation });
    expect(apply).toHaveBeenCalledWith("selected-view", "1:42");
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(stopPropagation).toHaveBeenCalledOnce();
  });

  it("keeps a focused custom draft and disables controls during camera changes", () => {
    vi.stubGlobal("document", fakeDocument);
    const apply = vi.fn();
    const root = createDrawingViewScaleEditor({
      fixedViewId: "tree-view",
      getSelectedViewId: () => "toolbar-view",
      getViewScaleDenominator: () => 17.5,
      onApply: apply,
    }) as unknown as FakeElement;
    const [, select, input, button] = root.children;
    expect(root.dataset["framelogicScaleViewId"]).toBe("tree-view");

    syncDrawingViewScaleEditor(root as unknown as HTMLDivElement, "tree-view", 17.5, false);
    expect(select!.value).toBe("CUSTOM");
    expect(input!.value).toBe("1:17.5");
    input!.value = "1:27";
    input!.focus();
    syncDrawingViewScaleEditor(root as unknown as HTMLDivElement, "tree-view", 17.5, true);
    expect(input!.value).toBe("1:27");
    expect(select!.disabled).toBe(true);
    expect(input!.disabled).toBe(true);
    expect(button!.disabled).toBe(true);

    input!.fire("keydown", { key: "Enter", preventDefault: vi.fn(), stopPropagation: vi.fn() });
    expect(apply).toHaveBeenCalledWith("tree-view", "1:27");
    syncDrawingViewScaleEditor(root as unknown as HTMLDivElement, "other-view", 20, false);
    expect(input!.value).toBe("1:20");
    expect(select!.value).toBe("20");
    expect(input!.style["display"]).toBe("none");
    expect(select!.disabled).toBe(false);
  });
});
