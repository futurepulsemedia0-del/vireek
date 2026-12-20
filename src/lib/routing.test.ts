import { describe, expect, it } from 'vitest';
import type { Job, TeamMember, Territory } from '@/lib/supabase';
import {
  computeTerritoryBalance,
  haversineMiles,
  jobsNeedingGeocode,
  sortTechniciansByProximity,
  techniciansNeedingGeocode,
} from '@/lib/routing';

const job = (o: Partial<Job>) => ({ id: 'j', address: null, latitude: null, assigned_technician_id: null, ...o }) as unknown as Job;
const tech = (o: Partial<TeamMember>) => ({ id: 't', home_address: null, home_latitude: null, home_longitude: null, current_latitude: null, current_longitude: null, territory_id: null, ...o }) as unknown as TeamMember;
const terr = (id: string, name = id) => ({ id, name, color: '#3b82f6' }) as unknown as Territory;

describe('haversineMiles', () => {
  it('Austin -> Dallas is about 182 miles', () => {
    expect(haversineMiles(30.2672, -97.7431, 32.7767, -96.797)).toBeGreaterThan(180);
    expect(haversineMiles(30.2672, -97.7431, 32.7767, -96.797)).toBeLessThan(185);
  });
  it('is zero for identical points and symmetric', () => {
    expect(haversineMiles(10, 20, 10, 20)).toBe(0);
    expect(haversineMiles(30, -97, 40, -75)).toBeCloseTo(haversineMiles(40, -75, 30, -97), 9);
  });
  it('handles the antimeridian and the poles without NaN', () => {
    expect(haversineMiles(0, 179.9, 0, -179.9)).toBeLessThan(15);
    expect(Number.isNaN(haversineMiles(90, 0, -90, 0))).toBe(false);
    expect(haversineMiles(90, 0, -90, 0)).toBeCloseTo(Math.PI * 3958.8, 0);
  });
});

describe('geocode work lists', () => {
  it('jobs: only rows with an address and no coordinates yet (0 is a real coordinate)', () => {
    const out = jobsNeedingGeocode([
      job({ id: 'a', address: '1 Main St' }),
      job({ id: 'b', address: '2 Main St', latitude: 0 }),
      job({ id: 'c', address: null }),
      job({ id: 'd', address: '', latitude: null }),
      job({ id: 'e', address: '5 Main St', latitude: undefined as never }),
    ]);
    expect(out.map((o) => o.id)).toEqual(['a', 'e']);
    expect(out[0]).toEqual({ type: 'job', id: 'a', address: '1 Main St' });
  });
  it('technicians: only home addresses without coordinates', () => {
    const out = techniciansNeedingGeocode([tech({ id: 'a', home_address: 'x' }), tech({ id: 'b', home_address: 'y', home_latitude: 1 }), tech({ id: 'c' })]);
    expect(out).toEqual([{ type: 'technician_home', id: 'a', address: 'x' }]);
  });
});

describe('computeTerritoryBalance', () => {
  const territories = [terr('n', 'North'), terr('s', 'South'), terr('e', 'Empty')];
  const techs = [tech({ id: 't1', territory_id: 'n' }), tech({ id: 't2', territory_id: 'n' }), tech({ id: 't3', territory_id: 's' }), tech({ id: 't4', territory_id: null })];
  const jobs = [
    job({ id: '1', assigned_technician_id: 't1' }), job({ id: '2', assigned_technician_id: 't2' }), job({ id: '3', assigned_technician_id: 't1' }),
    job({ id: '4', assigned_technician_id: 't3' }), job({ id: '5', assigned_technician_id: null }), job({ id: '6', assigned_technician_id: 't4' }), job({ id: '7', assigned_technician_id: 'ghost' }),
  ];
  it('counts per territory, rounds to one decimal and ignores unassigned/unknown technicians', () => {
    const b = computeTerritoryBalance(territories, techs, jobs);
    expect(b.find((x) => x.territoryId === 'n')).toMatchObject({ technicianCount: 2, openJobCount: 3, jobsPerTechnician: 1.5 });
    expect(b.find((x) => x.territoryId === 's')).toMatchObject({ technicianCount: 1, openJobCount: 1, jobsPerTechnician: 1 });
  });
  it('a territory without technicians has no load figure instead of dividing by zero', () => {
    expect(computeTerritoryBalance(territories, techs, jobs).find((x) => x.territoryId === 'e')).toMatchObject({ technicianCount: 0, openJobCount: 0, jobsPerTechnician: null });
  });
  it('rounds thirds to one decimal', () => {
    const b = computeTerritoryBalance([terr('n')], [tech({ id: 'a', territory_id: 'n' }), tech({ id: 'b', territory_id: 'n' }), tech({ id: 'c', territory_id: 'n' })], [job({ assigned_technician_id: 'a' }), job({ assigned_technician_id: 'a' }), job({ assigned_technician_id: 'b' }), job({ assigned_technician_id: 'c' }), job({ assigned_technician_id: 'c' }), job({ assigned_technician_id: 'c' }), job({ assigned_technician_id: 'c' })]);
    expect(b[0].jobsPerTechnician).toBe(2.3);
  });
  it('empty inputs', () => {
    expect(computeTerritoryBalance([], [], [])).toEqual([]);
  });
});

describe('sortTechniciansByProximity', () => {
  it('prefers live position over home, puts unknown last and sorts nearest first', () => {
    const target = { lat: 30.2672, lon: -97.7431 };
    const out = sortTechniciansByProximity(
      [
        tech({ id: 'far-home', home_latitude: 32.7767, home_longitude: -96.797 }),
        tech({ id: 'unknown' }),
        tech({ id: 'near-live', current_latitude: 30.3, current_longitude: -97.7, home_latitude: 40, home_longitude: -75 }),
        tech({ id: 'mid-home', home_latitude: 31.0, home_longitude: -97.5 }),
      ],
      target.lat,
      target.lon,
    );
    expect(out.map((o) => o.technician.id)).toEqual(['near-live', 'mid-home', 'far-home', 'unknown']);
    expect(out.map((o) => o.source)).toEqual(['live', 'home', 'home', 'unknown']);
    expect(out[3].distanceMiles).toBeNull();
    expect(out[0].distanceMiles).toBeLessThan(5);
  });
  it('does not mutate the input array', () => {
    const input = [tech({ id: 'b', home_latitude: 40, home_longitude: -75 }), tech({ id: 'a', home_latitude: 30.3, home_longitude: -97.7 })];
    sortTechniciansByProximity(input, 30.2672, -97.7431);
    expect(input.map((t) => t.id)).toEqual(['b', 'a']);
  });
});
