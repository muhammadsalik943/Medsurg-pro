import fs from 'fs';
import path from 'path';
import type {
  InstituteDuplicateIssue,
  InstituteQueryResponse,
  InstituteRecord,
  InstituteRowIssue,
  InstituteStatsResponse,
  InstituteUploadBatchResult,
} from '../src/types/medical.ts';
import {
  buildInstituteFingerprint,
  normalizeTextKey,
  validateInstituteInput,
} from '../src/utils/instituteParser.ts';

export interface InstituteDatabase {
  institutes: InstituteRecord[];
  lastUpdatedAt: string | null;
}

export interface InstituteQueryParams {
  q?: string;
  type?: string;
  sector?: string;
  country?: string;
  city?: string;
  sortBy?: 'createdAt' | 'name' | 'city' | 'country' | 'establishedYear';
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export class InstituteStore {
  private filePath: string | null;
  private db: InstituteDatabase;
  private idIndex: Map<string, InstituteRecord>;
  private fingerprintIndex: Map<string, string>;
  private idCounter = 0;

  constructor(filePath: string | null = path.resolve(process.cwd(), 'data', 'medsurge_institutes.json')) {
    this.filePath = filePath;
    this.idIndex = new Map();
    this.fingerprintIndex = new Map();
    this.db = this.load();
    this.rebuildIndexes();
  }

  private load(): InstituteDatabase {
    const empty: InstituteDatabase = {
      institutes: [],
      lastUpdatedAt: null,
    };

    if (!this.filePath || !fs.existsSync(this.filePath)) {
      this.db = empty;
      if (this.filePath) {
        this.save();
      }
      return empty;
    }

    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<InstituteDatabase>;
      const institutes = Array.isArray(parsed.institutes) ? parsed.institutes : [];
      return {
        institutes,
        lastUpdatedAt: typeof parsed.lastUpdatedAt === 'string' ? parsed.lastUpdatedAt : null,
      };
    } catch {
      this.db = empty;
      if (this.filePath) {
        this.save();
      }
      return empty;
    }
  }

  private rebuildIndexes(): void {
    this.idIndex.clear();
    this.fingerprintIndex.clear();
    for (const inst of this.db.institutes) {
      const fp = inst.fingerprint || buildInstituteFingerprint(inst.name, inst.city, inst.country);
      inst.fingerprint = fp;
      this.idIndex.set(inst.id, inst);
      if (!this.fingerprintIndex.has(fp)) {
        this.fingerprintIndex.set(fp, inst.id);
      }
    }
  }

