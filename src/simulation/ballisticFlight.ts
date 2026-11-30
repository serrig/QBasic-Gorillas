import { Building, Crater, Gorilla, Point, SunState } from '../types/game';

export const VELOCITY_SCALE = 5.6; // converts 1-100 power to pixels/sec (calibrated for wide screens)
export const GRAVITY_SCALE = 38.0; // scale standard 9.8 m/s^2 into screen pixel acceleration
export const WIND_SCALE = 14.5; // tuned so wind creates challenge without forming impassable walls

const PROJECTILE_RADIUS = 6;
const SPIN_SPEED = 14;
const MAX_TRAIL_LENGTH = 25;
const PREVIEW_DT = 0.016;
const PREVIEW_MAX_STEPS = 160;

export interface FlightEnvironment {
  gravity: number;
  wind: number;
  width: number;
  height: number;
  buildings: Building[];
  craters: Crater[];
  gorilla1: Gorilla;
  gorilla2: Gorilla;
  sun: SunState;
}

export type PreviewEnvironment = Pick<
  FlightEnvironment,
  'gravity' | 'wind' | 'width' | 'height' | 'buildings' | 'craters'
>;

export interface FlightSnapshot {
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly rotation: number;
  readonly trail: readonly Point[];
  readonly shooter: 1 | 2;
}

export type FlightStepEvent =
  | { type: 'sun_gasp' }
  | { type: 'sun_hit'; x: number; y: number }
  | { type: 'hit_gorilla'; victim: 1 | 2; shooter: 1 | 2; x: number; y: number }
  | { type: 'hit_building'; crater: Crater }
  | { type: 'out_of_bounds' };

export interface FlightStepResult {
  snapshot: FlightSnapshot | null;
  events: FlightStepEvent[];
}

interface ActiveFlightState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
  trail: Point[];
  shooter: 1 | 2;
}

function computeLaunchOrigin(shooter: Gorilla): Point {
  return {
    x: shooter.x + (shooter.playerNumber === 1 ? 14 : -14),
    y: shooter.y - 28,
  };
}

function computeLaunchVelocity(
  playerNumber: 1 | 2,
  angleDegrees: number,
  power: number
): { vx: number; vy: number } {
  const clampedAngle = Math.max(-90, Math.min(90, angleDegrees));
  const rad = (clampedAngle * Math.PI) / 180;
  const speed = (power / 100) * 160 * VELOCITY_SCALE;
  const horizontalDirection = playerNumber === 1 ? 1 : -1;

  return {
    vx: Math.cos(rad) * speed * horizontalDirection,
    vy: -Math.sin(rad) * speed,
  };
}

function integrateStep(
  state: { x: number; y: number; vx: number; vy: number },
  gravity: number,
  wind: number,
  dt: number
): void {
  state.vx += wind * WIND_SCALE * dt;
  state.vy += gravity * GRAVITY_SCALE * dt;
  state.x += state.vx * dt;
  state.y += state.vy * dt;
}

function isPointInsideCrater(x: number, y: number, craters: Crater[]): boolean {
  for (const crater of craters) {
    const distSq = (x - crater.x) ** 2 + (y - crater.y) ** 2;
    if (distSq < (crater.radius - 2) ** 2) {
      return true;
    }
  }
  return false;
}

function hitsBuilding(x: number, y: number, buildings: Building[], craters: Crater[]): boolean {
  if (isPointInsideCrater(x, y, craters)) {
    return false;
  }
  for (const b of buildings) {
    if (x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height) {
      return true;
    }
  }
  return false;
}

function hitsGorilla(x: number, y: number, gorilla: Gorilla): boolean {
  const gx = gorilla.x;
  const gy = gorilla.y - gorilla.height / 2;
  return Math.hypot(x - gx, y - gy) <= gorilla.width / 2 + PROJECTILE_RADIUS;
}

function checkSun(x: number, y: number, sun: SunState): { isHit: boolean; isNear: boolean } {
  const dist = Math.hypot(x - sun.x, y - sun.y);
  return {
    isHit: dist <= 32 + PROJECTILE_RADIUS,
    isNear: dist <= 95 + PROJECTILE_RADIUS,
  };
}

