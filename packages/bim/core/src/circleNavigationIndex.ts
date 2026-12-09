import * as THREE from "three";
import { cadCircleWorldBounds } from "./viewport/CadCircleCameraBounds";
import {
  allowPerspectiveDistance, allowZoomOutTo, getOrthographicZoomForBounds,
} from "./interaction/ModelSpaceCameraZoomPolicy";
import {
  createBimCore as createNavigationBimCore,
} from "./navigationIndex";

import type {
  PrecisionBimCoreInstance as NavigationPrecisionBimCoreInstance,
} from "./navigationIndex";

import {
  CadCircleSceneController,
} from "./design/CadCircleSceneController";

import type {
  CadCircle,
} from "./design/CadCircleSceneController";

import {
  CadCirclePlacementController,
} from "./interaction/CadCirclePlacementController";
import { CadCircleModelSpaceController } from "./interaction/CadCircleModelSpaceController";

import {
  CadRectanglePlacementController,
} from "./interaction/CadRectanglePlacementController";

import {
  CadParallelLineController,
} from "./interaction/CadParallelLineController";

import {
  ModelSpaceToolbarOrganizerController,
} from "./navigation/ModelSpaceToolbarOrganizerController";

import type {
  FrameLogicProjectPackage,
} from "./project/FrameLogicProjectPackageController";

export * from "./index";

export {
  CadCircleSceneController,
} from "./design/CadCircleSceneController";

export type {
  CadCircle,
  CadCircleVector3Data,
  RegisterCadCircleInput,
} from "./design/CadCircleSceneController";

export {
  CadCirclePlacementController,
} from "./interaction/CadCirclePlacementController";

export type {
  CadCirclePlacementControllerOptions,
} from "./interaction/CadCirclePlacementController";

export {
  CadRectanglePlacementController,
} from "./interaction/CadRectanglePlacementController";

export type {
  CadRectanglePlacementControllerOptions,
} from "./interaction/CadRectanglePlacementController";

export {
  CadParallelLineController,
} from "./interaction/CadParallelLineController";

export type {
  CadParallelLineControllerOptions,
} from "./interaction/CadParallelLineController";


type CircleProjectPackage =
  FrameLogicProjectPackage
  & {
    readonly cadCircles?:
      readonly CadCircle[];
  };


interface FrameLogicCommandWindow extends Window {
  __frameLogicExternalCadCommandActive?:
    () => boolean;
  __frameLogicStartParallelLineCommand?:
    () => boolean;
  __frameLogicStartRectangleCommand?:
    () => boolean;
  __frameLogicCanStartRectangleTextCommand?:
    () => boolean;
  __frameLogicStartCircleCommand?: () => boolean;
  __frameLogicStartPointTextCommand?: () => boolean;
  __frameLogicStartTrimTextCommand?: () => boolean;
}


function isEditableKeyboardTarget(
  target: EventTarget | null,
): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return target.isContentEditable
    || target instanceof HTMLInputElement
    || target instanceof HTMLTextAreaElement
    || target instanceof HTMLSelectElement;
}


export type PrecisionBimCoreInstance =
  NavigationPrecisionBimCoreInstance
  & {
    readonly cadCircleScene:
      CadCircleSceneController;

    readonly cadCirclePlacement:
      CadCirclePlacementController;
    readonly cadCircleModelSpace: CadCircleModelSpaceController;

    readonly cadRectanglePlacement:
      CadRectanglePlacementController;

    readonly cadParallelLine:
      CadParallelLineController;

    readonly startCircleCommand:
      () => boolean;
    /** Frame a native CAD circle with the current camera orientation. */
    readonly focusCadCircle: (id: string) => Promise<boolean>;

    readonly startRectangleCommand:
      () => boolean;

    readonly startParallelLineCommand:
      () => boolean;
  };


