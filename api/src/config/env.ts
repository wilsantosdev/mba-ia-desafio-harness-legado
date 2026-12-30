import { z } from 'zod'

const emptyToUndefined = (value: unknown) => {
  if (typeof value === 'string' && value.trim() === '') return undefined
  return value
}

const schema = z.object({
  NODE_ENV: z.preprocess(emptyToUndefined, z.enum(['development', 'test', 'production']).default('development')),
  DATABASE_URL: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  HOST: z.preprocess(emptyToUndefined, z.string().min(1).default('localhost')),
  PORT: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().default(4000)),
  CORS_ORIGIN: z.preprocess(emptyToUndefined, z.string().min(1).default('http://localhost:5173')),
  JWT_SECRET: z.preprocess(emptyToUndefined, z.string().min(1).default('dev-secret')),
  AI_MODE: z.preprocess(emptyToUndefined, z.enum(['fake', 'openai']).default('fake')),
  OPENAI_API_KEY: z.string().default(''),
  UPLOAD_DIR: z.preprocess(emptyToUndefined, z.string().min(1).default('/tmp/balcao/uploads')),
  TRIAGE_INTERVAL_MS: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().default(2000)),
})

export const env = schema.parse(process.env)

export function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL ?? env.DATABASE_URL
  if (!url || url.trim() === '') {
    throw new Error('DATABASE_URL não configurada')
  }
  return url
}
