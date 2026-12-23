import { seededUnit } from "../core/math";

// Bakes a tile of still-water ripples together with the light they focus.
// Parallel rays enter the rippled surface, each bends by the local slope, and
// caustic threads appear where rays land together on the floor. Because both
// come from the same waves, the glints on the surface and the threads beneath
// it move as one.
export type RippleTile = {
  slopes: Float32Array; // x, z slope per texel, scaled to unit RMS length
  light: Float32Array; // focused intensity per texel; the mean is 1
};

type Wave = { kx: number; ky: number; amplitude: number; phase: number };

const TAU = Math.PI * 2;
const waveCount = 18;
const minCycles = 2;
const maxCycles = 6.5;
// Around 1 the steepest ripples just begin to cross their focus, which draws
// closed cells with fine bright edges. Higher values tangle.
const focalStrength = 0.9;

function createWaves(): Wave[] {
  const waves: Wave[] = [];
  for (let seed = 1; waves.length < waveCount; seed += 1) {
    // Whole cycles per tile keep the pattern seamless.
    const kx = Math.round((seededUnit(seed * 3.17) * 2 - 1) * maxCycles);
    const ky = Math.round((seededUnit(seed * 7.91 + 0.4) * 2 - 1) * maxCycles);
    const cycles = Math.hypot(kx, ky);
    if (cycles < minCycles || cycles > maxCycles) {
      continue;
    }
    waves.push({
      kx,
      ky,
      amplitude: cycles ** -2,
      phase: seededUnit(seed * 5.23 + 1.7) * TAU,
    });
  }

  // Scale the waves so their combined curvature sits at the focal strength.
  const curvatureSquared = waves.reduce((sum, wave) => {
    const curvature = wave.amplitude * TAU * TAU * (wave.kx ** 2 + wave.ky ** 2);
    return sum + (curvature * curvature) / 2;
  }, 0);
  const scale = focalStrength / Math.sqrt(curvatureSquared);
  return waves.map((wave) => ({ ...wave, amplitude: wave.amplitude * scale }));
}

function blurTile(source: Float32Array, size: number) {
  const pass = (input: Float32Array, stepX: number, stepY: number) => {
    const output = new Float32Array(input.length);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const before = ((y - stepY + size) % size) * size + ((x - stepX + size) % size);
        const after = ((y + stepY) % size) * size + ((x + stepX) % size);
        output[y * size + x] = (input[before] + input[y * size + x] * 2 + input[after]) / 4;
      }
    }
    return output;
  };
  return pass(pass(source, 1, 0), 0, 1);
}

export function bakeRippleTile(size: number, raysPerTexel = 2): RippleTile {
  const field = new Float32Array(size * size);
  const slopes = new Float32Array(size * size * 2);
  let slopeEnergy = 0;
  const waves = createWaves();
  const rays = size * raysPerTexel;
  const rayEnergy = 1 / (raysPerTexel * raysPerTexel);

  const cosX = waves.map((wave) =>
    Float32Array.from({ length: rays }, (_, i) => Math.cos((TAU * wave.kx * i) / rays)));
  const sinX = waves.map((wave) =>
    Float32Array.from({ length: rays }, (_, i) => Math.sin((TAU * wave.kx * i) / rays)));

  for (let row = 0; row < rays; row += 1) {
    const v = row / rays;
    const cosY = waves.map((wave) => Math.cos(TAU * wave.ky * v + wave.phase));
    const sinY = waves.map((wave) => Math.sin(TAU * wave.ky * v + wave.phase));

    for (let column = 0; column < rays; column += 1) {
      let slopeX = 0;
      let slopeY = 0;
      for (let w = 0; w < waveCount; w += 1) {
        const cosine = cosX[w][column] * cosY[w] - sinX[w][column] * sinY[w];
        const slope = waves[w].amplitude * TAU * cosine;
        slopeX += slope * waves[w].kx;
        slopeY += slope * waves[w].ky;
      }

      if (row % raysPerTexel === 0 && column % raysPerTexel === 0) {
        const texel = ((row / raysPerTexel) * size + column / raysPerTexel) * 2;
        slopes[texel] = slopeX;
        slopes[texel + 1] = slopeY;
        slopeEnergy += slopeX * slopeX + slopeY * slopeY;
      }

      const landedX = (column / rays + slopeX) * size;
      const landedY = (v + slopeY) * size;
      const x0 = Math.floor(landedX);
      const y0 = Math.floor(landedY);
      const fx = landedX - x0;
      const fy = landedY - y0;
      const left = ((x0 % size) + size) % size;
      const right = (left + 1) % size;
      const top = ((y0 % size) + size) % size;
      const bottom = (top + 1) % size;
      field[top * size + left] += rayEnergy * (1 - fx) * (1 - fy);
      field[top * size + right] += rayEnergy * fx * (1 - fy);
      field[bottom * size + left] += rayEnergy * (1 - fx) * fy;
      field[bottom * size + right] += rayEnergy * fx * fy;
    }
  }

  const slopeScale = 1 / Math.sqrt(slopeEnergy / (size * size));
  return {
    slopes: slopes.map((slope) => slope * slopeScale),
    // Bending light only moves it around, so the mean stays 1.
    light: blurTile(field, size),
  };
}
