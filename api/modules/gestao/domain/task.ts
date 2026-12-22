export type TaskStatus =
  | "OPEN"
  | "IN_PROGRESS"
  | "AWAITING_APPROVAL"
  | "APPROVED";

export type TaskPriority = "LOW" | "NORMAL" | "HIGH" | "URGENT";

export type TaskOriginType =
  | "CYCLE_ACTION"
  | "VISIT_RETURN"
  | "REPORT_REVIEW"
  | "TERRITORY_DIVERGENCE";

export const taskStatuses: readonly TaskStatus[] = [
  "OPEN",
  "IN_PROGRESS",
  "AWAITING_APPROVAL",
  "APPROVED",
];

export function isTaskStatus(value: unknown): value is TaskStatus {
  return (
    typeof value === "string" && taskStatuses.includes(value as TaskStatus)
  );
}

export class TaskTransitionConflictError extends Error {
  constructor() {
    super("A atividade mudou de estado e não pode receber esta transição.");
    this.name = "TaskTransitionConflictError";
  }
}

export interface TaskRecord {
  id: string;
  municipalityId: string;
  cycleId: string;
  title: string;
  description: string;
  assigneeId: string;
  createdById: string;
  dueDate: string;
  priority: TaskPriority;
  originType?: TaskOriginType;
  originId?: string;
  status: TaskStatus;
  completedAt?: string;
  approvedAt?: string;
  approvedById?: string;
  reviewNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTaskInput {
  cycleId: string;
  title: string;
  description: string;
  assigneeId: string;
  dueDate: string;
  priority: TaskPriority;
  originType?: TaskOriginType;
  originId?: string;
}

export function canSubmitTask(status: TaskStatus) {
  return status === "OPEN" || status === "IN_PROGRESS";
}
