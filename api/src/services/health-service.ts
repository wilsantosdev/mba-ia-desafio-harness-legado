import { HealthRepository } from '../repositories/health-repository'

export class HealthService {
  constructor(private health: HealthRepository) {}

  async check(): Promise<{ status: 'ok'; db: 'ok' }> {
    await this.health.checkDatabase()
    return { status: 'ok', db: 'ok' }
  }
}
