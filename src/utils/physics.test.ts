import { describe, it, expect, vi, afterEach } from 'vitest';
import { calculateAIMove, calculateNextWind } from './physics';
import { Gorilla } from '../types/game';

describe('physics utilities', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('calculateAIMove', () => {
    const shooter: Gorilla = {
      playerNumber: 2,
      name: 'CPU',
      x: 750,
      y: 320,
      width: 32,
      height: 34,
      buildingIndex: 7,
      isHit: false,
      armState: 'idle',
      score: 0,
    };
    const target: Gorilla = {
      playerNumber: 1,
      name: 'P1',
      x: 180,
      y: 350,
      width: 32,
      height: 34,
      buildingIndex: 1,
      isHit: false,
      armState: 'idle',
      score: 0,
    };

    it('computes valid angle and power across ROOKIE, VETERAN, and MASTER difficulties', () => {
      for (const diff of ['ROOKIE', 'VETERAN', 'MASTER'] as const) {
        const move = calculateAIMove(shooter, target, 0, 9.8, diff);
        expect(move.angle).toBeGreaterThanOrEqual(15);
        expect(move.angle).toBeLessThanOrEqual(85);
        expect(move.power).toBeGreaterThanOrEqual(15);
        expect(move.power).toBeLessThanOrEqual(120);
      }
    });

    it('adjusts for strong positive and negative wind and previous shot error', () => {
      const moveTailwind = calculateAIMove(shooter, target, -9, 9.8, 'MASTER', {
        undershot: true,
        deltaDist: 120,
      });
      const moveHeadwind = calculateAIMove(shooter, target, 9, 9.8, 'MASTER', {
        undershot: false,
        deltaDist: 120,
      });
      expect(moveTailwind.angle).toBeGreaterThanOrEqual(15);
      expect(moveHeadwind.angle).toBeGreaterThanOrEqual(15);
    });

    it('handles extreme target height difference gracefully (denom <= 0 fallback)', () => {
      const veryHighTarget: Gorilla = { ...target, x: 740, y: 10 };
      const move = calculateAIMove(shooter, veryHighTarget, 0, 9.8, 'VETERAN');
      expect(move.power).toBeGreaterThanOrEqual(15);
    });
  });

  describe('calculateNextWind', () => {
    it('forces wind to flip side when consecutiveSameSideTurns >= 3', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const { nextWind, newConsecutiveTurns } = calculateNextWind(8, 3, 600);
      expect(nextWind).toBeLessThanOrEqual(0);
      expect(newConsecutiveTurns).toBe(1);
    });

    it('picks a non-zero wind when currentWind is 0', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.2);
      const { nextWind, newConsecutiveTurns } = calculateNextWind(0, 0, 600);
      expect(nextWind).not.toBe(0);
      expect(newConsecutiveTurns).toBe(1);
    });

    it('can settle into calm (0) when flipping with low random roll', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.05);
      const { nextWind, newConsecutiveTurns } = calculateNextWind(6, 3, 600);
      expect(nextWind).toBe(0);
      expect(newConsecutiveTurns).toBe(0);
    });

    it('increments consecutive turns when staying on the same side', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.95);
      const { nextWind, newConsecutiveTurns } = calculateNextWind(4, 1, 600);
      expect(nextWind).toBeGreaterThan(0);
      expect(newConsecutiveTurns).toBe(2);
    });

    it('caps max wind on very wide screens so headwind is never impassable', () => {
      for (let i = 0; i < 20; i++) {
        const { nextWind } = calculateNextWind(5, 1, 1400);
        expect(Math.abs(nextWind)).toBeLessThanOrEqual(6);
      }
    });
  });
});
