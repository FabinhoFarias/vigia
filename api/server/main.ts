import "dotenv/config";
import { buildHostWithPlugins } from "../hosts/full-platform";
import {
  createHybridApiRuntime,
  mockApiPlugin,
} from "../hosts/api-dependencies";

const port = Number(process.env.API_PORT ?? 4000);

async function iniciarApi() {
  const app = await createHybridApiRuntime(() =>
    buildHostWithPlugins([mockApiPlugin]),
  );
  await app.listen({ port, host: "0.0.0.0" });
  console.log(`API pronta em http://localhost:${port}`);
}

void iniciarApi();
