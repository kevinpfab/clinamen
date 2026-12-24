import * as THREE from "three";
import { bowlLatheSegments, mirrorLayer } from "../config";
import { camera, renderer, scene } from "../core/stage";
import type { BowlBody } from "./types";
import {
  createInstancedBowlRimGeometry,
  createInstancedBowlShellGeometry,
  getBowlRimY,
} from "./geometry";
import { createBowlResonanceMaterial } from "./materials";

// A reflected bowl is drawn at half size and broken up by ripples, so it can do
// with half the triangles.
const reflectedSegments = 24;

const bowlMatrix = new THREE.Matrix4();
const bowlScale = new THREE.Vector3();
const bowlQuaternion = new THREE.Quaternion();

function createInstancedFloatAttribute(
  geometry: THREE.BufferGeometry,
  name: string,
  itemSize: number,
  count: number,
) {
  const attribute = new THREE.InstancedBufferAttribute(new Float32Array(count * itemSize), itemSize);
  attribute.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute(name, attribute);
  return attribute;
}

// Draws every bowl as an instance of one shell, and a flare on the rim of each
// bowl that is ringing.
export class BowlInstanceRenderer {
  readonly objects: THREE.Object3D[];

  private readonly shells: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  private readonly reflections: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  private readonly rims: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly pulseEnvelopes: THREE.InstancedBufferAttribute;
  private readonly shellImpactDirections: THREE.InstancedBufferAttribute;
  private readonly rimPulses: THREE.InstancedBufferAttribute;
  private readonly rimImpactDirections: THREE.InstancedBufferAttribute;
  private wasRinging = false;

  // The room lights the porcelain, so it owns the material.
  constructor(bowls: BowlBody[], porcelain: THREE.MeshPhysicalMaterial) {
    const count = bowls.length;
    const shellGeometry = createInstancedBowlShellGeometry(bowlLatheSegments);
    const toneRatios = new Float32Array(bowls.map((bowl) => bowl.toneRatio));
    shellGeometry.setAttribute("aBowlToneRatio", new THREE.InstancedBufferAttribute(toneRatios, 1));
    this.pulseEnvelopes = createInstancedFloatAttribute(shellGeometry, "aBowlPulseEnvelope", 1, count);
    this.shellImpactDirections = createInstancedFloatAttribute(shellGeometry, "aBowlImpactDirection", 2, count);

    this.shells = new THREE.InstancedMesh(shellGeometry, porcelain, count);
    this.shells.name = "Instanced porcelain bowls";
    this.shells.frustumCulled = false;
    // Draw porcelain before the other opaque layers so the early depth test
    // rejects the water and floor pixels hidden beneath it.
    this.shells.renderOrder = -1;

    // The same bowls, in the same places, for the mirror image alone.
    const reflectedGeometry = createInstancedBowlShellGeometry(reflectedSegments);
    for (const name of ["aBowlToneRatio", "aBowlPulseEnvelope", "aBowlImpactDirection"]) {
      reflectedGeometry.setAttribute(name, shellGeometry.getAttribute(name));
    }
    this.reflections = new THREE.InstancedMesh(reflectedGeometry, porcelain, count);
    this.reflections.name = "Instanced porcelain reflections";
    this.reflections.instanceMatrix = this.shells.instanceMatrix;
    this.reflections.frustumCulled = false;
    this.reflections.layers.set(mirrorLayer);

    const rimGeometry = createInstancedBowlRimGeometry();
    this.rimPulses = createInstancedFloatAttribute(rimGeometry, "aRimPulse", 4, count);
    this.rimImpactDirections = createInstancedFloatAttribute(rimGeometry, "aRimImpactDirection", 2, count);

    this.rims = new THREE.InstancedMesh(rimGeometry, createBowlResonanceMaterial(), count);
    this.rims.name = "Instanced bowl impulse rims";
    this.rims.frustumCulled = false;
    this.rims.renderOrder = 7;

    this.objects = [this.shells, this.reflections, this.rims];
  }

  update(bowls: BowlBody[]) {
    let ringing = false;
    let flareCount = 0;

    for (let i = 0; i < bowls.length; i += 1) {
      const bowl = bowls[i];
      const { resonance } = bowl;
      bowlQuaternion.setFromEuler(bowl.mesh.rotation);
      // Bowls still waiting to surface are hidden by the water; without a size
      // they aren't shaded beneath it.
      bowlScale.setScalar(bowl.emergence > 0 ? bowl.radius : 0);
      bowlMatrix.compose(bowl.mesh.position, bowlQuaternion, bowlScale);
      this.shells.setMatrixAt(i, bowlMatrix);
      this.pulseEnvelopes.setX(i, resonance.envelope);

      if (resonance.strength <= 0) {
        continue;
      }

      ringing = true;
      const { impactDirection } = resonance;
      this.shellImpactDirections.setXY(i, impactDirection.x, impactDirection.y);
      if (bowl.rimFlareSuppressed) {
        continue;
      }

      bowlMatrix.elements[13] += getBowlRimY(bowl.radius);
      this.rims.setMatrixAt(flareCount, bowlMatrix);
      this.rimPulses.setXYZW(
        flareCount,
        resonance.age,
        resonance.lifetime,
        resonance.strength,
        bowl.toneRatio,
      );
      this.rimImpactDirections.setXY(flareCount, impactDirection.x, impactDirection.y);
      flareCount += 1;
    }

    this.shells.instanceMatrix.needsUpdate = true;

    // One more upload after the last pulse returns the glaze to rest.
    if (ringing || this.wasRinging) {
      this.pulseEnvelopes.needsUpdate = true;
      this.shellImpactDirections.needsUpdate = true;
    }
    this.wasRinging = ringing;

    // A count of zero still compiles the flare's shader on the first frame, so
    // the first collision doesn't have to.
    this.rims.count = flareCount;
    if (flareCount === 0) {
      return;
    }
    for (const attribute of [this.rims.instanceMatrix, this.rimPulses, this.rimImpactDirections]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, flareCount * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }

  // Where a ray first meets the porcelain as it was last drawn.
  raycast(raycaster: THREE.Raycaster) {
    // three measures the instances once and never again, but bowls move.
    this.shells.computeBoundingSphere();
    return raycaster.intersectObject(this.shells)[0];
  }

  // Builds the porcelain's program for the lights the scene has right now.
  compilePorcelain() {
    renderer.compile(this.shells, camera, scene);
  }

  dispose() {
    this.shells.dispose();
    this.shells.geometry.dispose();
    this.reflections.dispose();
    this.reflections.geometry.dispose();
    this.rims.dispose();
    this.rims.geometry.dispose();
    this.rims.material.dispose();
  }
}
