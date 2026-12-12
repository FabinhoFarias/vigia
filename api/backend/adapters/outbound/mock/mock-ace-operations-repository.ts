import type { AceOperationsRepository } from "../../../application/ports/outbound/ace-operations-repository";
import { aceMemoryStore } from "../../../../database/mock/stores/ace-memory-store";

/** Adapter do repositório em memória que persiste os fluxos de campo do ACE. */
export const mockAceOperationsRepository: AceOperationsRepository =
  aceMemoryStore;
