import * as THREE from "three";
import { mirrorLayer } from "../config";
import type { BowlBody } from "./types";
import {
  createInstancedBowlRimGeometry,
  createInstancedBowlShellGeometry,
  getBowlRimY,
} from "./geometry";
import { createBowlResonanceMaterial } from "./materials";

type InstancedFloatAttribute = THREE.InstancedBufferAttribute;

const bowlMatrix = new THREE.Matrix4();
const bowlPosition = new THREE.Vector3();
const bowlScale = new THREE.Vector3();
const bowlRotation = new THREE.Euler();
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

function setBowlMatrix(
  mesh: THREE.InstancedMesh,
  index: number,
  bowl: BowlBody,
  y: number,
) {
  bowlPosition.set(bowl.mesh.position.x, y, bowl.mesh.position.z);
  bowlRotation.set(bowl.visual.rotation.x, bowl.mesh.rotation.y, bowl.visual.rotation.z);
  bowlQuaternion.setFromEuler(bowlRotation);
  bowlScale.setScalar(bowl.radius);
  bowlMatrix.compose(bowlPosition, bowlQuaternion, bowlScale);
  mesh.setMatrixAt(index, bowlMatrix);
}

export class BowlInstanceRenderer {
  readonly shells: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  readonly rims: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  readonly objects: THREE.Object3D[];

  private readonly toneRatios: InstancedFloatAttribute;
  private readonly pulseEnvelopes: InstancedFloatAttribute;
  private readonly shellImpactDirections: InstancedFloatAttribute;
  private readonly rimPulses: InstancedFloatAttribute;
  private readonly rimImpactDirections: InstancedFloatAttribute;

  // The room lights the porcelain, so it owns the material.
  constructor(count: number, porcelain: THREE.MeshPhysicalMaterial) {
    const capacity = Math.max(1, count);
    const shellGeometry = createInstancedBowlShellGeometry();
    this.toneRatios = createInstancedFloatAttribute(shellGeometry, "aBowlToneRatio", 1, capacity);
    this.pulseEnvelopes = createInstancedFloatAttribute(shellGeometry, "aBowlPulseEnvelope", 1, capacity);
    this.shellImpactDirections = createInstancedFloatAttribute(shellGeometry, "aBowlImpactDirection", 2, capacity);

    this.shells = new THREE.InstancedMesh(shellGeometry, porcelain, capacity);
    this.shells.name = "Instanced porcelain bowls";
    this.shells.count = count;
    this.shells.frustumCulled = false;
    // Draw porcelain before the other opaque layers so the early depth test
    // rejects the water and floor pixels hidden beneath it.
    this.shells.renderOrder = -1;
    this.shells.layers.enable(mirrorLayer);

    const rimGeometry = createInstancedBowlRimGeometry();
    this.rimPulses = createInstancedFloatAttribute(rimGeometry, "aRimPulse", 4, capacity);
    this.rimImpactDirections = createInstancedFloatAttribute(rimGeometry, "aRimImpactDirection", 2, capacity);

    this.rims = new THREE.InstancedMesh(
      rimGeometry,
      createBowlResonanceMaterial(),
      capacity,
    );
    this.rims.name = "Instanced bowl impulse rims";
    this.rims.count = count;
    this.rims.frustumCulled = false;
    this.rims.renderOrder = 7;

    this.objects = [this.shells, this.rims];
  }

  update(bowls: BowlBody[]) {
    this.shells.count = bowls.length;
    this.rims.count = bowls.length;

    for (const bowl of bowls) {
      const index = bowl.instanceIndex;
      const resonance = bowl.resonance;

      setBowlMatrix(this.shells, index, bowl, bowl.mesh.position.y);
      setBowlMatrix(this.rims, index, bowl, bowl.mesh.position.y + getBowlRimY(bowl.radius));

      this.toneRatios.setX(index, bowl.toneRatio);
      this.pulseEnvelopes.setX(index, resonance.envelope);
      this.shellImpactDirections.setXY(
        index,
        resonance.impactDirection.x,
        resonance.impactDirection.y,
      );
      // The intro renders the hero's rim flare with a dedicated high-res mesh;
      // zero this bowl's instanced strength so the two don't stack.
      this.rimPulses.setXYZW(
        index,
        resonance.age,
        resonance.lifetime,
        bowl.rimFlareSuppressed ? 0 : resonance.strength,
        resonance.toneRatio,
      );
      this.rimImpactDirections.setXY(
        index,
        resonance.impactDirection.x,
        resonance.impactDirection.y,
      );
    }

    this.shells.instanceMatrix.needsUpdate = true;
    this.rims.instanceMatrix.needsUpdate = true;
    this.toneRatios.needsUpdate = true;
    this.pulseEnvelopes.needsUpdate = true;
    this.shellImpactDirections.needsUpdate = true;
    this.rimPulses.needsUpdate = true;
    this.rimImpactDirections.needsUpdate = true;
  }

  dispose() {
    this.shells.geometry.dispose();
    this.rims.geometry.dispose();
    this.rims.material.dispose();
  }
}

export function createBowlInstanceRenderer(count: number, porcelain: THREE.MeshPhysicalMaterial) {
  return new BowlInstanceRenderer(count, porcelain);
}
