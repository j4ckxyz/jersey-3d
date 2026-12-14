/**
 * The simulated instant. In 'live' mode it tracks the device clock (so the lighting matches the
 * real sky over Jersey right now); in 'manual' mode it is whatever the user set, optionally
 * running at a time-lapse rate.
 */
export class WorldClock {
  mode: 'live' | 'manual' = 'live';
  /** simulated UTC time in ms */
  ms = Date.now();
  /** simulated seconds per real second in manual mode (0 = frozen) */
  rate = 0;
  /** incremented whenever the time jumps discontinuously */
  jumps = 0;

  update(dtSec: number): void {
    if (this.mode === 'live') this.ms = Date.now();
    else this.ms += dtSec * 1000 * this.rate;
  }

  setLive(): void {
    this.mode = 'live';
    this.ms = Date.now();
    this.jumps++;
  }

  setManual(ms: number, rate = this.mode === 'manual' ? this.rate : 0): void {
    this.mode = 'manual';
    this.ms = ms;
    this.rate = rate;
    this.jumps++;
  }

  /** Jersey local wall-clock parts for the simulated instant (Europe/Jersey follows UK rules). */
  localParts(): { year: number; month: number; day: number; hour: number; minute: number; second: number; label: string; offsetMin: number } {
    return jerseyParts(this.ms);
  }
}

const fmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Jersey',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export function jerseyParts(ms: number) {
  const parts = fmt.formatToParts(new Date(ms));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hour = get('hour');
  const minute = get('minute');
  const second = get('second');
  const asUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  const offsetMin = Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const label = `${pad(hour)}:${pad(minute)}`;
  return { year, month, day, hour, minute, second, label, offsetMin };
}

/** UTC ms for a Jersey local date + minutes after local midnight. */
export function jerseyLocalToUtc(year: number, month: number, day: number, minutes: number): number {
  // start from the naive guess and correct by the zone offset at that instant (twice, for DST edges)
  let guess = Date.UTC(year, month - 1, day, 0, 0, 0) + minutes * 60000;
  for (let i = 0; i < 2; i++) {
    const off = jerseyParts(guess).offsetMin;
    guess = Date.UTC(year, month - 1, day, 0, 0, 0) + minutes * 60000 - off * 60000;
  }
  return guess;
}
