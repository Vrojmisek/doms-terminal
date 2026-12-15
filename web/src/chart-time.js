import { TickMarkType as Tick } from 'lightweight-charts';

export const PRAGUE = 'Europe/Prague';
const formats = new Map();

// The data, time scale and marker coordinates always use Unix seconds.
// Only format labels in the selected zone, using the offset at each candle.
export function chartTime(zone, locale) {
  const key = zone + ':' + locale;
  if (formats.has(key)) return formats.get(key);
  const format = options => new Intl.DateTimeFormat(locale, { timeZone: zone, ...options }).format;
  const hm = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
  const hms = { ...hm, second: '2-digit' };
  const clock = format(hms);
  const minute = format(hm);
  const ticks = {
    [Tick.Year]: format({ year: 'numeric' }),
    [Tick.Month]: format({ month: 'short' }),
    [Tick.DayOfMonth]: format({ day: 'numeric' }),
    [Tick.Time]: minute,
    [Tick.TimeWithSeconds]: clock,
  };
  const date = format({ day: '2-digit', month: '2-digit', year: '2-digit' });
  // Keep the UTC notation of the switch in both interface languages.
  const zonedClock = new Intl.DateTimeFormat('en-GB', { ...hms, timeZone: zone, timeZoneName: 'shortOffset' }).format;
  const shortDate = format({ day: '2-digit', month: '2-digit' });
  const result = {
    zone, clock, minute,
    tick: (seconds, type) => ticks[type](seconds * 1000),
    stamp: ms => date(ms) + ' · ' + clock(ms),
    hud: seconds => shortDate(seconds * 1000) + ' ' + minute(seconds * 1000),
    crosshair: seconds => date(seconds * 1000) + ' · ' + zonedClock(seconds * 1000).replace('GMT', 'UTC'),
  };
  formats.set(key, result);
  return result;
}
