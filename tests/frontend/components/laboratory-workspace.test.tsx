import assert from "node:assert/strict";
import { test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LaboratoryWorkspace } from "@/components/laboratorio/laboratory-workspace";

test("laboratório sem amostras mostra indicadores zerados e estado vazio", () => {
  const markup = renderToStaticMarkup(
    React.createElement(LaboratoryWorkspace, {
      initialSamples: [],
      primaryColor: "#006b4f",
      receiveSample: async () => ({ ok: false, message: "sem amostra" }),
      startSampleAnalysis: async () => ({ ok: false, message: "sem amostra" }),
      completeSampleAnalysis: async () => ({
        ok: false,
        message: "sem amostra",
      }),
    }),
  );

  assert.match(markup, /Laboratório entomológico/);
  assert.match(markup, /Amostras/);
  assert.match(
    markup,
    /Ainda não há amostras registradas para esta prefeitura/,
  );
  assert.match(markup, /Nenhuma amostra encontrada para este filtro/);
  assert.equal((markup.match(/>0</g) ?? []).length, 4);
});
