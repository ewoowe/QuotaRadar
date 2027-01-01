import type { FastifyReply } from "fastify";
import type { QuotaEnvelope } from "./types.js";

export function sendEnvelope(reply: FastifyReply, envelope: QuotaEnvelope) {
  reply.header("cache-control", "no-store");
  return reply.send(envelope);
}

export function readCookieFromBody(body: unknown): string | null {
  if (!body || typeof body !== "object") {
    return null;
  }
  const cookie = (body as { cookie?: unknown }).cookie;
  return typeof cookie === "string" && cookie.trim() !== "" ? cookie : null;
}

export function readApiKeyFromBody(body: unknown): string | null {
  if (!body || typeof body !== "object") {
    return null;
  }
  const record = body as { apiKey?: unknown; key?: unknown };
  const raw =
    typeof record.apiKey === "string"
      ? record.apiKey
      : typeof record.key === "string"
        ? record.key
        : null;
  return raw !== null && raw.trim() !== "" ? raw : null;
}

export function credentialErrorReply(
  reply: FastifyReply,
  code: string,
  message: string,
): FastifyReply {
  return reply.status(400).send({ ok: false, error: { code, message } });
}
