import React from "react";
import type { AdminTask } from "../../../lib/adminToolsService";
import { googleEventUrl } from "../../../lib/googleCalendar";
import { eventUrl } from "../../../lib/freeSlots";
import { dayPhrase } from "../../../lib/painelToday";
import type { TaskScope } from "./TaskParts";

/** "reservado qui 24 10:00", ao lado da data da tarefa. */
export function Reservation({ task, scope, link }: { task: AdminTask; scope: TaskScope; link?: boolean }) {
  const event = scope.agenda.reservation(task);
  if (!event) return null;
  return (
    <>
      <span className="pn-mono pn-cad-reserved">
        reservado {dayPhrase(event.day, scope.today)}
        {event.start && ` ${event.start}`}
      </span>
      {link && (
        <a className="pn-link pn-cad-out" href={eventUrl(event)} target="_blank" rel="noopener noreferrer">
          Abrir no Google
        </a>
      )}
    </>
  );
}

/** Os horários livres para a tarefa de agora. */
export default function TaskSlots({ task, scope }: { task: AdminTask; scope: TaskScope }) {
  const { agenda, today } = scope;
  const [first] = agenda.slots;
  const other = (
    <a
      className="pn-link"
      href={googleEventUrl({ title: task.title, date: first?.day ?? today, start: first?.start, end: first?.end })}
      target="_blank"
      rel="noopener noreferrer"
    >
      {agenda.ready ? "Outro horário no Google" : "Abrir no Google"}
    </a>
  );
  return (
    <div className="pn-cad-slots" role="group" aria-label="Reservar horário">
      {agenda.ready ? (
        <>
          <p>{agenda.slots.length ? "Uma hora livre na sua agenda:" : "Nenhuma hora livre nos próximos 7 dias."}</p>
          {agenda.slots.map((slot) => (
            <button
              key={`${slot.day} ${slot.start}`}
              type="button"
              className="pn-button"
              disabled={agenda.busy}
              onClick={() => void agenda.reserve(task, slot)}
            >
              {dayPhrase(slot.day, today)} {slot.start}
              {task.due_date && task.due_date >= today && slot.day > task.due_date && <small>depois da data</small>}
            </button>
          ))}
        </>
      ) : agenda.state === "disconnected" ? (
        <>
          <p>Para sugerir horários, o painel precisa ler a sua agenda.</p>
          <button type="button" className="pn-button" onClick={agenda.connect}>
            Conectar o Google Agenda
          </button>
        </>
      ) : agenda.state === "unconfigured" ? (
        <p>O Google Agenda ainda não foi configurado neste site.</p>
      ) : agenda.state === "error" ? (
        <>
          <p>A agenda não carregou.</p>
          <button type="button" className="pn-button" onClick={agenda.retry}>
            Tentar de novo
          </button>
        </>
      ) : (
        <p>Carregando a agenda…</p>
      )}
      {other}
    </div>
  );
}
