// Greska sa HTTP statusom i porukom na srpskom, koju frontend prikazuje korisniku.
export class HttpError extends Error {
  constructor(public status: number, message: string, public extra: Record<string, unknown> = {}) {
    super(message);
  }
}

export const fail = (status: number, message: string, extra: Record<string, unknown> = {}): never => {
  throw new HttpError(status, message, extra);
};
