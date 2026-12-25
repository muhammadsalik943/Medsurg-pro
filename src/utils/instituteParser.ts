import type {
  InstituteInput,
  InstituteRowIssue,
  InstituteSector,
  InstituteType,
} from '../types/medical.ts';

export const INSTITUTE_TYPES: readonly InstituteType[] = [
  'Medical College',
  'Teaching Hospital',
  'Postgraduate Institute',
  'Medical University',
  'Research Center',
  'Dental & Allied Institute',
] as const;

export const INSTITUTE_SECTORS: readonly InstituteSector[] = [
  'Public',
  'Private',
  'Military / Federal',
  'Trust / Semi-Government',
] as const;

export interface InstituteParseDefaults {
  defaultCity?: string;
  defaultCountry?: string;
  defaultType?: string;
  defaultSector?: string;
}

export interface ParsedInstitutePayload {
  items: Array<Record<string, unknown>>;
  detectedFormat: 'json' | 'csv' | 'tsv' | 'delimited' | 'lines' | 'empty';
  parseError?: string;
}

export interface ValidatedInstituteData {
  name: string;
  shortCode: string;
  type: InstituteType;
  sector: InstituteSector;
  city: string;
  provinceOrState: string;
  country: string;
  affiliation: string;
  recognizedBy: string;
  establishedYear?: number;
  annualIntake?: number;
  website?: string;
  email?: string;
  phone?: string;
  notes?: string;
  fingerprint: string;
}

