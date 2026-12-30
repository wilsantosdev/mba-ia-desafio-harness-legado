export type DomainErrorCode =
  | 'validation_error'
  | 'unauthorized'
  | 'invalid_credentials'
  | 'forbidden'
  | 'not_found'
  | 'email_taken'
  | 'invalid_transition'
  | 'file_too_large'
  | 'unsupported_type'

export class DomainError extends Error {
  constructor(
    public readonly code: DomainErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'DomainError'
  }
}

export interface UploadedFile {
  originalname: string
  mimetype: string
  size: number
  buffer: Buffer
}
