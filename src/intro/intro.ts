import * as THREE from "three";
import { camera, cameraTarget, getWindowAspect, renderer } from "../core/stage";
import { cameraOrbit, frameCamera, getOverviewPose } from "../core/camera-controls";
import { getPointAtHeight, pseudoRandom } from "../core/math";
import type { LightingSystem } from "../core/lighting";
import { getBowlPlaneY } from "../bowls/tuning";
import { triggerBowlResonance } from "../bowls/resonance";
import type { BowlBody } from "../bowls/types";
import type { BowlSystem } from "../bowls/system";
import { castPointer } from "../input/pointer-ray";
import { getSurfaced } from "../room/rising";
import { createDarkness } from "./darkness";
import { logLerp, smootherstep } from "./easing";
import { createHeroRim } from "./hero-rim";
import { createTitleOverlay } from "./title-overlay";
import type { BasinEvents, EventBus } from "../core/events";

// The title sequence: a single bowl in darkness, the wordmark beneath it.
// Touching the bowl is the clinamen — the one swerve. It strikes the tonic
// tone (doubling as the browser audio-unlock gesture), then the darkness
// recedes while the camera pulls back and the remaining bowls surface in a
// wave expanding from the first bowl. Nothing else is scripted: once bowls
// emerge, the ordinary drift simulation produces the piece.

// Title framing: an intimate, low, close-up pose the reveal sweeps out of.
const titlePitch = 0.3;
const titleDistance = 3.3;
const titleTargetY = 0.1;
const titleAzimuthDrift = 0.028;

const revealDelay = 0.9;
const revealDuration = 6;
const reducedRevealDelay = 0.25;
const reducedExposureDuration = 1.4;

// Emergence wave: it waits for the camera to settle into the overview, holds
// a beat, then the delay grows with distance from the hero bowl so the pool
// populates radially outward from the strike.
const emergencePause = 0.7;
const emergenceSpread = 3;
const emergenceJitter = 0.55;
const emergenceRiseDuration = 2.4;

const idleHintDelayMs = 8000;
// After a partial ring the hint returns sooner to explain what remains.
const midRitualHintDelayMs = 4000;
const strikeShudderDuration = 1.15;

// The piece begins after three chimes — a deliberate ritual, and each ring
// swells a little louder than the last.
const strikesToBegin = 3;
const strikeToneStrengths = [0.55, 0.66, 0.8];
const strikeRippleStrengths = [0.34, 0.42, 0.52];
// The completing chime rings out well past the first two.
const finalStrikeSustain = 1.75;
const strikeMinimumGap = 0.18;

type IntroSequenceDeps = {
  bus: EventBus<BasinEvents>;
  bowlSystem: BowlSystem;
  lighting: LightingSystem;
  startAudio: () => Promise<void>;
  onComplete: () => void;
};

export type IntroSequence = {
  update: (delta: number) => void;
  dispose: () => void;
};

type EmergenceEntry = {
  bowl: BowlBody;
  delay: number;
  rippled: boolean;
};

