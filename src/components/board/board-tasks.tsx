"use client";

import { useState, type CSSProperties, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { generateLocalKey } from "@/client/fractional-key";
import type { BoardSyncApi } from "@/client/use-board-sync";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  taskStatusSchema,
  type Op,
  type OpResult,
  type Task,
  type TaskStatus,
} from "@/shared/schemas";

const COLUMNS: { status: TaskStatus; label: string; token: string }[] = [
  { status: "todo", label: "Todo", token: "--status-todo" },
  { status: "doing", label: "Doing", token: "--status-doing" },
  { status: "done", label: "Done", token: "--status-done" },
];

function statusLabel(status: TaskStatus): string {
  return status === "todo" ? "Todo" : status === "doing" ? "Doing" : "Done";
}

function statusStyle(status: TaskStatus): CSSProperties {
  const token = `var(--status-${status})`;
  return {
    color: token,
    backgroundColor: `color-mix(in srgb, ${token} 12%, transparent)`,
  };
}

function getInitials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function handleRejected(result: OpResult, fallback: string): boolean {
  if (result.status === "rejected") {
    toast.error(
      result.reason === "invalid"
        ? fallback
        : "Couldn't save that change. Try again"
    );
    return true;
  }
  if (result.status === "conflict") {
    toast.error("That task changed in another tab. Loaded the latest version");
    return true;
  }
  return false;
}

interface MemberSummary {
  userId: string;
  name: string;
  image: string | null;
}

interface BoardTasksProps {
  boardId: string;
  members: MemberSummary[];
  sync: BoardSyncApi;
}

