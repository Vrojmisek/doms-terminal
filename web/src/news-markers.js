export function groupHeadlines(news, symbol, seconds, clearedAt = 0) {
  if (!(seconds > 0)) return [];
  const buckets = new Map();
  for (const item of news) {
    if (!item.symbols?.includes(symbol) || !(item.time > 0) || (clearedAt && item.receivedAt <= clearedAt)) continue;
    const time = Math.floor(item.time / (seconds * 1000)) * seconds;
    if (!buckets.has(time)) buckets.set(time, { time, id: 'news-' + time, items: [] });
    buckets.get(time).items.push(item);
  }
  for (const g of buckets.values()) g.items.sort((a,b) => b.time - a.time);
  return [...buckets.values()].sort((a,b) => a.time - b.time);
}
