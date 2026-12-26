import "./server/load-environment";
import postgis from "@prisma/orm-extension-postgis/control";
import {
  defineConfig as ormConfig,
  postgres16,
  postgresDriver,
  prisma7Schema,
} from "@prisma/orm-postgres/config";
import { definePrismaConfig } from "prisma/config";

export default definePrismaConfig({
  orm: ormConfig({
    contract: prisma7Schema("./database/prisma/schema.prisma", {
      requiredCapabilities: [...postgres16, ...postgresDriver],
    }),
    output: "./database/prisma/generated",
    migrations: { dir: "./database/prisma/migrations-v8" },
    db: {
      connection:
        process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL,
    },
    extensions: [postgis],
  }),
});
