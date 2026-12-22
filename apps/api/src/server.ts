import { env } from "./config.js";
import { createApp, prisma } from "./app.js";

const app = createApp();
const server = app.listen(env.API_PORT, () => {
  console.log(`ORDERO API listening on port ${env.API_PORT}`);
});

let closing = false;
const shutdown = () => {
  if (closing) return;
  closing = true;
  server.close((error) => {
    if (error) {
      console.error("HTTP server shutdown failed.", error);
      process.exitCode = 1;
    }
    void prisma.$disconnect().catch((disconnectError: unknown) => {
      console.error("Database shutdown failed.", disconnectError);
      process.exitCode = 1;
    });
  });
};

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
