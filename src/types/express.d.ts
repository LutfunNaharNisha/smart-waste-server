import type { BridgeUser } from "../auth/token";

declare global {
  namespace Express {
    interface Request {
      user?: BridgeUser;
    }
  }
}
export {};
