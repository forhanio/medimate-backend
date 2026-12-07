'use strict';

const { pool } = require('../config/database');

async function getDatabaseHealth(req, res) {
  res.set('Cache-Control', 'no-store');
  try {
    await pool.query('SELECT 1');

    return res.status(200).json({
      success: true,
      status: 'healthy',
      message: 'PostgreSQL database is connected',
    });
  } catch (error) {
    return res.status(503).json({
      success: false,
      status: 'unhealthy',
      message: 'Database is unavailable',
    });
  }
}

module.exports = {
  getDatabaseHealth,
};
