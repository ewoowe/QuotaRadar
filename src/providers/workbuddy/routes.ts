import type { FastifyInstance } from "fastify";
import { sendEnvelope } from "../../core/http.js";
import type { QuotaEnvelope } from "../../core/types.js";
import type { ProviderRuntime } from "../contracts.js";
import { buildWorkBuddySnapshotFromIngest } from "./ingest.js";
import type { QuotaService } from "./service.js";

const INGEST_PATH = "/api/ingest/workbuddy";

function isAllowedIngestOrigin(origin: string | undefined): boolean {
  if (!origin) {
    return true;
  }
  return (
    origin === "https://www.workbuddy.cn" ||
    origin.startsWith("chrome-extension://") ||
    origin.startsWith("moz-extension://") ||
    origin.startsWith("safari-web-extension://")
  );
}

function applyIngestCors(reply: import("fastify").FastifyReply, origin: string | undefined): void {
  if (origin) {
    reply.header("access-control-allow-origin", origin);
    reply.header("vary", "Origin");
  }
}

export function registerWorkBuddyRoutes(
  app: FastifyInstance,
  runtime: ProviderRuntime,
): void {
  const service = runtime.service as QuotaService | undefined;
  if (!service || typeof service.acceptIngestedSnapshot !== "function") {
    return;
  }

  app.options(INGEST_PATH, async (request, reply) => {
    const origin = request.headers.origin;
    if (!isAllowedIngestOrigin(origin)) {
      return reply.status(403).send({ error: "origin_not_allowed" });
    }
    applyIngestCors(reply, origin);
    reply.header("access-control-allow-methods", "POST, OPTIONS");
    reply.header("access-control-allow-headers", "content-type, accept");
    reply.header("access-control-max-age", "600");
    return reply.status(204).send();
  });

  app.post(INGEST_PATH, { bodyLimit: 1_000_000 }, async (request, reply) => {
    const origin = request.headers.origin;
    if (!isAllowedIngestOrigin(origin)) {
      return reply.status(403).send({
        status: "error",
        snapshot: null,
        stale: false,
        cached: false,
        checkedAt: new Date().toISOString(),
        error: { code: "FORBIDDEN_ORIGIN", message: "不接受的请求来源。" },
      } satisfies QuotaEnvelope);
    }
    applyIngestCors(reply, origin);
    try {
      const snapshot = buildWorkBuddySnapshotFromIngest(request.body, new Date());
      return sendEnvelope(reply, service.acceptIngestedSnapshot(snapshot));
    } catch (error) {
      return reply.status(400).send({
        status: "error",
        snapshot: null,
        stale: false,
        cached: false,
        checkedAt: new Date().toISOString(),
        error: {
          code: "WORKBUDDY_INGEST_INVALID",
          message: error instanceof Error ? error.message : "扩展上报数据无法解析。",
        },
      } satisfies QuotaEnvelope);
    }
  });
}
