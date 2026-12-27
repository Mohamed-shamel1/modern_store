import type { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * Wraps an async Express 4 route handler so rejected promises are forwarded
 * cleanly to the global error handler instead of hanging the request (#20).
 */
export function asyncHandler<TReq extends Request = Request>(
  fn: (req: TReq, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req as TReq, res, next)).catch(next);
  };
}
