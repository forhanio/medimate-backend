const getMe = (req, res) => {
  return res.status(200).json({
    success: true,
    data: {
      uid: req.auth.uid,
      email: req.auth.email,
      emailVerified: req.auth.emailVerified,
    },
  });
};

module.exports = { getMe };
