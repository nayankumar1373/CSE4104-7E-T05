'use strict';
const { z } = require('../../core/validate');

const email = z.string({ required_error: 'Email is required' }).trim().toLowerCase()
  .max(255, 'Email is too long').email('Enter a valid email address');

// FR-03: at least 8 characters. We also require a letter and a digit.
const password = z.string({ required_error: 'Password is required' })
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/[0-9]/, 'Password must contain a digit');

module.exports = {
  email,
  password,
  register: z.object({
    name: z.string({ required_error: 'Name is required' }).trim()
      .min(2, 'Name must be at least 2 characters').max(120, 'Name is too long'),
    email,
    password,
  }),
  login: z.object({ email, password: z.string({ required_error: 'Password is required' }).min(1, 'Password is required') }),
  forgot: z.object({ email }),
  reset: z.object({
    token: z.string({ required_error: 'Reset token is required' }).regex(/^[a-f0-9]{64}$/, 'Reset token is not valid'),
    new_password: password,
  }),
  changePassword: z.object({
    current_password: z.string({ required_error: 'Current password is required' }).min(1),
    new_password: password,
  }),
};
