import * as THREE from "three";
import { createDrapedRimGeometry, getBowlRimY } from "../bowls/geometry";
import { createBowlHeroResonanceMaterial } from "../bowls/materials";
import type { BowlBody } from "../bowls/types";
import { heroBowlRimSegments } from "../config";
import { scene } from "../core/stage";

// The hero's impulse flare gets its own rim for the intro close-up, finer than
// the one the instanced field shares: a lathe that hugs the bowl's rounded lip.
// Disposing of it returns the hero to the instanced field.
export function createHeroRim(hero: BowlBody) {
  const rim = new THREE.Mesh(
    createDrapedRimGeometry(heroBowlRimSegments),
    createBowlHeroResonanceMaterial(),
  );
  rim.frustumCulled = false;
  rim.renderOrder = 7;
  rim.scale.setScalar(hero.radius);
  scene.add(rim);
  hero.rimFlareSuppressed = true;

  return {
    // Follows the hero; call each frame.
    update() {
      const { position, rotation } = hero.mesh;
      rim.position.set(position.x, position.y + getBowlRimY(hero.radius), position.z);
      rim.rotation.copy(rotation);

      const { age, lifetime, strength, impactDirection } = hero.resonance;
      const { uRimPulse, uRimImpactDirection } = rim.material.uniforms;
      uRimPulse.value.set(age, lifetime, strength, hero.toneRatio);
      uRimImpactDirection.value.copy(impactDirection);
    },

    dispose() {
      hero.rimFlareSuppressed = false;
      scene.remove(rim);
      rim.geometry.dispose();
      rim.material.dispose();
    },
  };
}
