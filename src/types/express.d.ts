import type { BridgeUser } from "../auth/token.js";

declare global {
  namespace Express {
    interface Request {
      user?: BridgeUser;
    }
  }
}
export {};
