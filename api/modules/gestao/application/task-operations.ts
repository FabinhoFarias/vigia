import type { CreateTaskInput, TaskRecord, TaskStatus } from "../domain/task";
import type { TaskRepository } from "./task-repository";

export class TaskOperations {
  constructor(private readonly repository: TaskRepository) {}

  list(municipalityId: string) {
    return this.repository.list(municipalityId);
  }

  create(municipalityId: string, actorId: string, input: CreateTaskInput) {
    return this.repository.create(municipalityId, actorId, input);
  }

  transition(input: {
    municipalityId: string;
    taskId: string;
    actorId: string;
    status: TaskStatus;
    note?: string;
  }): Promise<TaskRecord | null> {
    return this.repository.transition(input);
  }
}
