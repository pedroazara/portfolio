import { afterEach, describe, expect, it, vi } from "vitest";
import { coalesce } from "../coalesce";

describe("coalesce", () => {
  afterEach(() => vi.useRealTimers());

  it("N avisos seguidos viram uma chamada só, depois do último", () => {
    vi.useFakeTimers();
    const run = vi.fn();
    const notify = coalesce(run, 150);
    for (let index = 0; index < 8; index++) {
      notify();
      vi.advanceTimersByTime(50);
    }
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(150);
    expect(run).toHaveBeenCalledTimes(1);
    notify();
    vi.advanceTimersByTime(150);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("cancel descarta o que estava esperando", () => {
    vi.useFakeTimers();
    const run = vi.fn();
    const notify = coalesce(run, 150);
    notify();
    notify.cancel();
    vi.advanceTimersByTime(500);
    expect(run).not.toHaveBeenCalled();
  });
});
