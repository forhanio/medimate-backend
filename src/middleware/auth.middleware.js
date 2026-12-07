const { getFirebaseAuth } = require('../config/firebase-admin');
const {
  findAccountStatusByFirebaseUid,
} = require('../repositories/user.repository');

const invalidTokenCodes = new Set([
  'auth/invalid-id-token',
  'auth/id-token-expired',
  'auth/id-token-revoked',
  'auth/user-disabled',
  'auth/user-not-found',
  'auth/argument-error',
]);

const createRequireAuth = ({
  verifyToken = (token) =>
    getFirebaseAuth().verifyIdToken(token, true),
  findAccountStatus = findAccountStatusByFirebaseUid,
  requireVerifiedEmail = true,
} = {}) => {
  return async (req, res, next) => {
    const authorization = req.get('authorization');

    if (!authorization) {
      return res.status(401).json({
        success: false,
        message: 'Authentication token is required',
      });
    }

    const match = /^Bearer ([^\s]+)$/i.exec(authorization);

    if (!match) {
      return res.status(401).json({
        success: false,
        message: 'Invalid Authorization header',
      });
    }

    try {
      const decodedToken = await verifyToken(match[1]);

      if (
        !decodedToken ||
        typeof decodedToken.uid !== 'string' ||
        !decodedToken.uid.trim()
      ) {
        return res.status(401).json({
          success: false,
          message: 'Invalid authentication token',
        });
      }

      if (
        requireVerifiedEmail &&
        decodedToken.email_verified !== true
      ) {
        return res.status(403).json({
          success: false,
          message: 'Email verification required',
        });
      }

      const accountStatus = await findAccountStatus(decodedToken.uid);
      if (accountStatus === 'SUSPENDED') {
        return res.status(403).json({
          success: false,
          message: 'Account access is suspended',
        });
      }
      if (accountStatus !== null && accountStatus !== 'ACTIVE') {
        return next(new Error('Invalid account moderation state'));
      }

      req.auth = {
        uid: decodedToken.uid,
        email: decodedToken.email || null,
        emailVerified: decodedToken.email_verified === true,
      };

      return next();
    } catch (error) {
      if (invalidTokenCodes.has(error?.code)) {
        return res.status(401).json({
          success: false,
          message: 'Invalid or expired authentication token',
        });
      }

      // Do not disclose SDK credentials, network errors,
      // or internal Firebase configuration details.
      const serviceError = new Error(
        'Authentication service unavailable'
      );
      serviceError.status = 503;
      serviceError.code = 'MEDIMATE_AUTH_UNAVAILABLE';

      return next(serviceError);
    }
  };
};

const requireAuth = createRequireAuth();

module.exports = {
  requireAuth,
  createRequireAuth,
};
