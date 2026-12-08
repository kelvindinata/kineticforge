import type { BodyMetricEntry } from '../types/domain';

export function parseLocaleNumber(
  raw: string | undefined | null,
  kind: 'decimal' | 'integer_thousands' = 'decimal',
): number | null {
  if (!raw) return null;
  // Strip units like kg, %, kcal, spaces
  const cleaned = raw.replace(/[^\d.,+-]/g, '').trim();
  if (!cleaned) return null;

  if (kind === 'integer_thousands') {
    // e.g. "1.903" or "1,903" -> 1903
    if (/^\d{1,3}[.,]\d{3}$/.test(cleaned)) {
      const n = Number(cleaned.replace(/[.,]/g, ''));
      return Number.isFinite(n) ? n : null;
    }
    const n = Number(cleaned.replace(',', '.'));
    return Number.isFinite(n) ? Math.round(n) : null;
  }

  // Decimal number: handle Indonesian "98,40" or "1.234,50" or standard "98.40"
  let normalized = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    // Whichever separator appears last is the decimal separator
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(',', '.');
  }
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

export function computeVerifiedFFMI(
  weightKg: number,
  bodyFatPct: number | null,
  heightCm: number | null,
): { ffmKg: number; ffmi: number; normalizedFfmi: number } | null {
  if (
    !Number.isFinite(weightKg) ||
    weightKg <= 0 ||
    bodyFatPct === null ||
    !Number.isFinite(bodyFatPct) ||
    bodyFatPct <= 0 ||
    bodyFatPct >= 75 ||
    heightCm === null ||
    !Number.isFinite(heightCm) ||
    heightCm < 100
  ) {
    return null;
  }
  const heightM = heightCm / 100;
  const ffmKg = Math.round(weightKg * (1 - bodyFatPct / 100) * 100) / 100;
  const ffmi = Math.round((ffmKg / (heightM * heightM)) * 100) / 100;
  const normalizedFfmi = Math.round((ffmi + 6.1 * (1.8 - heightM)) * 100) / 100;
  return { ffmKg, ffmi, normalizedFfmi };
}

export function buildRecordKey(
  source: 'zepp_csv' | 'manual',
  timestampIso: string,
  weightKg: number,
): string {
  return `${source}|${timestampIso}|${weightKg.toFixed(2)}`;
}

function splitCsvLine(line: string, delimiter: ',' | ';'): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function normalizeTimestamp(raw: string): { iso: string; dateKey: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Unix timestamp seconds or ms
  if (/^\d{10,13}$/.test(trimmed)) {
    const num = Number(trimmed);
    const ms = trimmed.length === 10 ? num * 1000 : num;
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return null;
    return { iso: d.toISOString(), dateKey: d.toISOString().slice(0, 10) };
  }

  // Normalize "2026-12-03 07:17:00+0700" -> "2026-12-03T07:17:00+07:00"
  let isoCandidate = trimmed.replace(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}(?::\d{2})?)/, '$1T$2');
  isoCandidate = isoCandidate.replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const d = new Date(isoCandidate);
  if (Number.isNaN(d.getTime())) return null;

  const dateMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  const dateKey = dateMatch ? dateMatch[1] : d.toISOString().slice(0, 10);
  return { iso: d.toISOString(), dateKey };
}

export interface ZeppParseResult {
  records: BodyMetricEntry[];
  detectedHeightCm: number | null;
  detectedHeaders: string[];
  warnings: string[];
  skippedRows: number;
}

