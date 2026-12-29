import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'
import type { ChartRow } from '../lib/calc'
import { fmt, fmtCompact, formatDateNumeric } from '../lib/format'

const TEMP_SERIES = [
  { key: 'ambient', name: 'Tокр.', color: '#8A9691', dashed: true },
  { key: 'housing', name: 'Tкорп.', color: '#2F7D6B', dashed: false },
  { key: 'engine', name: 'Tдв.', color: '#D9483B', dashed: false },
  { key: 'maxBearing', name: 'Макс. подшипник', color: '#2F66B3', dashed: false },
  { key: 'maxSupport', name: 'Макс. опора', color: '#D9772E', dashed: false }
] as const

function TempTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null
  const point = payload[0].payload as ChartRow
  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-head">
        <strong>
          {formatDateNumeric(point.date)} · {point.time}
        </strong>
        <span>Протокол №{point.protocolNumber}</span>
      </div>
      <div className="chart-tooltip-rows">
        {TEMP_SERIES.map((series) => {
          const value = point[series.key]
          return (
            <div className="chart-tooltip-row" key={series.key}>
              <span>
                <i style={{ background: series.color }} />
                {series.name}
              </span>
              <b>{fmt(value, 1)} °C</b>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function CurrentTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null
  const point = payload[0].payload as ChartRow
  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-head">
        <strong>
          {formatDateNumeric(point.date)} · {point.time}
        </strong>
        <span>Протокол №{point.protocolNumber}</span>
      </div>
      <div className="chart-tooltip-rows">
        <div className="chart-tooltip-row">
          <span>
            <i style={{ background: '#E85D2A' }} />
            Средний ток
          </span>
          <b>
            {fmt(point.avgCurrent, 1)} А · {fmt(point.loadPct, 0)} %
          </b>
        </div>
        <div className="chart-tooltip-row">
          <span>
            <i style={{ background: '#123D33' }} />
            Пиковый ток
          </span>
          <b>
            {fmt(point.peakCurrent, 1)} А · {fmt(point.peakLoadPct, 0)} %
          </b>
        </div>
        <div className="chart-tooltip-note">Iн двигателя — {fmtCompact(point.ratedCurrentA, 1)} А</div>
      </div>
    </div>
  )
}

const axisTick = { fill: '#6A7671', fontSize: 11, fontFamily: 'Manrope Variable, sans-serif' }

export function TemperatureChart({ data, height = 300 }: { data: ChartRow[]; height?: number }) {
  return (
    <div className="chart-block">
      <div className="chart-legend">
        {TEMP_SERIES.map((series) => (
          <span className="legend-item" key={series.key}>
            <i
              className={series.dashed ? 'legend-line legend-dashed' : 'legend-line'}
              style={series.dashed ? { borderTopColor: series.color } : { background: series.color }}
            />
            {series.name}
          </span>
        ))}
      </div>
      <div className="chart-canvas">
        <ResponsiveContainer width="100%" height={height} minWidth={0}>
          <LineChart data={data} margin={{ top: 10, right: 8, left: -22, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#E7ECE8" strokeDasharray="3 6" />
            <XAxis
              dataKey="label"
              tick={axisTick}
              tickLine={false}
              axisLine={{ stroke: '#D9E0DB' }}
              tickMargin={10}
              minTickGap={26}
              interval="preserveStartEnd"
            />
            <YAxis
              tick={axisTick}
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              domain={['auto', 'auto']}
              width={52}
              tickFormatter={(value) => fmtCompact(Number(value), 0)}
            />
            <Tooltip content={<TempTooltip />} cursor={{ stroke: '#B9C4BD', strokeDasharray: '3 4' }} />
            {TEMP_SERIES.map((series) => (
              <Line
                key={series.key}
                type="monotone"
                dataKey={series.key}
                name={series.name}
                stroke={series.color}
                strokeWidth={series.key === 'engine' || series.key === 'maxBearing' || series.key === 'maxSupport' ? 2.4 : 1.9}
                strokeDasharray={series.dashed ? '6 5' : undefined}
                dot={data.length <= 1 ? { r: 4, strokeWidth: 2, fill: '#fff' } : false}
                activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }}
                animationDuration={700}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

export function CurrentChart({
  data,
  ratedCurrentA,
  warnPct,
  critPct,
  height = 300
}: {
  data: ChartRow[]
  ratedCurrentA: number
  warnPct: number
  critPct: number
  height?: number
}) {
  const warnLevel = (ratedCurrentA * warnPct) / 100
  const critLevel = (ratedCurrentA * critPct) / 100
  return (
    <div className="chart-block">
      <div className="chart-legend">
        <span className="legend-item">
          <i className="legend-line" style={{ background: '#E85D2A' }} />
          Средний ток
        </span>
        <span className="legend-item">
          <i className="legend-line" style={{ background: '#123D33' }} />
          Пиковый ток
        </span>
        <span className="legend-item legend-muted">
          <i className="legend-line legend-dashed" style={{ borderTopColor: '#8A9691' }} />
          Iн {fmtCompact(ratedCurrentA, 1)} А
        </span>
        <span className="legend-item legend-muted">
          <i className="legend-line legend-dashed" style={{ borderTopColor: '#D98A1F' }} />
          Предупреждение {fmtCompact(warnLevel, 1)} А
        </span>
        <span className="legend-item legend-muted">
          <i className="legend-line legend-dashed" style={{ borderTopColor: '#D9483B' }} />
          Критично {fmtCompact(critLevel, 1)} А
        </span>
      </div>
      <div className="chart-canvas">
        <ResponsiveContainer width="100%" height={height} minWidth={0}>
          <ComposedChart data={data} margin={{ top: 14, right: 10, left: -22, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#E7ECE8" strokeDasharray="3 6" />
            <XAxis
              dataKey="label"
              tick={axisTick}
              tickLine={false}
              axisLine={{ stroke: '#D9E0DB' }}
              tickMargin={10}
              minTickGap={26}
              interval="preserveStartEnd"
            />
            <YAxis
              tick={axisTick}
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              width={52}
              domain={[0, (dataMax: number) => Math.ceil((Math.max(dataMax, critLevel) * 1.14) / 5) * 5]}
              tickFormatter={(value) => fmtCompact(Number(value), 0)}
            />
            <Tooltip content={<CurrentTooltip />} cursor={{ fill: 'rgba(18, 61, 51, 0.05)' }} />
            <ReferenceLine y={ratedCurrentA} stroke="#8A9691" strokeDasharray="4 5" ifOverflow="extendDomain" />
            <ReferenceLine y={warnLevel} stroke="#D98A1F" strokeDasharray="6 5" ifOverflow="extendDomain" />
            <ReferenceLine y={critLevel} stroke="#D9483B" strokeDasharray="6 5" ifOverflow="extendDomain" />
            <Bar dataKey="avgCurrent" name="Средний ток" fill="#E85D2A" radius={[6, 6, 0, 0]} maxBarSize={28} animationDuration={650} />
            <Line
              type="monotone"
              dataKey="peakCurrent"
              name="Пиковый ток"
              stroke="#123D33"
              strokeWidth={2.4}
              dot={data.length <= 1 ? { r: 4, strokeWidth: 2, fill: '#fff' } : { r: 2.6, strokeWidth: 1.8, fill: '#fff' }}
              activeDot={{ r: 4.5, strokeWidth: 2, stroke: '#fff' }}
              animationDuration={700}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

export function MiniSparkline({
  values,
  color = '#FF8A57',
  width = 150,
  height = 44
}: {
  values: number[]
  color?: string
  width?: number
  height?: number
}) {
  if (values.length < 2) return null
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const points = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * (width - 4) + 2
      const y = height - 4 - ((v - min) / span) * (height - 8)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} fill="none" aria-hidden="true">
      <polyline points={points} stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
