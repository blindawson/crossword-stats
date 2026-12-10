const files = import.meta.glob('../data/*.csv', { query: '?raw', import: 'default', eager: true });
const pick = (name) => Object.entries(files).find(([path]) => path.endsWith(`/${name}`))?.[1] ?? null;

export const xwstatsCsv = pick('xwstats.csv');
export const globalStatsCsv = pick('xwstats_global_stats.csv');
