import { Router } from 'express'
import multer from 'multer'
import { ReplyWithAuthor, Ticket } from '../../domain/ticket'
import { AttachmentService } from '../../services/attachment-service'
import { TicketService } from '../../services/ticket-service'
import { asyncHandler } from '../errors'
import { AuthenticatedRequest, requireAuth } from '../middlewares/auth'

function toTicketJson(t: Ticket) {
  return {
    id: t.id,
    title: t.title,
    description: t.description,
    status: t.status,
    category: t.category,
    priority: t.priority,
    triageStatus: t.triageStatus,
    customerId: t.customerId,
    assigneeId: t.assigneeId,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  }
}

function toReplyJson(r: ReplyWithAuthor) {
  return {
    id: r.id,
    ticketId: r.ticketId,
    authorId: r.authorId,
    body: r.body,
    createdAt: r.createdAt.toISOString(),
    author: r.author,
  }
}

export function createTicketRoutes(ticketService: TicketService, attachmentService: AttachmentService) {
  const router = Router()
  const upload = multer({ storage: multer.memoryStorage() })

  router.use(requireAuth)

  router.get(
    '/',
    asyncHandler<AuthenticatedRequest>(async (req, res) => {
      const status = typeof req.query.status === 'string' ? req.query.status : undefined
      const page = typeof req.query.page === 'string' ? req.query.page : undefined
      const result = await ticketService.list(req.user, { status, page })
      res.json({ ...result, items: result.items.map(toTicketJson) })
    }),
  )

  router.post(
    '/',
    asyncHandler<AuthenticatedRequest>(async (req, res) => {
      const ticket = await ticketService.create(req.user, req.body)
      res.status(201).json(toTicketJson(ticket))
    }),
  )

  router.get(
    '/:id',
    asyncHandler<AuthenticatedRequest>(async (req, res) => {
      const ticket = await ticketService.getDetails(req.user, req.params.id)
      res.json({
        ...toTicketJson(ticket),
        replies: ticket.replies.map(toReplyJson),
        attachments: ticket.attachments,
      })
    }),
  )

  router.post(
    '/:id/assign',
    asyncHandler<AuthenticatedRequest>(async (req, res) => {
      const ticket = await ticketService.assign(req.user, req.params.id)
      res.json(toTicketJson(ticket))
    }),
  )

  router.post(
    '/:id/resolve',
    asyncHandler<AuthenticatedRequest>(async (req, res) => {
      const ticket = await ticketService.resolve(req.user, req.params.id)
      res.json(toTicketJson(ticket))
    }),
  )

  router.post(
    '/:id/replies',
    asyncHandler<AuthenticatedRequest>(async (req, res) => {
      const reply = await ticketService.addReply(req.user, req.params.id, req.body)
      res.status(201).json(toReplyJson(reply))
    }),
  )

  router.post(
    '/:id/attachments',
    upload.single('file'),
    asyncHandler<AuthenticatedRequest>(async (req, res) => {
      const attachment = await attachmentService.upload(req.user, req.params.id, req.file)
      res.status(201).json(attachment)
    }),
  )

  router.post(
    '/:id/suggest-reply',
    asyncHandler<AuthenticatedRequest>(async (req, res) => {
      const result = await ticketService.suggestReply(req.user, req.params.id)
      res.json(result)
    }),
  )

  return router
}
