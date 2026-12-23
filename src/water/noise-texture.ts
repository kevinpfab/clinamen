import * as THREE from "three";
import { waterUniforms } from "./uniforms";

// A tiling value-noise texture shared by the jets and the room's shaders. One
// small repeating lookup is cheaper than hashing in the shader, and free of the
// precision artifacts sin hashes show at large arguments. Unit lattice,
// smoothstep interpolation, sampled as noise(p) = texture(uNoiseMap, p / noisePeriod).
const noiseTextureSize = 256;

// How many lattice cells the noise runs before it repeats. Interpolated into
// shaders as an inverse scale.
export const noisePeriod = 32;

function latticeHash(x: number, y: number, seed: number) {
  const wrappedX = ((x % noisePeriod) + noisePeriod) % noisePeriod;
  const wrappedY = ((y % noisePeriod) + noisePeriod) % noisePeriod;
  const s = Math.sin(wrappedX * 127.1 + wrappedY * 311.7 + seed * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}

function bakedValueNoise(x: number, y: number, seed: number) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = latticeHash(x0, y0, seed);
  const b = latticeHash(x0 + 1, y0, seed);
  const c = latticeHash(x0, y0 + 1, seed);
  const d = latticeHash(x0 + 1, y0 + 1, seed);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(a, b, ux), THREE.MathUtils.lerp(c, d, ux), uy);
}

function createNoiseTexture() {
  const data = new Uint8Array(noiseTextureSize * noiseTextureSize * 4);
  const texelToNoise = noisePeriod / noiseTextureSize;

  for (let ty = 0; ty < noiseTextureSize; ty += 1) {
    for (let tx = 0; tx < noiseTextureSize; tx += 1) {
      const x = (tx + 0.5) * texelToNoise;
      const y = (ty + 0.5) * texelToNoise;
      const index = (ty * noiseTextureSize + tx) * 4;
      for (let channel = 0; channel < 4; channel += 1) {
        data[index + channel] = Math.round(bakedValueNoise(x, y, channel) * 255);
      }
    }
  }

  const texture = new THREE.DataTexture(
    data,
    noiseTextureSize,
    noiseTextureSize,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  // The hall looks at the noise from far away; let it soften with distance.
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  texture.name = "Basin tiling value noise";
  return texture;
}

export const noiseTexture = createNoiseTexture();
waterUniforms.uNoiseMap.value = noiseTexture;

export function disposeNoiseTexture() {
  noiseTexture.dispose();
}
