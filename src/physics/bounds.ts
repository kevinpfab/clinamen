export type CircularBoundaryContactInput = {
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  centerLimit: number;
  restitution: number;
  impactSpeedFloor: number;
};

const epsilon = 0.0001;

// Call only for a center that is past its limit.
export function resolveCircularBoundaryContact(input: CircularBoundaryContactInput) {
  const distance = Math.hypot(input.x, input.z);
  const normalX = distance > epsilon ? input.x / distance : 1;
  const normalZ = distance > epsilon ? input.z / distance : 0;
  const outwardSpeed = input.vx * normalX + input.vz * normalZ;
  const impactStrength = Math.max(Math.abs(outwardSpeed), Math.hypot(input.vx, input.vz) * 0.24);
  const impactMomentum = Math.max(0, outwardSpeed) * input.radius;
  let nextVx = input.vx;
  let nextVz = input.vz;

  if (outwardSpeed > 0) {
    nextVx -= normalX * (1 + input.restitution) * outwardSpeed;
    nextVz -= normalZ * (1 + input.restitution) * outwardSpeed;
  } else if (input.restitution === 0) {
    nextVx -= normalX * outwardSpeed;
    nextVz -= normalZ * outwardSpeed;
  }

  return {
    normalX,
    normalZ,
    nextX: normalX * input.centerLimit,
    nextZ: normalZ * input.centerLimit,
    nextVx,
    nextVz,
    impactMomentum,
    impactStrength,
    shouldEmitImpact: outwardSpeed > input.impactSpeedFloor && impactStrength > 0,
  };
}
