import { db } from './db.ts';

export const options = {
  appName: 'Spatial Studio',
  database: db,
  baseURL: process.env.ORIGIN,
  secret: process.env.BETTER_AUTH_SECRET,
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    disableSignUp: true
  },
  advanced: { cookiePrefix: 'spatial-studio' },
  telemetry: { enabled: false }
};
