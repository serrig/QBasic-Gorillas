import { describe, it, expect } from 'vitest';
import { BallisticFlight, FlightEnvironment } from './ballisticFlight';
import { Building, Crater, Gorilla, SunState } from '../types/game';

function makeGorilla(overrides: Partial<Gorilla> = {}): Gorilla {
  return {
    playerNumber: 1,
    name: 'Player 1',
    x: 150,
    y: 350,
    width: 32,
    height: 34,
    buildingIndex: 0,
    isHit: false,
    armState: 'idle',
    score: 0,
    ...overrides,
  };
}

function makeSun(overrides: Partial<SunState> = {}): SunState {
  return {
    x: 500,
    y: 55,
    expression: 'smile',
    surprisedTimer: 0,
    blinkTimer: 100,
    isBlinking: false,
    ...overrides,
  };
}

function makeEnv(overrides: Partial<FlightEnvironment> = {}): FlightEnvironment {
  return {
    gravity: 9.8,
    wind: 0,
    width: 1024,
    height: 600,
    buildings: [],
    craters: [],
    gorilla1: makeGorilla({ playerNumber: 1, x: 150, y: 350 }),
    gorilla2: makeGorilla({ playerNumber: 2, name: 'Player 2', x: 850, y: 350, buildingIndex: 2 }),
    sun: makeSun(),
    ...overrides,
  };
}

