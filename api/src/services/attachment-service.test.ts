import { describe, expect, it } from 'vitest'
import { DomainError, UploadedFile } from '../domain/errors'
import { Attachment, CurrentUser } from '../domain/ticket'
import { AttachmentRepository, NewAttachment } from '../repositories/attachment-repository'
import { AttachmentService } from './attachment-service'
import { TicketService } from './ticket-service'

interface MinimalTicket {
  id: string
  customerId: string
}

function fakeTicketService(ticket: MinimalTicket) {
  return {
    getById: async (user: CurrentUser, id: string) => {
      if (id !== ticket.id || (user.role === 'customer' && user.id !== ticket.customerId)) {
        throw new DomainError('not_found', 'Chamado não encontrado')
      }
      return ticket
    },
  } as unknown as TicketService
}

const fakeAttachments: AttachmentRepository = {
  create: async (data: NewAttachment): Promise<Attachment> => ({ id: 'att1', createdAt: new Date(), ...data }),
  findById: async () => null,
}

const ticket: MinimalTicket = { id: 't1', customerId: 'c1' }
const owner: CurrentUser = { id: 'c1', role: 'customer' }
const intruder: CurrentUser = { id: 'c2', role: 'customer' }

describe('AttachmentService', () => {
  const service = new AttachmentService(fakeAttachments, fakeTicketService(ticket))

  it('exige arquivo', async () => {
    await expect(service.upload(owner, 't1', undefined)).rejects.toMatchObject({ code: 'validation_error' })
  })

  it('recusa arquivo maior que 5 MB', async () => {
    const file: UploadedFile = {
      size: 5 * 1024 * 1024 + 1,
      mimetype: 'text/plain',
      originalname: 'a.txt',
      buffer: Buffer.from(''),
    }
    await expect(service.upload(owner, 't1', file)).rejects.toMatchObject({ code: 'file_too_large' })
  })

  it('recusa tipo não suportado', async () => {
    const file: UploadedFile = {
      size: 10,
      mimetype: 'image/gif',
      originalname: 'a.gif',
      buffer: Buffer.from(''),
    }
    await expect(service.upload(owner, 't1', file)).rejects.toMatchObject({ code: 'unsupported_type' })
  })

  it('não deixa outro cliente enviar', async () => {
    await expect(service.upload(intruder, 't1', undefined)).rejects.toMatchObject({ code: 'not_found' })
  })

  it('retorna not_found ao baixar anexo inexistente', async () => {
    await expect(service.getForDownload(owner, 'inexistente')).rejects.toMatchObject({ code: 'not_found' })
  })
})
