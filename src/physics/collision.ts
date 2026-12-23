export type BowlCollisionBody = {
  id: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  inverseMass: number;
};

export type BowlContactState = {
  lastSeenAt: number;
};

export type BowlCollisionSettings = {
  iterations: number;
  contactPadding: number;
  contactSlop: number;
  releaseDistance: number;
  heightMismatchInset: number;
  restitution: number;
  correctionPercent: number;
  impactSpeedFloor: number;
};

export type BowlCollisionEvent = {
  aId: number;
  bId: number;
  contactX: number;
  contactZ: number;
  normalX: number;
  normalZ: number;
  closingSpeed: number;
  impactMomentum: number;
  strength: number;
};

export const DEFAULT_BOWL_COLLISION_SETTINGS: BowlCollisionSettings = {
  iterations: 4,
  contactPadding: 0.004,
  contactSlop: 0.004,
  releaseDistance: 0.055,
  heightMismatchInset: 0.16,
  restitution: 0.38,
  correctionPercent: 0.86,
  impactSpeedFloor: 0.004,
};

const epsilon = 0.000001;

// Points from a to b for the pair being resolved. Shared, because contacts are
// resolved many times a frame.
const normal = { x: 1, z: 0 };

export function getBowlPairKey(aId: number, bId: number) {
  const minId = Math.min(aId, bId);
  const maxId = Math.max(aId, bId);
  const sum = minId + maxId;
  return (sum * (sum + 1)) / 2 + maxId;
}

function getPairImpactMomentum(aRadius: number, bRadius: number, closingSpeed: number) {
  const reducedRadius = (aRadius * bRadius) / Math.max(aRadius + bRadius, epsilon);
  return Math.max(0, closingSpeed) * reducedRadius;
}

function getImpactStrength(
  separatingSpeed: number,
  relativeSpeed: number,
  overlap: number,
) {
  const contactSpeed = Math.max(Math.abs(separatingSpeed), relativeSpeed * 0.24);
  const contactEnergy = contactSpeed * 2.0 + overlap * 2.2;
  return clamp(0.10 + Math.sqrt(Math.max(0, contactEnergy)) * 0.22, 0.10, 0.44);
}

// Returns the impacts that began this step. `now` has to advance between
// calls: a pair not seen at `now` is no longer in contact.
export function resolveBowlContacts(
  bodies: BowlCollisionBody[],
  contactStates: Map<number, BowlContactState>,
  now: number,
  settings: BowlCollisionSettings = DEFAULT_BOWL_COLLISION_SETTINGS,
) {
  const events: BowlCollisionEvent[] = [];
  const iterationCount = Math.max(1, Math.floor(settings.iterations));
  const margin = settings.contactPadding + Math.max(0, settings.releaseDistance);

  for (let iteration = 0; iteration < iterationCount; iteration += 1) {
    for (let i = 0; i < bodies.length; i += 1) {
      const a = bodies[i];
      for (let j = i + 1; j < bodies.length; j += 1) {
        const b = bodies[j];

        // Almost every pair is far apart, so this test is most of the work.
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const reach = a.radius + b.radius + margin;
        if (dx * dx + dz * dz > reach * reach) {
          continue;
        }

        const distance = Math.hypot(dx, dz);
        const contactDistance = getContactDistance(a, b, settings);
        const overlap = contactDistance - distance;
        if (overlap <= 0) {
          if (iteration === 0 && distance <= contactDistance + settings.releaseDistance) {
            keepContact(contactStates, a, b, now);
          }
          continue;
        }

        setContactNormal(a, b, dx, dz, distance);
        if (iteration === 0 && !keepContact(contactStates, a, b, now)) {
          contactStates.set(getBowlPairKey(a.id, b.id), { lastSeenAt: now });
          addImpact(events, a, b, overlap, settings);
        }

        resolvePenetration(a, b, overlap, settings);
        resolveClosingVelocity(a, b, settings);
      }
    }
  }

  contactStates.forEach((state, key) => {
    if (state.lastSeenAt !== now) {
      contactStates.delete(key);
    }
  });
  return events;
}

function keepContact(
  contactStates: Map<number, BowlContactState>,
  a: BowlCollisionBody,
  b: BowlCollisionBody,
  now: number,
) {
  const state = contactStates.get(getBowlPairKey(a.id, b.id));
  if (!state) {
    return false;
  }
  state.lastSeenAt = now;
  return true;
}

