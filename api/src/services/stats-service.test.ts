import { describe, expect, it } from 'vitest'
import { StatsRepository } from '../repositories/ticket-repository'
import { StatsService } from './stats-service'

describe('StatsService', () => {
  it('agrega contagens por status, categoria e prioridade incluindo untriaged', async () => {
    const repo: StatsRepository = {
      getStatsCounts: async () => ({
        statusRows: [
          { status: 'open', count: 3 },
          { status: 'resolved', count: 1 },
        ],
        categoryRows: [
          { category: 'billing', count: 2 },
          { category: null, count: 2 },
        ],
        priorityRows: [
          { priority: 'high', count: 1 },
          { priority: null, count: 3 },
        ],
      }),
    }

    const service = new StatsService(repo)
    const stats = await service.getStats()

    expect(stats).toEqual({
      byStatus: { open: 3, in_progress: 0, resolved: 1 },
      byCategory: { billing: 2, technical: 0, account: 0, other: 0, untriaged: 2 },
      byPriority: { low: 0, medium: 0, high: 1, urgent: 0, untriaged: 3 },
    })
  })
})
