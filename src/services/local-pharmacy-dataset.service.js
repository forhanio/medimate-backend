'use strict';
// Offline public OSM discovery. Does not touch verified pharmacy tables.
const fs = require('node:fs');
const path = require('node:path');
const MAX_DATASET_BYTES = 25 * 1024 * 1024;
const EARTH_METERS = 6371008.8;
function validLatLon(lat, lon) {
  return typeof lat === 'number' && typeof lon === 'number' && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
}
function distanceMeters(a,b,c,d) {
  const r = Math.PI / 180;
  const dLat = (c-a)*r, dLon = (d-b)*r;
  const h = Math.sin(dLat/2)**2 + Math.cos(a*r)*Math.cos(c*r)*Math.sin(dLon/2)**2;
  return 2*EARTH_METERS*Math.asin(Math.min(1, Math.sqrt(h)));
}
function normalizeRecord(x) {
  if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !/^(node|way|relation)\/\d+$/.test(x.id)) return null;
  if (!validLatLon(x.latitude, x.longitude)) return null;
  return {
    id: x.id,
    name: typeof x.name === 'string' && x.name.trim() ? x.name.trim().slice(0,140) : 'Pharmacy (OpenStreetMap)',
    address: typeof x.address === 'string' && x.address.trim() ? x.address.trim().slice(0,300) : 'Address not listed on OpenStreetMap',
    latitude: x.latitude,
    longitude: x.longitude,
    source: 'openstreetmap',
    ...(x.open24Hours === true ? { open24Hours: true } : {}),
  };
}
function createLocalPharmacyDataset({ filename = process.env.MEDIMATE_PHARMACY_OSM_DATASET } = {}) {
  // Opt-in by explicit absolute path; no fallback to project tree, no silent DB writes.
  if (!filename) return {enabled:false, count:0, search:()=>null};
  if (!path.isAbsolute(filename)) throw new Error('MEDIMATE_PHARMACY_OSM_DATASET must be an absolute path');
  const stat = fs.statSync(filename);
  if (!stat.isFile() || stat.size > MAX_DATASET_BYTES) throw new Error('Invalid or oversized pharmacy dataset');
  const parsed = JSON.parse(fs.readFileSync(filename,'utf8'));
  if (!parsed || parsed.schema !== 'medimate.osm-pharmacies.v1' || parsed.country !== 'BD' || !Array.isArray(parsed.data)) {
    throw new Error('Invalid pharmacy dataset schema');
  }
  if (parsed.data.length > 100000) throw new Error('Oversized pharmacy dataset count');
  const dedup = new Map();
  for (const x of parsed.data) {
    const record = normalizeRecord(x);
    if (record) dedup.set(record.id, record);
  }
  const records = Array.from(dedup.values());
  return {
    enabled:true,
    count:records.length,
    search(lat, lon, radius = 3000) {
      const a = Number(lat), b = Number(lon);
      if (!validLatLon(a,b) || !Number.isFinite(radius) || radius <= 0 || radius > 3000) return null;
      const nearby = [];
      for (const x of records) {
        const distance = distanceMeters(a,b,x.latitude,x.longitude);
        if (distance <= radius) nearby.push({item:x,distance});
      }
      nearby.sort((x,y)=>x.distance-y.distance);
      return {
        data:nearby.slice(0,100).map(x=>x.item),
        meta:{source:'openstreetmap', dataset:'geofabrik-bangladesh', offline:true, stale:true, cached:true,
          fetchedAt:typeof parsed.generatedAt === 'string'?parsed.generatedAt:null},
      };
    },
  };
}
module.exports = {createLocalPharmacyDataset, distanceMeters, normalizeRecord};