function addImpact(
  events: BowlCollisionEvent[],
  a: BowlCollisionBody,
  b: BowlCollisionBody,
  overlap: number,
  settings: BowlCollisionSettings,
) {
  const separatingSpeed = getSeparatingSpeed(a, b);
  const closingSpeed = Math.max(0, -separatingSpeed);
  if (closingSpeed < settings.impactSpeedFloor) {
    return;
  }

  const relativeSpeed = Math.hypot(b.vx - a.vx, b.vz - a.vz);
  const aContactX = a.x + normal.x * a.radius;
  const aContactZ = a.z + normal.z * a.radius;
  const bContactX = b.x - normal.x * b.radius;
  const bContactZ = b.z - normal.z * b.radius;
  events.push({
    aId: a.id,
    bId: b.id,
    contactX: (aContactX + bContactX) * 0.5,
    contactZ: (aContactZ + bContactZ) * 0.5,
    normalX: normal.x,
    normalZ: normal.z,
    closingSpeed,
    impactMomentum: getPairImpactMomentum(a.radius, b.radius, closingSpeed),
    strength: getImpactStrength(separatingSpeed, relativeSpeed, overlap),
  });
}

function getContactDistance(
  a: BowlCollisionBody,
  b: BowlCollisionBody,
  settings: BowlCollisionSettings,
) {
  const sizeMismatch = Math.abs(a.radius - b.radius) / Math.max(a.radius + b.radius, epsilon);
  const mismatchInset = Math.min(a.radius, b.radius) * sizeMismatch * settings.heightMismatchInset;
  return a.radius + b.radius + settings.contactPadding - mismatchInset;
}

function resolvePenetration(
  a: BowlCollisionBody,
  b: BowlCollisionBody,
  overlap: number,
  settings: BowlCollisionSettings,
) {
  const inverseMassSum = a.inverseMass + b.inverseMass;
  const correction = Math.max(0, overlap - settings.contactSlop) * settings.correctionPercent;
  if (inverseMassSum <= epsilon || correction <= 0) {
    return;
  }

  const aShare = a.inverseMass / inverseMassSum;
  const bShare = b.inverseMass / inverseMassSum;
  a.x -= normal.x * correction * aShare;
  a.z -= normal.z * correction * aShare;
  b.x += normal.x * correction * bShare;
  b.z += normal.z * correction * bShare;
}

function resolveClosingVelocity(
  a: BowlCollisionBody,
  b: BowlCollisionBody,
  settings: BowlCollisionSettings,
) {
  const inverseMassSum = a.inverseMass + b.inverseMass;
  const separatingSpeed = getSeparatingSpeed(a, b);
  if (inverseMassSum <= epsilon || separatingSpeed >= 0) {
    return;
  }

  const impulse = (-(1 + settings.restitution) * separatingSpeed) / inverseMassSum;
  a.vx -= normal.x * impulse * a.inverseMass;
  a.vz -= normal.z * impulse * a.inverseMass;
  b.vx += normal.x * impulse * b.inverseMass;
  b.vz += normal.z * impulse * b.inverseMass;
}

function getSeparatingSpeed(a: BowlCollisionBody, b: BowlCollisionBody) {
  return (b.vx - a.vx) * normal.x + (b.vz - a.vz) * normal.z;
}

function setContactNormal(
  a: BowlCollisionBody,
  b: BowlCollisionBody,
  dx: number,
  dz: number,
  distance: number,
) {
  if (distance > epsilon) {
    normal.x = dx / distance;
    normal.z = dz / distance;
    return;
  }

  // Stacked bowls part along their motion, or in a fixed direction at rest.
  const relativeVelocityX = b.vx - a.vx;
  const relativeVelocityZ = b.vz - a.vz;
  const relativeSpeed = Math.hypot(relativeVelocityX, relativeVelocityZ);
  if (relativeSpeed > epsilon) {
    normal.x = relativeVelocityX / relativeSpeed;
    normal.z = relativeVelocityZ / relativeSpeed;
    return;
  }

  const angle = ((a.id * 12.9898 + b.id * 78.233) % 1) * Math.PI * 2;
  normal.x = Math.cos(angle);
  normal.z = Math.sin(angle);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
