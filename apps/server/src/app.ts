import { healthStatus } from "@meeting-lens/shared";
import Fastify, { type FastifyInstance } from "fastify";

type AppOptions = {
  logger?: boolean;
};

function readStatusCode(error: unknown): number {
  if (typeof error !== "object" || error === null || !("statusCode" in error)) {
    return 500;
  }

  const { statusCode } = error;

  if (typeof statusCode !== "number" || statusCode < 400 || statusCode > 599) {
    return 500;
  }

  return statusCode;
}

export function buildApp(options: AppOptions = {}): FastifyInstance {
  const app = Fastify({
    logger: options.logger ?? false,
  });

  app.get("/health", () => healthStatus());

  app.setNotFoundHandler((_request, reply) => {
    return reply.status(404).send({ error: "Not found" });
  });

  app.setErrorHandler((error: unknown, request, reply) => {
    request.log.error({ err: error }, "request failed");

    const statusCode = readStatusCode(error);

    if (statusCode >= 500) {
      return reply.status(statusCode).send({ error: "Internal server error" });
    }

    const message = error instanceof Error ? error.message : "Request failed";
    return reply.status(statusCode).send({ error: message });
  });

  return app;
}