  public save(): void {
    if (!this.filePath) return;
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.db, null, 2), 'utf8');
    fs.renameSync(tmp, this.filePath);
  }

  private nextId(): string {
    this.idCounter = (this.idCounter + 1) % 1000000;
    const ts = Date.now().toString(36).toUpperCase();
    const seq = String(this.idCounter).padStart(4, '0');
    const rand = Math.random().toString(36).slice(2, 5).toUpperCase();
    return `INST-${ts}-${seq}-${rand}`;
  }

  public getAll(): InstituteRecord[] {
    return this.db.institutes.slice();
  }

  public getById(id: string): InstituteRecord | null {
    return this.idIndex.get(id) ?? null;
  }

  public getStats(): InstituteStatsResponse {
    const byType: Record<string, number> = {};
    const bySector: Record<string, number> = {};
    const byCountry: Record<string, number> = {};

    for (const inst of this.db.institutes) {
      byType[inst.type] = (byType[inst.type] || 0) + 1;
      bySector[inst.sector] = (bySector[inst.sector] || 0) + 1;
      byCountry[inst.country] = (byCountry[inst.country] || 0) + 1;
    }

    return {
      total: this.db.institutes.length,
      byType,
      bySector,
      byCountry,
      lastUpdatedAt: this.db.lastUpdatedAt,
    };
  }

  public uploadBatch(
    rawItems: Array<Record<string, unknown>>,
    rowOffset = 0
  ): InstituteUploadBatchResult {
    const insertedItems: InstituteRecord[] = [];
    const failedRows: InstituteRowIssue[] = [];
    const duplicateRows: InstituteDuplicateIssue[] = [];
    let validCount = 0;

    const nowIso = new Date().toISOString();

    for (let i = 0; i < rawItems.length; i++) {
      const rowIndex = rowOffset + i + 1;
      const raw = rawItems[i];
      const validation = validateInstituteInput(raw, rowIndex);

      if (!validation.ok) {
        failedRows.push(validation.issue);
        continue;
      }

      validCount++;
      const data = validation.data;
      const existingId = this.fingerprintIndex.get(data.fingerprint);

      if (existingId) {
        duplicateRows.push({
          rowIndex,
          name: data.name,
          city: data.city,
          country: data.country,
          existingId,
          reason: `Duplicate institute already saved in database (${existingId}).`,
        });
        continue;
      }

      const record: InstituteRecord = {
        id: this.nextId(),
        ...data,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      this.db.institutes.push(record);
      this.idIndex.set(record.id, record);
      this.fingerprintIndex.set(record.fingerprint, record.id);
      insertedItems.push(record);
    }

    if (insertedItems.length > 0) {
      const prevUpdatedAt = this.db.lastUpdatedAt;
      this.db.lastUpdatedAt = nowIso;
      try {
        this.save();
      } catch (err) {
        // Roll back in-memory mutations if persistence write fails
        for (const rec of insertedItems) {
          this.idIndex.delete(rec.id);
          this.fingerprintIndex.delete(rec.fingerprint);
        }
        this.db.institutes.splice(this.db.institutes.length - insertedItems.length, insertedItems.length);
        this.db.lastUpdatedAt = prevUpdatedAt;
        throw err;
      }
    }

    return {
      requested: rawItems.length,
      valid: validCount,
      insertedCount: insertedItems.length,
      failedCount: failedRows.length,
      duplicateCount: duplicateRows.length,
      totalInDb: this.db.institutes.length,
      insertedItems,
      failedRows,
      duplicateRows,
    };
  }

  public addSingle(rawItem: Record<string, unknown>): {
    ok: true;
    institute: InstituteRecord;
    totalInDb: number;
  } | {
    ok: false;
    status: 400 | 409;
    errors?: string[];
    duplicate?: InstituteDuplicateIssue;
  } {
    const validation = validateInstituteInput(rawItem, 1);
    if (!validation.ok) {
      return {
        ok: false,
        status: 400,
        errors: validation.issue.errors,
      };
    }

    const data = validation.data;
    const existingId = this.fingerprintIndex.get(data.fingerprint);
    if (existingId) {
      return {
        ok: false,
        status: 409,
        duplicate: {
          rowIndex: 1,
          name: data.name,
          city: data.city,
          country: data.country,
          existingId,
          reason: `Institute "${data.name}" in ${data.city}, ${data.country} already exists (${existingId}).`,
        },
      };
    }

    const res = this.uploadBatch([rawItem], 0);
    return {
      ok: true,
      institute: res.insertedItems[0],
      totalInDb: res.totalInDb,
    };
  }

  public updateInstitute(
    id: string,
    patch: Record<string, unknown>
  ): { ok: true; institute: InstituteRecord } | { ok: false; status: 400 | 404 | 409; error: string } {
    const existing = this.idIndex.get(id);
    if (!existing) {
      return { ok: false, status: 404, error: 'Institute not found.' };
    }

    const merged: Record<string, unknown> = {
      ...existing,
      ...patch,
    };
    const validation = validateInstituteInput(merged, 1);
    if (!validation.ok) {
      return { ok: false, status: 400, error: validation.issue.errors.join(' ') };
    }

    const data = validation.data;
    const conflictingId = this.fingerprintIndex.get(data.fingerprint);
    if (conflictingId && conflictingId !== id) {
      return {
        ok: false,
        status: 409,
        error: `Another institute (${conflictingId}) already uses this name, city, and country.`,
      };
    }

    const prevFingerprint = existing.fingerprint;
    const updated: InstituteRecord = {
      ...existing,
      ...data,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    };

    const idx = this.db.institutes.findIndex((r) => r.id === id);
    if (idx !== -1) {
      this.db.institutes[idx] = updated;
    }
    this.idIndex.set(id, updated);
    if (prevFingerprint !== updated.fingerprint) {
      this.fingerprintIndex.delete(prevFingerprint);
      this.fingerprintIndex.set(updated.fingerprint, id);
    }
    this.db.lastUpdatedAt = updated.updatedAt;
    this.save();

    return { ok: true, institute: updated };
  }

  public deleteInstitute(id: string): boolean {
    const existing = this.idIndex.get(id);
    if (!existing) return false;

    const idx = this.db.institutes.findIndex((r) => r.id === id);
    if (idx !== -1) {
      this.db.institutes.splice(idx, 1);
    }
    this.idIndex.delete(id);
    this.fingerprintIndex.delete(existing.fingerprint);
    this.db.lastUpdatedAt = new Date().toISOString();
    this.save();
    return true;
  }

  public queryInstitutes(params: InstituteQueryParams = {}): InstituteQueryResponse {
    const q = normalizeTextKey(params.q || '');
    const typeFilter = params.type && params.type !== 'All' ? params.type.trim() : '';
    const sectorFilter = params.sector && params.sector !== 'All' ? params.sector.trim() : '';
    const countryFilter = params.country && params.country !== 'All' ? params.country.trim().toLowerCase() : '';
    const cityFilter = params.city && params.city !== 'All' ? params.city.trim().toLowerCase() : '';

    // Compute facets from all DB records so filter dropdowns always list every available option
    const typeCounts = new Map<string, number>();
    const sectorCounts = new Map<string, number>();
    const countryCounts = new Map<string, number>();
    const cityCounts = new Map<string, number>();

    for (const inst of this.db.institutes) {
      typeCounts.set(inst.type, (typeCounts.get(inst.type) || 0) + 1);
      sectorCounts.set(inst.sector, (sectorCounts.get(inst.sector) || 0) + 1);
      countryCounts.set(inst.country, (countryCounts.get(inst.country) || 0) + 1);
      cityCounts.set(inst.city, (cityCounts.get(inst.city) || 0) + 1);
    }

    const filtered = this.db.institutes.filter((inst) => {
      if (typeFilter && inst.type !== typeFilter) return false;
      if (sectorFilter && inst.sector !== sectorFilter) return false;
      if (countryFilter && inst.country.toLowerCase() !== countryFilter) return false;
      if (cityFilter && inst.city.toLowerCase() !== cityFilter) return false;
      if (q) {
        const hay = normalizeTextKey(
          [
            inst.id,
            inst.name,
            inst.shortCode,
            inst.city,
            inst.provinceOrState,
            inst.country,
            inst.type,
            inst.sector,
            inst.affiliation,
            inst.recognizedBy,
          ].join(' ')
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sortBy = params.sortBy || 'createdAt';
    const sortDir = params.sortDir === 'asc' ? 1 : -1;

    filtered.sort((a, b) => {
      if (sortBy === 'establishedYear') {
        const av = a.establishedYear ?? 0;
        const bv = b.establishedYear ?? 0;
        return (av - bv) * sortDir;
      }
      if (sortBy === 'name' || sortBy === 'city' || sortBy === 'country') {
        return a[sortBy].localeCompare(b[sortBy]) * sortDir;
      }
      const timeDiff = a.createdAt.localeCompare(b.createdAt);
      if (timeDiff !== 0) return timeDiff * sortDir;
      return a.id.localeCompare(b.id) * sortDir;
    });

    const pageSize = Math.min(500, Math.max(1, Number(params.pageSize) || 25));
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(totalPages, Math.max(1, Number(params.page) || 1));
    const start = (page - 1) * pageSize;

    const toFacetArray = (m: Map<string, number>) =>
      Array.from(m.entries())
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));

    return {
      items: filtered.slice(start, start + pageSize),
      total,
      page,
      pageSize,
      totalPages,
      facets: {
        types: toFacetArray(typeCounts),
        sectors: toFacetArray(sectorCounts),
        countries: toFacetArray(countryCounts),
        cities: toFacetArray(cityCounts),
      },
    };
  }
}
