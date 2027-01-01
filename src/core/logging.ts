import { LogController } from "fastify";

/**
 * Keeps production logs limited to meaningful application events.
 *
 * Fastify normally logs every request, response, 404 and listening address at
 * info level, which floods the terminal during periodic status polling and
 * quota refreshes. Startup logs one concise ready line from index.ts, and
 * unexpected 500 failures are logged by the app error handler.
 */
export class ProductionLogController extends LogController {
  constructor() {
    super({ disableRequestLogging: true });
  }

  override serverListening(): void {
    // Replaced by the single ready log emitted in src/index.ts.
  }
}
