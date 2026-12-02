import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from "@nestjs/common";
import { map } from "rxjs/operators";
export class ApiResult<T> {
  constructor(
    readonly data: T,
    readonly meta: Record<string, unknown> = {},
  ) {}
}
@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const req = context.switchToHttp().getRequest();
    return next.handle().pipe(
      map((value) =>
        String(req.url).startsWith("/health/")
          ? value
          : {
              success: true,
              data: value instanceof ApiResult ? value.data : value,
              meta: {
                ...(value instanceof ApiResult ? value.meta : {}),
                requestId: req.requestId,
              },
            },
      ),
    );
  }
}
