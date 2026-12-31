import "./server/load-environment";
import type { IncomingMessage, ServerResponse } from "node:http";
import { buildHostWithPlugins } from "./hosts/full-platform";
import { createHybridApiRuntime } from "./hosts/api-dependencies";

export { createApiWithPlugins } from "./bootstrap";

// Mantém uma composição Fastify reutilizável. O host valida os modos e exige
// os cinco drivers Prisma quando o runtime tem PostgreSQL sem demo explícita.
const appPromise = createHybridApiRuntime(() => buildHostWithPlugins());

const handler = async (request: IncomingMessage, response: ServerResponse) => {
  const currentUrl = new URL(request.url ?? "/", "http://vercel.internal");
  const forwardedPath = currentUrl.searchParams.get("path");
  if (forwardedPath) request.url = forwardedPath;
  else if (request.url?.startsWith("/api"))
    request.url = request.url.slice(4) || "/";
  const app = await appPromise;
  await app.ready();
  app.server.emit("request", request, response);
};

export default handler;