export function normalizeTextKey(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildInstituteFingerprint(name: string, city: string, country: string): string {
  return `${normalizeTextKey(name)}::${normalizeTextKey(city)}::${normalizeTextKey(country)}`;
}

export function normalizeInstituteType(raw: unknown): InstituteType | null {
  const s = String(raw ?? '').trim();
  if (!s) return 'Medical College';
  const k = normalizeTextKey(s);

  if (k === 'medical college' || k === 'college' || k === 'medical school' || k === 'mbbs' || k === 'mbbs college') {
    return 'Medical College';
  }
  if (
    k === 'teaching hospital' ||
    k === 'hospital' ||
    k === 'tertiary hospital' ||
    k === 'clinical hospital' ||
    k === 'affiliated hospital'
  ) {
    return 'Teaching Hospital';
  }
  if (
    k === 'postgraduate institute' ||
    k === 'postgraduate' ||
    k === 'pg institute' ||
    k === 'pg' ||
    k === 'fcps' ||
    k === 'postgrad'
  ) {
    return 'Postgraduate Institute';
  }
  if (k === 'medical university' || k === 'university' || k === 'health university' || k === 'health sciences university') {
    return 'Medical University';
  }
  if (k === 'research center' || k === 'research centre' || k === 'research institute' || k === 'research') {
    return 'Research Center';
  }
  if (
    k === 'dental allied institute' ||
    k === 'dental and allied institute' ||
    k === 'dental college' ||
    k === 'allied institute' ||
    k === 'allied health'
  ) {
    return 'Dental & Allied Institute';
  }

  return null;
}

export function normalizeInstituteSector(raw: unknown): InstituteSector | null {
  const s = String(raw ?? '').trim();
  if (!s) return 'Public';
  const k = normalizeTextKey(s);

  if (k === 'public' || k === 'govt' || k === 'government' || k === 'state') {
    return 'Public';
  }
  if (k === 'private' || k === 'self finance') {
    return 'Private';
  }
  if (
    k === 'military federal' ||
    k === 'military' ||
    k === 'federal' ||
    k === 'army' ||
    k === 'armed forces'
  ) {
    return 'Military / Federal';
  }
  if (
    k === 'trust semi government' ||
    k === 'trust' ||
    k === 'semi government' ||
    k === 'semi govt' ||
    k === 'charitable' ||
    k === 'ngo'
  ) {
    return 'Trust / Semi-Government';
  }

  return null;
}

export function validateInstituteInput(
  raw: Record<string, unknown> | InstituteInput,
  rowIndex = 1
): { ok: true; data: ValidatedInstituteData } | { ok: false; issue: InstituteRowIssue } {
  const rec = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const errors: string[] = [];

  const name = String(rec.name ?? '').trim();
  const city = String(rec.city ?? '').trim();
  const country = String(rec.country ?? '').trim();
  const shortCode = String(rec.shortCode ?? '')
    .trim()
    .toUpperCase();
  const provinceOrState = String(rec.provinceOrState ?? '').trim();
  const affiliation = String(rec.affiliation ?? '').trim();
  const recognizedBy = String(rec.recognizedBy ?? '').trim();
  const email = String(rec.email ?? '').trim();
  const phone = String(rec.phone ?? '').trim();
  const notes = String(rec.notes ?? '').trim();
  let website = String(rec.website ?? '').trim();

  if (!name) {
    errors.push('Institute name is required.');
  } else if (name.length < 3 || name.length > 180) {
    errors.push('Institute name must be between 3 and 180 characters.');
  } else if (!/[A-Za-z]/.test(name)) {
    errors.push('Institute name must contain alphabetic characters.');
  }

  if (!city) {
    errors.push('City is required.');
  } else if (city.length < 2 || city.length > 100) {
    errors.push('City must be between 2 and 100 characters.');
  } else if (!/[A-Za-z]/.test(city)) {
    errors.push('City must contain alphabetic characters.');
  }

  if (!country) {
    errors.push('Country is required.');
  } else if (country.length < 2 || country.length > 100) {
    errors.push('Country must be between 2 and 100 characters.');
  } else if (!/[A-Za-z]/.test(country)) {
    errors.push('Country must contain alphabetic characters.');
  }

  const normalizedType = normalizeInstituteType(rec.type);
  if (!normalizedType) {
    errors.push(
      `Invalid type "${String(rec.type)}". Allowed: ${INSTITUTE_TYPES.join(', ')}.`
    );
  }

  const normalizedSector = normalizeInstituteSector(rec.sector);
  if (!normalizedSector) {
    errors.push(
      `Invalid sector "${String(rec.sector)}". Allowed: ${INSTITUTE_SECTORS.join(', ')}.`
    );
  }

  if (shortCode.length > 24) {
    errors.push('Short code cannot exceed 24 characters.');
  }

  let establishedYear: number | undefined;
  if (rec.establishedYear !== undefined && rec.establishedYear !== null && String(rec.establishedYear).trim() !== '') {
    const parsedYear = Number(String(rec.establishedYear).trim());
    const maxYear = new Date().getFullYear() + 1;
    if (!Number.isInteger(parsedYear) || parsedYear < 1700 || parsedYear > maxYear) {
      errors.push(`Established year must be an integer between 1700 and ${maxYear}.`);
    } else {
      establishedYear = parsedYear;
    }
  }

  let annualIntake: number | undefined;
  if (rec.annualIntake !== undefined && rec.annualIntake !== null && String(rec.annualIntake).trim() !== '') {
    const parsedIntake = Number(String(rec.annualIntake).trim());
    if (!Number.isInteger(parsedIntake) || parsedIntake < 1 || parsedIntake > 10000) {
      errors.push('Annual intake must be an integer between 1 and 10000.');
    } else {
      annualIntake = parsedIntake;
    }
  }

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.push('Email address is invalid.');
  }

  if (website) {
    if (!/^https?:\/\//i.test(website)) {
      if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(website)) {
        website = `https://${website}`;
      } else {
        errors.push('Website URL is invalid.');
      }
    }
  }

  if (errors.length > 0 || !normalizedType || !normalizedSector) {
    return {
      ok: false,
      issue: {
        rowIndex,
        name: name || `(Row ${rowIndex})`,
        errors,
        raw: rec,
      },
    };
  }

  return {
    ok: true,
    data: {
      name,
      shortCode,
      type: normalizedType,
      sector: normalizedSector,
      city,
      provinceOrState,
      country,
      affiliation,
      recognizedBy,
      ...(establishedYear !== undefined ? { establishedYear } : {}),
      ...(annualIntake !== undefined ? { annualIntake } : {}),
      ...(website ? { website } : {}),
      ...(email ? { email } : {}),
      ...(phone ? { phone } : {}),
      ...(notes ? { notes } : {}),
      fingerprint: buildInstituteFingerprint(name, city, country),
    },
  };
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

const HEADER_FIELD_MAP: Record<string, keyof InstituteInput> = {
  name: 'name',
  'institute name': 'name',
  'institution name': 'name',
  institute: 'name',
  institution: 'name',
  college: 'name',
  'college name': 'name',
  hospital: 'name',
  university: 'name',
  shortcode: 'shortCode',
  'short code': 'shortCode',
  code: 'shortCode',
  abbreviation: 'shortCode',
  abbr: 'shortCode',
  type: 'type',
  'institute type': 'type',
  category: 'type',
  sector: 'sector',
  ownership: 'sector',
  city: 'city',
  location: 'city',
  town: 'city',
  province: 'provinceOrState',
  state: 'provinceOrState',
  'province or state': 'provinceOrState',
  region: 'provinceOrState',
  country: 'country',
  nation: 'country',
  affiliation: 'affiliation',
  'affiliated university': 'affiliation',
  'affiliated with': 'affiliation',
  recognizedby: 'recognizedBy',
  'recognized by': 'recognizedBy',
  accreditation: 'recognizedBy',
  regulator: 'recognizedBy',
  established: 'establishedYear',
  'established year': 'establishedYear',
  founded: 'establishedYear',
  year: 'establishedYear',
  intake: 'annualIntake',
  'annual intake': 'annualIntake',
  seats: 'annualIntake',
  capacity: 'annualIntake',
  website: 'website',
  url: 'website',
  email: 'email',
  phone: 'phone',
  contact: 'phone',
  notes: 'notes',
  remarks: 'notes',
};

