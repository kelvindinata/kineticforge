import { describe, it, expect } from 'vitest';
import {
  parseMealInput,
  calculateMacroTargets,
  GEMINI_PHOTO_PROMPT,
} from './mealParser';

describe('mealParser', () => {
  it('parses Indonesian & English foods with units, decimal commas, fractions, fuzzy typos, and exposes serving/state assumptions', () => {
    const res = parseMealInput('10 tusuk sate taican + 1,5 porsi nasi merah dan 2 butir telur rebus', []);
    expect(res.mode).toBe('dictionary');
    expect(res.items).toHaveLength(3);
    expect(res.unmatchedTokens).toEqual([]);

    expect(res.items[0].matchedFood.id).toBe('sate_taichan');
    expect(res.items[0].fuzzyMatched).toBe(true);
    expect(res.items[0].assumptionLabel).toMatch(/cooked/i);
    expect(res.items[0].assumptionLabel).toMatch(/20g\/tusuk/i);

    expect(res.items[1].matchedFood.id).toBe('nasi_merah');
    expect(res.items[1].grams).toBeCloseTo(225, 0); // 1.5 * 150g

    expect(res.items[2].matchedFood.id).toBe('telur_rebus');
    expect(res.totals.calories).toBeGreaterThan(500);
    expect(res.totals.proteinG).toBeGreaterThan(45);
  });

  it('applies cooking-method multiplier for goreng vs bakar/rebus and flags unrecognized tokens transparently', () => {
    const bakar = parseMealInput('150g dada ayam bakar', []);
    const goreng = parseMealInput('150g dada ayam goreng', []);
    expect(goreng.totals.fatG).toBeGreaterThan(bakar.totals.fatG);
    expect(goreng.totals.calories).toBeGreaterThan(bakar.totals.calories);

    const mixed = parseMealInput('1 scoop whey + sambal misterius xyz', []);
    expect(mixed.items).toHaveLength(1);
    expect(mixed.unmatchedTokens).toEqual(['sambal misterius xyz']);
  });

  it('auto-detects pasted Google Gemini macro summaries (both 1-line prompt format and multi-line text)', () => {
    expect(GEMINI_PHOTO_PROMPT).toMatch(/kcal/i);

    const oneLine = parseMealInput('Nasi Padang Rendang + Telur | 680 kcal | 38g P | 72g C | 26g F', []);
    expect(oneLine.mode).toBe('gemini_paste');
    expect(oneLine.geminiMeal?.label).toContain('Nasi Padang Rendang');
    expect(oneLine.totals).toEqual({ calories: 680, proteinG: 38, carbsG: 72, fatG: 26 });

    const multiLine = parseMealInput(
      'Estimated Macros for Ayam Bakar Lalapan:\nCalories: 540 kcal\nProtein: 44g\nCarbs: 50g\nFat: 15g',
      [],
    );
    expect(multiLine.mode).toBe('gemini_paste');
    expect(multiLine.totals).toEqual({ calories: 540, proteinG: 44, carbsG: 50, fatG: 15 });

    // Real-world messy Gemini markdown with bold asterisks, tildes, and ranges
    const messyGemini = parseMealInput(
      `Here is the estimated nutrition for **Nasi Ayam Geprek**:\n* **Total Calories:** ~580 - 620 kcal\n* **Protein:** ~38g\n* **Carbohydrates:** 65 g\n* **Fat:** 20–24g`,
      [],
    );
    expect(messyGemini.mode).toBe('gemini_paste');
    expect(messyGemini.totals.calories).toBe(600);
    expect(messyGemini.totals.proteinG).toBe(38);
    expect(messyGemini.totals.carbsG).toBe(65);
    expect(messyGemini.totals.fatG).toBe(22);

    // Indonesian Gemini bullet list with bold formatting
    const indoGemini = parseMealInput(
      `Estimasi nutrisi **Gado-Gado + Telur**:\n- **Kalori**: 480 kkal\n- **Protein**: 22 g\n- **Karbohidrat**: 45 g\n- **Lemak**: 24 g`,
      [],
    );
    expect(indoGemini.mode).toBe('gemini_paste');
    expect(indoGemini.totals).toEqual({ calories: 480, proteinG: 22, carbsG: 45, fatG: 24 });
  });

  it('calculates daily calorie & macro targets following Rev 2.1 priority (Zepp BMR -> Mifflin-St Jeor -> Manual) and FFM protein rule', () => {
    // 1. Zepp BMR + Body Fat known -> 2.0 g/kg FFM protein, 25% fat (floor 0.6g/kg BW), carbs remainder
    const fromBmr = calculateMacroTargets({
      weightKg: 98.4,
      heightCm: 176,
      bodyFatPct: 32.3,
      zeppBmrKcal: 1903,
      activityMultiplier: 1.4,
      goal: 'cut',
      physioAge: null,
      physioSex: null,
      manualTargets: null,
    });
    expect(fromBmr.source).toBe('zepp_bmr');
    // TDEE = 1903 * 1.4 = 2664.2 -> Cut -15% = ~2265 kcal
    expect(fromBmr.targets.calories).toBeCloseTo(2265, -1);
    // FFM = 98.4 * (1 - 0.323) = 66.62 kg -> Protein = ~133g
    expect(fromBmr.targets.proteinG).toBeCloseTo(133, 0);

    // 2. No Zepp BMR, no age/sex -> requires manual target (never invents sex/age from cosmetic avatar!)
    const needsManual = calculateMacroTargets({
      weightKg: 80,
      heightCm: 175,
      bodyFatPct: null,
      zeppBmrKcal: null,
      activityMultiplier: 1.4,
      goal: 'recomp',
      physioAge: null,
      physioSex: null,
      manualTargets: null,
    });
    expect(needsManual.source).toBe('missing_inputs');

    // 3. Explicit age + biological sex -> Mifflin-St Jeor + 1.6 g/kg BW protein fallback when BF% missing
    const mifflin = calculateMacroTargets({
      weightKg: 80,
      heightCm: 175,
      bodyFatPct: null,
      zeppBmrKcal: null,
      activityMultiplier: 1.4,
      goal: 'recomp',
      physioAge: 30,
      physioSex: 'male',
      manualTargets: null,
    });
    expect(mifflin.source).toBe('mifflin_st_jeor');
    expect(mifflin.targets.proteinG).toBe(128); // 80 * 1.6
  });
});
