import { describe, expect, it } from 'vitest';
import {
  ACTIVITY_MULTIPLIERS,
  DEFAULT_BODY_PROFILE,
  bmi,
  bmiCategory,
  bmrMifflinStJeor,
  calculateBody,
  isValidBodyProfile,
  parseBodyProfile,
  parseWeightLog,
  upsertWeightEntry,
  weightChange,
  type BodyProfile,
  type WeightEntry,
} from '../src/domain/body';

const MALE: BodyProfile = {
  sex: 'male',
  age: 30,
  heightCm: 180,
  weightKg: 80,
  activity: 'moderate',
  goal: 'maintain',
};

describe('BMI', () => {
  it('computes BMI and classifies WHO adult categories', () => {
    expect(bmi(75, 175)).toBeCloseTo(24.49, 2);
    expect(bmi(0, 175)).toBe(0);
    expect(bmi(75, 0)).toBe(0);
    expect(bmiCategory(18.4)).toBe('underweight');
    expect(bmiCategory(18.5)).toBe('normal');
    expect(bmiCategory(24.9)).toBe('normal');
    expect(bmiCategory(25)).toBe('overweight');
    expect(bmiCategory(29.9)).toBe('overweight');
    expect(bmiCategory(30)).toBe('obesity');
  });

  it('rejects out-of-range profiles', () => {
    expect(isValidBodyProfile(DEFAULT_BODY_PROFILE)).toBe(true);
    expect(isValidBodyProfile({ ...MALE, age: 17 })).toBe(false);
    expect(isValidBodyProfile({ ...MALE, age: 101 })).toBe(false);
    expect(isValidBodyProfile({ ...MALE, heightCm: 99 })).toBe(false);
    expect(isValidBodyProfile({ ...MALE, heightCm: 251 })).toBe(false);
    expect(isValidBodyProfile({ ...MALE, weightKg: 29 })).toBe(false);
    expect(isValidBodyProfile({ ...MALE, weightKg: 301 })).toBe(false);
    expect(isValidBodyProfile({ ...MALE, sex: 'other' as never })).toBe(false);
    expect(isValidBodyProfile({ ...MALE, activity: 'extreme' as never })).toBe(false);
  });
});

describe('BMR, TDEE and targets', () => {
  it('uses Mifflin-St Jeor for men and women', () => {
    expect(bmrMifflinStJeor(MALE)).toBe(1780);
    expect(bmrMifflinStJeor({ ...MALE, sex: 'female' })).toBe(1614);
    expect(bmrMifflinStJeor({ ...MALE, age: 0 })).toBe(0);
    expect(bmrMifflinStJeor({ ...MALE, weightKg: 0 })).toBe(0);
  });

  it('applies the activity multiplier', () => {
    expect(ACTIVITY_MULTIPLIERS.sedentary).toBe(1.2);
    expect(ACTIVITY_MULTIPLIERS.very_active).toBe(1.9);
    const calc = calculateBody(MALE);
    expect(calc.bmr).toBe(1780);
    expect(calc.tdee).toBe(Math.round(1780 * 1.55));
    expect(calc.targetKcal).toBe(calc.tdee);
    expect(calc.deltaKcal).toBe(0);
    expect(calc.weeklyChangeKg).toBe(0);
  });

  it('builds a maintenance macro split from the calorie target', () => {
    const calc = calculateBody(MALE);
    expect(calc.bmi).toBeCloseTo(24.7, 1);
    expect(calc.bmiCategory).toBe('normal');
    expect(calc.healthyWeightMinKg).toBeCloseTo(59.9, 1);
    expect(calc.healthyWeightMaxKg).toBeCloseTo(80.7, 1);
    expect(calc.macros.kcal).toBe(calc.targetKcal);
    expect(calc.macros.protein).toBe(Math.round(80 * 1.6));
    expect(calc.macros.fat).toBe(Math.round((calc.targetKcal * 0.25) / 9));
    const fromMacros = calc.macros.protein * 4 + calc.macros.fat * 9 + calc.macros.carbs * 4;
    expect(Math.abs(fromMacros - calc.targetKcal)).toBeLessThanOrEqual(12);
    expect(calc.waterMl).toBe(2400);
  });

  it('sets a deficit for reduction and a surplus for gain', () => {
    const lose = calculateBody({ ...MALE, goal: 'lose' });
    expect(lose.targetKcal).toBe(Math.round(lose.tdee * 0.85));
    expect(lose.deltaKcal).toBeLessThan(0);
    expect(lose.weeklyChangeKg).toBeLessThan(0);
    expect(lose.macros.protein).toBe(Math.round(80 * 1.8));

    const gain = calculateBody({ ...MALE, goal: 'gain' });
    expect(gain.targetKcal).toBe(Math.round(gain.tdee * 1.1));
    expect(gain.deltaKcal).toBeGreaterThan(0);
    expect(gain.weeklyChangeKg).toBeGreaterThan(0);
    expect(gain.macros.carbs).toBeGreaterThan(0);
  });

  it('never goes below the safety calorie floor', () => {
    const small: BodyProfile = { sex: 'female', age: 60, heightCm: 150, weightKg: 45, activity: 'sedentary', goal: 'lose' };
    const calc = calculateBody(small);
    expect(calc.tdee).toBeLessThan(1200);
    expect(calc.targetKcal).toBe(1200);
    const maleFloor = calculateBody({ sex: 'male', age: 70, heightCm: 150, weightKg: 45, activity: 'sedentary', goal: 'lose' });
    expect(maleFloor.targetKcal).toBe(1500);
  });
});

describe('stored profile and weight history', () => {
  it('round-trips a valid profile and rejects broken data', () => {
    expect(parseBodyProfile(JSON.stringify(MALE))).toEqual(MALE);
    expect(parseBodyProfile(null)).toBeNull();
    expect(parseBodyProfile('nie-json')).toBeNull();
    expect(parseBodyProfile(JSON.stringify({ ...MALE, heightCm: 10 }))).toBeNull();
  });

  it('parses weighings, keeps one per day and computes the trend', () => {
    const entries: WeightEntry[] = [
      { id: 'a', day: '2027-01-01', weightKg: 82, createdAt: 1 },
      { id: 'b', day: '2027-01-10', weightKg: 81.2, createdAt: 2 },
      { id: 'c', day: '2027-01-20', weightKg: 80.4, createdAt: 3 },
    ];
    expect(parseWeightLog(JSON.stringify(entries))).toEqual(entries);
    expect(parseWeightLog('[]')).toEqual([]);
    expect(parseWeightLog('{"a":1}')).toEqual([]);
    expect(parseWeightLog(JSON.stringify([{ day: '2027-01-01', weightKg: 10 }, { day: '2027-01-02', weightKg: 80 }]))).toHaveLength(1);

    const updated = upsertWeightEntry(entries, { id: 'new', day: '2027-01-20', weightKg: 79.9, createdAt: 4 });
    expect(updated).toHaveLength(3);
    expect(updated.at(-1)!.weightKg).toBe(79.9);

    const all = weightChange(entries);
    expect(all?.deltaKg).toBe(-1.6);
    expect(weightChange(entries, 30)?.deltaKg).toBe(-1.6);
    // Only one entry newer than 10 days: no comparison possible.
    expect(weightChange([entries[0]!, entries[2]!], 5)).toBeNull();
    expect(weightChange([entries[0]!])).toBeNull();
  });
});
