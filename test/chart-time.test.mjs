import test from 'node:test';
import assert from 'node:assert/strict';
import { TickMarkType as Tick } from 'lightweight-charts';
import { chartTime } from '../web/src/chart-time.js';
import { getLanguage, setLanguage, tr } from '../web/src/i18n.js';
import { message } from '../web/src/translate-message.js';

test('chart axis, crosshair and clock show the same instant in Prague or UTC', () => {
  const ms = Date.parse('2026-12-15T10:44:05Z');
  const prague = chartTime('Europe/Prague', 'cs-CZ');
  const utc = chartTime('UTC', 'cs-CZ');
  assert.equal(prague.clock(ms), '11:44:05');
  assert.equal(prague.tick(ms / 1000, Tick.Time), '11:44');
  assert.equal(prague.tick(ms / 1000, Tick.TimeWithSeconds), '11:44:05');
  assert.match(prague.crosshair(ms / 1000), /11:44:05/);
  assert.equal(utc.tick(ms / 1000, Tick.Time), '10:44');
  assert.match(utc.crosshair(ms / 1000), /10:44:05 UTC/);
});

test('Prague follows DST per candle and the crosshair distinguishes both autumn 02:30 bars', () => {
  const local = chartTime('Europe/Prague', 'en-GB');
  const sec = stamp => Date.parse(stamp) / 1000;
  assert.equal(local.tick(sec('2026-03-29T00:59:59Z'), Tick.TimeWithSeconds), '01:59:59');
  assert.equal(local.tick(sec('2026-03-29T01:00:00Z'), Tick.TimeWithSeconds), '03:00:00');
  const early = sec('2026-10-25T00:30:00Z');
  const late = sec('2026-10-25T01:30:00Z');
  assert.equal(local.tick(early, Tick.Time), '02:30');
  assert.equal(local.tick(late, Tick.Time), '02:30');
  assert.match(local.crosshair(early), /UTC\+2/);
  assert.match(local.crosshair(late), /UTC\+1/);
  const midnight = sec('2026-12-31T23:00:00Z');
  assert.equal(local.tick(midnight, Tick.Time), '00:00');
  assert.equal(local.tick(midnight, Tick.DayOfMonth), '1');
  assert.equal(local.tick(midnight, Tick.Month), 'Jan');
  assert.equal(local.tick(midnight, Tick.Year), '2027');
  assert.match(local.crosshair(midnight), /01\/01\/27/);
  assert.equal(chartTime('UTC', 'en-GB').tick(midnight, Tick.Year), '2026');
});

test('language switching interpolates runtime values after lookup and leaves unknown text intact', () => {
  const original = getLanguage();
  try {
    setLanguage('cs', false);
    assert.equal(tr('Čas na grafech · {0}', tr('Praha')), 'Čas na grafech · Praha');
    assert.equal(message('Virtuální alert: AAPL na 230'), 'Virtuální alert: AAPL na 230');

    setLanguage('en', false);
    assert.equal(tr('Čas na grafech · {0}', tr('Praha')), 'Chart time · Prague');
    assert.equal(message('Virtuální alert: AAPL na 230'), 'Virtual alert: AAPL at 230');
    assert.equal(message('Nedostatek virtuální marže. Zmenši obchod nebo zavři pozici.'), 'Insufficient virtual margin. Reduce order size or close a position.');
    // Unknown external headline / user note must stay untouched.
    assert.equal(message('Federal Reserve issues FOMC statement'), 'Federal Reserve issues FOMC statement');
  } finally {
    setLanguage(original, false);
  }
});
