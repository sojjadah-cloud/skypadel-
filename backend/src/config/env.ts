import { z } from 'zod';

const bool = z
  .string()
  .optional()
  .transform((v) => v === 'true' || v === '1');

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  APP_ORIGIN: z.string().default('http://localhost:5173'),
  PUBLIC_SITE_URL: z.string().url().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  COOKIE_SECURE: bool,
  SESSION_TTL_DAYS: z.coerce.number().int().positive().default(14),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  CLUB_TIMEZONE: z.string().default('Asia/Muscat'),
  UPLOAD_DIR: z.string().default('uploads'),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(5),
  THAWANI_BASE_URL: z.string().url().default('https://uatcheckout.thawani.om'),
  THAWANI_SECRET_KEY: z.string().optional().default(''),
  THAWANI_PUBLISHABLE_KEY: z.string().optional().default(''),
  THAWANI_WEBHOOK_SECRET: z.string().optional().default(''),
});

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = {
  ...parsed.data,
  origins: parsed.data.APP_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean),
  isProd: parsed.data.NODE_ENV === 'production',
  isTest: parsed.data.NODE_ENV === 'test',
};
