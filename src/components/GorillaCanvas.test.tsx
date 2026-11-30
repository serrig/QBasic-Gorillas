import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { GorillaCanvas } from './GorillaCanvas';
import { BallisticFlight } from '../simulation/ballisticFlight';
import { Building, Gorilla, GameSettings } from '../types/game';

const buildings: Building[] = [
  {
    id: 0,
    x: 0,
    y: 350,
    width: 300,
    height: 250,
    color: '#00AAAA',
    windowPattern: [
      [true, false],
      [false, true],
    ],
  },
  {
    id: 1,
    x: 300,
    y: 300,
    width: 400,
    height: 300,
    color: '#AA0000',
    windowPattern: [[true, true]],
  },
  {
    id: 2,
    x: 700,
    y: 350,
    width: 324,
    height: 250,
    color: '#AAAAAA',
    windowPattern: [[true, false]],
  },
];

const gorilla1: Gorilla = {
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
};

const gorilla2: Gorilla = {
  playerNumber: 2,
  name: 'Gorilla AI',
  x: 850,
  y: 350,
  width: 32,
  height: 34,
  buildingIndex: 2,
  isHit: false,
  armState: 'idle',
  score: 0,
};

const settings: GameSettings = {
  gravity: 9.8,
  gravityName: 'Earth (9.8 m/s²)',
  targetScore: 3,
  showTrajectoryTrail: true,
  crtEffect: true,
  soundEnabled: true,
  soundVolume: 0.45,
  difficulty: 'VETERAN',
};

describe('GorillaCanvas', () => {
  let rafCallbacks: FrameRequestCallback[] = [];

  beforeEach(() => {
    rafCallbacks = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const stepFrames = (count: number = 1, stepMs: number = 16) => {
    let time = Math.ceil(performance.now());
    for (let i = 0; i < count; i++) {
      const currentBatch = [...rafCallbacks];
      rafCallbacks = [];
      time += stepMs;
      currentBatch.forEach((cb) => cb(time));
    }
  };

  it('renders skyline, craters, trajectory preview, and handles pointer drag aiming', () => {
    const flight = new BallisticFlight();
    const onDragAimChange = vi.fn();

    const { container } = render(
      <GorillaCanvas
        buildings={buildings}
        craters={[{ x: 350, y: 320, radius: 28 }]}
        gorilla1={gorilla1}
        gorilla2={gorilla2}
        currentTurn={1}
        currentAngle={45}
        currentPower={60}
        wind={6}
        settings={settings}
        gameState="PLAYING"
        flight={flight}
        isFiring={false}
        onBananaHitBuilding={vi.fn()}
        onBananaHitGorilla={vi.fn()}
        onBananaOutOfBounds={vi.fn()}
        onDragAimChange={onDragAimChange}
      />
    );

    stepFrames(2);

    const canvas = container.querySelector('canvas')!;
    expect(canvas).toBeInTheDocument();

    // Pointer drag aiming near Gorilla 1 (150, 333)
    fireEvent.pointerDown(canvas, { clientX: 150, clientY: 333 });
    fireEvent.pointerMove(canvas, { clientX: 220, clientY: 270 });
    stepFrames(1);
    expect(onDragAimChange).toHaveBeenCalled();

    fireEvent.pointerUp(canvas);
    stepFrames(1);
  });

  it('steps an active BallisticFlight and forwards hit events to callbacks', () => {
    const flight = new BallisticFlight();
    const onBananaHitBuilding = vi.fn();
    const onBananaHitGorilla = vi.fn();
    const onBananaOutOfBounds = vi.fn();

    // Launch straight down so it hits Gorilla 1 on the next frame
    flight.launch(gorilla1, -90, 50);

    render(
      <GorillaCanvas
        buildings={buildings}
        craters={[]}
        gorilla1={gorilla1}
        gorilla2={gorilla2}
        currentTurn={1}
        currentAngle={-90}
        currentPower={50}
        wind={0}
        settings={settings}
        gameState="PLAYING"
        flight={flight}
        isFiring={true}
        onBananaHitBuilding={onBananaHitBuilding}
        onBananaHitGorilla={onBananaHitGorilla}
        onBananaOutOfBounds={onBananaOutOfBounds}
      />
    );

    stepFrames(3);
    expect(onBananaHitGorilla).toHaveBeenCalledWith(1, 1);
  });
});
