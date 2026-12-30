import { TicketStats } from '../domain/ticket'
import { StatsRepository } from '../repositories/ticket-repository'

export class StatsService {
  constructor(private stats: StatsRepository) {}

  async getStats(): Promise<TicketStats> {
    const { statusRows, categoryRows, priorityRows } = await this.stats.getStatsCounts()

    const byStatus: TicketStats['byStatus'] = { open: 0, in_progress: 0, resolved: 0 }
    for (const row of statusRows) {
      byStatus[row.status] = row.count
    }

    const byCategory: TicketStats['byCategory'] = {
      billing: 0,
      technical: 0,
      account: 0,
      other: 0,
      untriaged: 0,
    }
    for (const row of categoryRows) {
      byCategory[row.category ?? 'untriaged'] = row.count
    }

    const byPriority: TicketStats['byPriority'] = {
      low: 0,
      medium: 0,
      high: 0,
      urgent: 0,
      untriaged: 0,
    }
    for (const row of priorityRows) {
      byPriority[row.priority ?? 'untriaged'] = row.count
    }

    return { byStatus, byCategory, byPriority }
  }
}
