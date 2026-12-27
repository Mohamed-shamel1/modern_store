import type { NextFunction, Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { asyncHandler } from './async-handler.js';

describe('asyncHandler (#20)', () => {
  it('forwards rejected promises to Express next(err)', async () => {
    const boom = new Error('boom');
    const next = vi.fn() as NextFunction;
    const handler = asyncHandler(async () => {
      throw boom;
    });

    handler({} as Request, {} as Response, next);
    await new Promise((r) => setTimeout(r, 0));

    expect(next).toHaveBeenCalledWith(boom);
  });
});
