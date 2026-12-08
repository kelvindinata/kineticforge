import { describe, it, expect } from 'vitest';
import {
  parseZeppCsv,
  mergeBodyMetrics,
  projectDailyLatestMetrics,
  computeVerifiedFFMI,
  parseLocaleNumber,
} from './zeppImporter';

describe('zeppImporter', () => {
  it('parses Indonesian locale numbers field-specifically (98,40 kg vs 1.903 kcal BMR)', () => {
    expect(parseLocaleNumber('98,40', 'decimal')).toBeCloseTo(98.4, 2);
    expect(parseLocaleNumber('63,2 kg', 'decimal')).toBeCloseTo(63.2, 2);
    expect(parseLocaleNumber('1.903 kcal', 'integer_thousands')).toBe(1903);
    expect(parseLocaleNumber('1,903', 'integer_thousands')).toBe(1903);
    expect(parseLocaleNumber('32,3 %', 'decimal')).toBeCloseTo(32.3, 2);
  });

  it('parses Zepp BODY CSV with BOM, varying headers, fraction/percent fatRate, and kg/% muscle unit override', () => {
    const csv =
      '\uFEFFtime,weight,height,bmi,fatRate,bodyWaterRate,boneMass,metabolism,muscleRate,visceralFat\n' +
      '2026-12-03 07:17:00+0700,"98,40",176,"31,8","32,3","48,3","3,4","1.903","63,2",14\n' +
      '2026-12-03 19:45:00+0700,98.80,176,31.9,0.321,48.5,3.4,1905,63.4,14\n';

    const parsed = parseZeppCsv(csv, { muscleUnit: 'kg' });
    expect(parsed.records).toHaveLength(2);
    expect(parsed.skippedRows).toBe(0);

    const morning = parsed.records[0];
    expect(morning.weightKg).toBeCloseTo(98.4, 2);
    expect(morning.bodyFatPct).toBeCloseTo(32.3, 1);
    expect(morning.muscleKg).toBeCloseTo(63.2, 1);
    expect(morning.boneMassKg).toBeCloseTo(3.4, 1);
    expect(morning.bmrKcal).toBe(1903);
    expect(morning.visceralFat).toBe(14);
    expect(morning.ffmKg).toBeCloseTo(66.62, 1);

    // Second row exported fatRate as fraction 0.321 -> normalized to 32.1%
    expect(parsed.records[1].bodyFatPct).toBeCloseTo(32.1, 1);
  });

  it('preserves multiple raw timestamped readings per day while preventing duplicate imports of the same CSV', () => {
    const csv =
      'time,weight,fatRate,muscle\n' +
      '2026-12-03 07:17:00,98.4,32.3,63.2\n' +
      '2026-12-03 19:45:00,98.8,32.1,63.4\n';

    const first = parseZeppCsv(csv, { muscleUnit: 'kg' });
    const mergedOnce = mergeBodyMetrics([], first.records);
    expect(mergedOnce.entries).toHaveLength(2);
    expect(mergedOnce.addedCount).toBe(2);

    // Re-importing the exact same CSV MUST NOT create duplicates!
    const second = parseZeppCsv(csv, { muscleUnit: 'kg' });
    const mergedTwice = mergeBodyMetrics(mergedOnce.entries, second.records);
    expect(mergedTwice.entries).toHaveLength(2);
    expect(mergedTwice.addedCount).toBe(0);
    expect(mergedTwice.duplicateCount).toBe(2);

    // Chart projection derives strictly the latest reading per calendar day (19:45 -> 98.8 kg)
    const daily = projectDailyLatestMetrics(mergedTwice.entries);
    expect(daily).toHaveLength(1);
    expect(daily[0].weightKg).toBe(98.8);
  });

  it('computes verified FFMI strictly from Fat-Free Mass = Weight * (1 - BF%/100) / h^2 and returns null if BF% is missing', () => {
    const res = computeVerifiedFFMI(98.4, 32.3, 176);
    expect(res).not.toBeNull();
    // FFM = 98.4 * 0.677 = 66.6168; h^2 = 3.0976; FFMI = 21.51
    expect(res!.ffmKg).toBeCloseTo(66.62, 1);
    expect(res!.ffmi).toBeCloseTo(21.51, 1);

    // Missing Body Fat % -> MUST return null (never substitute muscleKg or fabricate FFMI)
    expect(computeVerifiedFFMI(98.4, null, 176)).toBeNull();
  });
});
