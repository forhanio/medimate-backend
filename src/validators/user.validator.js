'use strict';

const { z } = require('zod');

const usernameSchema = z
  .string()
  .trim()
  .min(3)
  .max(50)
  .regex(
    /^[a-zA-Z0-9_]+$/,
    'Username can contain only letters, numbers and underscores'
  );

const emailSchema = z
  .email()
  .max(255)
  .transform((value) => value.toLowerCase());

const createUserSchema = z
  .object({
    username: usernameSchema,
    email: emailSchema,
    passwordHash: z.string().min(1).nullable().optional(),
    firebaseUid: z.string().min(1).max(128).nullable().optional(),
  })
  .strict()
  .refine(
    (data) => Boolean(data.passwordHash || data.firebaseUid),
    {
      message: 'An authentication identity is required',
      path: ['firebaseUid'],
    }
  );

const userIdSchema = z.uuid();

module.exports = {
  createUserSchema,
  usernameSchema,
  emailSchema,
  userIdSchema,
};
