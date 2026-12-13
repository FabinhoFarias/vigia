import type { AceOperationsRepository } from "../../../application/ports/outbound/ace-operations-repository";
import {
  InMemoryAceOperationsStore,
  type AceMemoryStoreSeed,
} from "../../../../database/mock/stores/ace-memory-store";

/** Adapter de operações ACE. Cada instância tem estado independente. */
export class InMemoryAceOperationsRepository
  extends InMemoryAceOperationsStore
  implements AceOperationsRepository
{
  constructor(seed: AceMemoryStoreSeed = {}) {
    super(seed);
  }
}
