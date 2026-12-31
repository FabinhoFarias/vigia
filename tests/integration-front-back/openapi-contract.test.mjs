import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";

const specification = JSON.parse(
  readFileSync(new URL("../../api/openapi-v1.json", import.meta.url), "utf8"),
);
const routeFiles = [
  "../../api/server/routes/auth.routes.ts",
  "../../api/server/routes/admin.routes.ts",
  "../../api/server/routes/health.routes.ts",
  "../../api/modules/territorios/adapters/http/territories.routes.ts",
  "../../api/modules/territorios/adapters/http/properties.routes.ts",
  "../../api/modules/territorios/adapters/http/location-events.routes.ts",
  "../../api/modules/campo/adapters/http/routes.ts",
  "../../api/modules/laboratorio/adapters/http/routes.ts",
  "../../api/modules/estoque/adapters/http/routes.ts",
  "../../api/modules/gestao/adapters/http/planning.routes.ts",
  "../../api/modules/gestao/adapters/http/occurrences.routes.ts",
  "../../api/modules/gestao/adapters/http/reports.routes.ts",
  "../../api/modules/gestao/adapters/http/tasks.routes.ts",
];
const expressSources = routeFiles.map((file) =>
  readFileSync(new URL(file, import.meta.url), "utf8"),
);

function expressPathToOpenApi(path) {
  return path.replace(/:([A-Za-z0-9_]+)/g, "{$1}");
}

describe("contrato OpenAPI da API mockada", () => {
  test("documenta todos os métodos e caminhos montados no Express", () => {
    const mountedRoutes = expressSources.flatMap((source) => {
      const literalRoutes = Array.from(
        source.matchAll(/app\.(get|post|patch|put|delete)\(\s*("[^"]+")/g),
        ([, method, quotedPath]) => [
          method.toUpperCase(),
          expressPathToOpenApi(JSON.parse(quotedPath)),
        ],
      );
      const basePath = source.match(/const base\s*=\s*("[^"]+")/)?.[1];
      if (!basePath) return literalRoutes;

      const base = JSON.parse(basePath);
      const baseRoutes = Array.from(
        source.matchAll(
          /app\.(get|post|patch|put|delete)\(\s*(?:base|`\$\{base\}([^`]*)`)/g,
        ),
        ([, method, suffix = ""]) => [
          method.toUpperCase(),
          expressPathToOpenApi(`${base}${suffix}`),
        ],
      );
      return [...literalRoutes, ...baseRoutes];
    });
    assert.ok(mountedRoutes.length >= 60);

    for (const [method, path] of mountedRoutes) {
      assert.ok(
        specification.paths[path]?.[method.toLowerCase()],
        `OpenAPI não documenta ${method} ${path}`,
      );
    }

    for (const [path, operations] of Object.entries(specification.paths)) {
      for (const method of Object.keys(operations)) {
        assert.ok(
          mountedRoutes.some(
            ([mountedMethod, mountedPath]) =>
              mountedMethod === method.toUpperCase() && mountedPath === path,
          ),
          `OpenAPI anuncia rota não montada: ${method.toUpperCase()} ${path}`,
        );
      }
    }
  });

  test("declara autenticação nas rotas protegidas e exceções explícitas", () => {
    assert.equal(specification.openapi, "3.1.0");
    assert.deepEqual(specification.paths["/health"].get.security, []);
    assert.equal(
      specification.paths["/health"].get.responses["200"].content[
        "application/json"
      ].schema.$ref,
      "#/components/schemas/HealthResponse",
    );
    assert.deepEqual(specification.paths["/v1/auth/login"].post.security, []);
    assert.ok(specification.paths["/v1/{municipalityId}/visitas"].get.security);
    assert.equal(
      specification.components.securitySchemes.BearerAuth.scheme,
      "bearer",
    );
    assert.ok(
      specification.paths["/v1/{municipalityId}/visitas"].get.parameters.some(
        (parameter) =>
          parameter.in === "path" && parameter.name === "municipalityId",
      ),
    );
  });

  test("publica contrato de anexos e erros com correlação", () => {
    const attachment =
      specification.paths["/v1/{municipalityId}/visitas/{id}/anexos"].post;
    const attachmentSchema = specification.components.schemas.AttachmentInput;
    assert.ok(attachment.security);
    assert.deepEqual(attachmentSchema.required, [
      "nome",
      "tipoMime",
      "tamanhoBytes",
      "referenciaExterna",
    ]);
    assert.equal(
      attachmentSchema.properties.tamanhoBytes.maximum,
      5 * 1024 * 1024,
    );
    assert.ok(
      specification.components.schemas.ApiErrorEnvelope.properties.error.required.includes(
        "request_id",
      ),
    );
  });

  test("relaciona DTOs de escrita e filtros de relatório ao OpenAPI", () => {
    const visitInput =
      specification.paths["/v1/{municipalityId}/visitas"].post.requestBody
        .content["application/json"].schema;
    assert.equal(visitInput.$ref, "#/components/schemas/VisitInput");
    const visitSchema = specification.components.schemas.VisitInput;
    assert.deepEqual(visitSchema.required, ["imovelId", "cicloId"]);
    assert.deepEqual(visitSchema.properties.acesso.enum, [
      "REALIZADO",
      "RECUSA",
      "FECHADO",
    ]);
    assert.equal(
      specification.paths["/v1/{municipalityId}/amostras/{id}/resultado"].post
        .requestBody.content["application/json"].schema.$ref,
      "#/components/schemas/SampleResultInput",
    );
    const reportParameters =
      specification.paths["/v1/{municipalityId}/relatorios/diario"].get
        .parameters;
    assert.ok(
      reportParameters.some(
        (parameter) => parameter.in === "query" && parameter.name === "data",
      ),
    );
    assert.ok(
      specification.paths["/v1/{municipalityId}/auth/logout"].post.responses[
        "204"
      ],
    );
    assert.equal(
      "/v1/{municipalityId}/planejamento/ciclos/{id}/publicar" in
        specification.paths &&
        "requestBody" in
          specification.paths[
            "/v1/{municipalityId}/planejamento/ciclos/{id}/publicar"
          ].post,
      false,
    );
  });
});