describe('BallisticFlight', () => {
  it('launches from the shooter hand with direction matching player number and angle', () => {
    const flight = new BallisticFlight();
    const p1 = makeGorilla({ playerNumber: 1, x: 150, y: 350 });
    const p2 = makeGorilla({ playerNumber: 2, x: 850, y: 350 });

    const snap1 = flight.launch(p1, 45, 50);
    expect(flight.isActive).toBe(true);
    expect(snap1.x).toBe(164);
    expect(snap1.y).toBe(322);
    expect(snap1.vx).toBeGreaterThan(0);
    expect(snap1.vy).toBeLessThan(0);
    expect(Math.abs(snap1.vx)).toBeCloseTo(Math.abs(snap1.vy), 2);

    const snap2 = flight.launch(p2, 45, 50);
    expect(snap2.x).toBe(836);
    expect(snap2.vx).toBeLessThan(0);
    expect(snap2.vy).toBeLessThan(0);

    const downward = flight.launch(p1, -30, 60);
    expect(downward.vy).toBeGreaterThan(0);

    const clampedHigh = flight.launch(p1, 135, 50);
    const exact90 = flight.launch(p1, 90, 50);
    expect(clampedHigh.vx).toBeCloseTo(exact90.vx, 4);
    expect(clampedHigh.vy).toBeCloseTo(exact90.vy, 4);
  });

  it('returns empty step result when no flight is active and supports clear()', () => {
    const flight = new BallisticFlight();
    const env = makeEnv();

    expect(flight.step(0.016, env)).toEqual({ snapshot: null, events: [] });

    flight.launch(env.gorilla1, 45, 50);
    expect(flight.isActive).toBe(true);

    flight.clear();
    expect(flight.isActive).toBe(false);
    expect(flight.snapshot).toBeNull();
    expect(flight.step(0.016, env)).toEqual({ snapshot: null, events: [] });
  });

  it('matches live flight stepping with preview() and stops at buildings or bounds', () => {
    const flight = new BallisticFlight();
    const buildings: Building[] = [
      { id: 0, x: 260, y: 120, width: 100, height: 480, color: '#AA0000', windowPattern: [[true]] },
    ];
    const env = makeEnv({ buildings });

    const preview = flight.preview(env.gorilla1, 30, 60, env);
    expect(preview.length).toBeGreaterThan(2);
    expect(preview[preview.length - 1].x).toBeGreaterThanOrEqual(260);

    // First live step at dt=0.016 matches preview[1]
    flight.launch(env.gorilla1, 30, 60);
    const { snapshot } = flight.step(0.016, env);
    expect(snapshot).not.toBeNull();
    expect(snapshot!.x).toBeCloseTo(preview[1].x, 5);
    expect(snapshot!.y).toBeCloseTo(preview[1].y, 5);

    // Out of bounds preview terminates early
    const oobPreview = flight.preview(
      makeGorilla({ playerNumber: 2, x: 10, y: 100 }),
      0,
      80,
      makeEnv()
    );
    expect(oobPreview.length).toBeLessThan(160);
  });

  it('detects building collisions with craters, and passes through carved craters', () => {
    const flight = new BallisticFlight();
    const buildings: Building[] = [
      { id: 0, x: 170, y: 200, width: 120, height: 400, color: '#00AAAA', windowPattern: [[true]] },
    ];

    // Shoot horizontally into the building
    const env = makeEnv({ buildings });
    flight.launch(env.gorilla1, 0, 50);

    let hitBuildingEvent = null;
    for (let i = 0; i < 60; i++) {
      const { events } = flight.step(0.016, env);
      const found = events.find((e) => e.type === 'hit_building');
      if (found) {
        hitBuildingEvent = found;
        break;
      }
    }

    expect(hitBuildingEvent).not.toBeNull();
    expect(flight.isActive).toBe(false);

    // Now place a crater along the entry path so the shot passes through
    if (hitBuildingEvent && hitBuildingEvent.type === 'hit_building') {
      const craters: Crater[] = [
        { x: hitBuildingEvent.crater.x, y: hitBuildingEvent.crater.y, radius: 40 },
      ];
      const envWithCrater = makeEnv({ buildings, craters });
      flight.launch(envWithCrater.gorilla1, 0, 50);
      // Step just past the crater center; should not hit building at that point
      const stepRes = flight.step(0.016, envWithCrater);
      expect(stepRes.events.some((e) => e.type === 'hit_building')).toBe(false);
    }
  });

  it('detects gorilla hit (including self-hit) and clears active flight', () => {
    const flight = new BallisticFlight();
    const env = makeEnv();

    // Shoot straight down (-90 deg) from P1 hand (y=322) into P1 torso (y=333)
    flight.launch(env.gorilla1, -90, 50);
    let hitEvent = null;
    for (let i = 0; i < 10; i++) {
      const { events } = flight.step(0.016, env);
      const found = events.find((e) => e.type === 'hit_gorilla');
      if (found) {
        hitEvent = found;
        break;
      }
    }

    expect(hitEvent).toEqual(
      expect.objectContaining({ type: 'hit_gorilla', victim: 1, shooter: 1 })
    );
    expect(flight.isActive).toBe(false);
  });

  it('emits sun_gasp and sun_hit events when passing near or striking the sun', () => {
    const flight = new BallisticFlight();
    const env = makeEnv({
      gorilla1: makeGorilla({ playerNumber: 1, x: 400, y: 83 }), // launch origin (414, 55)
      sun: makeSun({ x: 500, y: 55 }),
    });

    flight.launch(env.gorilla1, 0, 50);

    let gasped = false;
    let hitSun = false;
    for (let i = 0; i < 30; i++) {
      const { events } = flight.step(0.016, env);
      if (events.some((e) => e.type === 'sun_gasp')) {
        gasped = true;
        env.sun.expression = 'surprised';
      }
      if (events.some((e) => e.type === 'sun_hit')) {
        hitSun = true;
        env.sun.expression = 'shocked';
        break;
      }
    }

    expect(gasped).toBe(true);
    expect(hitSun).toBe(true);
  });

  it('emits out_of_bounds when projectile leaves the arena', () => {
    const flight = new BallisticFlight();
    const env = makeEnv({
      gorilla2: makeGorilla({ playerNumber: 2, x: 20, y: 200 }),
    });

    flight.launch(env.gorilla2, 0, 100);
    let oob = false;
    for (let i = 0; i < 30; i++) {
      const { events } = flight.step(0.016, env);
      if (events.some((e) => e.type === 'out_of_bounds')) {
        oob = true;
        break;
      }
    }

    expect(oob).toBe(true);
    expect(flight.isActive).toBe(false);
  });
});
