import React, { useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import Papa from 'papaparse';

const CrosswordAnalysis = () => {
  const [data, setData] = useState(null);
  const [chartData, setChartData] = useState([]);
  const [selectedDay, setSelectedDay] = useState('All');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const daysOfWeek = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
  const dayNames = {
    'Mo': 'Monday', 'Tu': 'Tuesday', 'We': 'Wednesday',
    'Th': 'Thursday', 'Fr': 'Friday', 'Sa': 'Saturday', 'Su': 'Sunday'
  };
  const dayColors = {
    'Mo': '#8884d8', 'Tu': '#82ca9d', 'We': '#ffc658',
    'Th': '#ff7c7c', 'Fr': '#8dd1e1', 'Sa': '#d084d0', 'Su': '#a4de6c'
  };

  const TimeDot = ({ cx, cy, payload, r = 2 }) => {
    const pointDay = (payload?.day || '').trim();
    const color = selectedDay === 'All'
      ? (dayColors[pointDay] || '#8884d8')
      : dayColors[selectedDay];
    return <circle cx={cx} cy={cy} r={r} fill={color} stroke={color} />;
  };

  const addPolynomialFit = (points, degree = 2) => {
    if (!points || points.length < 3 || degree !== 2) {
      return points.map(p => ({ ...p, bestFitPoly: null }));
    }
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
    const A = [[S0,S1,S2],[S1,S2,S3],[S2,S3,S4]];
    const bvec = [T0, T1, T2];
    const aug = A.map((row, i) => [...row, bvec[i]]);
    const m = 3;
    for (let col = 0; col < m; col++) {
      let pivot = col;
      for (let r = col + 1; r < m; r++) {
        if (Math.abs(aug[r][col]) > Math.abs(aug[pivot][col])) pivot = r;
      }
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
    return points.map(p => ({
      ...p,
      bestFitPoly: a + b * Number(p.index) + c * Math.pow(Number(p.index), 2),
    }));
  };

  const handleFileUpload = (event) => {
    const file = event.target.files[0];
    if (!file) return;
    setLoading(true);
    setError(null);
    const reader = new FileReader();
    reader.onload = (e) => { parseCSV(e.target.result); };
    reader.onerror = () => { setError('Error reading file'); setLoading(false); };
    reader.readAsText(file);
  };

  const parseCSV = (csvText) => {
    Papa.parse(csvText, {
      header: true,
      dynamicTyping: false,
      skipEmptyLines: true,
      transformHeader: (header) => header.trim(),
      complete: (results) => { processData(results.data); },
      error: (error) => { setError('Error parsing CSV: ' + error.message); setLoading(false); }
    });
  };

  const processData = (rawData) => {
    const validData = rawData.filter(row => {
      const solved = row.Solved === 'True' || row.Solved === 'TRUE' || row.Solved === true || row.Solved === 'true';
      const excluded = row.Excluded === 'True' || row.Excluded === 'TRUE' || row.Excluded === true || row.Excluded === 'true';
      const adjustedTime = row['Adjusted Time'];
      const hasTime = adjustedTime && !isNaN(parseFloat(adjustedTime));
      const hasDay = row['Day of Week'] && row['Day of Week'].trim();
      return solved && hasTime && hasDay && !excluded;
    });

    if (validData.length === 0) {
      setError('No valid data found in CSV.');
      setLoading(false);
      return;
    }

    validData.sort((a, b) => new Date(a['Puzzle Date']) - new Date(b['Puzzle Date']));

    const dayAverages = {};
    daysOfWeek.forEach(day => {
      dayAverages[day] = { sum: 0, count: 0, values: [], allTimes: [] };
    });

    validData.forEach((entry, idx) => {
      const day = (entry['Day of Week'] || '').trim();
      const time = parseFloat(entry['Adjusted Time']);
      if (dayAverages[day] && !isNaN(time)) {
        dayAverages[day].sum += time;
        dayAverages[day].count += 1;
        const runningAvg = dayAverages[day].sum / dayAverages[day].count;
        dayAverages[day].values.push({
          date: entry['Puzzle Date'],
          time,
          runningAvg,
          globalIndex: idx,
          constructor: entry.Constructor || 'Unknown'
        });
        dayAverages[day].allTimes.push(time);
      }
    });

    setData({ raw: validData, averages: dayAverages });
    prepareChartData(validData, dayAverages, 'All');
    setLoading(false);
  };

  const prepareChartData = (rawData, dayAverages, filterDay) => {
    const filtered = filterDay === 'All'
      ? rawData
      : rawData.filter(d => d['Day of Week'] === filterDay);

    if (filterDay === 'All') {
      const dayRunningAvgs = {};
      daysOfWeek.forEach(d => { dayRunningAvgs[d] = { sum: 0, count: 0 }; });
      const allPoints = filtered.map((entry, idx) => {
        const day = (entry['Day of Week'] || '').trim();
        const time = parseFloat(entry['Adjusted Time']);
        const date = entry['Puzzle Date'];
        if (dayRunningAvgs[day]) {
          dayRunningAvgs[day].sum += time;
          dayRunningAvgs[day].count += 1;
        }
        const point = { date, dateObj: new Date(date).getTime(), day, time, index: idx + 1, constructor: entry.Constructor || 'Unknown' };
        daysOfWeek.forEach(d => {
          if (dayRunningAvgs[d].count > 0) {
            point[`runningAvg_${d}`] = dayRunningAvgs[d].sum / dayRunningAvgs[d].count;
          }
        });
        return point;
      });
      setChartData(allPoints);
    } else {
      const chartPoints = filtered.map((entry, idx) => {
        const day = (entry['Day of Week'] || '').trim();
        const date = entry['Puzzle Date'];
        const dayDataEntry = dayAverages[day]?.values.find(v => v.date === date);
        return {
          date,
          dateObj: new Date(date).getTime(),
          day,
          time: parseFloat(entry['Adjusted Time']),
          runningAvg: dayDataEntry ? dayDataEntry.runningAvg : null,
          index: idx + 1,
          constructor: entry.Constructor || 'Unknown'
        };
      });
      setChartData(addPolynomialFit(chartPoints, 2));
    }
  };

  const handleDayFilter = (day) => {
    setSelectedDay(day);
    if (data) prepareChartData(data.raw, data.averages, day);
  };

  const formatTime = (seconds) => {
    if (!seconds) return '0:00';
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.round(seconds % 60);
    return hours > 0
      ? `${hours}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
      : `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  if (!data && !loading && !error) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <div className="bg-white p-8 rounded-lg shadow-lg max-w-md w-full">
          <h2 className="text-2xl font-bold mb-4 text-gray-800">Crossword Stats</h2>
          <p className="text-gray-600 mb-6">Upload your xwstats.csv file to visualize your crossword solve times.</p>
          <label className="block">
            <span className="sr-only">Choose CSV file</span>
            <input type="file" accept=".csv" onChange={handleFileUpload}
              className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 cursor-pointer" />
          </label>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <div className="text-xl font-semibold text-gray-700">Loading crossword data...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <div className="bg-white p-8 rounded-lg shadow-lg max-w-md w-full">
          <div className="text-xl font-semibold text-red-600 mb-4">Error: {error}</div>
          <button onClick={() => { setError(null); setData(null); }}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">Try Again</button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 bg-gray-50 min-h-screen">
      <div className="max-w-7xl mx-auto">
        <div className="flex justify-between items-center mb-2">
          <h1 className="text-3xl font-bold text-gray-800">Crossword Solve Times</h1>
          <button onClick={() => { setData(null); setChartData([]); setSelectedDay('All'); }}
            className="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 text-sm">
            Upload New File
          </button>
        </div>
        <p className="text-gray-600 mb-2">Individual solve times and running averages by day of week</p>
        <p className="text-sm text-gray-500 mb-6">
          Total puzzles: {data?.raw.length || 0} | Date range: {data?.raw[0]?.['Puzzle Date']} to {data?.raw[data.raw.length - 1]?.['Puzzle Date']}
        </p>

        <div className="mb-6 flex flex-wrap gap-2">
          <button onClick={() => handleDayFilter('All')}
            className={`px-4 py-2 rounded-lg font-medium transition-colors ${selectedDay === 'All' ? 'bg-blue-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-100'}`}>
            All Days
          </button>
          {daysOfWeek.map(day => (
            <button key={day} onClick={() => handleDayFilter(day)}
              className={`px-4 py-2 rounded-lg font-medium transition-colors ${selectedDay === day ? 'text-white' : 'bg-white text-gray-700 hover:bg-gray-100'}`}
              style={selectedDay === day ? { backgroundColor: dayColors[day] } : {}}>
              {dayNames[day]} ({data?.averages[day]?.count || 0})
            </button>
          ))}
        </div>

        <div className="bg-white p-6 rounded-lg shadow-lg mb-6">
          <h2 className="text-xl font-bold mb-4 text-gray-800">
            {selectedDay === 'All' ? 'All Solve Times' : `${dayNames[selectedDay]} Solve Times`}
          </h2>
          <div className="text-sm text-gray-600 mb-2">
            Showing {chartData.length} {selectedDay === 'All' ? 'data points' : `${dayNames[selectedDay]} solves`}
          </div>
          <ResponsiveContainer width="100%" height={500}>
            <LineChart data={chartData} margin={{ top: 20, right: 30, left: 100, bottom: 60 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="dateObj" type="number" domain={['dataMin', 'dataMax']} scale="time"
                tickFormatter={(ts) => new Date(ts).toISOString().split('T')[0]}
                ticks={(() => {
                  if (!chartData.length) return undefined;
                  const minDate = new Date(Math.min(...chartData.map(d => d.dateObj)));
                  const maxDate = new Date(Math.max(...chartData.map(d => d.dateObj)));
                  const ticks = [];
                  const current = new Date(minDate);
                  current.setMonth(current.getMonth() < 6 ? 0 : 6);
                  current.setDate(1);
                  while (current <= maxDate) { ticks.push(current.getTime()); current.setMonth(current.getMonth() + 6); }
                  return ticks;
                })()}
                label={{ value: 'Date', position: 'insideBottom', offset: -5 }}
                angle={-45} textAnchor="end" height={80} tick={{ fontSize: 10 }} />
              <YAxis label={{ value: 'Time (MM:SS)', angle: -90, position: 'insideLeft', offset: -10 }}
                tickFormatter={formatTime}
                ticks={(() => {
                  if (!chartData.length) return undefined;
                  const maxTime = Math.max(...chartData.map(d => d.time || 0));
                  const interval = selectedDay === 'All' ? 30 * 60 : 15 * 60;
                  const ticks = [];
                  for (let i = 0; i <= Math.ceil(maxTime / interval) * interval; i += interval) ticks.push(i);
                  return ticks;
                })()}
              />
              <Tooltip
                formatter={(value) => [formatTime(value)]}
                labelFormatter={(ts, payload) => {
                  if (payload?.length) { const p = payload[0].payload; return `Date: ${p.date}\nSolve Time: ${formatTime(p.time)}`; }
                  return '';
                }}
                contentStyle={{ whiteSpace: 'pre-line' }} />
              <Legend />
              <Line key={`time-${selectedDay}`} type="monotone" dataKey="time"
                stroke="transparent" strokeWidth={0} dot={<TimeDot r={2} />}
                name="Solve Time" isAnimationActive={false} />
              {selectedDay === 'All'
                ? daysOfWeek.map(day => (
                    <Line key={day} type="monotone" dataKey={`runningAvg_${day}`}
                      stroke={dayColors[day]} strokeWidth={2} name={dayNames[day]}
                      dot={false} isAnimationActive={false} />
                  ))
                : <Line type="monotone" dataKey="runningAvg" stroke={dayColors[selectedDay]}
                    strokeWidth={3} name={`${dayNames[selectedDay]} Avg`} dot={false} isAnimationActive={false} />
              }
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Distribution by Day of Week */}
        <div className="bg-white p-6 rounded-lg shadow-lg mt-6">
          <h2 className="text-xl font-bold mb-4 text-gray-800">Distribution by Day of Week</h2>
          <div className="flex justify-center items-end gap-8 overflow-x-auto py-4">
            {daysOfWeek.map(day => {
              const dayData = data?.averages?.[day];
              if (!dayData || dayData.count === 0) return null;
              const sorted = [...dayData.allTimes].sort((a, b) => a - b);
              const q1 = sorted[Math.floor(sorted.length * 0.25)];
              const median = sorted[Math.floor(sorted.length * 0.5)];
              const q3 = sorted[Math.floor(sorted.length * 0.75)];
              const min = sorted[0];
              const max = sorted[sorted.length - 1];
              const minDate = dayData.values.find(v => v.time === min)?.date || '';
              const maxValue = Math.max(...daysOfWeek.map(d => data?.averages?.[d]?.allTimes?.length ? Math.max(...data.averages[d].allTimes) : 0));
              const scale = (t) => 400 - (t / maxValue) * 360 - 20;
              return (
                <div key={day} className="flex flex-col items-center">
                  <div className="relative" style={{ width: '80px', height: '400px' }}>
                    <svg width="80" height="400" viewBox="0 0 80 400">
                      <rect x="20" y={scale(q3)} width="40" height={((q3 - q1) / maxValue) * 360}
                        fill={dayColors[day]} fillOpacity="0.3" stroke={dayColors[day]} strokeWidth="2" />
                      <line x1="20" x2="60" y1={scale(median)} y2={scale(median)} stroke={dayColors[day]} strokeWidth="3" />
                      <line x1="40" x2="40" y1={scale(q3)} y2={scale(max)} stroke={dayColors[day]} strokeWidth="2" strokeDasharray="3,3" />
                      <line x1="40" x2="40" y1={scale(q1)} y2={scale(min)} stroke={dayColors[day]} strokeWidth="2" strokeDasharray="3,3" />
                      <line x1="30" x2="50" y1={scale(max)} y2={scale(max)} stroke={dayColors[day]} strokeWidth="2" />
                      <line x1="30" x2="50" y1={scale(min)} y2={scale(min)} stroke={dayColors[day]} strokeWidth="2" />
                    </svg>
                  </div>
                  <div className="text-sm font-semibold mt-2" style={{ color: dayColors[day] }}>{dayNames[day]}</div>
                  <div className="text-xs text-gray-600 mt-1 text-center">
                    <div><strong>Count:</strong> {dayData.count}</div>
                    <div>Max: {formatTime(max)}</div>
                    <div>Q3: {formatTime(q3)}</div>
                    <div>Med: {formatTime(median)}</div>
                    <div>Q1: {formatTime(q1)}</div>
                    <div>Min: {formatTime(min)}</div>
                    <div className="text-gray-500 text-xs mt-1">{minDate}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Heatmap Calendar */}
        <div className="bg-white p-6 rounded-lg shadow-lg mt-6">
          <h2 className="text-xl font-bold mb-4 text-gray-800">Solve Time Calendar</h2>
          <p className="text-sm text-gray-600 mb-4">Color intensity shows solve time relative to your average for that day (darker = faster).</p>
          <div className="overflow-x-auto">
            {(() => {
              const dateMap = {};
              data.raw.forEach(entry => {
                const date = entry['Puzzle Date'];
                const time = parseFloat(entry['Adjusted Time']);
                if (date && !isNaN(time)) dateMap[date] = time;
              });
              const allTimes = Object.values(dateMap);
              const minTime = Math.min(...allTimes);
              const maxTime = Math.max(...allTimes);
              const getColor = (time) => {
                if (!time) return '#ebedf0';
                const intensity = 1 - (time - minTime) / (maxTime - minTime);
                if (intensity > 0.75) return '#196127';
                if (intensity > 0.5) return '#239a3b';
                if (intensity > 0.25) return '#7bc96f';
                return '#c6e48b';
              };
              const calendarStart = new Date(data.raw[0]['Puzzle Date']);
              calendarStart.setDate(calendarStart.getDate() - calendarStart.getDay());
              const calendarEnd = new Date(data.raw[data.raw.length - 1]['Puzzle Date']);
              calendarEnd.setDate(calendarEnd.getDate() + (6 - calendarEnd.getDay()));
              const weeks = [];
              let current = new Date(calendarStart);
              while (current <= calendarEnd) {
                const week = [];
                for (let i = 0; i < 7; i++) {
                  const dateStr = current.toISOString().split('T')[0];
                  week.push({ date: dateStr, time: dateMap[dateStr] || null });
                  current.setDate(current.getDate() + 1);
                }
                weeks.push(week);
              }
              const monthLabels = [];
              let lastMonth = -1;
              weeks.forEach((week, weekIdx) => {
                const month = new Date(week[0].date).getMonth();
                if (month !== lastMonth && weekIdx > 0) {
                  monthLabels.push({ weekIdx, label: new Date(week[0].date).toLocaleDateString('en-US', { month: 'short' }) });
                  lastMonth = month;
                }
              });
              return (
                <div className="inline-block">
                  <div className="flex mb-1">
                    <div style={{ width: '30px' }}></div>
                    {monthLabels.map(({ weekIdx, label }) => (
                      <div key={weekIdx} className="text-xs text-gray-600"
                        style={{ position: 'relative', left: `${weekIdx * 14}px`, width: '40px' }}>{label}</div>
                    ))}
                  </div>
                  <div className="flex">
                    <div className="flex flex-col mr-2">
                      <div style={{ height: '12px' }}></div>
                      {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((day, idx) => (
                        <div key={day} className="text-xs text-gray-600"
                          style={{ height: '12px', lineHeight: '12px', display: idx % 2 === 1 ? 'block' : 'none' }}>{day}</div>
                      ))}
                    </div>
                    <div className="flex gap-1">
                      {weeks.map((week, weekIdx) => (
                        <div key={weekIdx} className="flex flex-col gap-1">
                          {week.map((day, dayIdx) => (
                            <div key={dayIdx} className="group relative"
                              style={{ width: '12px', height: '12px', backgroundColor: getColor(day.time),
                                border: '1px solid rgba(0,0,0,0.1)', borderRadius: '2px', cursor: day.time ? 'pointer' : 'default' }}
                              title={day.time ? `${day.date}: ${formatTime(day.time)}` : day.date}>
                              {day.time && (
                                <div className="hidden group-hover:block absolute z-10 bg-gray-800 text-white text-xs rounded py-1 px-2 whitespace-nowrap"
                                  style={{ bottom: '100%', left: '50%', transform: 'translateX(-50%)', marginBottom: '4px' }}>
                                  {day.date}: {formatTime(day.time)}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 mt-4 text-xs text-gray-600">
                    <span>Slower</span>
                    <div className="flex gap-1">
                      {['#ebedf0','#c6e48b','#7bc96f','#239a3b','#196127'].map(color => (
                        <div key={color} style={{ width: '12px', height: '12px', backgroundColor: color, border: '1px solid rgba(0,0,0,0.1)' }}></div>
                      ))}
                    </div>
                    <span>Faster</span>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      </div>
    </div>
  );
};

export default CrosswordAnalysis;
