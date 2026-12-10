export const DEFAULT_WATCH_SOUND = 'glass';

export const WATCH_SOUNDS = [
  { id: 'glass', name: 'Skleněné cinknutí', notes: [1047, 1568], gap: 0.09, decay: 0.55 },
  { id: 'bell', name: 'Zvoneček', notes: [1319], gap: 0, decay: 0.9, overtone: 2.76 },
  { id: 'drop', name: 'Kapka', notes: [1760, 1319], gap: 0.07, decay: 0.35 },
  { id: 'marimba', name: 'Marimba', notes: [784, 988, 1175], gap: 0.08, decay: 0.3, wave: 'triangle' },
  { id: 'news', name: 'Stejný jako zprávy' },
  { id: 'off', name: 'Bez zvuku' },
];

export const isWatchSound = (value) => WATCH_SOUNDS.some(({ id }) => id === value);
