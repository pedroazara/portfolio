import { describe, expect, it } from "vitest";
import type { AdminTask } from "../adminToolsService";
import type { AdminWorkspaceProject } from "../workspaceProjectsService";
import {
  columnTasks,
  dueLabel,
  projectNickname,
  ideaGroups,
  legacyAsTasks,
  legacyDone,
  legacyDoneBody,
  legacyItems,
  legacyMovedPatch,
  linkTaskPatch,
  moveTo,
  nextPosition,
  nextProjectTask,
  planDrop,
  projectOfTask,
  projectColumn,
  projectTasks,
  recentDone,
  searchIdeas,
  sortProjectTasks,
  splitIdea,
  splitProjects,
  unlinkTaskPatch,
} from "../painelTasks";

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
  it("põe no fim da coluna e ordena cada coluna pela posição", () => {
    expect(nextPosition(board, "done")).toBe(3);
    expect(nextPosition([], "todo")).toBe(0);
    expect(moveTo(board, board[3], "done")).toEqual({ id: "f", status: "done", position: 3 });
    const moved = board.map((item) => (item.id === "a" ? { ...item, status: "doing" as const, position: 1 } : item));
    expect(columnTasks(moved, "doing").map((item) => item.id)).toEqual(["f", "a"]);
    expect(board[0].status).toBe("todo");
  });

  it("lista as feitas mais recentes primeiro, com limite", () => {
    expect(recentDone(board).map((item) => item.id)).toEqual(["d2", "d1", "d3"]);
    expect(recentDone(board, 2)).toHaveLength(2);
  });
});

describe("ideias", () => {
  const note = (id: string, created: string, content: string, title: string | null = null) => ({
    id, title, content, created_at: created, updated_at: created,
  });

  it("separa a primeira linha do resto", () => {
    expect(splitIdea(note("a", "", "\n  Medir vibração \nna colhedora\ncom o ESP32"))).toEqual({
      title: "Medir vibração",
      rest: "na colhedora\ncom o ESP32",
    });
    expect(splitIdea(note("b", "", "Só uma linha"))).toEqual({ title: "Só uma linha", rest: "" });
    expect(splitIdea(note("c", "", "   "))).toEqual({ title: "Ideia sem texto", rest: "" });
    expect(splitIdea(note("d", "", "corpo", "Título antigo"))).toEqual({ title: "Título antigo", rest: "corpo" });
  });

  it("deixa as de mais de 14 dias em Mais antigas, as novas em cima", () => {
    const notes = [
      note("velha", "2026-12-01T12:00:00.000Z", "x"),
      note("nova", "2026-12-23T12:00:00.000Z", "x"),
      note("limite", "2026-12-09T12:00:00.000Z", "x"),
      note("ontem", "2026-12-22T12:00:00.000Z", "x"),
    ];
    const groups = ideaGroups(notes, "2026-12-23");
    expect(groups.recent.map((item) => item.id)).toEqual(["nova", "ontem", "limite"]);
    expect(groups.older.map((item) => item.id)).toEqual(["velha"]);
  });

  it("busca sem acento e com todas as palavras", () => {
    const notes = [note("a", "", "Calibração do sensor"), note("b", "", "Sensor de café"), note("c", "", "Outra coisa")];
    expect(searchIdeas(notes, "calibracao").map((item) => item.id)).toEqual(["a"]);
    expect(searchIdeas(notes, "SENSOR").map((item) => item.id)).toEqual(["a", "b"]);
    expect(searchIdeas(notes, "sensor café").map((item) => item.id)).toEqual(["b"]);
    expect(searchIdeas(notes, "  ")).toHaveLength(3);
  });
});

