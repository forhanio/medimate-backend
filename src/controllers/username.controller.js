'use strict';

const {
  findUserByUsername,
  claimUsername,
} = require('../repositories/user.repository');

const {
  usernameSchema,
} = require('../validators/user.validator');

const availability = async (req, res) => {
  const parsed = usernameSchema.safeParse(req.query.username);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: 'Invalid username',
    });
  }

  try {
    const existing = await findUserByUsername(parsed.data);

    return res.status(200).json({
      success: true,
      data: {
        username: parsed.data,
        available: existing === null,
      },
    });
  } catch (_) {
    return res.status(503).json({
      success: false,
      message: 'Username availability unavailable',
    });
  }
};

const updateUsername = async (req, res) => {
  const parsed = usernameSchema.safeParse(req.body?.username);

  if (!parsed.success) {
    return res.status(422).json({
      success: false,
      message: 'Invalid username',
    });
  }

  if (!req.auth?.uid) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required',
    });
  }

  try {
    const user = await claimUsername(
      req.auth.uid,
      parsed.data
    );

    if (!user) {
      return res.status(409).json({
        success: false,
        message: 'Synchronize your account first',
      });
    }

    return res.status(200).json({
      success: true,
      data: user,
    });
  } catch (error) {
    if (error?.code === '23505') {
      return res.status(409).json({
        success: false,
        message: 'Username is already taken',
      });
    }

    return res.status(503).json({
      success: false,
      message: 'Username update unavailable',
    });
  }
};

module.exports = {
  availability,
  updateUsername,
};