function toSnapshot(state: ActiveFlightState): FlightSnapshot {
  return {
    x: state.x,
    y: state.y,
    vx: state.vx,
    vy: state.vy,
    rotation: state.rotation,
    trail: state.trail,
    shooter: state.shooter,
  };
}

/**
 * Owns banana flight state, launch math, trajectory preview, and collision resolution
 * behind a single seam so callers never mutate projectile state or duplicate physics.
 */
export class BallisticFlight {
  private state: ActiveFlightState | null = null;

  get isActive(): boolean {
    return this.state !== null;
  }

  get snapshot(): FlightSnapshot | null {
    return this.state ? toSnapshot(this.state) : null;
  }

  /**
   * Starts a new banana flight from the shooter's raised hand.
   */
  launch(shooter: Gorilla, angleDegrees: number, power: number): FlightSnapshot {
    const origin = computeLaunchOrigin(shooter);
    const { vx, vy } = computeLaunchVelocity(shooter.playerNumber, angleDegrees, power);

    this.state = {
      x: origin.x,
      y: origin.y,
      vx,
      vy,
      rotation: 0,
      trail: [{ x: origin.x, y: origin.y }],
      shooter: shooter.playerNumber,
    };

    return toSnapshot(this.state);
  }

  /**
   * Clears any active flight without emitting events.
   */
  clear(): void {
    this.state = null;
  }

  /**
   * Computes trajectory preview points using the same launch and integration math as live flight.
   */
  preview(
    shooter: Gorilla,
    angleDegrees: number,
    power: number,
    env: PreviewEnvironment
  ): Point[] {
    const origin = computeLaunchOrigin(shooter);
    const { vx, vy } = computeLaunchVelocity(shooter.playerNumber, angleDegrees, power);
    const sim = { x: origin.x, y: origin.y, vx, vy };
    const points: Point[] = [];

    for (let i = 0; i < PREVIEW_MAX_STEPS; i++) {
      points.push({ x: sim.x, y: sim.y });
      integrateStep(sim, env.gravity, env.wind, PREVIEW_DT);

      if (sim.y > env.height || sim.x < -20 || sim.x > env.width + 20) {
        break;
      }

      if (hitsBuilding(sim.x, sim.y, env.buildings, env.craters)) {
        points.push({ x: sim.x, y: sim.y });
        break;
      }
    }

    return points;
  }

  /**
   * Advances the active flight by dt seconds and returns the updated snapshot and events.
   */
  step(dt: number, env: FlightEnvironment): FlightStepResult {
    const s = this.state;
    if (!s) {
      return { snapshot: null, events: [] };
    }

    integrateStep(s, env.gravity, env.wind, dt);
    s.rotation += SPIN_SPEED * dt;
    s.trail.push({ x: s.x, y: s.y });
    if (s.trail.length > MAX_TRAIL_LENGTH) {
      s.trail.shift();
    }

    const events: FlightStepEvent[] = [];

    const sunCheck = checkSun(s.x, s.y, env.sun);
    if (sunCheck.isNear && env.sun.expression !== 'shocked' && env.sun.expression !== 'surprised') {
      events.push({ type: 'sun_gasp' });
    }
    if (sunCheck.isHit && env.sun.expression !== 'shocked') {
      events.push({ type: 'sun_hit', x: s.x, y: s.y });
    }

    const hitG1 = hitsGorilla(s.x, s.y, env.gorilla1);
    const hitG2 = hitsGorilla(s.x, s.y, env.gorilla2);
    if (hitG1 || hitG2) {
      const victim: 1 | 2 = hitG1 ? 1 : 2;
      events.push({ type: 'hit_gorilla', victim, shooter: s.shooter, x: s.x, y: s.y });
      this.state = null;
      return { snapshot: null, events };
    }

    if (hitsBuilding(s.x, s.y, env.buildings, env.craters)) {
      const radius = 24 + Math.floor(Math.random() * 6);
      events.push({ type: 'hit_building', crater: { x: s.x, y: s.y, radius } });
      this.state = null;
      return { snapshot: null, events };
    }

    if (s.y > env.height + 20 || s.x < -80 || s.x > env.width + 80) {
      events.push({ type: 'out_of_bounds' });
      this.state = null;
      return { snapshot: null, events };
    }

    return { snapshot: toSnapshot(s), events };
  }
}
