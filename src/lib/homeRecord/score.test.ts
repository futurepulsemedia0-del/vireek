import { describe, expect, it } from 'vitest';
import { energyScore, findConflicts, safetyScore } from './score';

const month = (kwh: number, prev: number | null) => ({ m: '2026-01', kwh, prev });
const reading = (pointId: string, direction: 'high' | 'low', equipmentId = 'e1') =>
  ({ pointId, direction, equipmentId, metric: 'temp' });

describe('safetyScore', () => {
  it('is unknown without sensors or when loading failed', () => {
    expect(safetyScore(false, [])).toBeNull();
    expect(safetyScore(true, null)).toBeNull();
  });
  it('subtracts by severity and never goes below zero', () => {
    expect(safetyScore(true, [])).toBe(100);
    expect(safetyScore(true, [{ severity: 'high' }, { severity: 'low' }])).toBe(65);
    expect(safetyScore(true, Array(5).fill({ severity: 'high' }))).toBe(0);
  });
});

describe('energyScore', () => {
  it('needs three comparable months', () => {
    expect(energyScore(null)).toBeNull();
    expect(energyScore([month(1, 1), month(1, 1), month(1, null), month(1, 0)])).toBeNull();
  });
  it('is clamped to 70..100', () => {
    expect(energyScore(Array(3).fill(month(50, 100)))).toBe(100);
    expect(energyScore(Array(3).fill(month(100, 100)))).toBe(85);
    expect(energyScore(Array(3).fill(month(300, 100)))).toBe(70);
  });
});

describe('findConflicts', () => {
  it('reports opposite readings from two sensors once', () => {
    expect(findConflicts([reading('a', 'high'), reading('b', 'low')])).toHaveLength(1);
  });
  it('ignores one sensor, matching directions, and different equipment', () => {
    expect(findConflicts([reading('a', 'high'), reading('a', 'low')])).toHaveLength(0);
    expect(findConflicts([reading('a', 'high'), reading('b', 'high')])).toHaveLength(0);
    expect(findConflicts([reading('a', 'high'), reading('b', 'low', 'e2')])).toHaveLength(0);
  });
});
