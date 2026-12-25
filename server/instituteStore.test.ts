import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { InstituteStore } from './instituteStore.ts';
import { chunkInstitutes } from '../src/utils/instituteParser.ts';

function makeBatch(count: number, prefix = 'Test Medical Institute') {
  return Array.from({ length: count }, (_, idx) => ({
    name: `${prefix} ${String(idx + 1).padStart(4, '0')}`,
    shortCode: `TMI${idx + 1}`,
    type: idx % 2 === 0 ? 'Medical College' : 'Teaching Hospital',
    sector: idx % 3 === 0 ? 'Private' : 'Public',
    city: idx % 4 === 0 ? 'Lahore' : idx % 4 === 1 ? 'Karachi' : idx % 4 === 2 ? 'Islamabad' : 'Peshawar',
    country: 'Pakistan',
    affiliation: 'University of Health Sciences',
    establishedYear: 1960 + (idx % 60),
    annualIntake: 100 + (idx % 150),
  }));
}

test('InstituteStore inserts 1, 10, 100, and 500 institutes with zero truncation and persists across reload', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'medsurg-inst-'));
  const dbFile = path.join(tmpDir, 'institutes.json');

  try {
    const store = new InstituteStore(dbFile);
    assert.equal(store.getStats().total, 0);

    // 1 institute
    const single = store.addSingle(makeBatch(1, 'Single')[0]);
    assert.equal(single.ok, true);
    assert.equal(store.getStats().total, 1);

    // 10 institutes
    const b10 = store.uploadBatch(makeBatch(10, 'BatchTen'));
    assert.equal(b10.requested, 10);
    assert.equal(b10.insertedCount, 10);
    assert.equal(b10.failedCount, 0);
    assert.equal(b10.duplicateCount, 0);
    assert.equal(store.getStats().total, 11);

    // 100 institutes
    const b100 = store.uploadBatch(makeBatch(100, 'BatchHundred'));
    assert.equal(b100.requested, 100);
    assert.equal(b100.insertedCount, 100);
    assert.equal(store.getStats().total, 111);

    // 500 institutes in chunked batches of 100
    const chunks500 = chunkInstitutes(makeBatch(500, 'BatchFiveHundred'), 100);
    let inserted500 = 0;
    for (const chunk of chunks500) {
      const res = store.uploadBatch(chunk.items, chunk.offset);
      inserted500 += res.insertedCount;
      assert.equal(res.failedCount, 0);
      assert.equal(res.duplicateCount, 0);
    }
    assert.equal(inserted500, 500);
    assert.equal(store.getStats().total, 611);

    // Reload store from disk to verify persistence across server restarts / refresh / logout
    const reloaded = new InstituteStore(dbFile);
    assert.equal(reloaded.getStats().total, 611);

    const page1 = reloaded.queryInstitutes({ page: 1, pageSize: 25, sortBy: 'name', sortDir: 'asc' });
    assert.equal(page1.total, 611);
    assert.equal(page1.items.length, 25);
    assert.equal(page1.totalPages, 25);

    const searchRes = reloaded.queryInstitutes({ q: 'BatchFiveHundred 0499' });
    assert.equal(searchRes.total, 1);
    assert.equal(searchRes.items[0].name, 'BatchFiveHundred 0499');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('InstituteStore blocks duplicates and isolates failed rows for clean retry without duplicating valid inserts', () => {
  const store = new InstituteStore(null);

  const mixed = [
    { name: 'Ayub Medical College', city: 'Abbottabad', country: 'Pakistan', type: 'Medical College' },
    { name: '', city: 'Lahore', country: 'Pakistan' }, // invalid: missing name
    { name: 'Ayub Medical College', city: 'Abbottabad', country: 'Pakistan', type: 'Medical College' }, // duplicate inside same batch
    { name: 'Quaid-e-Azam Medical College', city: '', country: 'Pakistan' }, // invalid: missing city
    { name: 'Bolan Medical College', city: 'Quetta', country: 'Pakistan', sector: 'Public' },
  ];

  const firstPass = store.uploadBatch(mixed, 0);
  assert.equal(firstPass.requested, 5);
  assert.equal(firstPass.valid, 3);
  assert.equal(firstPass.insertedCount, 2);
  assert.equal(firstPass.duplicateCount, 1);
  assert.equal(firstPass.failedCount, 2);
  assert.equal(firstPass.totalInDb, 2);
  assert.equal(firstPass.failedRows[0].rowIndex, 2);
  assert.equal(firstPass.failedRows[1].rowIndex, 4);

  // Fix the 2 failed rows and retry ONLY failed rows
  const fixedRetries = [
    { ...firstPass.failedRows[0].raw, name: 'Allama Iqbal Medical College' },
    { ...firstPass.failedRows[1].raw, city: 'Bahawalpur' },
  ];
  const retryPass = store.uploadBatch(fixedRetries, 0);
  assert.equal(retryPass.requested, 2);
  assert.equal(retryPass.insertedCount, 2);
  assert.equal(retryPass.failedCount, 0);
  assert.equal(retryPass.duplicateCount, 0);
  assert.equal(store.getStats().total, 4);
});
