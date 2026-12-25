import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInstituteFingerprint,
  chunkInstitutes,
  parseInstitutePayload,
  validateInstituteInput,
} from './instituteParser.ts';

test('parseInstitutePayload parses CSV with flexible headers and quoted commas', () => {
  const csv = [
    'Institute Name,City,Country,Institute Type,Sector,Affiliated University,Established Year',
    '"King Edward Medical University, Mayo Campus",Lahore,Pakistan,Medical University,Public,KEMU,1860',
    'Aga Khan University Medical College,Karachi,Pakistan,Medical College,Private,AKU,1983',
  ].join('\n');

  const parsed = parseInstitutePayload(csv);
  assert.equal(parsed.detectedFormat, 'csv');
  assert.equal(parsed.parseError, undefined);
  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.items[0].name, 'King Edward Medical University, Mayo Campus');
  assert.equal(parsed.items[0].city, 'Lahore');
  assert.equal(parsed.items[0].type, 'Medical University');
  assert.equal(parsed.items[1].sector, 'Private');
});

test('parseInstitutePayload parses JSON array and reports invalid JSON cleanly', () => {
  const json = JSON.stringify([
    { name: 'Dow Medical College', city: 'Karachi', country: 'Pakistan', type: 'Medical College' },
    { name: 'Nishtar Medical University', city: 'Multan', country: 'Pakistan', sector: 'Public' },
  ]);
  const parsed = parseInstitutePayload(json);
  assert.equal(parsed.detectedFormat, 'json');
  assert.equal(parsed.items.length, 2);

  const broken = parseInstitutePayload('[{"name": "Broken"');
  assert.equal(broken.detectedFormat, 'json');
  assert.ok(broken.parseError);
});

test('parseInstitutePayload supports plain line lists with explicit defaults', () => {
  const lines = '1. Rawalpindi Medical University\n2. Khyber Medical College';
  const parsed = parseInstitutePayload(lines, {
    defaultCity: 'Rawalpindi',
    defaultCountry: 'Pakistan',
    defaultType: 'Medical University',
  });
  assert.equal(parsed.detectedFormat, 'lines');
  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.items[0].name, 'Rawalpindi Medical University');
  assert.equal(parsed.items[0].city, 'Rawalpindi');
  assert.equal(parsed.items[1].country, 'Pakistan');
});

test('validateInstituteInput enforces required fields and normalizes optional metadata', () => {
  const valid = validateInstituteInput(
    {
      name: 'Shifa College of Medicine',
      city: 'Islamabad',
      country: 'Pakistan',
      type: 'college',
      sector: 'private',
      establishedYear: '1998',
      annualIntake: '100',
      website: 'stmu.edu.pk',
      email: 'admissions@stmu.edu.pk',
    },
    1
  );
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.type, 'Medical College');
    assert.equal(valid.data.sector, 'Private');
    assert.equal(valid.data.establishedYear, 1998);
    assert.equal(valid.data.annualIntake, 100);
    assert.equal(valid.data.website, 'https://stmu.edu.pk');
    assert.equal(
      valid.data.fingerprint,
      buildInstituteFingerprint('Shifa College of Medicine', 'Islamabad', 'Pakistan')
    );
  }

  const invalid = validateInstituteInput(
    {
      name: '',
      city: '123',
      country: '',
      type: 'UnknownCategory',
      establishedYear: '1400',
      email: 'not-an-email',
    },
    7
  );
  assert.equal(invalid.ok, false);
  if (!invalid.ok) {
    assert.equal(invalid.issue.rowIndex, 7);
    assert.ok(invalid.issue.errors.length >= 4);
  }
});

test('chunkInstitutes preserves exact offsets for 500+ records', () => {
  const rows = Array.from({ length: 500 }, (_, i) => ({ idx: i + 1 }));
  const chunks = chunkInstitutes(rows, 100);
  assert.equal(chunks.length, 5);
  assert.equal(chunks[0].offset, 0);
  assert.equal(chunks[4].offset, 400);
  assert.equal(chunks[4].items.length, 100);
});
