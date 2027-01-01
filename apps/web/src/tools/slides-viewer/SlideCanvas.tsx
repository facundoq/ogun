import { useTranslation } from 'react-i18next';
import type {
  PresentationSlide,
  SlideChartSeries,
  SlideElement,
} from './slidesViewerEngine';

function InlineSlideChart({
  chartType,
  series,
  width,
  height,
}: {
  chartType: 'bar' | 'line' | 'pie';
  series: SlideChartSeries[];
  width: number;
  height: number;
}) {
  const { t } = useTranslation('tools-docs');
  const pad = 28;
  const innerW = Math.max(40, width - pad * 2);
  const innerH = Math.max(40, height - pad * 2);
  const labels = series[0]?.values.map((v) => v.x) ?? [];
  const allVals = series.flatMap((s) => s.values.map((v) => v.y));
  const maxVal = Math.max(1, ...allVals, 0);

  if (chartType === 'pie') {
    const first = series[0];
    const items = first?.values ?? [];
    const total = items.reduce((sum, item) => sum + Math.max(0, item.y), 0) || 1;
    const cx = width / 2;
    const cy = height / 2;
    const r = Math.max(16, Math.min(innerW, innerH) / 2 - 8);
    let angle = -Math.PI / 2;
    const palette = ['#2563eb', '#f97316', '#10b981', '#8b5cf6', '#eab308', '#ec4899'];

    return (
      <svg viewBox={`0 0 ${width} ${height}`} className="h-full w-full" role="img" aria-label={t('slidesViewer.pieChartAria')}>
        {items.map((item, i) => {
          const slice = (Math.max(0, item.y) / total) * Math.PI * 2;
          const x1 = cx + Math.cos(angle) * r;
          const y1 = cy + Math.sin(angle) * r;
          angle += slice;
          const x2 = cx + Math.cos(angle) * r;
          const y2 = cy + Math.sin(angle) * r;
          const large = slice > Math.PI ? 1 : 0;
          const d = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`;
          return <path key={`${item.x}-${i}`} d={d} fill={palette[i % palette.length]} stroke="#fff" strokeWidth={1.5} />;
        })}
      </svg>
    );
  }

  if (chartType === 'line') {
    return (
      <svg viewBox={`0 0 ${width} ${height}`} className="h-full w-full" role="img" aria-label={t('slidesViewer.lineChartAria')}>
        <line x1={pad} y1={pad + innerH} x2={pad + innerW} y2={pad + innerH} stroke="#94a3b8" strokeWidth={1} />
        <line x1={pad} y1={pad} x2={pad} y2={pad + innerH} stroke="#94a3b8" strokeWidth={1} />
        {series.map((s, si) => {
          const step = s.values.length > 1 ? innerW / (s.values.length - 1) : 0;
          const pts = s.values
            .map((v, i) => {
              const x = pad + i * step;
              const y = pad + innerH - (Math.max(0, v.y) / maxVal) * innerH;
              return `${x},${y}`;
            })
            .join(' ');
          return (
            <polyline
              key={`${s.label}-${si}`}
              fill="none"
              stroke={s.color || '#2563eb'}
              strokeWidth={2.5}
              points={pts}
            />
          );
        })}
      </svg>
    );
  }

  const groupW = labels.length > 0 ? innerW / labels.length : innerW;
  const barW = Math.max(4, (groupW * 0.72) / Math.max(1, series.length));

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-full w-full" role="img" aria-label={t('slidesViewer.barChartAria')}>
      <line x1={pad} y1={pad + innerH} x2={pad + innerW} y2={pad + innerH} stroke="#94a3b8" strokeWidth={1} />
      {labels.map((lbl, li) => (
        <g key={`${lbl}-${li}`}>
          {series.map((s, si) => {
            const val = Math.max(0, s.values[li]?.y ?? 0);
            const h = (val / maxVal) * innerH;
            const x = pad + li * groupW + groupW * 0.14 + si * barW;
            const y = pad + innerH - h;
            return (
              <rect
                key={`${s.label}-${si}`}
                x={x}
                y={y}
                width={barW - 1}
                height={h}
                rx={2}
                fill={s.color || '#2563eb'}
              />
            );
          })}
          <text
            x={pad + li * groupW + groupW / 2}
            y={pad + innerH + 14}
            textAnchor="middle"
            fontSize={10}
            fill="#475569"
          >
            {lbl.slice(0, 10)}
          </text>
        </g>
      ))}
    </svg>
  );
}

function renderSlideElement(el: SlideElement) {
  if (el.kind === 'htmlBlock') {
    return (
      <div
        key={el.id}
        className="ogun-slide-prose flex h-full w-full flex-col justify-center overflow-hidden px-12 py-10 text-slate-900"
        dangerouslySetInnerHTML={{ __html: el.html }}
      />
    );
  }

  if (el.kind === 'image') {
    const transforms: string[] = [];
    if (el.rotate) transforms.push(`rotate(${el.rotate}deg)`);
    if (el.flipH) transforms.push('scaleX(-1)');
    if (el.flipV) transforms.push('scaleY(-1)');
    return (
      <img
        key={el.id}
        src={el.src}
        alt=""
        style={{
          position: 'absolute',
          left: el.left,
          top: el.top,
          width: el.width,
          height: el.height,
          opacity: el.opacity ?? 1,
          transform: transforms.length ? transforms.join(' ') : undefined,
          objectFit: 'contain',
        }}
      />
    );
  }

  if (el.kind === 'table') {
    return (
      <div
        key={el.id}
        style={{
          position: 'absolute',
          left: el.left,
          top: el.top,
          width: el.width,
          height: el.height,
          overflow: 'hidden',
        }}
      >
        <table className="h-full w-full border-collapse text-xs text-slate-900">
          <tbody>
            {el.rows.map((row, ri) => (
              <tr key={ri}>
                {row.map((cell, ci) => (
                  <td
                    key={ci}
                    rowSpan={cell.rowSpan}
                    colSpan={cell.colSpan}
                    style={{
                      backgroundColor: cell.fillColor,
                      color: cell.fontColor,
                      fontWeight: cell.bold ? 700 : undefined,
                      border: '1px solid rgba(100,116,139,0.4)',
                      padding: '4px 6px',
                      verticalAlign: cell.vAlign === 'mid' ? 'middle' : 'top',
                    }}
                  >
                    {cell.text}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (el.kind === 'chart') {
    return (
      <div
        key={el.id}
        style={{
          position: 'absolute',
          left: el.left,
          top: el.top,
          width: el.width,
          height: el.height,
          backgroundColor: 'rgba(255,255,255,0.85)',
          borderRadius: 6,
        }}
      >
        <InlineSlideChart
          chartType={el.chartType}
          series={el.series}
          width={el.width}
          height={el.height}
        />
      </div>
    );
  }

  const transforms: string[] = [];
  if (el.rotate) transforms.push(`rotate(${el.rotate}deg)`);
  if (el.flipH) transforms.push('scaleX(-1)');
  if (el.flipV) transforms.push('scaleY(-1)');
  const justifyContent =
    el.vAlign === 'mid' || el.vAlign === 'middle'
      ? 'center'
      : el.vAlign === 'down' || el.vAlign === 'bottom'
        ? 'flex-end'
        : 'flex-start';

  return (
    <div
      key={el.id}
      style={{
        position: 'absolute',
        left: el.left,
        top: el.top,
        width: el.width,
        height: el.height,
        backgroundColor: el.fillColor,
        backgroundImage: el.fillGradient,
        border:
          el.borderWidth && el.borderColor
            ? `${el.borderWidth}px ${el.borderType ?? 'solid'} ${el.borderColor}`
            : undefined,
        borderRadius: el.borderRadius ?? 0,
        transform: transforms.length ? transforms.join(' ') : undefined,
        display: 'flex',
        flexDirection: 'column',
        justifyContent,
        padding: 6,
        overflow: 'hidden',
        color: '#111827',
      }}
      dangerouslySetInnerHTML={{ __html: el.html }}
    />
  );
}

export function SlideCanvas({
  slide,
  widthPt,
  heightPt,
  scale,
  className = '',
}: {
  slide: PresentationSlide;
  widthPt: number;
  heightPt: number;
  scale: number;
  className?: string;
}) {
  const scaledW = Math.max(1, Math.round(widthPt * scale));
  const scaledH = Math.max(1, Math.round(heightPt * scale));

  return (
    <div
      style={{ width: scaledW, height: scaledH }}
      className={`relative shrink-0 overflow-hidden rounded-lg border border-border-default bg-white shadow-sm ${className}`}
    >
      <div
        style={{
          width: widthPt,
          height: heightPt,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          backgroundColor: slide.background.color ?? '#ffffff',
          backgroundImage: slide.background.gradient
            ? slide.background.gradient
            : slide.background.imageSrc
              ? `url("${slide.background.imageSrc}")`
              : undefined,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
        className="relative overflow-hidden text-slate-900"
      >
        {slide.elements.map(renderSlideElement)}
      </div>
    </div>
  );
}
