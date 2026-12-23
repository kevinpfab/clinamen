import { describe, expect, test } from "bun:test";
import {
  DEFAULT_BOWL_COLLISION_SETTINGS,
  getBowlPairKey,
  resolveBowlContacts,
  type BowlCollisionBody,
  type BowlContactState,
} from "../src/physics/collision";

function body(overrides: Partial<BowlCollisionBody>): BowlCollisionBody {
  return {
    id: 0,
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    massRadius: 0.5,
    contactRadius: 0.5,
    inverseMass: 1,
    ...overrides,
  };
}

describe("bowl collision contacts", () => {
  test("pair keys are numeric and independent of id order", () => {
    const forward = getBowlPairKey(3, 17);
    const reverse = getBowlPairKey(17, 3);

    expect(typeof forward).toBe("number");
    expect(reverse).toBe(forward);
    expect(getBowlPairKey(3, 18)).not.toBe(forward);
  });

  test("existing contact state records are updated in place", () => {
    const key = getBowlPairKey(0, 1);
    const state: BowlContactState = { lastSeenAt: 1 };
    const contactStates = new Map<number, BowlContactState>([[key, state]]);
    const bodies = [
      body({ id: 0, x: 0, vx: 0.01 }),
      body({ id: 1, x: 0.8, vx: -0.01 }),
    ];

    resolveBowlContacts(bodies, contactStates, 2, {
      ...DEFAULT_BOWL_COLLISION_SETTINGS,
      iterations: 1,
    });

    expect(contactStates.get(key)).toBe(state);
    expect(state.lastSeenAt).toBe(2);
  });

  test("contact state survives the release band and is dropped beyond it", () => {
    const key = getBowlPairKey(0, 1);
    const contactStates = new Map<number, BowlContactState>([[key, { lastSeenAt: 1 }]]);
    const contactDistance = 1 + DEFAULT_BOWL_COLLISION_SETTINGS.contactPadding;
    const release = DEFAULT_BOWL_COLLISION_SETTINGS.releaseDistance;

    const near = [body({ id: 0 }), body({ id: 1, x: contactDistance + release * 0.9 })];
    expect(resolveBowlContacts(near, contactStates, 2)).toEqual([]);
    expect(contactStates.get(key)?.lastSeenAt).toBe(2);

    const far = [body({ id: 0 }), body({ id: 1, x: contactDistance + release * 1.1 })];
    expect(resolveBowlContacts(far, contactStates, 3)).toEqual([]);
    expect(contactStates.has(key)).toBe(false);
  });

  test("overlapping bowls still emit one impact and separate", () => {
    const contactStates = new Map<number, BowlContactState>();
    const bodies = [body({ id: 0, vx: 0.1 }), body({ id: 1, x: 0.95, vx: -0.1 })];

    const events = resolveBowlContacts(bodies, contactStates, 1);

    expect(events).toHaveLength(1);
    expect(bodies[0].vx).toBeLessThan(0);
    expect(bodies[1].vx).toBeGreaterThan(0);
    expect(bodies[1].x - bodies[0].x).toBeGreaterThan(0.95);
  });
});
