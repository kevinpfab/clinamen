import * as THREE from "three";
import { bakeRippleTile } from "./ripple-bake";

const tileSize = 256;

// Packs the ripple tile for the GPU: slope in RG, focused light in B.
export function createRippleTexture() {
  const { slopes, light } = bakeRippleTile(tileSize);
  const texels = new Uint16Array(tileSize * tileSize * 4);
  for (let i = 0; i < light.length; i += 1) {
    texels[i * 4] = THREE.DataUtils.toHalfFloat(slopes[i * 2]);
    texels[i * 4 + 1] = THREE.DataUtils.toHalfFloat(slopes[i * 2 + 1]);
    texels[i * 4 + 2] = THREE.DataUtils.toHalfFloat(light[i]);
    texels[i * 4 + 3] = THREE.DataUtils.toHalfFloat(1);
  }

  const texture = new THREE.DataTexture(
    texels,
    tileSize,
    tileSize,
    THREE.RGBAFormat,
    THREE.HalfFloatType,
  );
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  texture.name = "Room ripple tile";
  return texture;
}