export async function createBimCore(
  container: HTMLElement,
): Promise<PrecisionBimCoreInstance> {
  const core =
    await createNavigationBimCore(
      container,
    );

  const renderer =
    core.world.renderer;

  if (!renderer) {
    core.dispose();
    throw new Error(
      "FrameLogic CAD tools require an initialized renderer.",
    );
  }

  const cancelBaseCadTools = (): void => {
    core.cadTrim.deactivate();
    core.cancelActiveCadCommand();
    core.cadWindowSelection.cancel();
    core.cancelCadWorkPlaneEdit();
    core.cancelPreparedPieceOriginSnapEdit();
  };

  const cadCircleScene =
    new CadCircleSceneController(
      core.viewport.scene,
      core.designModel,
    );

  /** Framing is an explicit action, called by Chat after successful creation. */
  const focusCadCircle = async (id: string): Promise<boolean> => {
    const circle = cadCircleScene.get(id);
    if (!circle) return false;
    const bounds = cadCircleWorldBounds(circle);
    const sphere = bounds.getBoundingSphere(new THREE.Sphere());
    const radius = Math.max(sphere.radius, 50);
    const center = sphere.center;
    const camera = core.viewport.camera;
    camera.updateMatrixWorld(true);
    const forward = camera.getWorldDirection(new THREE.Vector3()).normalize();
    if (forward.lengthSq() <= 1e-12) forward.set(-1, -1, -1).normalize();
    const controls = core.world.camera.controls;

    if (camera instanceof THREE.OrthographicCamera) {
      const zoom = getOrthographicZoomForBounds(camera, bounds, 1.25);
      allowZoomOutTo(controls, zoom);
      const distance = Math.max(radius * 2.5, controls.minDistance * 4, 500);
      const position = center.clone().addScaledVector(forward, -distance);
      await controls.setLookAt(position.x, position.y, position.z,
        center.x, center.y, center.z, false);
      await controls.zoomTo(zoom, false);
      return true;
    }
    if (camera instanceof THREE.PerspectiveCamera) {
      const vertical = THREE.MathUtils.degToRad(camera.fov);
      const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * Math.max(camera.aspect, 1e-6));
      const requiredDistance = Math.max(radius * 1.5,
        radius / Math.sin(Math.max(0.01, Math.min(vertical, horizontal)) / 2) * 1.4);
      allowPerspectiveDistance(controls, requiredDistance);
      const position = center.clone().addScaledVector(forward, -requiredDistance);
      await controls.setLookAt(position.x, position.y, position.z,
        center.x, center.y, center.z, false);
      return true;
    }
    return false;
  };

  const cadCirclePlacement =
    new CadCirclePlacementController({
      container,
      domElement:
        core.viewport.canvas,
      scene:
        core.viewport.scene,
      cameraProvider: () =>
        core.viewport.camera,
      designModel:
        core.designModel,
      circleScene:
        cadCircleScene,
      workPlane:
        core.cadWorkPlane,
      history:
        core.cadHistory,
      designSelection:
        core.designSelection,
      pointSelection:
        core.cadPointSelection,
      lineSelection:
        core.cadLineSelection,
      findSnapPoint: (
        clientX,
        clientY,
      ) =>
        core.snapEngine
          .findSnap(
            clientX,
            clientY,
          )
          ?.point
          .clone()
        ?? null,
      beforeStart: () => {
        cadRectanglePlacement.cancel();
        cadParallelLine.cancel();
        cancelBaseCadTools();
      },
      clearGeometryQueryCache: () =>
        core.geometryQuery.clearCache(),
    });

  const cadRectanglePlacement =
    new CadRectanglePlacementController({
      container,
      domElement:
        core.viewport.canvas,
      scene:
        core.viewport.scene,
      cameraProvider: () =>
        core.viewport.camera,
      designModel:
        core.designModel,
      lineScene:
        core.cadLineScene,
      workPlane:
        core.cadWorkPlane,
      history:
        core.cadHistory,
      designSelection:
        core.designSelection,
      pointSelection:
        core.cadPointSelection,
      lineSelection:
        core.cadLineSelection,
      findSnapPoint: (
        clientX,
        clientY,
      ) =>
        core.snapEngine
          .findSnap(
            clientX,
            clientY,
          )
          ?.point
          .clone()
        ?? null,
      beforeStart: () => {
        cadCirclePlacement.cancel();
        cadParallelLine.cancel();
        cancelBaseCadTools();
      },
      clearGeometryQueryCache: () =>
        core.geometryQuery.clearCache(),
    });

  const cadParallelLine =
    new CadParallelLineController({
      container,
      domElement:
        core.viewport.canvas,
      scene:
        core.viewport.scene,
      cameraProvider: () =>
        core.viewport.camera,
      designModel:
        core.designModel,
      lineScene:
        core.cadLineScene,
      lineSelection:
        core.cadLineSelection,
      pointSelection:
        core.cadPointSelection,
      designSelection:
        core.designSelection,
      workPlane:
        core.cadWorkPlane,
      history:
        core.cadHistory,
      beforeStart: () => {
        cadCirclePlacement.cancel();
        cadRectanglePlacement.cancel();
        cancelBaseCadTools();
      },
      clearGeometryQueryCache: () =>
        core.geometryQuery.clearCache(),
    });

  // Native CAD circles participate in the shared SNAP engine and can be
  // selected/measured/edited directly with 4 draggable cardinal grips.
  const cadCircleModelSpace = new CadCircleModelSpaceController({
    domElement: core.viewport.canvas,
    cameraProvider: () => core.viewport.camera,
    designModel: core.designModel,
    circles: cadCircleScene,
    workPlane: core.cadWorkPlane,
    history: core.cadHistory,
    isToolBusy: () => cadCirclePlacement.isActive
      || cadRectanglePlacement.isActive || cadParallelLine.isActive
      || core.cadLinePlacement.isActive || core.cadPointPlacement.isActive
      || core.cadCommandManager.hasActiveCommand
      || core.cadWindowSelection.isActive,
    findSnapPoint: (x, y) => core.snapEngine.findSnap(x, y)?.point.clone() ?? null,
    clearGeometryQueryCache: () => core.geometryQuery.clearCache(),
  });
  const removeCircleSnapProvider = core.designSnap.addExternalSnapProvider(
    (x, y) => cadCircleModelSpace.findSnap(x, y),
  );

  const toolbarOrganizer =
    new ModelSpaceToolbarOrganizerController({
      viewportContainer:
        container,
      startCircle: () =>
        cadCirclePlacement.start(),
      startRectangle: () =>
        cadRectanglePlacement.start(),
      startParallelLine: () =>
        cadParallelLine.start(),
    });

  const commandWindow =
    window as FrameLogicCommandWindow;

  const previousExternalCommandPredicate =
    commandWindow
      .__frameLogicExternalCadCommandActive;
  const previousStartCircle = commandWindow.__frameLogicStartCircleCommand;
  const previousStartPointText = commandWindow.__frameLogicStartPointTextCommand;
  const previousStartTrimText = commandWindow.__frameLogicStartTrimTextCommand;
  const previousStartParallel =
    commandWindow
      .__frameLogicStartParallelLineCommand;
  const previousStartRectangle =
    commandWindow
      .__frameLogicStartRectangleCommand;
  const previousCanStartRectangle =
    commandWindow
      .__frameLogicCanStartRectangleTextCommand;

  const externalCommandPredicate =
    (): boolean =>
      cadCirclePlacement.isActive
      || cadRectanglePlacement.isActive
      || cadParallelLine.isActive
      || (
        previousExternalCommandPredicate
          ?.()
        ?? false
      );

  const startParallelFromCommand =
    (): boolean =>
      cadParallelLine.start();

  const startRectangleFromCommand =
    (): boolean =>
      cadRectanglePlacement.start();

  const canStartRectangleFromText =
    (): boolean => {
      if (
        previousCanStartRectangle
        && !previousCanStartRectangle()
      ) {
        return false;
      }

      return core.designSelection
        .getSelectedIds()
        .length === 0
        && core.cadLineSelection
          .getSelectedIds()
          .length === 0
        && core.cadPointSelection
          .getSelectedIds()
          .length === 0;
    };

  commandWindow.__frameLogicStartCircleCommand = () => cadCirclePlacement.start();
  commandWindow.__frameLogicStartPointTextCommand = () => {
    cadCirclePlacement.cancel();
    cadRectanglePlacement.cancel();
    cadParallelLine.cancel();
    return core.startPointCommand();
  };
  commandWindow.__frameLogicStartTrimTextCommand = () => {
    cadCirclePlacement.cancel();
    cadRectanglePlacement.cancel();
    cadParallelLine.cancel();
    return core.startTrimCommand();
  };
  commandWindow
    .__frameLogicExternalCadCommandActive =
      externalCommandPredicate;
  commandWindow
    .__frameLogicStartParallelLineCommand =
      startParallelFromCommand;
  commandWindow
    .__frameLogicStartRectangleCommand =
      startRectangleFromCommand;
  commandWindow
    .__frameLogicCanStartRectangleTextCommand =
      canStartRectangleFromText;

  /*
   * Los comandos externos son modales. Si el usuario cambia a una herramienta
   * histórica de FrameLogic, cerramos primero CIRCLE / RECTANGLE / PARALLEL y
   * arrancamos la nueva herramienta en el siguiente microtask.
   */
  const handleExternalCommandSwitch =
    (
      event: KeyboardEvent,
    ): void => {
      if (
        !(
          cadCirclePlacement.isActive
          || cadRectanglePlacement.isActive
          || cadParallelLine.isActive
        )
        || event.ctrlKey
        || event.metaKey
        || event.altKey
        || isEditableKeyboardTarget(
          event.target,
        )
      ) {
        return;
      }

      const key =
        event.key.toLowerCase();

      if (
        key !== "p"
        && key !== "l"
        && key !== "m"
        && key !== "r"
      ) {
        return;
      }

      event.preventDefault();
      event.stopImmediatePropagation();
      cadCirclePlacement.cancel();
      cadRectanglePlacement.cancel();
      cadParallelLine.cancel();

      window.queueMicrotask(
        () => {
          switch (key) {
            case "p":
              core.startPointCommand();
              break;
            case "l":
              core.startLineCommand();
              break;
            case "m":
              core.startMoveCommand();
              break;
            case "r":
              core.startRotateCommand();
              break;
          }
        },
      );
    };

  window.addEventListener(
    "keydown",
    handleExternalCommandSwitch,
    true,
  );

  const unsubscribeLayers =
    core.subscribeDesignLayers(
      () => {
        cadCircleScene.sync();
      },
    );

  /*
   * CIRCLE es entidad propia y por eso se agrega al .flproject. RECTANGLE y
   * PARALLEL producen CadLine normales, que ya forman parte del paquete base.
   */
  const baseCreateProjectPackage =
    core.projectPackage
      .createProjectPackage
      .bind(
        core.projectPackage,
      );

  core.projectPackage.createProjectPackage =
    (
      name?: string,
    ) => {
      const project =
        baseCreateProjectPackage(
          name,
        );

      return {
        ...project,
        cadCircles:
          cadCircleScene.getAll(),
      } as FrameLogicProjectPackage;
    };

  const baseRestoreProjectPackage =
    core.projectPackage
      .restoreProjectPackage
      .bind(
        core.projectPackage,
      );

  core.projectPackage.restoreProjectPackage =
    async (
      project:
        FrameLogicProjectPackage,
    ): Promise<void> => {
      cadCirclePlacement.cancel();
      cadRectanglePlacement.cancel();
      cadParallelLine.cancel();
      cadCircleScene.clear();

      await baseRestoreProjectPackage(
        project,
      );

      cadCircleScene.restore(
        (
          project as CircleProjectPackage
        ).cadCircles
        ?? [],
      );
    };

  const baseTrimActivate =
    core.cadTrim.activate.bind(
      core.cadTrim,
    );

  core.cadTrim.activate =
    (): boolean => {
      cadCirclePlacement.cancel();
      cadRectanglePlacement.cancel();
      cadParallelLine.cancel();
      return baseTrimActivate();
    };

  const startCircleCommand =
    (): boolean =>
      cadCirclePlacement.start();

  const startRectangleCommand =
    (): boolean =>
      cadRectanglePlacement.start();

  const startParallelLineCommand =
    (): boolean =>
      cadParallelLine.start();

  const cancelExternalTools = (): void => {
    cadCirclePlacement.cancel();
    cadRectanglePlacement.cancel();
    cadParallelLine.cancel();
  };

  const startPointCommand =
    (): boolean => {
      cancelExternalTools();
      return core.startPointCommand();
    };

  const startLineCommand =
    (): boolean => {
      cancelExternalTools();
      return core.startLineCommand();
    };

  const startMoveCommand =
    (): boolean => {
      cancelExternalTools();
      return core.startMoveCommand();
    };

  const startRotateCommand =
    (): boolean => {
      cancelExternalTools();
      return core.startRotateCommand();
    };

  const startTrimCommand =
    (): boolean => {
      cancelExternalTools();
      return core.startTrimCommand();
    };

  const cancelActiveCadCommand =
    (): void => {
      cancelExternalTools();
      core.cancelActiveCadCommand();
    };

  const undoCadAction =
    (): boolean => {
      cancelExternalTools();
      return core.undoCadAction();
    };

  const redoCadAction =
    (): boolean => {
      cancelExternalTools();
      return core.redoCadAction();
    };

  const baseDispose =
    core.dispose;
  let disposed = false;

  const dispose =
    (): void => {
      if (disposed) return;
      disposed = true;

      window.removeEventListener(
        "keydown",
        handleExternalCommandSwitch,
        true,
      );

      if (
        commandWindow
          .__frameLogicExternalCadCommandActive
        === externalCommandPredicate
      ) {
        commandWindow
          .__frameLogicExternalCadCommandActive =
            previousExternalCommandPredicate;
      }

      if (
        commandWindow
          .__frameLogicStartParallelLineCommand
        === startParallelFromCommand
      ) {
        commandWindow
          .__frameLogicStartParallelLineCommand =
            previousStartParallel;
      }

      if (
        commandWindow
          .__frameLogicStartRectangleCommand
        === startRectangleFromCommand
      ) {
        commandWindow
          .__frameLogicStartRectangleCommand =
            previousStartRectangle;
      }

      if (
        commandWindow
          .__frameLogicCanStartRectangleTextCommand
        === canStartRectangleFromText
      ) {
        commandWindow
          .__frameLogicCanStartRectangleTextCommand =
            previousCanStartRectangle;
      }

      commandWindow.__frameLogicStartCircleCommand = previousStartCircle;
      commandWindow.__frameLogicStartPointTextCommand = previousStartPointText;
      commandWindow.__frameLogicStartTrimTextCommand = previousStartTrimText;
      removeCircleSnapProvider();
      cadCircleModelSpace.dispose();
      unsubscribeLayers();
      toolbarOrganizer.dispose();
      cadParallelLine.dispose();
      cadRectanglePlacement.dispose();
      cadCirclePlacement.dispose();
      cadCircleScene.dispose();
      baseDispose();
    };

  return {
    ...core,
    cadCircleScene,
    focusCadCircle,
    cadCirclePlacement,
    cadCircleModelSpace,
    cadRectanglePlacement,
    cadParallelLine,
    startCircleCommand,
    startRectangleCommand,
    startParallelLineCommand,
    startPointCommand,
    startLineCommand,
    startMoveCommand,
    startRotateCommand,
    startTrimCommand,
    cancelActiveCadCommand,
    undoCadAction,
    redoCadAction,
    dispose,
  };
}
