import React, { useState, useEffect } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import Papa from 'papaparse';

const GLOBAL_STATS_KEY = 'xwstats_global_stats_cache_v1';

const storage = {
  get: (key) => { try { return localStorage.getItem(key); } catch { return null; } },
  set: (key, value) => { try { localStorage.setItem(key, value); } catch { /* storage unavailable */ } },
  remove: (key) => { try { localStorage.removeItem(key); } catch { /* storage unavailable */ } },
};

// With initialCsv the dashboard is read-only: data is embedded, so upload controls are hidden.
const CrosswordAnalysis = ({ initialCsv = null, initialGlobalCsv = null }) => {
  const readOnly = initialCsv != null;
  const [data, setData] = useState(null);
  const [chartData, setChartData] = useState([]);
  const [selectedDay, setSelectedDay] = useState(readOnly ? 'Mo' : 'All');
  const [loading, setLoading] = useState(readOnly);
  const [error, setError] = useState(null);
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth());
  const [darkMode, setDarkMode] = useState(false);
  const [streakCutoff, setStreakCutoff] = useState('2025-09-01');
  const [pasteText, setPasteText] = useState('');
  const [globalStats, setGlobalStats] = useState({});
  const [globalPasteText, setGlobalPasteText] = useState('');
  const [globalStatusMsg, setGlobalStatusMsg] = useState('');
  const [selectedDifficulty, setSelectedDifficulty] = useState('All');
  const [medalMode, setMedalMode] = useState('weekday'); // 'weekday' | 'difficulty'

  const daysOfWeek = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
  const dayNames = {
    'Mo': 'Monday', 'Tu': 'Tuesday', 'We': 'Wednesday',
    'Th': 'Thursday', 'Fr': 'Friday', 'Sa': 'Saturday', 'Su': 'Sunday'
  };
  const dayColors = darkMode
    ? { Mo: '#338ced', Tu: '#e76624', We: '#00a888', Th: '#d28e05', Fr: '#e24d8b', Sa: '#0aac23', Su: '#9887ef' }
    : { Mo: '#257de0', Tu: '#f47230', We: '#00b894', Th: '#f2a600', Fr: '#ee7fac', Sa: '#008a17', Su: '#6a4ce2' };
  const ROLLING_WINDOW = 10;
  const rollingAvg = (times) => {
    const w = times.slice(-ROLLING_WINDOW);
    return w.reduce((a, b) => a + b, 0) / w.length;
  };
  const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const DIFFICULTY_ORDER = ['Very Easy', 'Easy', 'Average', 'Hard', 'Very Hard'];
  const DIFFICULTY_SCORE = {};
  DIFFICULTY_ORDER.forEach((d, i) => { DIFFICULTY_SCORE[d] = i + 1; });

  useEffect(() => {
    if (initialGlobalCsv) {
      Papa.parse(initialGlobalCsv, {
        header: true, dynamicTyping: false, skipEmptyLines: true,
        transformHeader: (h) => h.trim(),
        complete: (results) => mergeGlobalStatsRows(results.data, { persist: false }),
      });
    } else if (!readOnly) {
      const cached = storage.get(GLOBAL_STATS_KEY);
      if (cached) { try { setGlobalStats(JSON.parse(cached)); } catch { /* corrupt cache */ } }
    }
    if (initialCsv) parseCSV(initialCsv);
  }, []);

  const t = darkMode ? {
    page: 'bg-gray-950',
    card: 'bg-gray-900 text-gray-100',
    textPrimary: 'text-gray-100',
    textSecondary: 'text-gray-400',
    border: 'border-gray-700',
    subtleBg: 'bg-gray-800',
    inactiveBtn: 'bg-gray-800 text-gray-200 hover:bg-gray-700',
    activeDayBtn: 'bg-gray-100 text-gray-900',
    tableBorder: 'border-gray-700',
    greenCell: 'bg-emerald-900/60 border border-emerald-600',
    redCell: 'bg-orange-900/60 border border-orange-600',
    neutralCell: 'bg-gray-900 border border-gray-700',
    emptyCell: 'bg-gray-950',
    inputBg: 'bg-gray-800 border-gray-600 text-gray-100'
  } : {
    page: 'bg-gray-50',
    card: 'bg-white text-gray-800',
    textPrimary: 'text-gray-800',
    textSecondary: 'text-gray-600',
    border: 'border-gray-200',
    subtleBg: 'bg-gray-100',
    inactiveBtn: 'bg-white text-gray-700 hover:bg-gray-100',
    activeDayBtn: 'bg-gray-800 text-white',
    tableBorder: 'border-gray-200',
    greenCell: 'bg-emerald-100 border border-emerald-400',
    redCell: 'bg-orange-100 border border-orange-400',
    neutralCell: 'bg-white border border-gray-200',
    emptyCell: 'bg-gray-50',
    inputBg: 'bg-white border-gray-300 text-gray-800'
  };

  const parseBool = (v) => {
    if (v === true) return true;
    if (typeof v !== 'string') return false;
    const s = v.trim().toLowerCase();
    return s === 'true' || s === 'yes' || s === '1';
  };

  const parseCsvDate = (dateStr) => {
    if (!dateStr) return null;
    const trimmed = dateStr.toString().trim();
    const parts = trimmed.split(/[\/\-]/);
    if (parts.length === 3) {
      let [a, b, c] = parts.map(p => parseInt(p, 10));
      if (!isNaN(a) && !isNaN(b) && !isNaN(c)) {
        if (c > 31) return new Date(c, a - 1, b);
        else if (a > 31) return new Date(a, b - 1, c);
      }
    }
    const fallback = new Date(trimmed);
    return isNaN(fallback.getTime()) ? null : fallback;
  };

  const parseTimeToSeconds = (str) => {
    if (!str) return null;
    const parts = str.toString().trim().split(':').map(Number);
    if (parts.some(isNaN)) return null;
    if (parts.length === 3) {
      // xwstats sometimes exports an already-MM:SS median with a spurious trailing
      // ":00" rather than a true H:MM:SS value (a daily median is never an hour+).
      // Treat the first two parts as minutes:seconds and drop the extra component.
      return parts[0] * 60 + parts[1];
    }
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return null;
  };

  const isDailyPuzzle = (row) => {
    const raw = row['Puzzle Type'] ?? row['puzzle type'] ?? row.puzzleType;
    // Older xwstats exports have no Puzzle Type column and contain only daily puzzles.
    if (raw === undefined) return true;
    return raw.toString().trim().toLowerCase() === 'daily';
  };

  const detectCheat = (row) => {
    const checksRaw = row['Checks'] ?? row['checks'];
    const revealsRaw = row['Reveals'] ?? row['reveals'];
    if (checksRaw !== undefined || revealsRaw !== undefined) {
      const checks = parseFloat(checksRaw);
      const reveals = parseFloat(revealsRaw);
      return (!isNaN(checks) && checks > 0) || (!isNaN(reveals) && reveals > 0);
    }
    return Object.keys(row).some(key => {
      const lk = key.toLowerCase();
      if (lk.includes('cheat') || lk.includes('reveal') || lk.includes('check')) return parseBool(row[key]);
      return false;
    });
  };

  const pad2 = (n) => String(n).padStart(2, '0');
  const toDateKey = (dateObj) => `${dateObj.getFullYear()}-${pad2(dateObj.getMonth() + 1)}-${pad2(dateObj.getDate())}`;
  const dateUTC = (dateObj) => Date.UTC(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());

  const sortDifficulties = (arr) => {
    const known = DIFFICULTY_ORDER.filter(d => arr.includes(d));
    const unknown = arr.filter(d => !DIFFICULTY_ORDER.includes(d)).sort();
    return [...known, ...unknown];
  };

  const avgDifficultyFromCounts = (counts) => {
    const entries = Object.entries(counts || {});
    if (entries.length === 0) return null;
    let totalCount = 0, weightedSum = 0;
    entries.forEach(([diff, cnt]) => {
      const score = DIFFICULTY_SCORE[diff];
      if (score) { totalCount += cnt; weightedSum += score * cnt; }
    });
    return totalCount > 0 ? weightedSum / totalCount : null;
  };

  const TimeDot = ({ cx, cy, payload, r = 2 }) => {
    const pointDay = (payload?.day || '').trim();
    const color = selectedDay === 'All' ? (dayColors[pointDay] || dayColors.Mo) : dayColors[selectedDay];
    return <circle cx={cx} cy={cy} r={r} fill={color} stroke={color} />;
  };

  const addPolynomialFit = (points, degree = 2) => {
    if (!points || points.length < 3 || degree !== 2) return points.map(p => ({ ...p, bestFitPoly: null }));
    const xs = points.map(p => Number(p.index));
    const ys = points.map(p => Number(p.time));
    const n = xs.length;
    let S0 = n, S1 = 0, S2 = 0, S3 = 0, S4 = 0, T0 = 0, T1 = 0, T2 = 0;
    for (let i = 0; i < n; i++) {
      const x = xs[i], y = ys[i];
      const x2 = x * x, x3 = x2 * x, x4 = x2 * x2;
      S1 += x; S2 += x2; S3 += x3; S4 += x4;
      T0 += y; T1 += x * y; T2 += x2 * y;
    }
    const A = [[S0, S1, S2],[S1, S2, S3],[S2, S3, S4]];
    const bvec = [T0, T1, T2];
    const aug = A.map((row, i) => [...row, bvec[i]]);
    const m = 3;
    for (let col = 0; col < m; col++) {
      let pivot = col;
      for (let r = col + 1; r < m; r++) { if (Math.abs(aug[r][col]) > Math.abs(aug[pivot][col])) pivot = r; }
      if (Math.abs(aug[pivot][col]) < 1e-12) {
        const meanY = T0 / n;
        return points.map(p => ({ ...p, bestFitPoly: meanY }));
      }
      if (pivot !== col) { const tmp = aug[col]; aug[col] = aug[pivot]; aug[pivot] = tmp; }
      const pv = aug[col][col];
      for (let c = col; c <= m; c++) aug[col][c] /= pv;
      for (let r = col + 1; r < m; r++) {
        const factor = aug[r][col];
        for (let c = col; c <= m; c++) aug[r][c] -= factor * aug[col][c];
      }
    }
    const sol = new Array(m).fill(0);
    for (let r = m - 1; r >= 0; r--) {
      let s = aug[r][m];
      for (let c = r + 1; c < m; c++) s -= aug[r][c] * sol[c];
      sol[r] = s;
    }
    const [a, b, c] = sol;
    return points.map(p => ({ ...p, bestFitPoly: a + b * Number(p.index) + c * Math.pow(Number(p.index), 2) }));
  };

  const handleFileUpload = (event) => {
    const file = event.target.files[0];
    if (!file) return;
    setLoading(true);
    setError(null);
    const reader = new FileReader();
    reader.onload = (e) => parseCSV(e.target.result);
    reader.onerror = () => { setError('Error reading file'); setLoading(false); };
    reader.readAsText(file);
  };

  const parseCSV = (csvText) => {
    Papa.parse(csvText, {
      header: true,
      dynamicTyping: false,
      skipEmptyLines: true,
      transformHeader: (header) => header.trim(),
      complete: (results) => {
        if (results.errors.length > 0) console.error('Parse errors:', results.errors);
        processData(results.data);
      },
      error: (error) => { setError('Error parsing CSV: ' + error.message); setLoading(false); }
    });
  };

  const mergeGlobalStatsRows = (rows, { persist = true } = {}) => {
    const newMap = {};
    rows.forEach(r => {
      const dateStr = r.date || r.Date;
      if (!dateStr) return;
      const d = parseCsvDate(dateStr);
      if (!d) return;
      const key = toDateKey(d);
      newMap[key] = {
        difficulty: (r.difficulty || '').trim() || null,
        medianSeconds: parseTimeToSeconds(r.median_solve_time),
        medianSolveTimeStr: r.median_solve_time || null,
        medianSolverComparison: r.median_solver_comparison || null,
      };
    });
    setGlobalStats(prev => {
      const merged = { ...prev, ...newMap };
      if (persist) storage.set(GLOBAL_STATS_KEY, JSON.stringify(merged));
      setGlobalStatusMsg(`Loaded ${Object.keys(newMap).length} new/updated day(s). Total cached: ${Object.keys(merged).length}.`);
      return merged;
    });
  };

  const handleGlobalFileUpload = (event) => {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      Papa.parse(e.target.result, {
        header: true, dynamicTyping: false, skipEmptyLines: true,
        transformHeader: (h) => h.trim(),
        complete: (results) => mergeGlobalStatsRows(results.data),
        error: (err) => setGlobalStatusMsg('Error parsing file: ' + err.message)
      });
    };
    reader.readAsText(file);
  };

  const handleGlobalPasteLoad = () => {
    if (!globalPasteText.trim()) return;
    Papa.parse(globalPasteText, {
      header: true, dynamicTyping: false, skipEmptyLines: true,
      transformHeader: (h) => h.trim(),
      complete: (results) => { mergeGlobalStatsRows(results.data); setGlobalPasteText(''); },
      error: (err) => setGlobalStatusMsg('Error parsing pasted data: ' + err.message)
    });
  };

  const clearGlobalStatsCache = () => {
    setGlobalStats({});
    setGlobalStatusMsg('Cache cleared.');
    storage.remove(GLOBAL_STATS_KEY);
  };

  const buildCalendarInfo = (dailyRowsAll) => {
    const rows = [...dailyRowsAll].sort((a, b) => parseCsvDate(a['Puzzle Date']) - parseCsvDate(b['Puzzle Date']));
    const history = {};
    const calendarMap = {};
    const monthlyStatsMap = {};
    const sequence = [];
    let minDateObj = null, maxDateObj = null;

    rows.forEach(row => {
      const dateStr = row['Puzzle Date'] || row['puzzle date'] || row.puzzleDate;
      if (!dateStr) return;
      const dateObj = parseCsvDate(dateStr);
      if (!dateObj) return;
      const key = toDateKey(dateObj);

      if (!minDateObj || dateObj < minDateObj) minDateObj = dateObj;
      if (!maxDateObj || dateObj > maxDateObj) maxDateObj = dateObj;

      const dow = (row['Day of Week'] || row['day of week'] || row.dayOfWeek || '').trim();
      const solved = parseBool(row.Solved || row.solved);
      const excluded = parseBool(row.Excluded || row.excluded);
      const cheated = detectCheat(row);
      const adjustedTime = row['Adjusted Time'] || row['adjusted time'] || row.adjustedTime;
      const time = parseFloat(adjustedTime);
      const hasValidTime = !isNaN(time);

      const monthKey = `${dateObj.getFullYear()}-${pad2(dateObj.getMonth() + 1)}`;
      if (!monthlyStatsMap[monthKey]) {
        monthlyStatsMap[monthKey] = {
          year: dateObj.getFullYear(), month: dateObj.getMonth(),
          label: `${monthNames[dateObj.getMonth()]} ${dateObj.getFullYear()}`,
          green: 0, red: 0, medals: 0, notCompleted: 0
        };
      }
      if (!solved || excluded) monthlyStatsMap[monthKey].notCompleted += 1;

      if (!solved || excluded || !hasValidTime) {
        calendarMap[key] = { date: key, dow, solved: false, cheated, time: null, colorCategory: null, medal: null };
        sequence.push({ date: key, dateObj, category: 'none' });
        return;
      }

      const priorTimes = history[dow] || [];
      const window_ = priorTimes.slice(-10);
      let colorCategory = null, avg = null, pctDiff = null;
      if (window_.length > 0) {
        avg = window_.reduce((a, b) => a + b, 0) / window_.length;
        pctDiff = (time - avg) / avg;
        if (pctDiff <= -0.20) colorCategory = 'green';
        else if (pctDiff >= 0.20) colorCategory = 'red';
      }

      const countFaster = priorTimes.filter(x => x < time).length;
      const rank = countFaster + 1;
      let medal = null;
      if (rank === 1) medal = 'gold'; else if (rank === 2) medal = 'silver'; else if (rank === 3) medal = 'bronze';

      calendarMap[key] = { date: key, dow, solved: true, cheated, time, colorCategory, medal, avg, pctDiff, rank, windowSize: window_.length };
      sequence.push({ date: key, dateObj, category: colorCategory || 'white' });

      if (colorCategory === 'green') monthlyStatsMap[monthKey].green += 1;
      if (colorCategory === 'red') monthlyStatsMap[monthKey].red += 1;
      if (medal) monthlyStatsMap[monthKey].medals += 1;

      history[dow] = [...priorTimes, time];
    });

    if (minDateObj && maxDateObj) {
      let cursor = new Date(minDateObj.getFullYear(), minDateObj.getMonth(), 1);
      const endCursor = new Date(maxDateObj.getFullYear(), maxDateObj.getMonth(), 1);
      while (cursor <= endCursor) {
        const y = cursor.getFullYear(), m = cursor.getMonth();
        const monthKey = `${y}-${pad2(m + 1)}`;
        if (!monthlyStatsMap[monthKey]) {
          monthlyStatsMap[monthKey] = { year: y, month: m, label: `${monthNames[m]} ${y}`, green: 0, red: 0, medals: 0, notCompleted: 0 };
        }
        const daysInMonth = new Date(y, m + 1, 0).getDate();
        for (let d = 1; d <= daysInMonth; d++) {
          const dObj = new Date(y, m, d);
          if (dObj < minDateObj || dObj > maxDateObj) continue;
          const key = toDateKey(dObj);
          if (!calendarMap[key]) monthlyStatsMap[monthKey].notCompleted += 1;
        }
        cursor.setMonth(cursor.getMonth() + 1);
      }
    }

    return { map: calendarMap, monthlyStats: monthlyStatsMap, sequence };
  };

  const longestStreak = (sequence, matchFn) => {
    const oneDayMs = 24 * 3600 * 1000;
    let best = { length: 0, start: null, end: null };
    let curLen = 0, curStart = null, prevDateObj = null;
    sequence.forEach(item => {
      const isMatch = matchFn(item.category);
      if (isMatch) {
        if (curLen > 0 && prevDateObj && (dateUTC(item.dateObj) - dateUTC(prevDateObj) === oneDayMs)) curLen++;
        else { curLen = 1; curStart = item.date; }
        if (curLen > best.length) best = { length: curLen, start: curStart, end: item.date };
      } else { curLen = 0; curStart = null; }
      prevDateObj = item.dateObj;
    });
    return best;
  };

  const computeAllStreaks = (sequence) => ({
    green: longestStreak(sequence, c => c === 'green'),
    red: longestStreak(sequence, c => c === 'red'),
    white: longestStreak(sequence, c => c === 'white'),
    noGreen: longestStreak(sequence, c => c !== 'green'),
    noRed: longestStreak(sequence, c => c !== 'red'),
    noWhite: longestStreak(sequence, c => c !== 'white'),
  });

  const processData = (rawData) => {
    const dailyRowsAll = rawData.filter(isDailyPuzzle);
    const validData = dailyRowsAll.filter(row => {
      const solved = parseBool(row.Solved || row.solved);
      const excluded = parseBool(row.Excluded || row.excluded);
      const adjustedTime = row['Adjusted Time'] || row['adjusted time'] || row.adjustedTime;
      const hasTime = adjustedTime && !isNaN(parseFloat(adjustedTime));
      const dayOfWeek = row['Day of Week'] || row['day of week'] || row.dayOfWeek;
      const hasDay = dayOfWeek && dayOfWeek.trim();
      return solved && hasTime && hasDay && !excluded;
    });

    if (validData.length === 0) {
      setError('No valid "Daily" puzzle data found in CSV. Check console for details.');
      setLoading(false);
      return;
    }

    validData.sort((a, b) => parseCsvDate(a['Puzzle Date']) - parseCsvDate(b['Puzzle Date']));

    const dayAverages = {};
    daysOfWeek.forEach(day => { dayAverages[day] = { sum: 0, count: 0, values: [], allTimes: [] }; });

    validData.forEach((entry, idx) => {
      const day = (entry['Day of Week'] || entry['day of week'] || entry.dayOfWeek || '').trim();
      const adjustedTime = entry['Adjusted Time'] || entry['adjusted time'] || entry.adjustedTime;
      const time = parseFloat(adjustedTime);
      if (dayAverages[day] && !isNaN(time)) {
        dayAverages[day].sum += time;
        dayAverages[day].count += 1;
        const runningAvg = dayAverages[day].sum / dayAverages[day].count;
        dayAverages[day].values.push({
          date: entry['Puzzle Date'] || entry['puzzle date'] || entry.puzzleDate,
          time, runningAvg, globalIndex: idx,
          constructor: entry.Constructor || entry.constructor || 'Unknown'
        });
        dayAverages[day].allTimes.push(time);
      }
    });

    const calendarInfo = buildCalendarInfo(dailyRowsAll);

    setData({ raw: validData, averages: dayAverages, calendar: calendarInfo });
    prepareChartData(validData, dayAverages, readOnly ? 'Mo' : 'All');

    const lastDate = parseCsvDate(validData[validData.length - 1]['Puzzle Date']);
    if (lastDate) { setCalYear(lastDate.getFullYear()); setCalMonth(lastDate.getMonth()); }

    setLoading(false);
  };

  const prepareChartData = (rawData, dayAverages, filterDay) => {
    const filtered = filterDay === 'All' ? rawData : rawData.filter(d => (d['Day of Week'] || d['day of week'] || d.dayOfWeek) === filterDay);

    if (filterDay === 'All') {
      const allPoints = [];
      const dayTimes = {};
      daysOfWeek.forEach(d => { dayTimes[d] = []; });
      filtered.forEach((entry, idx) => {
        const day = (entry['Day of Week'] || entry['day of week'] || entry.dayOfWeek || '').trim();
        const time = parseFloat(entry['Adjusted Time'] || entry['adjusted time'] || entry.adjustedTime);
        const date = entry['Puzzle Date'] || entry['puzzle date'] || entry.puzzleDate;
        const parsedDate = parseCsvDate(date);
        if (dayTimes[day]) {
          dayTimes[day].push(time);
          const point = { date, dateObj: parsedDate ? parsedDate.getTime() : null, day, time, index: idx + 1, constructor: entry.Constructor || entry.constructor || 'Unknown' };
          daysOfWeek.forEach(d => { if (dayTimes[d].length > 0) point[`runningAvg_${d}`] = rollingAvg(dayTimes[d]); });
          allPoints.push(point);
        }
      });
      setChartData(allPoints);
    } else {
      const times = [];
      const chartPoints = filtered.map((entry, idx) => {
        const day = (entry['Day of Week'] || entry['day of week'] || entry.dayOfWeek || '').trim();
        const time = parseFloat(entry['Adjusted Time'] || entry['adjusted time'] || entry.adjustedTime);
        const date = entry['Puzzle Date'] || entry['puzzle date'] || entry.puzzleDate;
        const parsedDate = parseCsvDate(date);
        times.push(time);
        return {
          date, dateObj: parsedDate ? parsedDate.getTime() : null, day,
          time, runningAvg: rollingAvg(times),
          index: idx + 1, constructor: entry.Constructor || entry.constructor || 'Unknown'
        };
      });
      setChartData(addPolynomialFit(chartPoints, 2));
    }
  };

  const handleDayFilter = (day) => { setSelectedDay(day); if (data) prepareChartData(data.raw, data.averages, day); };

  const formatTime = (seconds) => {
    if (!seconds) return '0:00';
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.round(seconds % 60);
    return hours > 0 ? `${hours}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}` : `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const medalEmoji = (medal) => medal === 'gold' ? '🥇' : medal === 'silver' ? '🥈' : medal === 'bronze' ? '🥉' : null;

  const goToPrevMonth = () => { if (calMonth === 0) { setCalMonth(11); setCalYear(y => y - 1); } else setCalMonth(m => m - 1); };
  const goToNextMonth = () => { if (calMonth === 11) { setCalMonth(0); setCalYear(y => y + 1); } else setCalMonth(m => m + 1); };

  // Difficulty-conditioned rank/medal (per weekday+difficulty combo), personal bests, and occurrence counts
  const computeGlobalDifficultyInsights = () => {
    const perDateInfo = {};
    const perComboBest = {};
    const comboCounts = {};
    const monthlyDifficultyCounts = {};
    const history = {};
    const hasGlobal = Object.keys(globalStats).length > 0;
    if (!data?.raw || !hasGlobal) return { perDateInfo, perComboBest, comboCounts, monthlyDifficultyCounts };

    data.raw.forEach(entry => {
      const dateStr = entry['Puzzle Date'] || entry['puzzle date'] || entry.puzzleDate;
      const d = parseCsvDate(dateStr);
      if (!d) return;
      const dKey = toDateKey(d);
      const g = globalStats[dKey];
      if (!g || !g.difficulty) return;
      const dow = (entry['Day of Week'] || entry['day of week'] || entry.dayOfWeek || '').trim();
      const time = parseFloat(entry['Adjusted Time'] || entry['adjusted time'] || entry.adjustedTime);
      if (isNaN(time)) return;
      const comboKey = `${dow}|${g.difficulty}`;

      const monthKey = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
      if (!monthlyDifficultyCounts[monthKey]) monthlyDifficultyCounts[monthKey] = {};
      monthlyDifficultyCounts[monthKey][g.difficulty] = (monthlyDifficultyCounts[monthKey][g.difficulty] || 0) + 1;

      comboCounts[comboKey] = (comboCounts[comboKey] || 0) + 1;

      const priorTimes = history[comboKey] || [];
      const countFaster = priorTimes.filter(x => x < time).length;
      const rank = countFaster + 1;
      let medal = null;
      if (rank === 1) medal = 'gold'; else if (rank === 2) medal = 'silver'; else if (rank === 3) medal = 'bronze';

      perDateInfo[dKey] = { difficulty: g.difficulty, dow, rank, medal };

      if (!perComboBest[comboKey] || time < perComboBest[comboKey].seconds) {
        perComboBest[comboKey] = { seconds: time, date: dKey };
      }

      history[comboKey] = [...priorTimes, time];
    });

    return { perDateInfo, perComboBest, comboCounts, monthlyDifficultyCounts };
  };

  const DaySwatch = ({ day }) => (
    <span className="inline-block w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: dayColors[day] }} />
  );

  const DarkModeToggle = () => (
    <button onClick={() => setDarkMode(d => !d)}
      className={`px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium border ${darkMode ? 'border-gray-600 bg-gray-800 text-gray-100 hover:bg-gray-700' : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-100'}`}>
      {darkMode ? '☀️ Light' : '🌙 Dark'}
    </button>
  );

  if (!data && !loading && !error) {
    return (
      <div className={`flex items-center justify-center min-h-screen p-3 ${t.page}`}>
        <div className={`p-6 sm:p-8 rounded-lg shadow-lg max-w-md w-full ${t.card}`}>
          <div className="flex justify-end mb-4"><DarkModeToggle /></div>
          <h2 className={`text-xl sm:text-2xl font-bold mb-4 ${t.textPrimary}`}>Upload Crossword Data</h2>
          <p className={`text-sm mb-4 ${t.textSecondary}`}>
            Please upload your xwstats.csv file to visualize your crossword solve times. Only rows where "Puzzle Type" is "Daily" will be used.
          </p>
          <label className="block mb-5">
            <span className="sr-only">Choose CSV file</span>
            <input type="file" accept=".csv" onChange={handleFileUpload}
              className="block w-full text-xs sm:text-sm file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-xs sm:file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 cursor-pointer" />
          </label>
          <div className={`text-xs mb-2 ${t.textSecondary}`}>
            File picker not working (common on mobile)? Copy your CSV file's contents and paste them below instead:
          </div>
          <textarea value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder="Paste CSV contents here..." rows={6}
            className={`w-full text-xs p-2 rounded border mb-2 ${t.inputBg}`} />
          <button onClick={() => { if (pasteText.trim()) { setLoading(true); setError(null); parseCSV(pasteText); } }}
            disabled={!pasteText.trim()}
            className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm disabled:opacity-40 disabled:cursor-not-allowed">
            Load Pasted Data
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return <div className={`flex items-center justify-center min-h-screen ${t.page}`}><div className={`text-lg sm:text-xl font-semibold ${t.textPrimary}`}>Loading crossword data...</div></div>;
  }

  if (error) {
    return (
      <div className={`flex items-center justify-center min-h-screen p-3 ${t.page}`}>
        <div className={`p-6 sm:p-8 rounded-lg shadow-lg max-w-md w-full ${t.card}`}>
          <div className="text-lg sm:text-xl font-semibold text-red-500 mb-4">Error: {error}</div>
          {!readOnly && <button onClick={() => { setError(null); setData(null); }} className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm">Try Again</button>}
        </div>
      </div>
    );
  }

  const calMap = data?.calendar?.map || {};
  const firstOfMonth = new Date(calYear, calMonth, 1);
  const startDow = firstOfMonth.getDay();
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();

  const gridCells = [];
  for (let i = 0; i < startDow; i++) gridCells.push(null);
  for (let d = 1; d <= daysInMonth; d++) gridCells.push(d);
  while (gridCells.length % 7 !== 0) gridCells.push(null);

  const dateKeyFor = (day) => `${calYear}-${pad2(calMonth + 1)}-${pad2(day)}`;

  const realNow = new Date();
  const currentMonthKey = `${realNow.getFullYear()}-${pad2(realNow.getMonth() + 1)}`;
  const hasGlobalStats = Object.keys(globalStats).length > 0;

  const { perDateInfo: difficultyPerDateInfo, perComboBest, comboCounts, monthlyDifficultyCounts } = computeGlobalDifficultyInsights();

  // Average difficulty across ALL days in a month (not just ones you solved) — built
  // straight from globalStats, independent of your personal completion status.
  const monthlyDifficultyCountsAll = {};
  Object.entries(globalStats).forEach(([dateKey, g]) => {
    if (!g.difficulty) return;
    const monthKey = dateKey.slice(0, 7);
    if (!monthlyDifficultyCountsAll[monthKey]) monthlyDifficultyCountsAll[monthKey] = {};
    monthlyDifficultyCountsAll[monthKey][g.difficulty] = (monthlyDifficultyCountsAll[monthKey][g.difficulty] || 0) + 1;
  });

  // Build monthly summary WITHOUT mutating shared state -- fresh objects every render
  const monthlyStatsRaw = {};
  Object.entries(data?.calendar?.monthlyStats || {}).forEach(([k, v]) => {
    monthlyStatsRaw[k] = { ...v, beatMedian: 0, medianComparisons: 0 };
  });
  if (hasGlobalStats && data?.raw) {
    data.raw.forEach(entry => {
      const dateStr = entry['Puzzle Date'] || entry['puzzle date'] || entry.puzzleDate;
      const d = parseCsvDate(dateStr);
      if (!d) return;
      const key = toDateKey(d);
      const g = globalStats[key];
      if (!g || g.medianSeconds == null) return;
      const monthKey = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
      if (!monthlyStatsRaw[monthKey]) return;
      const time = parseFloat(entry['Adjusted Time'] || entry['adjusted time'] || entry.adjustedTime);
      if (isNaN(time)) return;
      monthlyStatsRaw[monthKey].medianComparisons += 1;
      if (time < g.medianSeconds) monthlyStatsRaw[monthKey].beatMedian += 1;
    });
  }

  const monthlyStats = Object.entries(monthlyStatsRaw)
    .filter(([key]) => key !== currentMonthKey)
    .sort(([a], [b]) => (a < b ? 1 : -1));

  const highlightClass = darkMode ? 'bg-yellow-600 text-gray-900 font-bold rounded px-1' : 'bg-yellow-300 text-gray-900 font-bold rounded px-1';

  const monthAvgDiffs = monthlyStats.map(([key]) => avgDifficultyFromCounts(monthlyDifficultyCountsAll[key])).filter(v => v != null);
  const maxAvgDiff = monthAvgDiffs.length ? Math.max(...monthAvgDiffs) : null;
  const minAvgDiff = monthAvgDiffs.length ? Math.min(...monthAvgDiffs) : null;

  const beatMedianCounts = monthlyStats.map(([, stats]) => stats.medianComparisons ? stats.beatMedian : null).filter(v => v != null);
  const maxBeatMedian = beatMedianCounts.length ? Math.max(...beatMedianCounts) : null;

  const cutoffDate = (() => {
    const parts = streakCutoff.split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return new Date(2000, 0, 1);
    return new Date(parts[0], parts[1] - 1, parts[2]);
  })();
  const fullSequence = data?.calendar?.sequence || [];
  const streakSequence = fullSequence.filter(item => item.dateObj >= cutoffDate);
  const streaks = computeAllStreaks(streakSequence);
  const streakRows = [
    { label: 'Longest Green Streak', s: streaks.green },
    { label: 'Longest Red Streak', s: streaks.red },
    { label: 'Longest White Streak', s: streaks.white },
    { label: 'Longest Streak w/o Green', s: streaks.noGreen },
    { label: 'Longest Streak w/o Red', s: streaks.noRed },
    { label: 'Longest Streak w/o White', s: streaks.noWhite },
  ];

  const rankLabel = (r) => r === 1 ? '1st (fastest so far)' : r === 2 ? '2nd fastest so far' : r === 3 ? '3rd fastest so far' : `${r}th fastest so far`;

  const availableDifficulties = sortDifficulties(Array.from(new Set(Object.values(globalStats).map(g => g.difficulty).filter(Boolean))));

  const chartDataWithDifficulty = chartData.map(pt => {
    const d = parseCsvDate(pt.date);
    const key = d ? toDateKey(d) : null;
    const g = key ? globalStats[key] : null;
    return { ...pt, difficulty: g?.difficulty ?? null };
  });
  const displayChartData = selectedDifficulty === 'All'
    ? chartDataWithDifficulty
    : chartDataWithDifficulty.filter(pt => pt.difficulty === selectedDifficulty);

  const xTicks = (() => {
    const stamps = displayChartData.map(p => p.dateObj).filter(Boolean);
    if (!stamps.length) return undefined;
    const min = new Date(Math.min(...stamps)), max = new Date(Math.max(...stamps));
    const spanMonths = (max.getFullYear() - min.getFullYear()) * 12 + max.getMonth() - min.getMonth();
    const step = spanMonths <= 8 ? 1 : spanMonths <= 24 ? 3 : 6;
    const ticks = [];
    for (let d = new Date(min.getFullYear(), min.getMonth() + 1, 1); d <= max; d.setMonth(d.getMonth() + 1)) {
      if (d.getMonth() % step === 0) ticks.push(d.getTime());
    }
    return ticks;
  })();
  const formatMonthTick = (ts) => {
    const d = new Date(ts);
    return `${monthNames[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`;
  };
  const yTicks = (() => {
    const maxTime = Math.max(60, ...displayChartData.map(p => p.time || 0));
    const step = maxTime <= 30 * 60 ? 5 * 60 : maxTime <= 60 * 60 ? 10 * 60 : maxTime <= 120 * 60 ? 15 * 60 : 30 * 60;
    const ticks = [];
    for (let v = 0; v <= Math.ceil(maxTime / step) * step; v += step) ticks.push(v);
    return ticks;
  })();

  const summary = (() => {
    const last = data?.raw?.[data.raw.length - 1];
    const lastDate = last && parseCsvDate(last['Puzzle Date']);
    if (!lastDate) return null;
    const lastEntry = calMap[toDateKey(lastDate)];
    const monthKey = `${lastDate.getFullYear()}-${pad2(lastDate.getMonth() + 1)}`;
    const month = monthlyStatsRaw[monthKey];

    const solvedOnly = (c) => c !== 'none';
    let current = 0;
    for (let i = fullSequence.length - 1; i >= 0; i--) {
      const item = fullSequence[i];
      const next = fullSequence[i + 1];
      if (!solvedOnly(item.category)) break;
      if (next && dateUTC(next.dateObj) - dateUTC(item.dateObj) !== 24 * 3600 * 1000) break;
      current++;
    }
    const longest = longestStreak(fullSequence, solvedOnly).length;

    const year = lastDate.getFullYear();
    const medals = { gold: 0, silver: 0, bronze: 0 };
    Object.values(calMap).forEach(e => {
      if (e.medal && e.date.startsWith(`${year}-`)) medals[e.medal] += 1;
    });

    return { lastDate, lastEntry, month, current, longest, year, medals };
  })();

  const getFilteredDayStats = (day) => {
    if (!data?.raw) return null;
    const entries = data.raw.filter(entry => (entry['Day of Week'] || entry['day of week'] || entry.dayOfWeek || '').trim() === day);
    const filtered = selectedDifficulty === 'All' ? entries : entries.filter(entry => {
      const d = parseCsvDate(entry['Puzzle Date'] || entry['puzzle date'] || entry.puzzleDate);
      const key = d ? toDateKey(d) : null;
      return key && globalStats[key]?.difficulty === selectedDifficulty;
    });
    const withTimes = filtered
      .map(entry => ({
        time: parseFloat(entry['Adjusted Time'] || entry['adjusted time'] || entry.adjustedTime),
        date: entry['Puzzle Date'] || entry['puzzle date'] || entry.puzzleDate
      }))
      .filter(x => !isNaN(x.time));
    if (withTimes.length === 0) return null;
    const sorted = [...withTimes].sort((a, b) => a.time - b.time);
    const times = sorted.map(x => x.time);
    const q1 = times[Math.floor(times.length * 0.25)];
    const median = times[Math.floor(times.length * 0.5)];
    const q3 = times[Math.floor(times.length * 0.75)];
    const min = times[0];
    const max = times[times.length - 1];
    const minDate = sorted[0].date;
    const mostRecent = withTimes[withTimes.length - 1];
    return { count: withTimes.length, min, max, q1, median, q3, minDate, mostRecentTime: mostRecent.time, mostRecentDate: mostRecent.date };
  };

  const dayStatsList = daysOfWeek.map(day => ({ day, stats: getFilteredDayStats(day) })).filter(x => x.stats);
  const distMaxValue = dayStatsList.length ? Math.max(...dayStatsList.map(x => x.stats.max)) : 1;

  const weekOrderSunFirst = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  const topTenByDay = {};
  weekOrderSunFirst.forEach(day => {
    topTenByDay[day] = [...(data?.averages?.[day]?.values || [])].sort((a, b) => a.time - b.time).slice(0, 10);
  });

  return (
    <div className={`p-3 sm:p-6 min-h-screen ${t.page}`}>
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 mb-2">
          <h1 className={`text-xl sm:text-3xl font-bold ${t.textPrimary}`}>Crossword Solve Times</h1>
          <div className="flex gap-2">
            <DarkModeToggle />
            {!readOnly && (
              <button onClick={() => { setData(null); setChartData([]); setSelectedDay('All'); }}
                className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm ${t.inactiveBtn}`}>
                Upload New File
              </button>
            )}
          </div>
        </div>
        <p className={`text-xs sm:text-base mb-1 sm:mb-2 ${t.textSecondary}`}>Individual solve times and {ROLLING_WINDOW}-solve rolling averages by day of week (Daily puzzles only)</p>
        <p className={`text-[11px] sm:text-sm mb-4 sm:mb-6 ${t.textSecondary}`}>
          Total puzzles: {data?.raw.length || 0} | Date range: {data?.raw[0]?.['Puzzle Date']} to {data?.raw[data.raw.length - 1]?.['Puzzle Date']}
        </p>

        {summary && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4 mb-4 sm:mb-6">
            {(() => {
              const { lastDate, lastEntry, month, current, longest, year, medals } = summary;
              const pct = lastEntry?.pctDiff;
              const net = month ? month.green - month.red : 0;
              const tiles = [
                {
                  label: 'Latest solve',
                  value: lastEntry?.solved ? formatTime(lastEntry.time) : '-',
                  sub: (
                    <>
                      {lastDate.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                      {pct != null && (
                        <span className={`block font-medium ${pct <= 0 ? (darkMode ? 'text-emerald-400' : 'text-emerald-700') : (darkMode ? 'text-orange-400' : 'text-orange-700')}`}>
                          {pct <= 0 ? '▼' : '▲'} {Math.abs(pct * 100).toFixed(0)}% {pct <= 0 ? 'faster' : 'slower'} than last {lastEntry.windowSize} {dayNames[lastEntry.dow]}s
                        </span>
                      )}
                    </>
                  ),
                },
                {
                  label: `${monthNames[lastDate.getMonth()]} so far`,
                  value: `${net > 0 ? '+' : ''}${net}`,
                  sub: <>green minus red days<span className="block">{month?.green || 0} green · {month?.red || 0} red</span></>,
                },
                {
                  label: 'Solve streak',
                  value: `${current} day${current === 1 ? '' : 's'}`,
                  sub: <>consecutive days solved<span className="block">Longest ever: {longest} days</span></>,
                },
                {
                  label: `Medals in ${year}`,
                  value: medals.gold + medals.silver + medals.bronze,
                  sub: <>top-3 weekday times so far<span className="block">🥇 {medals.gold} · 🥈 {medals.silver} · 🥉 {medals.bronze}</span></>,
                },
              ];
              return tiles.map(tile => (
                <div key={tile.label} className={`p-3 sm:p-4 rounded-lg shadow-lg ${t.card}`}>
                  <div className={`text-[11px] sm:text-xs font-medium uppercase tracking-wide ${t.textSecondary}`}>{tile.label}</div>
                  <div className={`text-2xl sm:text-3xl font-bold mt-1 tabular-nums ${t.textPrimary}`}>{tile.value}</div>
                  <div className={`text-[11px] sm:text-xs mt-1 ${t.textSecondary}`}>{tile.sub}</div>
                </div>
              ));
            })()}
          </div>
        )}

        {/* Global Stats upload card */}
        {!readOnly && <div className={`p-3 sm:p-4 rounded-lg shadow-lg mb-4 sm:mb-6 ${t.card}`}>
          <h2 className={`text-sm sm:text-base font-bold mb-2 ${t.textPrimary}`}>Global Stats (optional)</h2>
          <p className={`text-[11px] sm:text-xs mb-2 ${t.textSecondary}`}>
            {hasGlobalStats
              ? `${Object.keys(globalStats).length} day(s) of global stats cached — persists across visits, no need to re-upload.`
              : 'Upload your xwstats_global_stats.csv (from the scraper) to unlock difficulty filtering, beat-median tracking, and personal bests by difficulty.'}
          </p>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <label className={`text-xs sm:text-sm px-3 py-1.5 rounded-lg cursor-pointer ${t.inactiveBtn}`}>
              Choose File
              <input type="file" accept=".csv" onChange={handleGlobalFileUpload} className="hidden" />
            </label>
            {hasGlobalStats && (
              <button onClick={clearGlobalStatsCache} className={`text-xs sm:text-sm px-3 py-1.5 rounded-lg ${t.inactiveBtn}`}>Clear Cache</button>
            )}
          </div>
          <details className="mb-2">
            <summary className={`text-[11px] sm:text-xs cursor-pointer ${t.textSecondary}`}>Or paste CSV contents (useful on mobile)</summary>
            <textarea value={globalPasteText} onChange={(e) => setGlobalPasteText(e.target.value)} placeholder="Paste global stats CSV here..." rows={4}
              className={`w-full text-xs p-2 rounded border mt-2 mb-2 ${t.inputBg}`} />
            <button onClick={handleGlobalPasteLoad} disabled={!globalPasteText.trim()}
              className="px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-xs sm:text-sm disabled:opacity-40 disabled:cursor-not-allowed">
              Merge Pasted Data
            </button>
          </details>
          {globalStatusMsg && <p className={`text-[11px] sm:text-xs ${t.textSecondary}`}>{globalStatusMsg}</p>}
        </div>}

        <div className="mb-4 sm:mb-6 flex flex-wrap gap-1.5 sm:gap-2">
          <button onClick={() => handleDayFilter('All')}
            className={`px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-lg text-xs sm:text-base font-medium transition-colors ${selectedDay === 'All' ? t.activeDayBtn : t.inactiveBtn}`}>
            All Days
          </button>
          {daysOfWeek.map(day => {
            const dayCount = data?.averages[day]?.count || 0;
            return (
              <button key={day} onClick={() => handleDayFilter(day)}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-lg text-xs sm:text-base font-medium transition-colors ${selectedDay === day ? t.activeDayBtn : t.inactiveBtn}`}>
                <DaySwatch day={day} />
                {dayNames[day]} ({dayCount})
              </button>
            );
          })}
        </div>

        {hasGlobalStats && availableDifficulties.length > 0 && (
          <div className="mb-4 sm:mb-6 flex flex-wrap items-center gap-1.5 sm:gap-2">
            <span className={`text-xs sm:text-sm ${t.textSecondary}`}>Difficulty (applies to chart + distribution below):</span>
            <button onClick={() => setSelectedDifficulty('All')}
              className={`px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg text-xs sm:text-sm font-medium ${selectedDifficulty === 'All' ? 'bg-blue-600 text-white' : t.inactiveBtn}`}>
              All
            </button>
            {availableDifficulties.map(diff => (
              <button key={diff} onClick={() => setSelectedDifficulty(diff)}
                className={`px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg text-xs sm:text-sm font-medium ${selectedDifficulty === diff ? 'bg-blue-600 text-white' : t.inactiveBtn}`}>
                {diff}
              </button>
            ))}
          </div>
        )}

        <div className={`p-3 sm:p-6 rounded-lg shadow-lg mb-4 sm:mb-6 ${t.card}`}>
          <h2 className={`text-base sm:text-xl font-bold mb-3 sm:mb-4 ${t.textPrimary}`}>
            {selectedDay === 'All' ? 'All Solve Times' : `${dayNames[selectedDay]} Solve Times`}
          </h2>
          {displayChartData.length === 0 ? (
            <div className={`h-[350px] sm:h-[500px] flex items-center justify-center text-sm ${t.textSecondary}`}>No chart data available for this filter.</div>
          ) : (
            <>
              <div className={`text-xs sm:text-sm mb-2 ${t.textSecondary}`}>
                Showing {displayChartData.length} {selectedDay === 'All' ? 'data points' : `${dayNames[selectedDay]} solves`}
                {selectedDifficulty !== 'All' ? ` (${selectedDifficulty} only)` : ''}
              </div>
              {hasGlobalStats && selectedDifficulty !== 'All' && (
                <p className={`text-[10px] sm:text-xs mb-2 italic ${t.textSecondary}`}>Average lines reflect all your solves; the difficulty filter only changes which points are shown.</p>
              )}
              <ResponsiveContainer width="100%" height={350}>
                <LineChart data={displayChartData} margin={{ top: 10, right: 15, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={darkMode ? '#1f2937' : '#f3f4f6'} />
                  <XAxis
                    dataKey="dateObj" type="number" domain={['dataMin', 'dataMax']} scale="time"
                    ticks={xTicks} tickFormatter={formatMonthTick} minTickGap={12}
                    tick={{ fontSize: 11, fill: darkMode ? '#9ca3af' : '#4b5563' }}
                    stroke={darkMode ? '#374151' : '#d1d5db'} tickLine={false}
                  />
                  <YAxis
                    domain={[0, yTicks[yTicks.length - 1]]} ticks={yTicks}
                    tickFormatter={formatTime}
                    tick={{ fontSize: 11, fill: darkMode ? '#9ca3af' : '#4b5563' }}
                    axisLine={false} tickLine={false} width={48}
                  />
                  <Tooltip
                    formatter={(value, name) => [formatTime(value), name]}
                    labelFormatter={(timestamp, payload) => {
                      if (payload && payload.length > 0 && payload[0].payload) {
                        const p = payload[0].payload;
                        return `Date: ${p.date}\nSolve Time: ${formatTime(p.time)}${p.difficulty ? `\nDifficulty: ${p.difficulty}` : ''}`;
                      }
                      return '';
                    }}
                    contentStyle={{ whiteSpace: 'pre-line', fontSize: 12, backgroundColor: darkMode ? '#1f2937' : '#fff', color: darkMode ? '#f3f4f6' : '#111827', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb' }}
                  />
                  <Legend wrapperStyle={{ color: darkMode ? '#e5e7eb' : '#374151', fontSize: 11 }} />
                  <Line key={`time-${selectedDay}`} type="monotone" dataKey="time" stroke="transparent" strokeWidth={0} dot={<TimeDot r={2} />} name="Solve Time" isAnimationActive={false} />
                  {selectedDay === 'All' ? (
                    daysOfWeek.map(day => (
                      <Line key={day} type="monotone" dataKey={`runningAvg_${day}`} stroke={dayColors[day]} strokeWidth={2} name={dayNames[day]} dot={false} isAnimationActive={false} />
                    ))
                  ) : (
                    <Line type="monotone" dataKey="runningAvg" stroke={dayColors[selectedDay]} strokeWidth={2} name={`${dayNames[selectedDay]} (last ${ROLLING_WINDOW} avg)`} dot={false} isAnimationActive={false} />
                  )}
                </LineChart>
              </ResponsiveContainer>
            </>
          )}
        </div>

        {/* Distribution by Day of Week */}
        <div className={`p-3 sm:p-6 rounded-lg shadow-lg mt-4 sm:mt-6 ${t.card}`}>
          <h2 className={`text-base sm:text-xl font-bold mb-1 ${t.textPrimary}`}>Distribution by Day of Week</h2>
          {selectedDifficulty !== 'All' && <p className={`text-[11px] sm:text-xs mb-3 ${t.textSecondary}`}>Filtered to {selectedDifficulty} puzzles only.</p>}
          <div className="flex justify-start sm:justify-center items-end gap-4 sm:gap-8 overflow-x-auto py-2 sm:py-4">
            {dayStatsList.map(({ day, stats }) => {
              const { q1, median, q3, min, max, count, minDate, mostRecentTime, mostRecentDate } = stats;
              const recentY = 300 - (mostRecentTime / distMaxValue) * 260 - 15;
              return (
                <div key={day} className="flex flex-col items-center flex-shrink-0">
                  <div className="relative" style={{ width: '60px', height: '300px' }}>
                    <svg width="60" height="300" viewBox="0 0 60 300">
                      <rect x="15" y={300 - (q3 / distMaxValue) * 260 - 15} width="30" height={((q3 - q1) / distMaxValue) * 260}
                        fill={dayColors[day]} fillOpacity="0.3" stroke={dayColors[day]} strokeWidth="2" />
                      <line x1="15" x2="45" y1={300 - (median / distMaxValue) * 260 - 15} y2={300 - (median / distMaxValue) * 260 - 15} stroke={dayColors[day]} strokeWidth="3" />
                      <line x1="30" x2="30" y1={300 - (q3 / distMaxValue) * 260 - 15} y2={300 - (max / distMaxValue) * 260 - 15} stroke={dayColors[day]} strokeWidth="2" strokeDasharray="3,3" />
                      <line x1="30" x2="30" y1={300 - (q1 / distMaxValue) * 260 - 15} y2={300 - (min / distMaxValue) * 260 - 15} stroke={dayColors[day]} strokeWidth="2" strokeDasharray="3,3" />
                      <line x1="22" x2="38" y1={300 - (max / distMaxValue) * 260 - 15} y2={300 - (max / distMaxValue) * 260 - 15} stroke={dayColors[day]} strokeWidth="2" />
                      <line x1="22" x2="38" y1={300 - (min / distMaxValue) * 260 - 15} y2={300 - (min / distMaxValue) * 260 - 15} stroke={dayColors[day]} strokeWidth="2" />
                      <circle cx="30" cy={recentY} r="4.5" fill="#e11d48" stroke={darkMode ? '#111827' : '#fff'} strokeWidth="1.5">
                        <title>{`Most recent: ${mostRecentDate} — ${formatTime(mostRecentTime)}`}</title>
                      </circle>
                    </svg>
                  </div>
                  <div className={`flex items-center gap-1.5 text-xs sm:text-sm font-semibold mt-2 ${t.textPrimary}`}><DaySwatch day={day} />{dayNames[day]}</div>
                  <div className={`text-[10px] sm:text-xs mt-1 text-center ${t.textSecondary}`}>
                    <div><strong>Count:</strong> {count}</div>
                    <div>Max: {formatTime(max)}</div>
                    <div>Q3: {formatTime(q3)}</div>
                    <div>Med: {formatTime(median)}</div>
                    <div>Q1: {formatTime(q1)}</div>
                    <div>Min: {formatTime(min)}</div>
                    <div className="text-[9px] sm:text-xs mt-1 opacity-75">{minDate}</div>
                  </div>
                </div>
              );
            })}
          </div>
          <p className={`text-[10px] sm:text-xs mt-2 ${t.textSecondary}`}><span className="text-rose-600">●</span> = your most recent solve for that weekday (under the current filter)</p>
        </div>

        {/* Monthly Calendar View */}
        <div className={`p-3 sm:p-6 rounded-lg shadow-lg mt-4 sm:mt-6 ${t.card}`}>
          <div className="flex justify-between items-center mb-3 sm:mb-4">
            <button onClick={goToPrevMonth} className="text-blue-500 font-medium hover:underline text-xs sm:text-base">
              ← {monthNames[calMonth === 0 ? 11 : calMonth - 1]}
            </button>
            <h2 className={`text-sm sm:text-xl font-bold ${t.textPrimary}`}>{monthNames[calMonth]} {calYear}</h2>
            <button onClick={goToNextMonth} className="text-blue-500 font-medium hover:underline text-xs sm:text-base">
              {monthNames[calMonth === 11 ? 0 : calMonth + 1]} →
            </button>
          </div>

          {hasGlobalStats && (
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <span className={`text-xs sm:text-sm ${t.textSecondary}`}>Medals based on:</span>
              <button onClick={() => setMedalMode('weekday')}
                className={`px-2.5 py-1 rounded-lg text-xs sm:text-sm font-medium ${medalMode === 'weekday' ? 'bg-blue-600 text-white' : t.inactiveBtn}`}>
                Weekday
              </button>
              <button onClick={() => setMedalMode('difficulty')}
                className={`px-2.5 py-1 rounded-lg text-xs sm:text-sm font-medium ${medalMode === 'difficulty' ? 'bg-blue-600 text-white' : t.inactiveBtn}`}>
                Weekday + Difficulty
              </button>
            </div>
          )}

          <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-1 sm:mb-2">
            {['S','M','T','W','T','F','S'].map((d, i) => (
              <div key={i} className={`text-center text-[9px] sm:text-xs font-semibold ${t.textSecondary}`}>{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-2">
            {gridCells.map((day, idx) => {
              if (day === null) return <div key={idx} className={`aspect-square rounded-md sm:rounded-lg ${t.emptyCell}`} />;
              const dKey = dateKeyFor(day);
              const entry = calMap[dKey];
              const g = globalStats[dKey];
              const gInfo = difficultyPerDateInfo[dKey];
              let cellClass = t.neutralCell;
              if (entry?.colorCategory === 'green') cellClass = t.greenCell;
              if (entry?.colorCategory === 'red') cellClass = t.redCell;

              const activeMedalType = medalMode === 'weekday' ? entry?.medal : gInfo?.medal;
              const medal = medalEmoji(activeMedalType);
              const statusIcon = !entry || !entry.solved
                ? <span className={`${darkMode ? 'text-gray-600' : 'text-gray-300'} text-[10px] sm:text-sm`}>?</span>
                : entry.cheated
                  ? <span className="text-blue-500 text-[10px] sm:text-sm">★</span>
                  : <span className="text-yellow-500 text-[10px] sm:text-sm">★</span>;

              let tooltip = !entry || !entry.solved
                ? `${dKey}: not completed`
                : `${dKey} (${entry.dow}): ${formatTime(entry.time)}` +
                  (entry.avg != null
                    ? ` | avg of last ${entry.windowSize} ${entry.dow}s: ${formatTime(Math.round(entry.avg))} (${entry.pctDiff >= 0 ? '+' : ''}${(entry.pctDiff * 100).toFixed(1)}%)`
                    : ' | not enough same-weekday history yet to compare') +
                  ` | Weekday rank: ${rankLabel(entry.rank)}`;
              if (g) {
                tooltip += ` | Difficulty: ${g.difficulty || 'unknown'}`;
                if (g.medianSolveTimeStr) tooltip += ` | Global median: ${g.medianSolveTimeStr}`;
              }
              if (gInfo) {
                tooltip += ` | ${gInfo.difficulty} ${gInfo.dow}s rank: ${rankLabel(gInfo.rank)}`;
              }

              return (
                <div key={idx} title={tooltip} className={`aspect-square rounded-md sm:rounded-lg p-0.5 sm:p-2 flex flex-col justify-between ${cellClass}`}>
                  <div className="flex justify-between items-start leading-none">
                    <span className="text-xs sm:text-lg">{medal || ''}</span>
                    {statusIcon}
                  </div>
                  <div className="flex flex-col leading-tight">
                    <span className={`text-[8px] sm:text-xs ${t.textSecondary}`}>{day}</span>
                    {entry?.solved && <span className={`text-[8px] sm:text-sm font-bold truncate ${t.textPrimary}`}>{formatTime(entry.time)}</span>}
                    {g?.difficulty && <span className={`text-[7px] sm:text-[10px] truncate ${t.textSecondary}`}>{g.difficulty}</span>}
                  </div>
                </div>
              );
            })}
          </div>

          <div className={`flex flex-wrap items-center gap-2 sm:gap-4 mt-3 sm:mt-4 text-[9px] sm:text-xs ${t.textSecondary}`}>
            <div className="flex items-center gap-1"><span className="text-yellow-500">★</span> Solved</div>
            <div className="flex items-center gap-1"><span className="text-blue-500">★</span> Cheats</div>
            <div className="flex items-center gap-1"><span className={darkMode ? 'text-gray-600' : 'text-gray-300'}>?</span> Not completed</div>
            <div className="flex items-center gap-1"><div className={`w-2.5 h-2.5 sm:w-3 sm:h-3 rounded ${t.greenCell}`} /> ≥20% faster</div>
            <div className="flex items-center gap-1"><div className={`w-2.5 h-2.5 sm:w-3 sm:h-3 rounded ${t.redCell}`} /> ≥20% slower</div>
            <div className="flex items-center gap-1 w-full sm:w-auto">
              🥇🥈🥉 Fastest/2nd/3rd for that {medalMode === 'weekday' ? 'weekday' : 'weekday + difficulty combo'}, so far
            </div>
            <div className="italic opacity-75 w-full sm:w-auto">Hover/tap a day for the exact math (both rankings shown regardless of toggle)</div>
          </div>
        </div>

        {/* Longest Streaks */}
        <div className={`p-3 sm:p-6 rounded-lg shadow-lg mt-4 sm:mt-6 ${t.card}`}>
          <h2 className={`text-base sm:text-xl font-bold mb-3 sm:mb-4 ${t.textPrimary}`}>Longest Streaks</h2>
          {readOnly ? (
            <p className={`text-xs sm:text-sm mb-4 ${t.textSecondary}`}>Streaks since Sept 1, 2025.</p>
          ) : (
            <div className="flex flex-wrap items-center gap-2 mb-4">
              <span className={`text-xs sm:text-sm ${t.textSecondary}`}>Exclude streaks before:</span>
              <button onClick={() => setStreakCutoff('2025-09-01')}
                className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium ${streakCutoff === '2025-09-01' ? 'bg-blue-600 text-white' : t.inactiveBtn}`}>
                Sept 1, 2025
              </button>
              <button onClick={() => setStreakCutoff('2023-09-01')}
                className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium ${streakCutoff === '2023-09-01' ? 'bg-blue-600 text-white' : t.inactiveBtn}`}>
                Sept 1, 2023
              </button>
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-left">
              <thead>
                <tr className={`border-b ${t.tableBorder} ${t.textSecondary}`}>
                  <th className="py-2 pr-2 sm:pr-4">Streak</th>
                  <th className="py-2 pr-2 sm:pr-4 text-center">Length</th>
                  <th className="py-2 pr-2 sm:pr-4">Occurred</th>
                </tr>
              </thead>
              <tbody>
                {streakRows.map(({ label, s }) => (
                  <tr key={label} className={`border-b ${t.tableBorder}`}>
                    <td className={`py-2 pr-2 sm:pr-4 font-medium ${t.textPrimary}`}>{label}</td>
                    <td className={`py-2 pr-2 sm:pr-4 text-center font-semibold ${t.textPrimary}`}>{s?.length || 0}</td>
                    <td className={`py-2 pr-2 sm:pr-4 ${t.textSecondary}`}>{s?.length ? (s.start === s.end ? s.start : `${s.start} to ${s.end}`) : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Top 10 Times by Day of Week */}
        <div className={`p-3 sm:p-6 rounded-lg shadow-lg mt-4 sm:mt-6 ${t.card}`}>
          <h2 className={`text-base sm:text-xl font-bold mb-3 sm:mb-4 ${t.textPrimary}`}>Top 10 Times by Day of Week</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-[10px] sm:text-sm text-left">
              <thead>
                <tr className={`border-b ${t.tableBorder} ${t.textSecondary}`}>
                  <th className="py-2 pr-2 sm:pr-4">#</th>
                  {weekOrderSunFirst.map(day => (
                    <th key={day} className="py-2 px-1 sm:px-2 text-center whitespace-nowrap"><span className="inline-flex items-center gap-1.5"><DaySwatch day={day} />{dayNames[day]}</span></th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: 10 }).map((_, i) => (
                  <tr key={i} className={`border-b ${t.tableBorder}`}>
                    <td className={`py-2 pr-2 sm:pr-4 font-medium ${t.textSecondary}`}>{i + 1}</td>
                    {weekOrderSunFirst.map(day => {
                      const entry = topTenByDay[day][i];
                      return (
                        <td key={day} className={`py-2 px-1 sm:px-2 text-center ${t.textPrimary}`}>
                          {entry ? (
                            <div>
                              <div className="font-semibold">{formatTime(entry.time)}</div>
                              <div className={`text-[8px] sm:text-[10px] ${t.textSecondary}`}>{entry.date}</div>
                            </div>
                          ) : <span className={t.textSecondary}>-</span>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Personal Bests by Weekday & Difficulty */}
        {hasGlobalStats && availableDifficulties.length > 0 && (() => {
          const weekOrderSunFirst = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
          const shortDayName = { 'Su': 'Sun', 'Mo': 'Mon', 'Tu': 'Tue', 'We': 'Wed', 'Th': 'Thu', 'Fr': 'Fri', 'Sa': 'Sat' };
          return (
            <div className={`p-3 sm:p-6 rounded-lg shadow-lg mt-4 sm:mt-6 ${t.card}`}>
              <h2 className={`text-base sm:text-xl font-bold mb-1 ${t.textPrimary}`}>Personal Bests by Weekday & Difficulty</h2>
              <p className={`text-[10px] sm:text-xs mb-3 ${t.textSecondary}`}>Your fastest recorded time and number of solves for each weekday/difficulty combination.</p>
              <div className="overflow-x-auto">
                <table className="w-full text-[10px] sm:text-sm text-left">
                  <thead>
                    <tr className={`border-b ${t.tableBorder} ${t.textSecondary}`}>
                      <th className="py-2 pr-2 sm:pr-4">Difficulty</th>
                      {weekOrderSunFirst.map(day => <th key={day} className="py-2 px-1 sm:px-2 text-center whitespace-nowrap">{shortDayName[day]}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {availableDifficulties.map(diff => (
                      <tr key={diff} className={`border-b ${t.tableBorder}`}>
                        <td className={`py-2 pr-2 sm:pr-4 font-medium whitespace-nowrap ${t.textPrimary}`}>{diff}</td>
                        {weekOrderSunFirst.map(day => {
                          const best = perComboBest[`${day}|${diff}`];
                          const cnt = comboCounts[`${day}|${diff}`] || 0;
                          return (
                            <td key={day} className={`py-2 px-1 sm:px-2 text-center ${t.textPrimary}`}>
                              {best ? (
                                <div>
                                  <div className="font-semibold">{formatTime(best.seconds)}</div>
                                  <div className={`text-[8px] sm:text-[10px] ${t.textSecondary}`}>{best.date}</div>
                                  <div className={`text-[8px] sm:text-[10px] ${t.textSecondary}`}>{cnt} solve{cnt === 1 ? '' : 's'}</div>
                                </div>
                              ) : <span className={t.textSecondary}>-</span>}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

        {/* Monthly Summary Table */}
        <div className={`p-3 sm:p-6 rounded-lg shadow-lg mt-4 sm:mt-6 ${t.card}`}>
          <h2 className={`text-base sm:text-xl font-bold mb-3 sm:mb-4 ${t.textPrimary}`}>Monthly Summary</h2>
          <p className={`text-[10px] sm:text-xs mb-3 ${t.textSecondary}`}>"Not Completed" includes days marked unsolved and days with no puzzle entry at all.</p>
          {monthlyStats.length === 0 ? (
            <div className={`text-sm ${t.textSecondary}`}>No completed months yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm text-left">
                <thead>
                  <tr className={`border-b ${t.tableBorder} ${t.textSecondary}`}>
                    <th className="py-2 pr-2 sm:pr-4 whitespace-nowrap">Month</th>
                    <th className="py-2 pr-2 sm:pr-4 text-center">Green</th>
                    <th className="py-2 pr-2 sm:pr-4 text-center">Red</th>
                    <th className="py-2 pr-2 sm:pr-4 text-center">G−R</th>
                    <th className="py-2 pr-2 sm:pr-4 text-center">Medals</th>
                    <th className="py-2 pr-2 sm:pr-4 text-center whitespace-nowrap">Not Done</th>
                    {hasGlobalStats && <th className="py-2 pr-2 sm:pr-4 text-center whitespace-nowrap">Beat Median</th>}
                    {hasGlobalStats && <th className="py-2 pr-2 sm:pr-4 text-center whitespace-nowrap">Avg Difficulty</th>}
                  </tr>
                </thead>
                <tbody>
                  {monthlyStats.map(([key, stats]) => {
                    const avgDiff = avgDifficultyFromCounts(monthlyDifficultyCountsAll[key]);
                    return (
                      <tr key={key} className={`border-b ${t.tableBorder}`}>
                        <td className={`py-2 pr-2 sm:pr-4 font-medium whitespace-nowrap ${t.textPrimary}`}>{stats.label}</td>
                        <td className="py-2 pr-2 sm:pr-4 text-center text-emerald-500 font-semibold">{stats.green}</td>
                        <td className="py-2 pr-2 sm:pr-4 text-center text-orange-500 font-semibold">{stats.red}</td>
                        <td className={`py-2 pr-2 sm:pr-4 text-center font-semibold ${t.textPrimary}`}>{stats.green - stats.red > 0 ? '+' : ''}{stats.green - stats.red}</td>
                        <td className={`py-2 pr-2 sm:pr-4 text-center ${t.textPrimary}`}>{stats.medals}</td>
                        <td className={`py-2 pr-2 sm:pr-4 text-center ${t.textPrimary}`}>{stats.notCompleted === 0 ? '-' : stats.notCompleted}</td>
                        {hasGlobalStats && (
                          <td className={`py-2 pr-2 sm:pr-4 text-center ${t.textPrimary}`}>
                            <span className={stats.medianComparisons && stats.beatMedian === maxBeatMedian ? highlightClass : ''}>
                              {stats.medianComparisons ? `${stats.beatMedian}/${stats.medianComparisons}` : '-'}
                            </span>
                          </td>
                        )}
                        {hasGlobalStats && (
                          <td className={`py-2 pr-2 sm:pr-4 text-center ${t.textPrimary}`}>
                            <span className={avgDiff != null && (avgDiff === maxAvgDiff || avgDiff === minAvgDiff) ? highlightClass : 'font-semibold'}>
                              {avgDiff != null ? avgDiff.toFixed(2) : '-'}
                            </span>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Monthly Difficulty Breakdown */}
        {hasGlobalStats && availableDifficulties.length > 0 && (() => {
          const breakdownRows = Object.entries(monthlyDifficultyCountsAll)
            .filter(([key]) => key !== currentMonthKey)
            .sort(([a], [b]) => (a < b ? 1 : -1));
          const diffColumnMax = {};
          availableDifficulties.forEach(diff => {
            const vals = breakdownRows.map(([, counts]) => counts[diff]).filter(v => typeof v === 'number');
            diffColumnMax[diff] = vals.length ? Math.max(...vals) : null;
          });
          return (
            <div className={`p-3 sm:p-6 rounded-lg shadow-lg mt-4 sm:mt-6 mb-4 ${t.card}`}>
              <h2 className={`text-base sm:text-xl font-bold mb-1 ${t.textPrimary}`}>Monthly Difficulty Breakdown</h2>
              <p className={`text-[10px] sm:text-xs mb-3 ${t.textSecondary}`}>Counts and Avg Difficulty reflect every day with global data that month, regardless of whether you solved it. Avg Difficulty score: 1 = Very Easy, 5 = Very Hard.</p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm text-left">
                  <thead>
                    <tr className={`border-b ${t.tableBorder} ${t.textSecondary}`}>
                      <th className="py-2 pr-2 sm:pr-4 whitespace-nowrap">Month</th>
                      {availableDifficulties.map(diff => <th key={diff} className="py-2 px-1 sm:px-2 text-center whitespace-nowrap">{diff}</th>)}
                      <th className="py-2 pr-2 sm:pr-4 text-center whitespace-nowrap">Avg Difficulty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {breakdownRows.map(([key, counts]) => {
                      const avgDiff = avgDifficultyFromCounts(counts);
                      return (
                        <tr key={key} className={`border-b ${t.tableBorder}`}>
                          <td className={`py-2 pr-2 sm:pr-4 font-medium whitespace-nowrap ${t.textPrimary}`}>{monthlyStatsRaw[key]?.label || key}</td>
                          {availableDifficulties.map(diff => (
                            <td key={diff} className={`py-2 px-1 sm:px-2 text-center ${t.textPrimary}`}>
                              <span className={counts[diff] && counts[diff] === diffColumnMax[diff] ? highlightClass : ''}>
                                {counts[diff] || '-'}
                              </span>
                            </td>
                          ))}
                          <td className={`py-2 pr-2 sm:pr-4 text-center ${t.textPrimary}`}>
                            <span className={avgDiff != null && (avgDiff === maxAvgDiff || avgDiff === minAvgDiff) ? highlightClass : 'font-semibold'}>
                              {avgDiff != null ? avgDiff.toFixed(2) : '-'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
};

export default CrosswordAnalysis;