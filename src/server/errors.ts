export class AppError extends Error {
  constructor(public status: number, public code: string, public params: Record<string, string | number> = {}) {
    super(code);
  }
}
export const fail = (status: number, code: string, params?: Record<string, string | number>): never => {
  throw new AppError(status, code, params);
};
export const notFound = (what = 'not_found') => fail(404, what);
export const forbidden = () => fail(403, 'forbidden');

// Postgres error code, also when wrapped by the query builder.
export const pgCode = (e: unknown): string | undefined => {
  const x = e as { code?: string; cause?: { code?: string } };
  return x?.cause?.code ?? x?.code;
};
