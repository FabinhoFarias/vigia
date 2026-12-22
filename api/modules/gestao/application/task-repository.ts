import type { CreateTaskInput, TaskRecord, TaskStatus } from "../domain/task";

export interface TaskRepository {
  list(municipalityId: string): Promise<TaskRecord[]>;
  create(
    municipalityId: string,
    actorId: string,
    input: CreateTaskInput,
  ): Promise<TaskRecord>;
  transition(input: {
    municipalityId: string;
    taskId: string;
    actorId: string;
    status: TaskStatus;
    note?: string;
  }): Promise<TaskRecord | null>;
}
