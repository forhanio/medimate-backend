'use strict';

const {
  syncFirebaseUser,
} = require('../repositories/user.repository');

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

const createSyncMe = ({
  syncUser = syncFirebaseUser,
} = {}) => {
  return async (req, res) => {
    const { uid, email } = req.auth;

    if (
      typeof email !== 'string' ||
      !email.trim()
    ) {
      return res.status(422).json({
        success: false,
        message: 'A verified email address is required',
      });
    }

    try {
      const user = await syncUser({
        firebaseUid: uid,
        email,
      });

      return res.status(200).json({
        success: true,
        message: 'User profile synchronized successfully',
        data: user,
      });
    } catch (error) {
      if (error?.code === '23505') {
        return res.status(409).json({
          success: false,
          message: 'User profile conflict',
        });
      }

      // Do not expose database queries or internal errors.
      return res.status(503).json({
        success: false,
        message: 'User profile synchronization unavailable',
      });
    }
  };
};

module.exports = {
  getMe,
  createSyncMe,
};
