import { NextFunction, Request, Response } from 'express'
import jwt, { JwtPayload } from 'jsonwebtoken'
import { env } from '../../config/env'
import { CurrentUser, Role } from '../../domain/ticket'

export interface AuthenticatedRequest extends Request {
  user: CurrentUser
}

interface TokenPayload extends JwtPayload {
  sub: string
  role: Role
}

function isTokenPayload(payload: string | JwtPayload): payload is TokenPayload {
  if (typeof payload !== 'object' || payload === null) return false
  return (
    typeof payload.sub === 'string' &&
    (payload.role === 'customer' || payload.role === 'agent' || payload.role === 'admin')
  )
}

export function signToken(user: { id: string; role: Role }) {
  return jwt.sign({ sub: user.id, role: user.role }, env.JWT_SECRET, { expiresIn: '8h' })
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'unauthorized', message: 'Token ausente' })
  }
  try {
    const payload = jwt.verify(header.slice(7), env.JWT_SECRET)
    if (!isTokenPayload(payload)) {
      return res.status(401).json({ error: 'unauthorized', message: 'Token inválido' })
    }
    ;(req as AuthenticatedRequest).user = { id: payload.sub, role: payload.role }
    next()
  } catch {
    return res.status(401).json({ error: 'unauthorized', message: 'Token inválido' })
  }
}

export function requireRole(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = (req as Partial<AuthenticatedRequest>).user
    if (!user || !roles.includes(user.role)) {
      return res.status(403).json({ error: 'forbidden', message: 'Sem permissão' })
    }
    next()
  }
}
