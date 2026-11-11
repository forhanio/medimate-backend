const express = require('express');
const { getHealth } = require('../controllers/health.controller');
const { getDatabaseHealth } = require('../controllers/database-health.controller');

const router = express.Router();

router.get('/', getHealth);
router.get('/database', getDatabaseHealth);

module.exports = router;
