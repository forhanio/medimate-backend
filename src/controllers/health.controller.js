const getHealth = (req, res) => {
  const revision = process.env.RENDER_GIT_COMMIT || process.env.MEDIMATE_REVISION;
  res.set('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'MediMate API is running',
    timestamp: new Date().toISOString(),
    ...(/^[a-f0-9]{7,64}$/.test(revision ?? '') ? { revision } : {}),
  });
};

module.exports = { getHealth };