export function createIntroSequence(deps: IntroSequenceDeps): IntroSequence {
  const bowls = deps.bowlSystem.bowls;
  const hero = bowls.reduce((largest, bowl) =>
    bowl.radius > largest.radius ? bowl : largest,
  );
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // The hero sits at the pool's center for the title composition, and its
  // neighbors make room, so nothing shifts while the whole simulation waits,
  // frozen, for the last bowl to surface.
  hero.mesh.position.x = 0;
  hero.mesh.position.z = 0;
  hero.velocity.set(0, 0);
  // Aim relative to the bowl, which floats below the water plane.
  const targetY = titleTargetY + getBowlPlaneY(hero.radius);
  deps.bowlSystem.freezeAround(hero);

  const emergenceEntries: EmergenceEntry[] = [];
  let maxHeroDistance = 0.001;
  for (const bowl of bowls) {
    if (bowl === hero) {
      continue;
    }

    bowl.emergence = 0;
    // Rest until the simulation starts; the basin current then eases every
    // bowl into drift, so no one carries a phantom wake while frozen.
    bowl.velocity.set(0, 0);
    const heroDistance = Math.hypot(bowl.mesh.position.x, bowl.mesh.position.z);
    maxHeroDistance = Math.max(maxHeroDistance, heroDistance);
    emergenceEntries.push({ bowl, delay: heroDistance, rippled: false });
  }
  for (const entry of emergenceEntries) {
    entry.delay = emergencePause
      + (entry.delay / maxHeroDistance) * emergenceSpread
      + pseudoRandom(entry.bowl.id * 7.31 + 1.7) * emergenceJitter;
  }

  const darkness = createDarkness(deps.lighting.key, deps.bowlSystem);
  const heroRim = createHeroRim(hero);
  document.body.classList.add("is-intro");
  const overlay = createTitleOverlay();
  overlay.showHintAfter(idleHintDelayMs);

  let time = 0;
  let titleAzimuth = 0;
  let strikeCount = 0;
  let lastStrikeAt: number | null = null;
  let struckAt: number | null = null;
  let strikeAzimuth = 0;
  let strikeDirection = new THREE.Vector2(1, 0);
  let summonsEmitted = false;
  let emergedCount = reducedMotion ? emergenceEntries.length : 0;
  let handedOff = false;
  let handOffAt = 0;
  let finished = false;

  function setIntroCamera(azimuth: number, pitch: number, distance: number, aimY: number) {
    const horizontal = Math.cos(pitch) * distance;
    camera.position.set(
      Math.sin(azimuth) * horizontal,
      aimY + Math.sin(pitch) * distance,
      Math.cos(azimuth) * horizontal,
    );
    camera.lookAt(0, aimY, 0);
    camera.updateMatrixWorld();
  }

  function strike(direction: THREE.Vector2) {
    if (struckAt !== null || finished) {
      return;
    }
    if (lastStrikeAt !== null && time - lastStrikeAt < strikeMinimumGap) {
      return;
    }

    strikeCount += 1;
    lastStrikeAt = time;
    const ring = Math.min(strikeCount, strikesToBegin) - 1;
    triggerBowlResonance(hero, 0.85 + ring * 0.12, direction);
    deps.bus.emit("ripple", {
      x: hero.mesh.position.x,
      z: hero.mesh.position.z,
      strength: strikeRippleStrengths[ring],
      direction,
    });
    void deps.startAudio()
      .then(() => {
        deps.bus.emit("tone", {
          sizeRatio: hero.toneRatio,
          strength: strikeToneStrengths[ring],
          sustain: ring === strikesToBegin - 1 ? finalStrikeSustain : 1,
        });
      })
      .catch((error) => {
        console.error("clinamen could not start audio.", error);
      });

    overlay.hideHint();
    if (strikeCount < strikesToBegin) {
      overlay.showHintAfter(midRitualHintDelayMs);
      return;
    }

    // Third chime: the ritual is complete and the reveal begins.
    struckAt = time;
    strikeAzimuth = titleAzimuth;
    strikeDirection = direction;
    overlay.fadeOut();
  }

  function handlePointerDown(event: PointerEvent) {
    if (struckAt !== null) {
      return;
    }
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }

    const raycaster = castPointer(event);
    const onHero = deps.bowlSystem.findAtPointer(raycaster)?.bowl === hero;
    const offset = getPointAtHeight(raycaster.ray, 0);
    if (!offset) {
      return;
    }

    offset.x -= hero.mesh.position.x;
    offset.y -= hero.mesh.position.z;
    if (!onHero && offset.length() > Math.max(hero.radius * 2.4, 1.15)) {
      return;
    }

    strike(offset.lengthSq() > 0.0001 ? offset.normalize() : new THREE.Vector2(1, 0));
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key !== "Enter" && event.key !== " ") {
      return;
    }
    event.preventDefault();
    strike(new THREE.Vector2(0.7, -0.7).normalize());
  }

  renderer.domElement.addEventListener("pointerdown", handlePointerDown);
  window.addEventListener("keydown", handleKeyDown);

  function removeListeners() {
    renderer.domElement.removeEventListener("pointerdown", handlePointerDown);
    window.removeEventListener("keydown", handleKeyDown);
  }

  function handOff() {
    handedOff = true;
    handOffAt = time;
    removeListeners();
    cameraOrbit.hasUserControl = false;
    cameraTarget.set(0, 0, 0);
    frameCamera(getWindowAspect());
    darkness.dispose();
    heroRim.dispose();
    document.body.classList.remove("is-intro");
    deps.onComplete();
  }

  function updateEmergence(sinceHandOff: number) {
    for (const entry of emergenceEntries) {
      if (entry.bowl.emergence >= 1) {
        continue;
      }

      const riseProgress = (sinceHandOff - entry.delay) / emergenceRiseDuration;
      if (riseProgress <= 0) {
        continue;
      }

      entry.bowl.emergence = smootherstep(riseProgress);
      // Its rim sends out a ring as it breaks the surface.
      if (!entry.rippled && getSurfaced(entry.bowl) > 0) {
        entry.rippled = true;
        const outward = new THREE.Vector2(entry.bowl.mesh.position.x, entry.bowl.mesh.position.z);
        deps.bus.emit("ripple", {
          x: entry.bowl.mesh.position.x,
          z: entry.bowl.mesh.position.z,
          strength: 0.06 + entry.bowl.radius * 0.09,
          direction: outward.lengthSq() > 0.0001 ? outward.normalize() : new THREE.Vector2(1, 0),
        });
      }
      if (entry.bowl.emergence >= 1) {
        emergedCount += 1;
      }
    }
  }

  return {
    update(delta: number) {
      if (finished) {
        return;
      }

      time += delta;

      // Every chime shivers the bowl like rung porcelain: fast, tiny, decaying.
      if (!reducedMotion && lastStrikeAt !== null) {
        const sinceHit = time - lastStrikeAt;
        if (sinceHit < strikeShudderDuration) {
          const decay = Math.exp(-sinceHit * 3.4) * 0.05;
          hero.mesh.rotation.z = Math.sin(sinceHit * 44) * decay;
          hero.mesh.rotation.x = Math.sin(sinceHit * 37 + 1.3) * decay * 0.64;
        }
      }

      if (!handedOff) {
        heroRim.update();
      }

      if (struckAt === null) {
        // Title: hold the close-up with a barely-there breath of motion.
        titleAzimuth = Math.sin(time * 0.16) * titleAzimuthDrift;
        hero.mesh.position.y += Math.sin(time * 0.85) * 0.006;
        setIntroCamera(titleAzimuth, titlePitch, titleDistance, targetY);
        return;
      }

      const sinceStrike = time - struckAt;

      if (!summonsEmitted && sinceStrike > 0.55) {
        // A second, softer ring: the wave that summons the rest of the bowls.
        summonsEmitted = true;
        deps.bus.emit("ripple", {
          x: hero.mesh.position.x,
          z: hero.mesh.position.z,
          strength: 0.3,
          direction: strikeDirection,
        });
      }

      const delay = reducedMotion ? reducedRevealDelay : revealDelay;
      const cameraProgress = reducedMotion
        ? (sinceStrike >= delay ? 1 : 0)
        : THREE.MathUtils.clamp((sinceStrike - delay) / revealDuration, 0, 1);
      const exposureProgress = reducedMotion
        ? THREE.MathUtils.clamp((sinceStrike - delay) / reducedExposureDuration, 0, 1)
        : cameraProgress;

      if (!handedOff) {
        const cameraEase = smootherstep(cameraProgress);
        const pose = getOverviewPose(getWindowAspect());
        setIntroCamera(
          THREE.MathUtils.lerp(strikeAzimuth, 0, cameraEase),
          THREE.MathUtils.lerp(titlePitch, pose.pitch, cameraEase),
          logLerp(titleDistance, pose.distance, cameraEase),
          targetY * (1 - cameraEase),
        );
        darkness.lift(smootherstep(exposureProgress));
      }

      // With reduced motion the camera cuts, and the bowls are simply there.
      if (reducedMotion && cameraProgress >= 1) {
        for (const entry of emergenceEntries) {
          entry.bowl.emergence = 1;
        }
      }

      if (!handedOff && cameraProgress >= 1 && exposureProgress >= 1) {
        handOff();
      }

      // The pool stays empty until the camera has settled; only then does the
      // emergence wave begin, and only once the last bowl has surfaced does
      // the simulation start.
      if (handedOff) {
        // Choosing another number of bowls replaces those still on their way.
        const replaced = deps.bowlSystem.bowls !== bowls;
        if (!replaced) {
          updateEmergence(time - handOffAt);
        }
        if (replaced || emergedCount >= emergenceEntries.length) {
          finished = true;
          deps.bowlSystem.unfreeze();
        }
      }
    },

    dispose() {
      if (finished) {
        return;
      }
      finished = true;
      removeListeners();
      overlay.dispose();
      document.body.classList.remove("is-intro");
      if (!handedOff) {
        darkness.dispose();
        heroRim.dispose();
      }
      for (const entry of emergenceEntries) {
        entry.bowl.emergence = 1;
      }
      deps.bowlSystem.unfreeze();
    },
  };
}
