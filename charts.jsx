// Charts for the weight screens. Exports: WeightChart, MiniSpark
(function () {
  const { useState } = React;

  // Full weight chart with axes, healthy band, hover dots
  function WeightChart({ data, range, color = '#EC6A4D', unit = 'kg', h = 240 }) {
    const [hi, setHi] = useState(null);
    const w = 720, padL = 38, padR = 28, padT = 16, padB = 42;
    const vals = data.map(d => d.v);
    const dates = data.map(d => new Date(d.date + 'T00:00:00'));
    const minTime = Math.min(...dates.map(d => d.getTime()));
    const maxTime = Math.max(...dates.map(d => d.getTime()));
    const timeSpan = maxTime - minTime || 1;
    const fmtTick = d => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).replace(/,? (?=\d{4}$)/, '\n');
    let lo = Math.min(...vals, range ? range[0] : Infinity);
    let hiV = Math.max(...vals, range ? range[1] : -Infinity);
    const span = (hiV - lo) || 1; lo -= span * 0.15; hiV += span * 0.15;
    const X = i => padL + ((dates[i].getTime() - minTime) / timeSpan) * (w - padL - padR);
    const labels = new Set([0, data.length - 1]);
    let previous = X(0);
    for (let i = 1; i < data.length - 1; i++) {
      if (X(i) - previous >= 62 && X(data.length - 1) - X(i) >= 62) {
        labels.add(i);
        previous = X(i);
      }
    }
    const Y = v => padT + (1 - (v - lo) / (hiV - lo)) * (h - padT - padB);
    const line = data.map((d, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(d.v).toFixed(1)}`).join(' ');
    const area = `${line} L${X(data.length - 1).toFixed(1)},${h - padB} L${padL},${h - padB} Z`;
    const ticks = 4;
    const gl = Array.from({ length: ticks + 1 }, (_, i) => lo + (i / ticks) * (hiV - lo));
    return (
      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto', display: 'block' }}
        onMouseLeave={() => setHi(null)}>
        <defs>
          <linearGradient id="wgrad" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity=".20" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {range && (
          <rect x={padL} y={Y(range[1])} width={w - padL - padR} height={Math.max(0, Y(range[0]) - Y(range[1]))}
            fill="#5E9C7C" opacity=".08" />
        )}
        {range && <line x1={padL} x2={w - padR} y1={Y(range[1])} y2={Y(range[1])} stroke="#5E9C7C" strokeWidth="1" strokeDasharray="3 4" opacity=".5" />}
        {range && <line x1={padL} x2={w - padR} y1={Y(range[0])} y2={Y(range[0])} stroke="#5E9C7C" strokeWidth="1" strokeDasharray="3 4" opacity=".5" />}
        {gl.map((g, i) => (
          <g key={i}>
            <line x1={padL} x2={w - padR} y1={Y(g)} y2={Y(g)} stroke="#F1E9DB" strokeWidth="1" />
            <text x={padL - 8} y={Y(g) + 3.5} textAnchor="end" fontSize="10.5" fill="#9A9082" fontWeight="600">{g.toFixed(1)}</text>
          </g>
        ))}
        <path d={area} fill="url(#wgrad)" />
        <path d={line} fill="none" stroke={color} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        {data.map((d, i) => (
          <g key={i} onMouseEnter={() => setHi(i)} style={{ cursor: 'pointer' }}>
            {labels.has(i) && <text x={X(i)} y={h - 22} textAnchor="middle" fontSize="10.5" fill="#9A9082" fontWeight="600">
              {fmtTick(dates[i]).split('\n').map((part, j) => <tspan key={j} x={X(i)} dy={j ? 12 : 0}>{part}</tspan>)}
            </text>}
            <circle cx={X(i)} cy={Y(d.v)} r={hi === i ? 6 : 3.5} fill="#fff" stroke={color} strokeWidth="2.4" />
            <rect x={i ? (X(i-1)+X(i))/2 : X(i)-12} y={padT}
              width={(i+1<data.length ? (X(i)+X(i+1))/2 : X(i)+12) - (i ? (X(i-1)+X(i))/2 : X(i)-12)} height={h - padT - padB} fill="transparent"><title>{d.date} · {d.v} {unit}</title></rect>
          </g>
        ))}
        {hi != null && (
          <g>
            <rect x={Math.min(Math.max(X(hi) - 34, 2), w - 70)} y={Y(data[hi].v) - 34} width="68" height="24" rx="7" fill="#3A332B" />
            <text x={Math.min(Math.max(X(hi) + 0, 36), w - 36)} y={Y(data[hi].v) - 18} textAnchor="middle" fontSize="12" fill="#fff" fontWeight="700">{data[hi].v} {unit}</text>
          </g>
        )}
      </svg>
    );
  }

  // small sparkline for cards
  function MiniSpark({ data, color = '#EC6A4D', w = 160, h = 46 }) {
    const vals = data.map(d => (typeof d === 'number' ? d : d.v));
    const lo = Math.min(...vals), hi = Math.max(...vals);
    const X = i => vals.length === 1 ? w / 2 : 3 + i * ((w - 6) / (vals.length - 1));
    const Y = v => 4 + (1 - (v - lo) / ((hi - lo) || 1)) * (h - 8);
    const line = vals.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
    const area = `${line} L${X(vals.length - 1)},${h} L${X(0)},${h} Z`;
    const id = 'ms' + Math.round(lo * 100) + color.replace('#', '');
    return (
      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: h, display: 'block' }} preserveAspectRatio="none">
        <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity=".22" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
        <path d={area} fill={`url(#${id})`} />
        <path d={line} fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={X(vals.length - 1)} cy={Y(vals[vals.length - 1])} r="3.4" fill={color} />
      </svg>
    );
  }

  window.WeightChart = WeightChart;
  window.MiniSpark = MiniSpark;
})();
