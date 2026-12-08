import { BUILT_IN_FOODS } from '../data/foodDictionary';
import type { FoodEntry, MacroTotals, NutritionGoal } from '../types/domain';

export const GEMINI_PHOTO_PROMPT =
  'Estimate the macros of this meal and reply in 1 clean line using this exact format:\nMeal Name | 520 kcal | 42g P | 48g C | 16g F';

export interface ParsedMealItem {
  rawSegment: string;
  matchedFood: FoodEntry;
  quantity: number;
  unit: string;
  grams: number;
  fuzzyMatched: boolean;
  cookingModifier: 'goreng' | 'bakar_rebus' | null;
  assumptionLabel: string;
  macros: MacroTotals;
}

export interface MealParseResult {
  mode: 'dictionary' | 'gemini_paste';
  items: ParsedMealItem[];
  unmatchedTokens: string[];
  geminiMeal?: {
    label: string;
    macros: MacroTotals;
  };
  totals: MacroTotals;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function sumMacros(list: MacroTotals[]): MacroTotals {
  return {
    calories: Math.round(list.reduce((s, m) => s + m.calories, 0)),
    proteinG: round1(list.reduce((s, m) => s + m.proteinG, 0)),
    carbsG: round1(list.reduce((s, m) => s + m.carbsG, 0)),
    fatG: round1(list.reduce((s, m) => s + m.fatG, 0)),
  };
}

function parseQuantity(raw: string): number {
  const cleaned = raw.trim().replace(',', '.');
  if (cleaned.includes('/')) {
    const [num, den] = cleaned.split('/').map(Number);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) return num / den;
  }
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function parseNumberOrRange(first: string, second?: string): number {
  const a = parseQuantity(first);
  if (second) {
    const b = parseQuantity(second);
    if (Number.isFinite(b) && b > 0) return (a + b) / 2;
  }
  return a;
}

function tryParseGeminiPaste(raw: string): { label: string; macros: MacroTotals } | null {
  const text = raw.trim();
  if (!text) return null;

  // Strip common Gemini markdown bold/italic/heading/tilde characters for clean matching
  const clean = text
    .replace(/[*_`#]/g, '')
    .replace(/[≈~]/g, '')
    .replace(/\b(?:approx\.?|approximately|sekitar|kurang lebih)\s*/gi, '');

  // Format 1: Pipe 1-line "Meal Name | 680 kcal | 38g P | 72g C | 26g F"
  const pipeMatch = clean.match(
    /^([^|\n]+)\|\s*(\d+(?:[.,]\d+)?)\s*(?:kcal|kkal|kal|cal)\s*\|\s*(\d+(?:[.,]\d+)?)\s*g?\s*(?:p|protein)\s*\|\s*(\d+(?:[.,]\d+)?)\s*g?\s*(?:c|carbs?|karbo(?:hidrat)?)\s*\|\s*(\d+(?:[.,]\d+)?)\s*g?\s*(?:f|fat|lemak)/i,
  );
  if (pipeMatch) {
    return {
      label: pipeMatch[1].trim(),
      macros: {
        calories: Math.round(parseQuantity(pipeMatch[2])),
        proteinG: round1(parseQuantity(pipeMatch[3])),
        carbsG: round1(parseQuantity(pipeMatch[4])),
        fatG: round1(parseQuantity(pipeMatch[5])),
      },
    };
  }

  // Format 2: Multi-line / bullet / prose Gemini response (handles ranges like 580 - 620 kcal & Indonesian labels)
  const numRange = '(\\d+(?:[.,]\\d+)?)(?:\\s*[-–—to]+\\s*(\\d+(?:[.,]\\d+)?))?';
  const calMatch =
    clean.match(new RegExp(`(?:total\\s+|estimated\\s+)?(?:calories?|kalori|energi)\\s*[:=\\-]?\\s*${numRange}`, 'i')) ||
    clean.match(new RegExp(`${numRange}\\s*(?:kcal|kkal|kalori|calories?)`, 'i'));
  const proMatch =
    clean.match(new RegExp(`(?:protein)\\s*[:=\\-]?\\s*${numRange}\\s*(?:g|gr|gram)?`, 'i')) ||
    clean.match(new RegExp(`${numRange}\\s*g\\s*(?:protein|p\\b)`, 'i'));
  const carbMatch =
    clean.match(new RegExp(`(?:carbohydrates?|carbs?|karbohidrat|karbo)\\s*[:=\\-]?\\s*${numRange}\\s*(?:g|gr|gram)?`, 'i')) ||
    clean.match(new RegExp(`${numRange}\\s*g\\s*(?:carbs?|carbohydrates?|karbo(?:hidrat)?)`, 'i'));
  const fatMatch =
    clean.match(new RegExp(`(?:total\\s+)?(?:fats?|lemak)\\s*[:=\\-]?\\s*${numRange}\\s*(?:g|gr|gram)?`, 'i')) ||
    clean.match(new RegExp(`${numRange}\\s*g\\s*(?:fats?|lemak)`, 'i'));

  if (calMatch && (proMatch || carbMatch || fatMatch || /(?:kcal|kkal|calories?|kalori)/i.test(clean))) {
    const firstLine = clean
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 0 && !/^[-•*]/.test(l))
      ?.replace(/^(?:here(?:'s| is)\s+(?:the\s+)?)?(?:estimated\s+)?(?:macros|nutrition|nutrisi)(?:\s+(?:breakdown|summary|estimate))?(?:\s+for)?[:\s-]*/i, '')
      .replace(/^estimasi\s+(?:nutrisi|kalori|makro)(?:\s+untuk)?[:\s-]*/i, '')
      .replace(/[:|]+$/, '')
      .trim();
    const label =
      firstLine && !/^(?:total\s+)?(?:calories?|kalori|protein|\d)/i.test(firstLine)
        ? firstLine.slice(0, 60)
        : 'Gemini Imported Meal';
    return {
      label,
      macros: {
        calories: Math.round(parseNumberOrRange(calMatch[1], calMatch[2])),
        proteinG: proMatch ? round1(parseNumberOrRange(proMatch[1], proMatch[2])) : 0,
        carbsG: carbMatch ? round1(parseNumberOrRange(carbMatch[1], carbMatch[2])) : 0,
        fatG: fatMatch ? round1(parseNumberOrRange(fatMatch[1], fatMatch[2])) : 0,
      },
    };
  }

  return null;
}

const KNOWN_UNITS = new Set([
  'g',
  'gr',
  'gram',
  'grams',
  'ml',
  'tusuk',
  'butir',
  'potong',
  'porsi',
  'mangkok',
  'mangkuk',
  'sdm',
  'sdt',
  'scoop',
  'pcs',
  'buah',
  'ekor',
  'lembar',
  'gelas',
  'bungkus',
]);

function findBestFoodMatch(
  query: string,
  catalog: FoodEntry[],
): { food: FoodEntry; fuzzyMatched: boolean } | null {
  const q = query.toLowerCase().trim();
  if (!q) return null;

  // 1. Exact alias or substring match (longest alias wins to prefer "ayam geprek dada" over "ayam")
  let bestExact: { food: FoodEntry; len: number } | null = null;
  for (const food of catalog) {
    const terms = [food.name.toLowerCase(), ...food.aliases.map((a) => a.toLowerCase())];
    for (const term of terms) {
      if (q === term || q.includes(term) || term.includes(q)) {
        if (q.length >= 3 && (!bestExact || term.length > bestExact.len)) {
          bestExact = { food, len: term.length };
        }
      }
    }
  }
  if (bestExact) {
    return { food: bestExact.food, fuzzyMatched: false };
  }

  // 2. Fuzzy Levenshtein similarity across aliases
  let bestFuzzy: { food: FoodEntry; sim: number } | null = null;
  for (const food of catalog) {
    const terms = [food.name.toLowerCase(), ...food.aliases.map((a) => a.toLowerCase())];
    for (const term of terms) {
      const dist = levenshtein(q, term);
      const maxLen = Math.max(q.length, term.length);
      const sim = maxLen > 0 ? 1 - dist / maxLen : 0;
      if (sim >= 0.74 && (!bestFuzzy || sim > bestFuzzy.sim)) {
        bestFuzzy = { food, sim };
      }
    }
  }
  if (bestFuzzy) {
    return { food: bestFuzzy.food, fuzzyMatched: true };
  }

  return null;
}

export function parseMealInput(raw: string, customFoods: FoodEntry[]): MealParseResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { mode: 'dictionary', items: [], unmatchedTokens: [], totals: { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 } };
  }

  // Check Gemini copy/paste macro import first
  const gemini = tryParseGeminiPaste(trimmed);
  if (gemini) {
    return {
      mode: 'gemini_paste',
      items: [],
      unmatchedTokens: [],
      geminiMeal: gemini,
      totals: gemini.macros,
    };
  }

  const catalog = [...customFoods, ...BUILT_IN_FOODS];
  // Split on +, newlines, 'dan'/'and', or commas NOT embedded inside a decimal number like "1,5"
  const segments = trimmed
    .split(/(?:(?<!\d),|,(?!\d)|\+|\n|\bdan\b|\band\b)/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const items: ParsedMealItem[] = [];
  const unmatchedTokens: string[] = [];

  for (const segment of segments) {
    let working = segment;
    let quantity = 1;
    let unit = '';

    // Leading quantity + optional attached/spaced unit (e.g. "150g", "1,5 porsi", "1/2 buah")
    const leadMatch = working.match(/^(\d+(?:[.,]\d+)?|\d+\/\d+)\s*([a-zA-Z]+)?\s*(.*)$/);
    if (leadMatch) {
      const possibleUnit = (leadMatch[2] ?? '').toLowerCase();
      if (possibleUnit && KNOWN_UNITS.has(possibleUnit)) {
        quantity = parseQuantity(leadMatch[1]);
        unit = possibleUnit;
        working = leadMatch[3].trim();
      } else {
        quantity = parseQuantity(leadMatch[1]);
        working = `${leadMatch[2] ?? ''} ${leadMatch[3] ?? ''}`.trim();
      }
    }

    // Detect cooking modifier ("goreng" adds frying oil fat unless food is already inherently fried like indomie/geprek)
    let cookingModifier: 'goreng' | 'bakar_rebus' | null = null;
    if (/\bgoreng\b/i.test(working)) {
      cookingModifier = 'goreng';
    } else if (/\b(bakar|rebus|kukus|panggang|grilled|boiled|steamed)\b/i.test(working)) {
      cookingModifier = 'bakar_rebus';
    }

    const cleanedQuery = working
      .replace(/\b(goreng|bakar|rebus|kukus|panggang|grilled|boiled|steamed)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    const match =
      findBestFoodMatch(working, catalog) ??
      (cleanedQuery ? findBestFoodMatch(cleanedQuery, catalog) : null);

    if (!match) {
      unmatchedTokens.push(segment);
      continue;
    }

    const food = match.food;
    const isDirectWeight = unit === 'g' || unit === 'gr' || unit === 'gram' || unit === 'grams' || unit === 'ml';
    const effectiveUnit = isDirectWeight ? unit : unit || food.defaultUnit;
    const grams = isDirectWeight ? quantity : quantity * food.defaultServingGrams;
    const factor = grams / 100;

    let calories = food.per100g.calories * factor;
    let proteinG = food.per100g.proteinG * factor;
    let carbsG = food.per100g.carbsG * factor;
    let fatG = food.per100g.fatG * factor;

    // Apply frying oil adjustment (+6g fat / +54 kcal per 100g) for "goreng" on non-fried base foods
    const alreadyFried = food.id === 'indomie_goreng' || food.id === 'ayam_geprek_dada';
    if (cookingModifier === 'goreng' && !alreadyFried) {
      const addedOilFat = 6 * factor;
      fatG += addedOilFat;
      calories += addedOilFat * 9;
    }

    const assumptionParts = [
      food.state,
      isDirectWeight ? `${Math.round(grams)}g` : `${food.defaultServingGrams}g/${food.defaultUnit}`,
    ];
    if (cookingModifier === 'goreng' && !alreadyFried) assumptionParts.push('+frying oil est.');
    if (match.fuzzyMatched) assumptionParts.push('fuzzy match');

    items.push({
      rawSegment: segment,
      matchedFood: food,
      quantity,
      unit: effectiveUnit,
      grams: round1(grams),
      fuzzyMatched: match.fuzzyMatched,
      cookingModifier,
      assumptionLabel: `Matched: ${food.name} (${assumptionParts.join(' · ')})`,
      macros: {
        calories: Math.round(calories),
        proteinG: round1(proteinG),
        carbsG: round1(carbsG),
        fatG: round1(fatG),
      },
    });
  }

  return {
    mode: 'dictionary',
    items,
    unmatchedTokens,
    totals: sumMacros(items.map((i) => i.macros)),
  };
}

export interface TargetCalcInput {
  weightKg: number | null;
  heightCm: number | null;
  bodyFatPct: number | null;
  zeppBmrKcal: number | null;
  activityMultiplier: number;
  goal: NutritionGoal;
  physioAge: number | null;
  physioSex: 'male' | 'female' | null;
  manualTargets: MacroTotals | null;
}

export interface TargetCalcResult {
  source: 'manual' | 'zepp_bmr' | 'mifflin_st_jeor' | 'missing_inputs';
  targets: MacroTotals;
  formulaNote: string;
}

export function calculateMacroTargets(input: TargetCalcInput): TargetCalcResult {
  if (input.manualTargets) {
    return {
      source: 'manual',
      targets: input.manualTargets,
      formulaNote: 'Using your manual daily macro targets.',
    };
  }

  let bmr: number | null = null;
  let source: 'zepp_bmr' | 'mifflin_st_jeor' | 'missing_inputs' = 'missing_inputs';

  if (input.zeppBmrKcal && input.zeppBmrKcal > 800) {
    bmr = input.zeppBmrKcal;
    source = 'zepp_bmr';
  } else if (
    input.weightKg &&
    input.heightCm &&
    input.physioAge &&
    input.physioSex
  ) {
    // Mifflin-St Jeor (explicit age + biological sex only; never guessed from cosmetic avatar)
    const base = 10 * input.weightKg + 6.25 * input.heightCm - 5 * input.physioAge;
    bmr = input.physioSex === 'male' ? base + 5 : base - 161;
    source = 'mifflin_st_jeor';
  }

  if (!bmr || !input.weightKg) {
    return {
      source: 'missing_inputs',
      targets: { calories: 2200, proteinG: 140, carbsG: 240, fatG: 65 },
      formulaNote:
        'Add a Zepp BMR check-in, enter physiological Age + Sex for Mifflin-St Jeor, or set manual targets.',
    };
  }

  const goalFactor = input.goal === 'cut' ? 0.85 : input.goal === 'bulk' ? 1.1 : 1.0;
  const calories = Math.round(bmr * input.activityMultiplier * goalFactor);

  // Protein: 2.0 g/kg FFM when BF% is known, else 1.6 g/kg body weight
  const ffmKg =
    input.bodyFatPct !== null && input.bodyFatPct > 0 && input.bodyFatPct < 70
      ? input.weightKg * (1 - input.bodyFatPct / 100)
      : null;
  const proteinG = Math.round(ffmKg ? ffmKg * 2.0 : input.weightKg * 1.6);

  // Fat: 25% of target calories (÷ 9), floor 0.6 g/kg body weight
  const fatFromPct = (calories * 0.25) / 9;
  const fatFloor = input.weightKg * 0.6;
  const fatG = Math.round(Math.max(fatFromPct, fatFloor));

  // Carbs: remaining calories ÷ 4 (floor 50g)
  const remainingKcal = Math.max(200, calories - proteinG * 4 - fatG * 9);
  const carbsG = Math.round(remainingKcal / 4);

  const formulaNote =
    source === 'zepp_bmr'
      ? `Zepp BMR (${Math.round(bmr)} kcal) × ${input.activityMultiplier} (${input.goal}) · Protein ${ffmKg ? '2.0 g/kg FFM' : '1.6 g/kg BW'}.`
      : `Mifflin-St Jeor (${Math.round(bmr)} kcal) × ${input.activityMultiplier} (${input.goal}) · Protein ${ffmKg ? '2.0 g/kg FFM' : '1.6 g/kg BW'}.`;

  return {
    source,
    targets: { calories, proteinG, carbsG, fatG },
    formulaNote,
  };
}
