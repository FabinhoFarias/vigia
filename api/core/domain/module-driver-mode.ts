export type ModuleDriverMode = "mock" | "real";
export type ModuleDriverModes = {
  territorios: ModuleDriverMode;
  campo: ModuleDriverMode;
  estoque: ModuleDriverMode;
  laboratorio: ModuleDriverMode;
  gestao: ModuleDriverMode;
};

export const mockModuleDriverModes: ModuleDriverModes = {
  territorios: "mock",
  campo: "mock",
  estoque: "mock",
  laboratorio: "mock",
  gestao: "mock",
};
