/**
 * Lightweight SVG Charting Engine for Eduassist
 * Renders Pie/Donut charts and Bar graphs with zero external dependencies.
 */

(function (global) {
  'use strict';

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /**
   * Renders an SVG donut/pie chart inside `el`.
   * segments: [{ label, value, color }]
   */
  function renderPieChart(el, segments, options = {}) {
    if (!el) return;
    const size = options.size || 132;
    const thickness = options.thickness || 20;
    const radius = (size - thickness) / 2;
    const cx = size / 2;
    const cy = size / 2;
    const circumference = 2 * Math.PI * radius;

    const total = segments.reduce((sum, s) => sum + Math.max(0, Number(s.value) || 0), 0);
    const centerLabel = options.centerLabel ?? (total > 0 ? `${total}` : '0');
    const centerSub = options.centerSub ?? '';

    let offset = 0;
    let arcsSvg = '';

    if (total === 0) {
      arcsSvg = `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="#252238" stroke-width="${thickness}" />`;
    } else {
      segments.forEach((seg) => {
        const val = Math.max(0, Number(seg.value) || 0);
        if (val <= 0) return;
        const dash = (val / total) * circumference;
        const gap = circumference - dash;
        arcsSvg += `
          <circle
            cx="${cx}"
            cy="${cy}"
            r="${radius}"
            fill="none"
            stroke="${seg.color}"
            stroke-width="${thickness}"
            stroke-dasharray="${dash.toFixed(2)} ${gap.toFixed(2)}"
            stroke-dashoffset="${(-offset).toFixed(2)}"
            stroke-linecap="butt"
          >
            <title>${escapeHtml(seg.label)}: ${val} (${Math.round((val / total) * 100)}%)</title>
          </circle>
        `;
        offset += dash;
      });
    }

    const legendHtml = options.hideLegend
      ? ''
      : `<div class="chart-legend">
          ${segments
            .map(
              (s) => `
            <div class="chart-legend-item">
              <span class="legend-dot" style="background:${s.color}"></span>
              <span class="legend-label">${escapeHtml(s.label)}</span>
              <span class="legend-val">${s.value}</span>
            </div>`
            )
            .join('')}
        </div>`;

    el.innerHTML = `
      <div class="pie-chart-wrap ${options.compact ? 'compact' : ''}">
        <div class="pie-svg-box" style="width:${size}px;height:${size}px;">
          <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" class="pie-svg">
            <g transform="rotate(-90 ${cx} ${cy})">
              ${arcsSvg}
            </g>
          </svg>
          <div class="pie-center">
            <div class="pie-center-val" style="color:${options.centerColor || '#f8fafc'}">${escapeHtml(centerLabel)}</div>
            ${centerSub ? `<div class="pie-center-sub">${escapeHtml(centerSub)}</div>` : ''}
          </div>
        </div>
        ${legendHtml}
      </div>
    `;
  }

  /**
   * Renders a crisp responsive SVG Bar Chart inside `el`.
   * bars: [{ label, value, max, color, subLabel }]
   */
  function renderBarChart(el, bars, options = {}) {
    if (!el) return;
    const height = options.height || 210;
    const maxVal = options.maxValue || 100;
    const unit = options.unit ?? '%';
    const threshold = options.threshold; // optional horizontal guide line (e.g. 75%)

    if (!bars || bars.length === 0) {
      el.innerHTML = `<div class="empty-chart">No data available</div>`;
      return;
    }

    const width = Math.max(360, bars.length * 76);
    const padLeft = 38;
    const padRight = 16;
    const padTop = 22;
    const padBottom = 40;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;
    const slotW = plotW / bars.length;
    const barW = Math.min(38, slotW * 0.56);

    const gridSteps = [0, 25, 50, 75, 100];
    let gridSvg = '';
    gridSteps.forEach((step) => {
      const y = padTop + plotH - (step / maxVal) * plotH;
      if (y < padTop - 2 || y > padTop + plotH + 2) return;
      gridSvg += `
        <line x1="${padLeft}" y1="${y}" x2="${width - padRight}" y2="${y}" stroke="#25213a" stroke-dasharray="3 3" />
        <text x="${padLeft - 6}" y="${y + 4}" text-anchor="end" class="chart-axis-text">${step}${unit}</text>
      `;
    });

    let thresholdSvg = '';
    if (typeof threshold === 'number' && threshold >= 0 && threshold <= maxVal) {
      const ty = padTop + plotH - (threshold / maxVal) * plotH;
      thresholdSvg = `
        <line x1="${padLeft}" y1="${ty}" x2="${width - padRight}" y2="${ty}" stroke="#a855f7" stroke-width="1.5" stroke-dasharray="5 4" />
        <text x="${width - padRight}" y="${ty - 5}" text-anchor="end" class="chart-threshold-text">Target ${threshold}${unit}</text>
      `;
    }

    let barsSvg = '';
    bars.forEach((bar, i) => {
      const val = Math.max(0, Math.min(maxVal, Number(bar.value) || 0));
      const bh = (val / maxVal) * plotH;
      const bx = padLeft + i * slotW + (slotW - barW) / 2;
      const by = padTop + plotH - bh;
      const color = bar.color || '#8b5cf6';

      barsSvg += `
        <g class="bar-group">
          <rect x="${bx}" y="${padTop}" width="${barW}" height="${plotH}" rx="6" fill="#171426" opacity="0.55" />
          <rect x="${bx}" y="${by}" width="${barW}" height="${Math.max(2, bh)}" rx="6" fill="${color}">
            <title>${escapeHtml(bar.label)}: ${val}${unit}${bar.subLabel ? ` (${escapeHtml(bar.subLabel)})` : ''}</title>
          </rect>
          <text x="${bx + barW / 2}" y="${Math.max(14, by - 6)}" text-anchor="middle" class="chart-val-text">${val}${unit}</text>
          <text x="${bx + barW / 2}" y="${padTop + plotH + 16}" text-anchor="middle" class="chart-label-text">${escapeHtml(bar.label)}</text>
          ${
            bar.subLabel
              ? `<text x="${bx + barW / 2}" y="${padTop + plotH + 30}" text-anchor="middle" class="chart-sub-text">${escapeHtml(bar.subLabel)}</text>`
              : ''
          }
        </g>
      `;
    });

    el.innerHTML = `
      <div class="bar-chart-scroll">
        <svg viewBox="0 0 ${width} ${height}" class="bar-svg" role="img" aria-label="${escapeHtml(options.title || 'Bar chart')}">
          ${gridSvg}
          ${thresholdSvg}
          ${barsSvg}
        </svg>
      </div>
    `;
  }

  global.EduAssistCharts = {
    renderPieChart,
    renderBarChart
  };
})(window);
