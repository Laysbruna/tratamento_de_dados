// ─── GRÁFICOS ─────────────────────────────────────────────
let chartInstance = null;
function refreshChartSelect() {
  const sel = document.getElementById('chart-col');
  if (!sel) return;
  const prev = sel.value;
  sel.innerHTML = '<option value="">— Selecione —</option>';
  Object.keys(STATE.project?.processedColumns || {}).forEach(c => sel.appendChild(new Option(c, c)));
  sel.value = prev;
}
function adjustHue(hex, deg) {
  const r = parseInt(hex.slice(1,3),16)/255, g = parseInt(hex.slice(3,5),16)/255, b = parseInt(hex.slice(5,7),16)/255;
  const max = Math.max(r,g,b), min = Math.min(r,g,b), l = (max+min)/2;
  let h, s;
  if (max === min) { h = s = 0; } else {
    const d = max - min;
    s = l > 0.5 ? d/(2-max-min) : d/(max+min);
    switch(max) { case r: h=(g-b)/d+(g<b?6:0); break; case g: h=(b-r)/d+2; break; default: h=(r-g)/d+4; }
    h /= 6;
  }
  h = (h + deg/360) % 1; if (h < 0) h += 1;
  const h2r = (p,q,t) => { if(t<0)t+=1; if(t>1)t-=1; if(t<1/6)return p+(q-p)*6*t; if(t<1/2)return q; if(t<2/3)return p+(q-p)*(2/3-t)*6; return p; };
  const q = l < 0.5 ? l*(1+s) : l+s-l*s, pp = 2*l-q;
  const rr = Math.round(h2r(pp,q,h+1/3)*255), gg = Math.round(h2r(pp,q,h)*255), bb = Math.round(h2r(pp,q,h-1/3)*255);
  return `#${rr.toString(16).padStart(2,'0')}${gg.toString(16).padStart(2,'0')}${bb.toString(16).padStart(2,'0')}`;
}
function updateChart() {
  const col = document.getElementById('chart-col')?.value;
  const noData = document.getElementById('chart-no-data');
  const cv = document.getElementById('main-chart');
  if (!col) { if (noData) noData.style.display = ''; if (chartInstance) { chartInstance.destroy(); chartInstance = null; } return; }
  if (noData) noData.style.display = 'none';

  const pc = STATE.project.processedColumns[col]; if (!pc) return;
  const metric = document.getElementById('chart-metric').value;
  const typeRaw = document.getElementById('chart-type').value;
  const title = document.getElementById('chart-title').value || col;
  const color = document.getElementById('chart-color').value;
  const titleSize = +document.getElementById('chart-title-size').value || 16;
  const width = +document.getElementById('chart-width').value || 900;
  const height = +document.getElementById('chart-height').value || 440;
  const rotation = +document.getElementById('chart-rotation').value || 0;
  const showLabels = document.getElementById('chart-show-labels').value === '1';
  const showLegend = document.getElementById('chart-show-legend').value === '1';
  const showGrid = document.getElementById('chart-show-grid').value === '1';

  cv.style.maxWidth = width + 'px';
  cv.style.maxHeight = height + 'px';

  const groups = pc.groups.filter(g => !g.ignored).slice(0, 25);
  const total = groups.reduce((s,g)=>s+g.count,0) || 1;
  const labels = groups.map(g => (g.finalLabel || g.label));
  const values = metric === 'count' ? groups.map(g => g.count) : getExactRoundedPercentages(groups, total, g => g.count);
  const colors = groups.map((_, i) => adjustHue(color, (i*27)%360));

  let chartType = typeRaw;
  let horizontal = false;
  if (typeRaw === 'horizontalBar' || typeRaw === 'ranking') { chartType = 'bar'; horizontal = true; }
  if (typeRaw === 'ranking') values.sort((a,b)=>b-a);

  const fg = STATE.theme === 'dark' ? '#e8ecf4' : '#1a1f2e';
  const fg2 = STATE.theme === 'dark' ? '#9aa5c4' : '#5a6378';
  const grid = STATE.theme === 'dark' ? 'rgba(42,48,80,.5)' : 'rgba(180,190,210,.4)';

  const cfg = {
    type: chartType,
    data: { labels, datasets: [{ label: metric==='count'?'Quantidade':'%', data: values, backgroundColor: colors, borderRadius: 4 }] },
    options: {
      indexAxis: horizontal ? 'y' : 'x',
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { display: showLegend, labels: { color: fg2 } },
        title: { display: !!title, text: title, color: fg, font: { size: titleSize, family: 'Inter' } },
        tooltip: { callbacks: { label: c => `${c.label}: ${c.parsed.y ?? c.parsed.x ?? c.parsed}${metric==='pct'?'%':''}` } }
      },
      scales: ['bar','line'].includes(chartType) ? {
        x: { grid: { color: showGrid?grid:'transparent' }, ticks: { color: fg2, maxRotation: Math.abs(rotation) } },
        y: { grid: { color: showGrid?grid:'transparent' }, ticks: { color: fg2 } }
      } : {}
    }
  };
  if (chartInstance) chartInstance.destroy();
  chartInstance = new Chart(cv, cfg);
}
function exportChart(fmt) {
  if (!chartInstance) { toast('Gere o gráfico primeiro.', 'error'); return; }
  const cv = document.getElementById('main-chart');
  const a = document.createElement('a'); a.download = 'grafico.' + fmt;
  a.href = cv.toDataURL('image/' + fmt, .95); a.click();
}
function exportChartSVG() {
  if (!chartInstance) { toast('Gere o gráfico primeiro.', 'error'); return; }
  const cv = document.getElementById('main-chart');
  const png = cv.toDataURL('image/png');
  const w = cv.width, h = cv.height;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><image href="${png}" width="${w}" height="${h}"/></svg>`;
  downloadText(svg, 'grafico.svg', 'image/svg+xml');
}
