export class DomainError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 401 | 403 | 404 | 409 = 400,
  ) {
    super(message);
  }
}

export function notFound(entity: string, id: number | string): DomainError {
  return new DomainError(`${entity} ${id} not found`, 404);
}
