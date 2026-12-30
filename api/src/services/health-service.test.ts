import { describe, expect, it } from 'vitest'
import { HealthRepository } from '../repositories/health-repository'
import { HealthService } from './health-service'

describe('HealthService', () => {
  it('retorna status ok quando o banco responde', async () => {
    const repo: HealthRepository = {
      checkDatabase: async () => undefined,
    }
    const service = new HealthService(repo)
    await expect(service.check()).resolves.toEqual({ status: 'ok', db: 'ok' })
  })

  it('propaga erro quando o banco falha', async () => {
    const repo: HealthRepository = {
      checkDatabase: async () => {
        throw new Error('db down')
      },
    }
    const service = new HealthService(repo)
    await expect(service.check()).rejects.toThrow('db down')
  })
})
