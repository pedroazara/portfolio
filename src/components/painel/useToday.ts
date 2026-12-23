import { useEffect, useState } from "react";
import { todayKey } from "../../lib/dailyUpdates";

/** O dia de hoje em São Paulo, que vira sozinho à meia-noite. */
export function useToday(): string {
  const [today, setToday] = useState(() => todayKey());
  useEffect(() => {
    const timer = window.setInterval(() => setToday(todayKey()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return today;
}
