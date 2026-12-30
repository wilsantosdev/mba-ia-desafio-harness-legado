import { PrismaClient } from '@prisma/client'
import { env, getDatabaseUrl } from '../config/env'

export const prisma = new PrismaClient({
  datasources: { db: { url: getDatabaseUrl() } },
  log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
})
