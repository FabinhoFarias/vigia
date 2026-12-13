import {
  platformModuleCodes,
  type PlatformModuleCode,
} from "../core/domain/module-entitlement";
import type { ModuleDriverModes } from "../core/domain/module-driver-mode";

const environmentKeys: Record<PlatformModuleCode, keyof NodeJS.ProcessEnv> = {
  TERRITORIOS: "MODULE_MODE_TERRITORIOS",
  CAMPO: "MODULE_MODE_CAMPO",
  ESTOQUE: "MODULE_MODE_ESTOQUE",
  LABORATORIO: "MODULE_MODE_LABORATORIO",
  GESTAO: "MODULE_MODE_GESTAO",
};

export function readModuleDriverModes(
  environment: Partial<NodeJS.ProcessEnv> = process.env,
): ModuleDriverModes {
  const modes = {} as ModuleDriverModes;
  for (const code of platformModuleCodes) {
    const key = code.toLocaleLowerCase(
      "pt-BR",
    ) as Lowercase<PlatformModuleCode>;
    const configured = environment[environmentKeys[code]]?.trim().toLowerCase();
    if (configured && configured !== "mock" && configured !== "real") {
      throw new Error(`${environmentKeys[code]} deve ser mock ou real.`);
    }
    modes[key] = configured === "real" ? "real" : "mock";
  }
  return modes;
}