describe("projetos", () => {
  const project = (patch: Partial<AdminWorkspaceProject> = {}): AdminWorkspaceProject => ({
    id: "p", title: "TCC", goal: "", due_date: null, status: "active", task_ids: [], note_ids: [], link_ids: [],
    next_task_id: null, checklist_items: [], milestones: [], updates: [], created_at: "", updated_at: "", ...patch,
  });
  const tasks = [
    task("sem-data", { position: 1 }),
    task("fazendo", { status: "doing", position: 0 }),
    task("sexta", { due_date: "2026-12-25" }),
    task("vencida", { due_date: "2026-12-20" }),
    task("feita", { status: "done", due_date: "2026-12-01", updated_at: "2026-12-22T12:00:00.000Z" }),
  ];

  it("ordena por data, sem data depois (fazendo antes), feitas no fim, e ignora ids órfãos", () => {
    const own = projectTasks(project({ task_ids: ["feita", "sumiu", "sem-data", "sexta", "fazendo", "vencida"] }), tasks);
    expect(own.map((item) => item.id)).toEqual(["feita", "sem-data", "sexta", "fazendo", "vencida"]);
    expect(sortProjectTasks(own).map((item) => item.id)).toEqual(["vencida", "sexta", "fazendo", "sem-data", "feita"]);
  });

  it("a tarefa da vez é a que está em andamento; sem nenhuma, a pendente de data mais próxima, mesmo com next_task_id antigo", () => {
    const all = ["feita", "sem-data", "sexta", "fazendo", "vencida"];
    expect(nextProjectTask(project({ task_ids: all, next_task_id: "sem-data" }), tasks)?.id).toBe("fazendo");
    expect(nextProjectTask(project({ task_ids: ["feita", "sem-data", "sexta", "vencida"], next_task_id: "sem-data" }), tasks)?.id).toBe("vencida");
    expect(nextProjectTask(project({ task_ids: ["feita", "sumiu"] }), tasks)).toBeUndefined();
    expect(nextProjectTask(project({ task_ids: ["sem-data", "fazendo"] }), tasks)?.id).toBe("fazendo");
  });

  it("separa as colunas do projeto sem trazer tarefas de fora", () => {
    const own = project({ task_ids: ["sexta", "vencida", "feita"] });
    expect(projectColumn(own, tasks, "todo").map((item) => item.id)).toEqual(["vencida", "sexta"]);
    expect(projectColumn(own, tasks, "doing")).toEqual([]);
    expect(projectColumn(own, tasks, "done").map((item) => item.id)).toEqual(["feita"]);
  });

  it("liga e desliga tarefa, zerando a próxima quando era ela", () => {
    expect(linkTaskPatch(project({ task_ids: ["a"] }), "a")).toEqual({ task_ids: ["a"] });
    expect(linkTaskPatch(project({ task_ids: ["a"] }), "b")).toEqual({ task_ids: ["a", "b"] });
    expect(unlinkTaskPatch(project({ task_ids: ["a", "b"], next_task_id: "b" }), "b")).toEqual({ task_ids: ["a"], next_task_id: null });
    expect(unlinkTaskPatch(project({ task_ids: ["a", "b"], next_task_id: "a" }), "b")).toEqual({ task_ids: ["a"] });
    expect(projectOfTask([project({ id: "x", task_ids: ["a"] })], "a")?.id).toBe("x");
  });

  it("escreve o prazo como na lista", () => {
    expect(dueLabel("2026-12-20", "2026-12-23")).toBe("venceu 20 dez");
    expect(dueLabel("2026-11-28", "2026-12-23")).toBe("venceu 28 nov");
    expect(dueLabel("2026-12-23", "2026-12-23")).toBe("vence hoje");
    expect(dueLabel("2026-12-25", "2026-12-23")).toBe("sex 25");
    expect(dueLabel("2027-01-15", "2026-12-23")).toBe("15 jan 2027");
    expect(dueLabel("2026-12-31", "2026-12-23")).toBe("31 dez");
  });

  it("separa abertos por situação e prazo dos concluídos", () => {
    const list = [
      project({ id: "pausa", status: "paused" }),
      project({ id: "sem-prazo" }),
      project({ id: "logo", due_date: "2026-12-24" }),
      project({ id: "feito", status: "completed", updated_at: "2026-12-01T00:00:00Z" }),
      project({ id: "antes", due_date: "2026-12-10" }),
      project({ id: "plano", status: "planned", due_date: "2026-12-01" }),
    ];
    const { open, completed } = splitProjects(list);
    expect(open.map((item) => item.id)).toEqual(["antes", "logo", "sem-prazo", "plano", "pausa"]);
    expect(completed.map((item) => item.id)).toEqual(["feito"]);
  });

  it("converte só os pendentes do checklist antigo e tira só o que foi movido", () => {
    const old = project({
      task_ids: ["t0"],
      milestones: [{ id: "m1", title: "Protótipo", due_date: "2026-12-30", completed: false }],
      checklist_items: [
        { id: "c1", title: "Soldar", completed: true, due_date: null, priority: "high", milestone_id: "m1" },
        { id: "c2", title: "Testar", completed: false, due_date: "2026-12-28", priority: "medium", milestone_id: null },
      ],
    });
    expect(legacyItems(old).map((item) => item.sourceId)).toEqual(["m1", "c1", "c2"]);
    expect(legacyAsTasks(old)).toEqual([
      { sourceId: "m1", source: "milestone", title: "Protótipo", due_date: "2026-12-30", status: "todo" },
      { sourceId: "c2", source: "checklist", title: "Testar", due_date: "2026-12-28", status: "todo" },
    ]);
    expect(legacyDone(old)).toEqual([
      { sourceId: "c1", source: "checklist", title: "Soldar", due_date: null, status: "done" },
    ]);
    // Outra aba acrescentou c3 no meio: ele fica; m1 saiu, então c3 perde a etapa.
    const latest = {
      ...old,
      checklist_items: [...old.checklist_items!, { id: "c3", title: "Novo", completed: false, due_date: null, priority: "low" as const, milestone_id: "m1" }],
    };
    const patch = legacyMovedPatch(
      latest,
      [
        { sourceId: "m1", source: "milestone", taskId: "t1" },
        { sourceId: "c2", source: "checklist", taskId: "t3" },
      ],
      legacyDone(old),
      { id: "u-novo", created_at: "2026-12-23T13:00:00.000Z" },
    );
    expect(patch.task_ids).toEqual(["t0", "t1", "t3"]);
    expect(patch.milestones).toEqual([]);
    expect(patch.checklist_items).toEqual([
      { id: "c3", title: "Novo", completed: false, due_date: null, priority: "low", milestone_id: null },
    ]);
    expect(patch.updates).toEqual([
      { id: "u-novo", body: "Do checklist antigo, já feito: Soldar.", kind: "progress", resolved: false, created_at: "2026-12-23T13:00:00.000Z" },
    ]);
  });

  it("sem itens feitos, o patch não mexe no Registro", () => {
    const old = project({
      checklist_items: [{ id: "c2", title: "Testar", completed: false, due_date: null, priority: "medium", milestone_id: null }],
    });
    const patch = legacyMovedPatch(old, [{ sourceId: "c2", source: "checklist", taskId: "t1" }], [], { id: "x", created_at: "2026-12-23T13:00:00.000Z" });
    expect(patch).not.toHaveProperty("updates");
    expect(legacyDoneBody([{ source: "milestone", title: "Montar" }, { source: "checklist", title: "Soldar" }])).toBe(
      "Do checklist antigo, já feito: Etapa: Montar; Soldar.",
    );
  });
});

describe("projectNickname", () => {
  it("fica com até 14 caracteres em palavras inteiras, sem reticências", () => {
    expect(projectNickname("TCC — metalocenos no bifenileno")).toBe("TCC");
    expect(projectNickname("Estação meteorológica")).toBe("Estação");
    expect(projectNickname("Sensor de café")).toBe("Sensor de café");
    expect(projectNickname("Bancada de espectroscopia óptica")).toBe("Bancada");
    expect(projectNickname("Espectrofotometria")).toBe("Espectrofotom…");
  });
});
