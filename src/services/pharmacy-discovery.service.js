 'use strict';
// Ephemeral per-process cache: no patient data, DB writes, cron, polling, or logs.
// For multiple instances use a shared cache in a separate approved phase.
const ENDPOINT = 'https://overpass-api.de/api/interpreter';
const TTL_MS = 10 * 60 * 1000;
const STALE_MS = 24 * 60 * 60 * 1000;
const MIN_GAP_MS = 5000;
const FAILURE_COOLDOWN_MS = 60 * 1000;
const MAX_ENTRIES = 200;
const RADIUS_METERS = 3000;
const MAX_BODY = 2 * 1024 * 1024;

function validateCoordinates(lat, lon) {
  const a = typeof lat === 'string' && lat.trim() !== '' ? Number(lat) : NaN;
  const b = typeof lon === 'string' && lon.trim() !== '' ? Number(lon) : NaN;
  if (!Number.isFinite(a) || !Number.isFinite(b) || a < -90 || a > 90 || b < -180 || b > 180) {
    const error = new Error('Invalid latitude/longitude');
    error.status = 400;
    throw error;
  }
  return { lat: a, lon: b };
}
function parsePharmacy(entry) {
  if (!entry || typeof entry !== 'object' || !['node','way','relation'].includes(entry.type) || !Number.isSafeInteger(entry.id)) return null;
  const pos = entry.center && typeof entry.center === 'object' ? entry.center : entry;
  const lat = pos.lat, lon = pos.lon;
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  const tags = entry.tags && typeof entry.tags === 'object' ? entry.tags : {};
  const name = String(tags['name:en'] || tags.name || 'Pharmacy (OpenStreetMap)').slice(0, 140);
  const address = [tags['addr:housenumber'],tags['addr:street'],tags['addr:city']].filter(x => typeof x === 'string' && x.trim()).join(', ').slice(0, 300) || 'Address not listed on OpenStreetMap';
  return {
    id: `${entry.type}/${entry.id}`, name, address, latitude: lat, longitude: lon, source: 'openstreetmap',
    ...(typeof tags.opening_hours === 'string' && tags.opening_hours.trim() === '24/7'
      ? { open24Hours: true } : {}),
  };
}
function createDiscoveryService({ request = globalThis.fetch, clock = () => Date.now() } = {}) {
  if (typeof request !== 'function') throw new Error('Fetch unavailable: Node 18+ required');
  const cache = new Map();
  const pending = new Map();
  let lastStart = -Infinity;
  let cooldownUntil = 0;
  const response = (entry, stale) => ({ data: entry.data, meta: { source: 'openstreetmap', stale, cached: true, fetchedAt: new Date(entry.at).toISOString() } });
  function temporaryUnavailable() { const e = new Error('Pharmacy provider temporarily unavailable'); e.status = 503; return e; }
  async function search(latInput, lonInput) {
    const { lat, lon } = validateCoordinates(latInput, lonInput);
    // Coordinate quantization avoids exact-location cache keys; it is not anonymization.
    const key = `${lat.toFixed(3)},${lon.toFixed(3)}`;
    const now = clock();
    let saved = cache.get(key);
    if (saved && now - saved.at < TTL_MS) return response(saved, false);
    if (pending.has(key)) return pending.get(key);
    // Global cooldown protects public service; serve stale results where possible.
    if (now < cooldownUntil || now - lastStart < MIN_GAP_MS) {
      if (saved && now - saved.at < STALE_MS) return response(saved, true);
      throw temporaryUnavailable();
    }
    lastStart = now;
    const task = (async () => {
      try {
        // Static, bounded query; no user-supplied Overpass QL.
        const query = `[out:json][timeout:15];(nwr["amenity"="pharmacy"](around:${RADIUS_METERS},${lat.toFixed(3)},${lon.toFixed(3)}););out center 100;`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 20000);
        let res;
        try {
          res = await request(ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json', 'User-Agent': 'MediMate/1.0 (pharmacy discovery; Android app)' },
            body: new URLSearchParams({data: query}).toString(),
            signal: controller.signal,
          });
          if (!res || !res.ok) throw temporaryUnavailable();
          const ct = String(res.headers?.get('content-type') || '').toLowerCase();
          if (!ct.includes('application/json')) throw temporaryUnavailable();
          const body = await res.text();
          if (body.length > MAX_BODY) throw temporaryUnavailable();
          let parsed;
          try { parsed = JSON.parse(body); } catch { throw temporaryUnavailable(); }
          if (!parsed || !Array.isArray(parsed.elements) || parsed.remark) throw temporaryUnavailable();
          const unique = new Map();
          for (const item of parsed.elements) {
            const pharmacy = parsePharmacy(item);
            if (pharmacy) unique.set(pharmacy.id, pharmacy);
            if (unique.size >= 100) break;
          }
          const data = [...unique.values()];
          const entry = { at: clock(), data };
          cache.delete(key); cache.set(key, entry);
          if (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value);
          return {data, meta: {source:'openstreetmap', stale:false, cached:false, fetchedAt:new Date(entry.at).toISOString()}};
        } finally { clearTimeout(timer); }
      } catch (e) {
        cooldownUntil = clock() + FAILURE_COOLDOWN_MS;
        saved = cache.get(key);
        if (saved && clock() - saved.at < STALE_MS) return response(saved, true);
        throw temporaryUnavailable();
      } finally { pending.delete(key); }
    })();
    pending.set(key, task);
    return task;
  }
  return {search};
}
module.exports = {createDiscoveryService, validateCoordinates, parsePharmacy};
