import { describe, expect, it } from "vitest";
import type { Task } from "@/shared/schemas";
import { generateLocalKey } from "./fractional-key";

function makeTask(position: string): Task {
  const now = new Date().toISOString();
  return {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    boardId: "11111111-1111-4111-8111-111111111111",
    title: "Task",
    description: null,
    status: "todo",
    assigneeId: null,
    dueAt: null,
    position,
    fieldVersions: {},
    createdBy: "user-1",
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
}

describe("generateLocalKey", () => {
  it("returns a midpoint key for an empty list", () => {
    expect(generateLocalKey([])).toBe("V");
  });

  it("produces keys strictly after the largest existing position", () => {
    let tasks: Task[] = [];
    for (let i = 0; i < 20; i++) {
      const key = generateLocalKey(tasks);
      for (const task of tasks) {
        expect(task.position < key).toBe(true);
      }
      tasks = [...tasks, makeTask(key)];
    }
  });

  it("handles positions ending in the last alphabet character", () => {
    const key = generateLocalKey([makeTask("z")]);
    expect("z" < key).toBe(true);
  });
});
