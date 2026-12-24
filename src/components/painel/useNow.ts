import { useEffect, useState } from "react";

const clock = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Minutos desde a meia-noite em São Paulo (o fuso do `todayKey`). */
export function minutesNow(date = new Date()): number {
  const [hour, minute] = clock.format(date).split(":").map(Number);
  return (hour % 24) * 60 + minute;
}

/** "14:32" a partir dos minutos do dia. */
export function formatMinutes(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** A hora de agora, em minutos do dia; anda de minuto em minuto. */
export function useNowMinutes(): number {
  const [now, setNow] = useState(() => minutesNow());
  useEffect(() => {
    let timer = 0;
    const tick = () => {
      setNow(minutesNow());
      timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
    };
    timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
    return () => window.clearTimeout(timer);
  }, []);
  return now;
}
