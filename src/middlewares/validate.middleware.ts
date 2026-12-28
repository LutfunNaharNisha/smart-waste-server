import type { NextFunction, Request, Response } from "express";
import type { ZodTypeAny, z } from "zod";

export const validate =
  (schema: ZodTypeAny) =>
  async (req: Request, _res: Response, next: NextFunction) => {
    try {
      req.body = schema.parse(req.body ?? {}) as z.infer<typeof schema>;
      next();
    } catch (e) {
      next(e);
    }
  };
