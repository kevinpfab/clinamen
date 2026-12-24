import * as THREE from "three";
import {
  cameraOrbitDragSensitivity,
  cameraOrbitPitchSensitivity,
  cameraZoomSensitivity,
} from "../config";
import { renderer } from "../core/stage";
import { cameraOrbit } from "../core/camera-controls";
import { getPointAtHeight } from "../core/math";
import type { BowlSystem } from "../bowls/system";
import type { BowlBody } from "../bowls/types";
import { DragMotion } from "./drag-motion";
import { moveCamera } from "./orbit";
import type { CameraOrbitDragState, DragState } from "./types";
import { castPointer } from "./pointer-ray";
import {
  emitDragReleaseRipple,
  updateDragWaterInteraction,
} from "../water/ripples";

type PointerControllerDeps = {
  bowlSystem: BowlSystem;
};

export type PointerController = {
  update: () => void;
  getDraggedBowl: () => BowlBody | null;
  cancelInteractions: () => void;
  dispose: () => void;
};

export function createPointerController(deps: PointerControllerDeps): PointerController {
  let dragState: DragState | null = null;
  let cameraOrbitDragState: CameraOrbitDragState | null = null;
  let pinchState: { initialDistance: number; initialCameraDistance: number } | null = null;
  const activeTouches = new Map<number, { x: number; y: number }>();
  const disposers: Array<() => void> = [];

  function addDomListener<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: (event: HTMLElementEventMap[K]) => void,
    options?: AddEventListenerOptions,
  ) {
    renderer.domElement.addEventListener(type, listener, options);
    disposers.push(() => {
      renderer.domElement.removeEventListener(type, listener, options);
    });
  }

  function moveDraggedBowl(state: DragState, point: THREE.Vector2, time: number) {
    const previous = new THREE.Vector2(state.bowl.mesh.position.x, state.bowl.mesh.position.z);
    const target = deps.bowlSystem.clampPointToBounds(state.bowl, point.add(state.offset));
    state.bowl.mesh.position.x = target.x;
    state.bowl.mesh.position.z = target.y;
    state.motion.moveTo(target, time);
    state.bowl.velocity.copy(state.motion.getVelocity(time));
    updateDragWaterInteraction(state, previous, target, time);
  }

  function releasePointer(pointerId: number) {
    if (renderer.domElement.hasPointerCapture(pointerId)) {
      renderer.domElement.releasePointerCapture(pointerId);
    }
    renderer.domElement.classList.remove("is-dragging");
  }

  function startCameraOrbitDrag(event: PointerEvent) {
    event.preventDefault();
    renderer.domElement.setPointerCapture(event.pointerId);
    cameraOrbitDragState = {
      pointerId: event.pointerId,
      previousClientX: event.clientX,
      previousClientY: event.clientY,
    };
    renderer.domElement.classList.add("is-dragging");
  }

  function moveCameraOrbitDrag(event: PointerEvent) {
    if (!cameraOrbitDragState || cameraOrbitDragState.pointerId !== event.pointerId) {
      return;
    }

    event.preventDefault();
    const deltaX = event.clientX - cameraOrbitDragState.previousClientX;
    const deltaY = event.clientY - cameraOrbitDragState.previousClientY;
    cameraOrbitDragState.previousClientX = event.clientX;
    cameraOrbitDragState.previousClientY = event.clientY;

    moveCamera(
      -deltaX * cameraOrbitDragSensitivity,
      deltaY * cameraOrbitPitchSensitivity,
      1,
    );
  }

  function finishCameraOrbitDrag(event: PointerEvent) {
    if (!cameraOrbitDragState || cameraOrbitDragState.pointerId !== event.pointerId) {
      return;
    }

    event.preventDefault();
    releasePointer(event.pointerId);
    cameraOrbitDragState = null;
  }

  function cancelCameraOrbitDrag() {
    if (!cameraOrbitDragState) {
      return;
    }
    releasePointer(cameraOrbitDragState.pointerId);
    cameraOrbitDragState = null;
  }

  function cancelBowlDrag() {
    if (!dragState) {
      return;
    }
    // Count the time since the last move, or a bowl held still would shoot off.
    const { bowl, motion } = dragState;
    const time = performance.now() / 1000;
    motion.moveTo(new THREE.Vector2(bowl.mesh.position.x, bowl.mesh.position.z), time);
    bowl.velocity.copy(motion.getVelocity(time));
    releasePointer(dragState.pointerId);
    dragState = null;
  }

  function getPinchDistance() {
    if (activeTouches.size < 2) {
      return null;
    }
    const points = Array.from(activeTouches.values());
    return Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
  }

  function beginPinch() {
    cancelCameraOrbitDrag();
    cancelBowlDrag();
    const distance = getPinchDistance();
    if (distance == null || distance <= 0) {
      return;
    }
    for (const pointerId of activeTouches.keys()) {
      if (!renderer.domElement.hasPointerCapture(pointerId)) {
        renderer.domElement.setPointerCapture(pointerId);
      }
    }
    pinchState = {
      initialDistance: distance,
      initialCameraDistance: cameraOrbit.distance,
    };
  }

  function updatePinch() {
    if (!pinchState) {
      return;
    }
    const distance = getPinchDistance();
    if (distance == null || distance <= 0) {
      return;
    }
    const ratio = pinchState.initialDistance / distance;
    moveCamera(0, 0, (pinchState.initialCameraDistance * ratio) / cameraOrbit.distance);
  }

  function endPinch() {
    pinchState = null;
    if (activeTouches.size === 1) {
      const [pointerId, position] = Array.from(activeTouches.entries())[0];
      if (!renderer.domElement.hasPointerCapture(pointerId)) {
        renderer.domElement.setPointerCapture(pointerId);
      }
      cameraOrbitDragState = {
        pointerId,
        previousClientX: position.x,
        previousClientY: position.y,
      };
      renderer.domElement.classList.add("is-dragging");
    }
  }

  function handleWheel(event: WheelEvent) {
    event.preventDefault();
    moveCamera(0, 0, Math.exp(event.deltaY * cameraZoomSensitivity));
  }

  function handlePointerDown(event: PointerEvent) {
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }

    if (event.pointerType !== "mouse") {
      activeTouches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (activeTouches.size >= 2) {
        event.preventDefault();
        beginPinch();
        return;
      }
    }

    const raycaster = castPointer(event);
    const grab = deps.bowlSystem.findAtPointer(raycaster);
    const point = grab && getPointAtHeight(raycaster.ray, grab.height);
    if (!point) {
      startCameraOrbitDrag(event);
      return;
    }

    event.preventDefault();
    renderer.domElement.setPointerCapture(event.pointerId);
    const { bowl, height } = grab;
    const bowlPoint = new THREE.Vector2(bowl.mesh.position.x, bowl.mesh.position.z);
    const time = performance.now() / 1000;
    dragState = {
      bowl,
      pointerId: event.pointerId,
      grabHeight: height,
      offset: bowlPoint.clone().sub(point),
      lastRippleAt: time,
      lastRipplePoint: bowlPoint,
      motion: new DragMotion(bowlPoint, time),
    };
    bowl.velocity.set(0, 0);
    renderer.domElement.classList.add("is-dragging");
  }

  function handlePointerMove(event: PointerEvent) {
    if (event.pointerType !== "mouse" && activeTouches.has(event.pointerId)) {
      activeTouches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }

    if (pinchState) {
      event.preventDefault();
      updatePinch();
      return;
    }

    if (dragState && dragState.pointerId === event.pointerId) {
      const point = getPointAtHeight(castPointer(event).ray, dragState.grabHeight);
      if (!point) {
        return;
      }

      event.preventDefault();
      moveDraggedBowl(dragState, point, performance.now() / 1000);
      return;
    }

    moveCameraOrbitDrag(event);
  }

  function finishDrag(event: PointerEvent) {
    if (!dragState || dragState.pointerId !== event.pointerId) {
      return;
    }

    const releasedBowl = dragState.bowl;
    const releaseTime = performance.now() / 1000;
    const releasePoint = getPointAtHeight(castPointer(event).ray, dragState.grabHeight);
    const releaseTarget = releasePoint
      ? deps.bowlSystem.clampPointToBounds(releasedBowl, releasePoint.add(dragState.offset))
      : new THREE.Vector2(releasedBowl.mesh.position.x, releasedBowl.mesh.position.z);

    releasedBowl.mesh.position.x = releaseTarget.x;
    releasedBowl.mesh.position.z = releaseTarget.y;
    dragState.motion.moveTo(releaseTarget, releaseTime);
    releasedBowl.velocity.copy(dragState.motion.getVelocity(releaseTime));
    deps.bowlSystem.addMomentum(releasedBowl, releasedBowl.velocity.length() * 4.2);
    emitDragReleaseRipple(dragState, releaseTime);
    releasedBowl.angularVelocity += THREE.MathUtils.clamp(
      releasedBowl.velocity.length() * 0.18,
      0,
      0.16,
    ) * (releasedBowl.velocity.x >= 0 ? 1 : -1);
    deps.bowlSystem.keepInsideBounds(releasedBowl, 0.62);

    releasePointer(event.pointerId);
    dragState = null;
  }

  function finishPointerInteraction(event: PointerEvent) {
    if (event.pointerType !== "mouse") {
      activeTouches.delete(event.pointerId);
    }

    if (pinchState && activeTouches.size < 2) {
      endPinch();
      return;
    }

    finishDrag(event);
    finishCameraOrbitDrag(event);
  }

  // The browser took the pointer away. Such events need not carry a position,
  // so a held bowl keeps its last motion instead of being thrown from there.
  function cancelPointer(event: PointerEvent) {
    activeTouches.delete(event.pointerId);
    if (pinchState && activeTouches.size < 2) {
      endPinch();
      return;
    }

    if (dragState?.pointerId === event.pointerId) {
      cancelBowlDrag();
    }
    if (cameraOrbitDragState?.pointerId === event.pointerId) {
      cancelCameraOrbitDrag();
    }
  }

  // Also follows every ordinary release, which has nothing left to cancel by
  // then, and a pinch that has just captured the same finger again.
  function handleLostPointerCapture(event: PointerEvent) {
    if (!renderer.domElement.hasPointerCapture(event.pointerId)) {
      cancelPointer(event);
    }
  }

  function cancelInteractions() {
    cancelBowlDrag();
    cancelCameraOrbitDrag();
    pinchState = null;
    activeTouches.clear();
  }

  addDomListener("pointerdown", handlePointerDown);
  addDomListener("pointermove", handlePointerMove);
  addDomListener("pointerup", finishPointerInteraction);
  addDomListener("pointercancel", cancelPointer);
  addDomListener("lostpointercapture", handleLostPointerCapture);
  addDomListener("wheel", handleWheel, { passive: false });

  return {
    // A bowl held still comes to rest between pointer events.
    update() {
      dragState?.bowl.velocity.copy(dragState.motion.getVelocity(performance.now() / 1000));
    },
    getDraggedBowl: () => dragState?.bowl ?? null,
    cancelInteractions,
    dispose() {
      cancelInteractions();
      for (const dispose of disposers.splice(0)) {
        dispose();
      }
    },
  };
}
