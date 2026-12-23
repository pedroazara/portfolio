import { describe, expect, it } from "vitest";
import type { AdminTask } from "../adminToolsService";
import { applyMoves, columnTasks, moveTo, nextPosition, planDrop, recentDone } from "../painelTasks";

const task = (id: string, patch: Partial<AdminTask> = {}): AdminTask => ({
  id, title: id, notes: null, status: "todo", position: 0, due_date: null,
  created_at: "2026-12-01T12:00:00.000Z", updated_at: "2026-12-01T12:00:00.000Z", ...patch,
});

const board = [
  task("a", { position: 0 }),
  task("b", { position: 1 }),
  task("c", { position: 2 }),
  task("f", { status: "doing", position: 0 }),
  task("d1", { status: "done", position: 0, updated_at: "2026-11-01T12:00:00.000Z" }),
  task("d2", { status: "done", position: 1, updated_at: "2026-11-20T12:00:00.000Z" }),
  task("d3", { status: "done", position: 2, updated_at: "2026-10-01T12:00:00.000Z" }),
];

describe("planDrop", () => {
  it("reordena dentro da coluna gravando só o que mudou", () => {
    expect(planDrop(board, "c", "a")).toEqual([
      { id: "c", status: "todo", position: 0 },
      { id: "a", status: "todo", position: 1 },
      { id: "b", status: "todo", position: 2 },
    ]);
    expect(planDrop(board, "a", "b")).toEqual([
      { id: "b", status: "todo", position: 0 },
      { id: "a", status: "todo", position: 1 },
    ]);
  });

  it("leva para Fazendo renumerando as duas colunas abertas", () => {
    expect(planDrop(board, "a", "f")).toEqual([
      { id: "b", status: "todo", position: 0 },
      { id: "c", status: "todo", position: 1 },
      { id: "a", status: "doing", position: 0 },
      { id: "f", status: "doing", position: 1 },
    ]);
  });

  it("solta em Feitas gravando só o cartão movido, no fim", () => {
    expect(planDrop(board, "b", "d1")).toEqual([{ id: "b", status: "done", position: 3 }]);
    expect(planDrop(board, "f", "column:done")).toEqual([{ id: "f", status: "done", position: 3 }]);
  });

  it("nunca regrava as feitas que ficaram onde estavam", () => {
    const moves = [planDrop(board, "d2", "a"), planDrop(board, "d1", "d3"), planDrop(board, "a", "column:done")].flat();
    const rewritten = moves.filter((move) => move.id.startsWith("d") && move.id !== "d2");
    expect(rewritten).toEqual([]);
    expect(planDrop(board, "d1", "d3")).toEqual([]);
  });

  it("tira uma feita para A fazer sem mexer nas outras feitas", () => {
    expect(planDrop(board, "d2", "a")).toEqual([
      { id: "d2", status: "todo", position: 0 },
      { id: "a", status: "todo", position: 1 },
      { id: "b", status: "todo", position: 2 },
      { id: "c", status: "todo", position: 3 },
    ]);
  });

  it("ignora soltar em si mesmo ou em lugar desconhecido", () => {
    expect(planDrop(board, "a", "a")).toEqual([]);
    expect(planDrop(board, "a", "nada")).toEqual([]);
  });
});

describe("colunas", () => {
  it("põe no fim da coluna e aplica os movimentos numa cópia", () => {
    expect(nextPosition(board, "done")).toBe(3);
    expect(nextPosition([], "todo")).toBe(0);
    expect(moveTo(board, board[3], "done")).toEqual({ id: "f", status: "done", position: 3 });
    const moved = applyMoves(board, [{ id: "a", status: "doing", position: 1 }]);
    expect(columnTasks(moved, "doing").map((item) => item.id)).toEqual(["f", "a"]);
    expect(board[0].status).toBe("todo");
  });

  it("lista as feitas mais recentes primeiro, com limite", () => {
    expect(recentDone(board).map((item) => item.id)).toEqual(["d2", "d1", "d3"]);
    expect(recentDone(board, 2)).toHaveLength(2);
  });
});
