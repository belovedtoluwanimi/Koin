/**
 * Domain errors. Messages are written for humans and are safe to show in the UI.
 * Anything that isn't an AppError is treated as unexpected and replaced with a
 * generic message so internals (SQL, stack traces, IDs) never reach the client.
 */
export class AppError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
  ) {
    super(message);
  }
}
export class NotFoundError extends AppError {
  constructor(message = "We couldn't find that. It may have been removed, or you may not have access.") {
    super(message, 404, "not_found");
  }
}
export class ForbiddenError extends AppError {
  constructor(message = "You don't have permission to do that. Ask an administrator if you need access.") {
    super(message, 403, "forbidden");
  }
}
export class UnauthorizedError extends AppError {
  constructor(message = "Please sign in to continue.") {
    super(message, 401, "unauthorized");
  }
}
export class ValidationError extends AppError {
  constructor(
    message: string,
    public readonly fieldErrors?: Record<string, string[]>,
  ) {
    super(message, 400, "invalid");
  }
}
export class LimitError extends AppError {
  constructor(message: string) {
    super(message, 402, "plan_limit");
  }
}
export class RateLimitError extends AppError {
  constructor(message = "Too many attempts. Please wait a moment and try again.") {
    super(message, 429, "rate_limited");
  }
}

export function publicMessage(error: unknown): string {
  if (error instanceof AppError) return error.message;
  return "Something went wrong on our side. Please try again.";
}
