import "./server/load-environment";
import type { IncomingMessage, ServerResponse } from "node:http";
import { buildHostWithPlugins } from "./hosts/full-platform";
import {
  createHybridApiRuntime,
  mockApiPlugin,
} from "./hosts/api-dependencies";

export { createApiWithPlugins } from "./bootstrap";

// Mantém uma única composição Fastify reutilizável nas invocações serverless.
const appPromise = createHybridApiRuntime(() =>
  buildHostWithPlugins([mockApiPlugin]),
);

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
