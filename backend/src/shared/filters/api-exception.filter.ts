import {
  Catch,
  HttpException,
  type ArgumentsHost,
  type ExceptionFilter,
} from "@nestjs/common";
export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest();
    const res = ctx.getResponse();
    const status =
      error instanceof ApiFailure
        ? error.status
        : error instanceof HttpException
          ? error.getStatus()
          : 503;
    if (String(req.url).startsWith("/health/")) {
      res.status(status).json({ status: "unavailable" });
      return;
    }
    const known = error instanceof ApiFailure;
    if (
      known &&
      status === 429 &&
      Number.isSafeInteger(error.details.retryAfterSeconds) &&
      Number(error.details.retryAfterSeconds) > 0
    )
      res.setHeader("Retry-After", String(error.details.retryAfterSeconds));
    res.status(status).json({
      success: false,
      error: {
        code: known ? error.code : `HTTP_${status}`,
        message: known
          ? error.message
          : status === 404
            ? "Resource not found."
            : status === 400
              ? "Invalid request."
              : "The service is currently unavailable.",
        details: known ? error.details : {},
      },
      meta: { requestId: req.requestId },
    });
  }
}
