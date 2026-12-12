import type { WorkflowRepository } from "../../../application/ports/outbound/workflow-repository";
import { workflowMemoryStore } from "../../../../database/mock/stores/workflow-memory-store";

/** Adapter do repositório em memória dos fluxos administrativos e operacionais. */
export const mockWorkflowRepository: WorkflowRepository = workflowMemoryStore;
