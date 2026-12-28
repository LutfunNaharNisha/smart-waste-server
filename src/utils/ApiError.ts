export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export const badRequest = (m = "Bad request") => new ApiError(400, m);
export const unauthorized = (m = "Authentication required") => new ApiError(401, m);
export const forbidden = (m = "You do not have access to this resource") => new ApiError(403, m);
export const notFound = (m = "Resource not found") => new ApiError(404, m);
export const conflict = (m = "Conflict") => new ApiError(409, m);
