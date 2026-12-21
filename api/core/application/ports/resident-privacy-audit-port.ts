import type { ResidentAccessAuditEvent } from "../../domain/privacy/resident-privacy-policy";

export interface ResidentPrivacyAuditPort {
  record(event: ResidentAccessAuditEvent): Promise<void>;
}
