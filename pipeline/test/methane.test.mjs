// Tests for pipeline/methane-lib.mjs (Node's own test runner, no packages):
//   node --test pipeline/test/
// A small made-up IMEO-shaped table, zipped in memory, goes through the same steps as the
// live job: unzip, CSV, column check, build.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { buildMethane, checkColumns, isCoarse, parseCsv, PLUME_COLUMNS, SOURCE_COLUMNS, sitesKey, unzip } from '../methane-lib.mjs';

/** A minimal zip writer (deflate), enough for unzip() to read back. */
function makeZip(files) {
  const locals = [];
  const dirs = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text, 'utf8');
    const data = deflateRawSync(raw);
    const nameBuf = Buffer.from(name, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    locals.push(local, nameBuf, data);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(8, 10);
    dir.writeUInt32LE(data.length, 20);
    dir.writeUInt32LE(raw.length, 24);
    dir.writeUInt16LE(nameBuf.length, 28);
    dir.writeUInt32LE(offset, 42);
    dirs.push(dir, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const dirBuf = Buffer.concat(dirs);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(dirBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dirBuf, end]);
}

const PLUMES = [
  PLUME_COLUMNS.join(','),
  // two sharp plumes of one landfill, one older; a quoted field with a comma
  'S1,EMIT - NASA,2025-01-02T05:00:00,19.07,72.93,True,India,Waste,"Carbon Mapper, JPL",1200,300,1.5,-0.5',
  'S1,EnMAP - DLR,2026-03-04T05:00:00,19.07,72.93,False,India,Waste,IMEO,,,,',
  // a steel plant
  'S2,PRISMA - ASI,2026-06-01T05:00:00,18.69,73.03,False,India,Steel,IMEO,6000,900,2,2',
  // a coarse plume (no source) and one outside India
  ',Sentinel-5P/TROPOMI - ESA,2026-11-27T07:29:01,27.38,95.77,False,India,Oil and Gas,Kayrros,10000,,,',
  'X9,EMIT - NASA,2026-01-01T00:00:00,30,70,False,Pakistan,Waste,IMEO,999,,,',
].join('\r\n');
const SOURCES = [
  SOURCE_COLUMNS.join(','),
  'S1,72.93,19.07,India,Waste,Landfill,0.5,frequent,Ongoing,No,Not Applicable',
  'S2,73.03,18.69,India,Steel,Steel Plant,0.1,sporadic,In review,Yes,No',
  'X9,70,30,Pakistan,Waste,Landfill,0.1,sporadic,Ongoing,No,No',
].join('\n');

// Everything is "in" one made-up district except far-away points.
const districtOf = (lon, lat) => (lon > 68 && lon < 98 && lat > 6 && lat < 37 ? { s: { name: 'Test district', st: 'MH' }, km: 0 } : null);

test('unzip and parseCsv read a zipped IMEO-shaped table back', () => {
  const zip = makeZip({ 'plumes.csv': '\ufeff' + PLUMES, 'sources.csv': SOURCES });
  const plumes = parseCsv(unzip(zip, 'plumes.csv'));
  assert.equal(plumes.length, 5);
  assert.equal(plumes[0].detection_institution, 'Carbon Mapper, JPL');
  assert.deepEqual(plumes.columns, PLUME_COLUMNS);
  assert.throws(() => unzip(zip, 'missing.csv'), /not found/);
});

test('checkColumns fails loudly when a column disappears', () => {
  const rows = parseCsv(SOURCES.replace('emission_status', 'status_now'));
  assert.throws(() => checkColumns(rows, SOURCE_COLUMNS, 'sources'), /missing column\(s\) emission_status/);
  assert.doesNotThrow(() => checkColumns(parseCsv(SOURCES), SOURCE_COLUMNS, 'sources'));
});

test('sitesKey changes when a named site changes, not otherwise', () => {
  const a = { coal: [{ id: 'M1', name: 'A Mine', owner: 'X Ltd', lat: 23.7, lon: 86.4 }], steel: [] };
  const b = { coal: [{ id: 'M1', name: 'A Mine', owner: 'Y Ltd', lat: 23.7, lon: 86.4 }], steel: [] };
  assert.equal(sitesKey(a), sitesKey(structuredClone(a)));
  assert.notEqual(sitesKey(a), sitesKey(b));
  assert.match(sitesKey({}), /^[0-9a-f]{8}$/);
});

test('buildMethane keeps India, sorts plumes, names close sites and lists coarse plumes apart', () => {
  const sites = {
    steel: [{ name: 'Test Steel Works', lat: 18.695, lon: 73.03 }, { name: 'Far Steel', lat: 20, lon: 75 }],
    coal: [{ id: 'M1', name: 'Test Coal Mine', owner: 'Test Coal Ltd', lat: 18.72, lon: 73.03 }], // ~3 km from the steel source
  };
  const r = buildMethane({ plumes: parseCsv(PLUMES), sources: parseCsv(SOURCES), country: 'India', districtOf, offshoreKm: 250, sites });
  assert.equal(r.sources.length, 2);
  const [steel, landfill] = r.sources; // biggest first
  assert.equal(steel.id, 'S2');
  assert.equal(steel.site.name, 'Test Steel Works');
  assert.ok(steel.site.km < 1);
  assert.equal(landfill.site, undefined); // no waste sites to name
  assert.equal(steel.site.owner, undefined); // only coal mines carry id and owner
  assert.equal(landfill.n, 2);
  assert.equal(landfill.plumes[0][0], '2026-03-04T05:00:00Z'); // newest first
  assert.equal(landfill.plumes[0][2], null); // no rate given
  assert.equal(landfill.plumes[1][2], 1200);
  assert.equal(landfill.maxRate, 1200);
  assert.equal(r.coarse.length, 1);
  assert.equal(r.coarse[0][3], 10000);
  assert.equal(r.coarseSectors[r.coarse[0][4]], 'oilgas');
  assert.equal(r.institutions[r.coarse[0][6]], 'Kayrros');
  assert.ok(isCoarse('Sentinel-5P/TROPOMI - ESA'));
  assert.ok(!isCoarse('EMIT - NASA'));
});