export function parseZeppCsv(
  csvText: string,
  options?: { muscleUnit?: 'kg' | 'pct' },
): ZeppParseResult {
  const muscleUnit = options?.muscleUnit ?? 'kg';
  const cleaned = csvText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    return { records: [], detectedHeightCm: null, detectedHeaders: [], warnings: ['CSV file is empty.'], skippedRows: 0 };
  }

  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return { records: [], detectedHeightCm: null, detectedHeaders: [], warnings: ['CSV has no data rows.'], skippedRows: 0 };
  }

  const headerLine = lines[0];
  const delimiter: ',' | ';' =
    (headerLine.match(/;/g)?.length ?? 0) > (headerLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rawHeaders = splitCsvLine(headerLine, delimiter);
  const headers = rawHeaders.map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));

  const findCol = (patterns: RegExp[]) => headers.findIndex((h) => patterns.some((p) => p.test(h)));

  const idxTime = findCol([/^time$/, /^date/, /timestamp/]);
  const idxWeight = findCol([/^weight/, /berat/]);
  const idxHeight = findCol([/^height/, /tinggi/]);
  const idxBmi = findCol([/^bmi$/]);
  const idxFat = findCol([/fatrate/, /bodyfat/, /^fat$/]);
  const idxMuscle = findCol([/muscle/, /otot/]);
  const idxBone = findCol([/bone/, /tulang/]);
  const idxBmr = findCol([/metabolism/, /^bmr$/]);
  const idxWater = findCol([/water/, /^air$/]);
  const idxProtein = findCol([/protein/]);
  const idxVisceral = findCol([/visceral/]);
  const idxScore = findCol([/score/]);

  const warnings: string[] = [];
  if (idxTime < 0 || idxWeight < 0) {
    warnings.push('Could not find required Time and Weight columns in CSV headers.');
    return { records: [], detectedHeightCm: null, detectedHeaders: rawHeaders, warnings, skippedRows: lines.length - 1 };
  }

  const records: BodyMetricEntry[] = [];
  let skippedRows = 0;
  let detectedHeightCm: number | null = null;

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i], delimiter);
    const ts = normalizeTimestamp(cols[idxTime] ?? '');
    const weightKg = parseLocaleNumber(cols[idxWeight], 'decimal');

    if (!ts || weightKg === null || weightKg <= 0) {
      skippedRows += 1;
      continue;
    }

    if (idxHeight >= 0) {
      const h = parseLocaleNumber(cols[idxHeight], 'decimal');
      if (h && h >= 100 && h <= 250) detectedHeightCm = h;
    }

    let bodyFatPct = idxFat >= 0 ? parseLocaleNumber(cols[idxFat], 'decimal') : null;
    if (bodyFatPct !== null && bodyFatPct > 0 && bodyFatPct < 1) {
      // Zepp sometimes exports fatRate as a 0..1 fraction (e.g. 0.323 -> 32.3%)
      bodyFatPct = Math.round(bodyFatPct * 1000) / 10;
    }

    const rawMuscle = idxMuscle >= 0 ? parseLocaleNumber(cols[idxMuscle], 'decimal') : null;
    const muscleKg =
      rawMuscle === null
        ? null
        : muscleUnit === 'pct'
          ? Math.round(weightKg * (rawMuscle / 100) * 100) / 100
          : rawMuscle;

    const fatMassKg =
      bodyFatPct !== null ? Math.round(weightKg * (bodyFatPct / 100) * 100) / 100 : null;
    const ffmKg =
      bodyFatPct !== null ? Math.round(weightKg * (1 - bodyFatPct / 100) * 100) / 100 : null;

    const recordKey = buildRecordKey('zepp_csv', ts.iso, weightKg);
    records.push({
      id: `zepp_${i}_${ts.dateKey}_${Math.round(weightKg * 100)}`,
      recordKey,
      source: 'zepp_csv',
      timestampIso: ts.iso,
      dateKey: ts.dateKey,
      weightKg,
      bodyFatPct,
      fatMassKg,
      ffmKg,
      muscleKg,
      boneMassKg: idxBone >= 0 ? parseLocaleNumber(cols[idxBone], 'decimal') : null,
      bmi: idxBmi >= 0 ? parseLocaleNumber(cols[idxBmi], 'decimal') : null,
      bmrKcal: idxBmr >= 0 ? parseLocaleNumber(cols[idxBmr], 'integer_thousands') : null,
      waterPct: idxWater >= 0 ? parseLocaleNumber(cols[idxWater], 'decimal') : null,
      proteinPct: idxProtein >= 0 ? parseLocaleNumber(cols[idxProtein], 'decimal') : null,
      visceralFat: idxVisceral >= 0 ? parseLocaleNumber(cols[idxVisceral], 'decimal') : null,
      bodyScore: idxScore >= 0 ? parseLocaleNumber(cols[idxScore], 'decimal') : null,
      bodyType: null,
    });
  }

  return {
    records,
    detectedHeightCm,
    detectedHeaders: rawHeaders,
    warnings,
    skippedRows,
  };
}

export function mergeBodyMetrics(
  existing: BodyMetricEntry[],
  incoming: BodyMetricEntry[],
): { entries: BodyMetricEntry[]; addedCount: number; duplicateCount: number } {
  const seenKeys = new Set(existing.map((e) => e.recordKey));
  const merged = [...existing];
  let addedCount = 0;
  let duplicateCount = 0;

  for (const item of incoming) {
    if (seenKeys.has(item.recordKey)) {
      duplicateCount += 1;
      continue;
    }
    seenKeys.add(item.recordKey);
    merged.push(item);
    addedCount += 1;
  }

  merged.sort((a, b) => a.timestampIso.localeCompare(b.timestampIso));
  return { entries: merged, addedCount, duplicateCount };
}

/**
 * Pure view projection for charts and daily deltas:
 * Preserves all raw timestamped records in storage, deriving strictly the latest reading per YYYY-MM-DD.
 */
export function projectDailyLatestMetrics(entries: BodyMetricEntry[]): BodyMetricEntry[] {
  const byDate = new Map<string, BodyMetricEntry>();
  for (const entry of entries) {
    const prev = byDate.get(entry.dateKey);
    if (!prev || entry.timestampIso >= prev.timestampIso) {
      byDate.set(entry.dateKey, entry);
    }
  }
  return Array.from(byDate.values()).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}