function applyDefaultsToRow(
  row: Record<string, unknown>,
  defaults?: InstituteParseDefaults
): Record<string, unknown> {
  if (!defaults) return row;
  const out = { ...row };
  if (defaults.defaultCity && !String(out.city ?? '').trim()) {
    out.city = defaults.defaultCity.trim();
  }
  if (defaults.defaultCountry && !String(out.country ?? '').trim()) {
    out.country = defaults.defaultCountry.trim();
  }
  if (defaults.defaultType && !String(out.type ?? '').trim()) {
    out.type = defaults.defaultType.trim();
  }
  if (defaults.defaultSector && !String(out.sector ?? '').trim()) {
    out.sector = defaults.defaultSector.trim();
  }
  return out;
}

export function parseInstitutePayload(
  rawText: string,
  defaults?: InstituteParseDefaults
): ParsedInstitutePayload {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { items: [], detectedFormat: 'empty' };
  }

  // 1. JSON array or object
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      let list: unknown[] = [];
      if (Array.isArray(parsed)) {
        list = parsed;
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        if (Array.isArray(obj.items)) list = obj.items;
        else if (Array.isArray(obj.institutes)) list = obj.institutes;
        else if (Array.isArray(obj.records)) list = obj.records;
        else list = [obj];
      }
      const items = list.map((entry) =>
        applyDefaultsToRow(
          entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : { name: String(entry ?? '') },
          defaults
        )
      );
      return { items, detectedFormat: 'json' };
    } catch (err) {
      return {
        items: [],
        detectedFormat: 'json',
        parseError: `Invalid JSON format: ${err instanceof Error ? err.message : 'Unable to parse JSON'}`,
      };
    }
  }

  // 2. Delimited CSV / TSV / Semicolon / Pipe or Plain lines
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    return { items: [], detectedFormat: 'empty' };
  }

  const first = lines[0];
  let delimiter: string | null = null;
  let detectedFormat: ParsedInstitutePayload['detectedFormat'] = 'lines';

  if (first.includes('\t')) {
    delimiter = '\t';
    detectedFormat = 'tsv';
  } else if (first.includes('|')) {
    delimiter = '|';
    detectedFormat = 'delimited';
  } else if (first.includes(';')) {
    delimiter = ';';
    detectedFormat = 'delimited';
  } else if (first.includes(',')) {
    delimiter = ',';
    detectedFormat = 'csv';
  }

  if (!delimiter) {
    const items = lines.map((line) => {
      const cleanName = line.replace(/^\d+[.)]\s*/, '').replace(/^[-*]\s+/, '').trim();
      return applyDefaultsToRow({ name: cleanName }, defaults);
    });
    return { items, detectedFormat: 'lines' };
  }

  const firstCells = splitDelimitedLine(first, delimiter);
  const mappedHeaders = firstCells.map((h) => HEADER_FIELD_MAP[normalizeTextKey(h)] || null);
  const recognizedHeaderCount = mappedHeaders.filter(Boolean).length;
  const hasHeaderRow = recognizedHeaderCount >= 2 || (recognizedHeaderCount === 1 && firstCells.length === 1);

  const dataLines = hasHeaderRow ? lines.slice(1) : lines;
  const positionalOrder: Array<keyof InstituteInput> = [
    'name',
    'city',
    'country',
    'type',
    'sector',
    'affiliation',
    'shortCode',
    'provinceOrState',
    'recognizedBy',
    'establishedYear',
    'annualIntake',
    'website',
  ];

  const items = dataLines.map((line) => {
    const cells = splitDelimitedLine(line, delimiter as string);
    const obj: Record<string, unknown> = {};

    if (hasHeaderRow) {
      mappedHeaders.forEach((fieldKey, idx) => {
        if (fieldKey) {
          obj[fieldKey] = cells[idx] ?? '';
        }
      });
    } else {
      cells.forEach((val, idx) => {
        const key = positionalOrder[idx];
        if (key) {
          obj[key] = val;
        }
      });
    }

    return applyDefaultsToRow(obj, defaults);
  });

  return { items, detectedFormat };
}

export function chunkInstitutes<T>(items: T[], chunkSize = 100): Array<{ offset: number; items: T[] }> {
  const safeSize = Math.max(1, Math.floor(chunkSize));
  const chunks: Array<{ offset: number; items: T[] }> = [];
  for (let i = 0; i < items.length; i += safeSize) {
    chunks.push({
      offset: i,
      items: items.slice(i, i + safeSize),
    });
  }
  return chunks;
}