export function BoardTasks({ boardId, members, sync }: BoardTasksProps) {
  const { tasks, synced, status, joinError, submitOp } = sync;
  const [newTitle, setNewTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const memberById = new Map(members.map((m) => [m.userId, m]));
  const newId = () => globalThis.crypto.randomUUID();

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = newTitle.trim();
    if (!title || creating) return;

    setCreating(true);
    const op: Op = {
      opId: newId(),
      boardId,
      taskId: newId(),
      type: "task.create",
      patch: {
        title,
        status: "todo",
        position: generateLocalKey(tasks.filter((t) => t.status === "todo")),
      },
      baseVersions: {},
    };

    try {
      const result = await submitOp(op);
      if (!handleRejected(result, "Couldn't create that task. Try again")) {
        setNewTitle("");
      }
    } finally {
      setCreating(false);
    }
  }

  async function handleStatusChange(task: Task, status_: TaskStatus) {
    if (status_ === task.status) return;
    const op: Op = {
      opId: newId(),
      boardId,
      taskId: task.id,
      type: "task.update",
      patch: { status: status_ },
      baseVersions: { status: task.fieldVersions.status ?? 1 },
    };
    handleRejected(await submitOp(op), "Couldn't move that task. Try again");
  }

  async function handleDelete(task: Task) {
    const op: Op = {
      opId: newId(),
      boardId,
      taskId: task.id,
      type: "task.delete",
      patch: {},
      baseVersions: {},
    };
    handleRejected(await submitOp(op), "Couldn't delete that task. Try again");
  }

  function openEditor(task: Task) {
    setEditing(task);
    setEditTitle(task.title);
  }

  async function handleEditSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const title = editTitle.trim();
    if (!title || savingEdit) return;

    setSavingEdit(true);
    const op: Op = {
      opId: newId(),
      boardId,
      taskId: editing.id,
      type: "task.update",
      patch: { title },
      baseVersions: { title: editing.fieldVersions.title ?? 1 },
    };
    try {
      const result = await submitOp(op);
      if (!handleRejected(result, "Couldn't save that change. Try again")) {
        setEditing(null);
      }
    } finally {
      setSavingEdit(false);
    }
  }

  if (joinError === "not_member") {
    return (
      <Card className="rounded-2xl p-4 text-sm text-muted-foreground">
        You don&apos;t have access to this board
      </Card>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-medium">Tasks</h2>
        <span
          className="inline-flex h-6 items-center rounded-full border border-border px-2.5 text-xs text-muted-foreground"
          role="status"
          aria-live="polite"
        >
          {status === "connected"
            ? "Connected"
            : status === "connecting"
              ? "Connecting"
              : "Disconnected"}
        </span>
      </div>

      <form onSubmit={handleCreate} className="flex gap-2">
        <Input
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="Add a task"
          aria-label="New task title"
          maxLength={200}
          disabled={!synced || status !== "connected"}
          className="h-10 rounded-xl"
        />
        <Button
          type="submit"
          disabled={
            creating || !newTitle.trim() || !synced || status !== "connected"
          }
          className="h-10 rounded-full"
        >
          <Plus className="size-4" />
          Add task
        </Button>
      </form>

      {!synced ? (
        <div className="grid gap-4 md:grid-cols-3">
          {COLUMNS.map((column) => (
            <div key={column.status} className="space-y-3">
              <Skeleton className="h-6 w-24 rounded-full" />
              <Skeleton className="h-24 rounded-2xl" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {COLUMNS.map((column) => {
            const columnTasks = tasks.filter(
              (task) => task.status === column.status
            );
            return (
              <div key={column.status} className="flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-medium">{column.label}</h3>
                  <span className="text-xs text-muted-foreground">
                    {columnTasks.length}
                  </span>
                </div>
                {columnTasks.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-border p-4 text-xs text-muted-foreground">
                    No tasks
                  </p>
                ) : (
                  columnTasks.map((task) => {
                    const assignee = task.assigneeId
                      ? memberById.get(task.assigneeId)
                      : undefined;
                    return (
                      <Card
                        key={task.id}
                        className="gap-2 rounded-2xl p-3"
                        data-task-id={task.id}
                      >
                        <button
                          type="button"
                          onClick={() => openEditor(task)}
                          className="text-left text-sm font-medium hover:underline"
                        >
                          {task.title}
                        </button>
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="inline-flex h-5 items-center rounded-full px-2 text-xs font-medium"
                            style={statusStyle(task.status)}
                          >
                            {statusLabel(task.status)}
                          </span>
                          <div className="flex items-center gap-1">
                            <select
                              value={task.status}
                              aria-label={`Move ${task.title}`}
                              onChange={(e) =>
                                void handleStatusChange(
                                  task,
                                  taskStatusSchema.parse(e.target.value)
                                )
                              }
                              className="h-8 rounded-lg border border-input bg-transparent px-2 text-xs"
                            >
                              {COLUMNS.map((option) => (
                                <option
                                  key={option.status}
                                  value={option.status}
                                >
                                  {statusLabel(option.status)}
                                </option>
                              ))}
                            </select>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Delete ${task.title}`}
                              onClick={() => void handleDelete(task)}
                              className="rounded-full"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </div>
                        </div>
                        {assignee && (
                          <div className="flex items-center gap-2 text-xs text-muted-foreground">
                            <Avatar className="size-5">
                              {assignee.image && (
                                <AvatarImage
                                  src={assignee.image}
                                  alt={assignee.name}
                                />
                              )}
                              <AvatarFallback>
                                {getInitials(assignee.name)}
                              </AvatarFallback>
                            </Avatar>
                            <span>{assignee.name}</span>
                          </div>
                        )}
                      </Card>
                    );
                  })
                )}
              </div>
            );
          })}
        </div>
      )}

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        <DialogContent className="rounded-2xl sm:max-w-md">
          <form onSubmit={handleEditSubmit} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Edit task</DialogTitle>
              <DialogDescription>Update the task title</DialogDescription>
            </DialogHeader>
            <Input
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              aria-label="Task title"
              maxLength={200}
              className="h-10 rounded-xl"
              autoFocus
            />
            <DialogFooter>
              <Button
                type="submit"
                disabled={savingEdit || !editTitle.trim()}
                className="h-10 rounded-full"
              >
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
