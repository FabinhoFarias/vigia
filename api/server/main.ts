import "dotenv/config";
import { createApiWithPlugins } from "../bootstrap";
import { mockApiPlugin } from "../backend/composition/api-dependencies";

const port = Number(process.env.API_PORT ?? 4000);

async function iniciarApi() {
  const app = await createApiWithPlugins([mockApiPlugin]);
  await app.listen({ port, host: "0.0.0.0" });
  console.log(`API pronta em http://localhost:${port}`);
}

void iniciarApi();
