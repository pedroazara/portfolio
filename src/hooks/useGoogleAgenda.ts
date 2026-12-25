import { useCallback, useEffect, useRef, useState } from "react";
import {
  connectGoogleAgenda,
  createGoogleAgendaEvent,
  fetchGoogleAgendaEvents,
  fetchGoogleAgendaStatus,
  GoogleAgendaError,
  LiveEvent,
  NewLiveEvent,
} from "../lib/googleAgendaService";

export type GoogleAgendaState = "loading" | "unconfigured" | "disconnected" | "connected" | "error";

export interface AgendaRange {
  from: string;
  to: string;
}

const REFRESH_MS = 5 * 60_000;

/**
 * O último estado visto, para o Hoje montar de novo já com os compromissos
 * (e recarregar por trás) em vez de piscar "carregando" a cada volta.
 */
let lastSeen: { state: GoogleAgendaState; events: LiveEvent[] } | null = null;

/** Depois de desconectar: o Hoje não deve montar com os compromissos de antes. */
export function forgetGoogleAgenda() {
  lastSeen = null;
}

/** Por dia; no dia, os de dia inteiro primeiro e depois por horário. */
const sortEvents = (events: LiveEvent[]) =>
  [...events].sort((a, b) =>
    a.day !== b.day ? a.day.localeCompare(b.day) : a.allDay !== b.allDay ? (a.allDay ? -1 : 1) : (a.start ?? "").localeCompare(b.start ?? ""),
  );

/**
 * Google Agenda ao vivo para a faixa de dias que o calendário mostra (no
 * máximo 63 dias, o limite do servidor). Recarrega a cada 5 minutos, quando
 * a aba volta a ficar visível e quando a faixa muda. Os dias já carregados
 * de outras faixas ficam guardados, para voltar uma semana sem piscar.
 * Com `range` nulo, não consulta nada.
 */
export function useGoogleAgenda(range: AgendaRange | null) {
  const [state, setState] = useState<GoogleAgendaState>(() => lastSeen?.state ?? "loading");
  const [events, setEvents] = useState<LiveEvent[]>(() => lastSeen?.events ?? []);
  useEffect(() => {
    if (state !== "loading") lastSeen = { state, events };
  }, [state, events]);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  // A faixa que já foi lida: antes disso, os compromissos podem ser só os de outra tela.
  const [loadedRange, setLoadedRange] = useState("");
  // Cada carga tem um número; só a mais recente grava. Uma carga antiga que
  // termina depois (a semana mudou no meio) é descartada, nunca a nova.
  const request = useRef(0);
  const from = range?.from ?? null;
  const to = range?.to ?? null;

  const load = useCallback(async () => {
    if (!from || !to) return;
    const id = ++request.current;
    setRefreshing(true);
    try {
      const status = await fetchGoogleAgendaStatus();
      if (id !== request.current) return;
      if (!status.configured) {
        setState("unconfigured");
        return;
      }
      if (!status.connected) {
        setState("disconnected");
        setEvents([]);
        return;
      }
      const loaded = await fetchGoogleAgendaEvents(from, to);
      if (id !== request.current) return;
      setEvents((current) => sortEvents([...current.filter((event) => event.day < from || event.day > to), ...loaded]));
      setLoadedRange(`${from}:${to}`);
      setState("connected");
      setError("");
    } catch (err) {
      if (id !== request.current) return;
      if (err instanceof GoogleAgendaError && err.disconnected) {
        setState("disconnected");
        setEvents([]);
      } else if (err instanceof GoogleAgendaError && err.unconfigured) {
        setState("unconfigured");
      } else {
        setError(err instanceof Error ? err.message : String(err));
        setState((current) => (current === "connected" ? current : "error"));
      }
    } finally {
      if (id === request.current) setRefreshing(false);
    }
  }, [from, to]);

  useEffect(() => {
    if (!from || !to) return;
    void load();
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [from, to, load]);

  // Ao desmontar, nenhuma carga em voo grava mais nada.
  useEffect(() => () => void ++request.current, []);

  const create = async (input: NewLiveEvent) => {
    let event: LiveEvent | null;
    try {
      event = await createGoogleAgendaEvent(input);
    } catch (err) {
      // Pode ter sido criado mesmo com a resposta perdida: relê, para não reservar duas vezes.
      void load();
      throw err;
    }
    if (event) setEvents((current) => sortEvents([...current.filter((item) => item.id !== event.id), event]));
    void load();
  };

  return { state, events, ready: state === "connected" && loadedRange === `${from}:${to}`, error, refreshing, refresh: load, connect: connectGoogleAgenda, create };
}
