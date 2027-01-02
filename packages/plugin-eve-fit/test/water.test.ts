import { describe, expect, it } from 'vitest';
import { addWaterToLog, parseWaterLog, waterForDay, WATER_MAX_PER_DAY } from '../src/domain/water';

describe('water log', () => {
  it('parses valid entries and drops junk', () => {
    const log = parseWaterLog(
      JSON.stringify({
        '2027-01-02': 750,
        '2027-01-01': 2000,
        bad: 100,
        '2027-01-03': -5,
        '2027-01-04': 'x',
      }),
    );
    expect(log).toEqual({ '2027-01-02': 750, '2027-01-01': 2000 });
    expect(parseWaterLog('not json')).toEqual({});
    expect(parseWaterLog(null)).toEqual({});
  });

  it('adds water with clamping and keeps the latest two weeks', () => {
    let log = addWaterToLog({}, '2027-01-02', 250);
    expect(waterForDay(log, '2027-01-02')).toBe(250);
    log = addWaterToLog(log, '2027-01-02', 5000);
    expect(waterForDay(log, '2027-01-02')).toBe(250 + 2000);
    log = addWaterToLog(log, '2027-01-02', 99999);
    expect(waterForDay(log, '2027-01-02')).toBeLessThanOrEqual(WATER_MAX_PER_DAY);
    expect(waterForDay(log, '2027-01-02')).toBe(250 + 2000 + 2000);

    const many: Record<string, number> = {};
    for (let i = 1; i <= 20; i += 1) {
      many[`2027-01-${String(i).padStart(2, '0')}`] = 100;
    }
    const pruned = addWaterToLog(many, '2027-01-21', 250);
    expect(Object.keys(pruned)).toHaveLength(14);
    expect(pruned['2027-01-20']).toBe(100);
    expect(pruned['2027-01-21']).toBe(250);
    expect(pruned['2027-01-01']).toBeUndefined();
  });

  it('ignores non-finite or tiny additions', () => {
    const log = { '2027-01-02': 500 };
    expect(waterForDay(addWaterToLog(log, '2027-01-02', 0), '2027-01-02')).toBe(500);
    expect(waterForDay(addWaterToLog(log, '2027-01-02', Number.NaN), '2027-01-02')).toBe(500);
  });
});
