import { getLanguage, tr } from './i18n.js';
import english from './english.js';
import messages from './server-messages.js';

// Translate known simulator/status templates at the display boundary.
// Never translate headlines, user notes or unknown external responses.
const patterns = Object.entries({ ...english, ...messages })
  .filter(([key]) => key.includes('{0}'))
  .map(([key, text]) => ({ parts: key.split(/\{\d+\}/), text }))
  .sort((a, b) => b.parts.join('').length - a.parts.join('').length);

function match(parts, value) {
  if (!value.startsWith(parts[0]) || !value.endsWith(parts.at(-1))) return null;
  let index = parts[0].length;
  const args = [];
  for (let n = 1; n < parts.length; n++) {
    const end = n === parts.length - 1 ? value.length - parts[n].length : value.indexOf(parts[n], index);
    if (end < index) return null;
    args.push(value.slice(index, end));
    index = end + parts[n].length;
  }
  return args;
}

export function message(value, depth = 0) {
  if (getLanguage() !== 'en' || !value || typeof value !== 'string' || depth > 3) return value;
  if (Object.hasOwn(messages, value)) return messages[value];
  if (Object.hasOwn(english, value)) return tr(value);
  for (const { parts, text } of patterns) {
    const args = match(parts, value);
    if (args) return text.replace(/\{(\d+)\}/g, (_, i) => message(args[i], depth + 1));
  }
  return value;
}
