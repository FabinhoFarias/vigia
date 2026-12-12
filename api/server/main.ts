import "dotenv/config";
import { createApiWithPlugins } from "../bootstrap";
import { mockApiPlugin } from "../backend/composition/api-dependencies";

const port = Number(process.env.API_PORT ?? 4000);
createApiWithPlugins([mockApiPlugin]).listen(port, () => {
  console.log(`API pronta em http://localhost:${port}`);
});
