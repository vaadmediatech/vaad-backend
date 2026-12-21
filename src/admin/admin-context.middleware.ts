import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { adminContext } from './admin-context';

/**
 * Gives every request its own context. AdminAccessGuard writes the admin
 * into it, and everything the request does afterwards (such as recording
 * activity) can read it.
 */
@Injectable()
export class AdminContextMiddleware implements NestMiddleware {
  use(_req: Request, _res: Response, next: NextFunction) {
    adminContext.run({}, next);
  }
}
