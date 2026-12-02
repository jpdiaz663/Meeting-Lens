import { buildApp } from "./app.js";
import { readPort } from "./config.js";

const host = "127.0.0.1";

const app = buildApp({ logger: true });

try {
  await app.listen({ host, port: readPort(process.env.PORT) });
} catch (error) {
  app.log.error({ err: error }, "server failed to start");
  process.exit(1);
}
