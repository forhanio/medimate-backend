 'use strict';
const express = require('express');
const { createDiscoveryService } = require('../services/pharmacy-discovery.service');
const router = express.Router();
const discovery = createDiscoveryService();
const { createLocalPharmacyDataset } = require('../services/local-pharmacy-dataset.service');
const offline = createLocalPharmacyDataset();
router.get('/nearby', async (req, res) => {
  res.set('Cache-Control', 'no-store'); // GPS-derived URL: do not persist in shared HTTP caches.
  try {
    let result;
    try {
      result = await discovery.search(req.query.lat, req.query.lon);
    } catch (error) {
      if (error.status !== 503 || !offline.enabled) throw error;
      const fallback = offline.search(req.query.lat, req.query.lon);
      if (!fallback) throw error;
      result = fallback;
    }
    res.json({success: true, ...result});
  } catch (error) {
    const status = error.status === 400 ? 400 : 503;
    res.status(status).json({ success: false, error: {code: status === 400 ? 'INVALID_COORDINATES' : 'OSM_PROVIDER_UNAVAILABLE', message: status === 400 ? 'Invalid map coordinates' : 'Pharmacy discovery temporarily unavailable; use external Maps'} });
  }
});
module.exports = router;
