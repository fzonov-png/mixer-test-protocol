import { useMemo, useState } from 'react'
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Droplets,
  FilterX,
  Gauge,
  Info,
  Minus,
  RotateCcw,
  SlidersHorizontal,
  Thermometer,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  Wrench,
  Zap
} from 'lucide-react'
import { CurrentChart, TemperatureChart } from '../components/charts'
import { Modal, PageHeader, Spinner, StatusPill } from '../components/ui'
import { DEFAULT_THRESHOLDS, ENGINEERS, engineerName } from '../data/constants'
import {
  buildAnalysis,
  filterCompletedProtocols,
  latestCompletedDate,
  statusText
} from '../lib/calc'
import type { AnalysisFilter, AnalysisResult, InsightTone, MeasurementRow, SensorStat } from '../lib/calc'
import {
  cx,
  fmt,
  fmtCompact,
  formatDateNumeric,
  parseDecimal,
  plural
} from '../lib/format'
import { useApp } from '../state'
import type { EngineerId, Thresholds } from '../types'

const PERIOD_OPTIONS: Array<{ value: AnalysisFilter['period']; label: string }> = [
  { value: 'all', label: 'Всё время' },
  { value: '7d', label: '7 дней' },
  { value: '30d', label: '30 дней' }
]

const THRESHOLD_FIELDS: Array<{
  group: string
  hint: string
  unit: string
  warnKey: keyof Thresholds
  critKey: keyof Thresholds
}> = [
  { group: 'Подшипники редуктора', hint: 'Т1–Т5', unit: '°C', warnKey: 'bearingWarn', critKey: 'bearingCrit' },
  { group: 'Опоры вала смесителя', hint: 'Топ.1–Топ.4', unit: '°C', warnKey: 'supportWarn', critKey: 'supportCrit' },
  { group: 'Корпус редуктора', hint: 'Ткорп.', unit: '°C', warnKey: 'housingWarn', critKey: 'housingCrit' },
  { group: 'Электродвигатель', hint: 'Тдв.', unit: '°C', warnKey: 'engineWarn', critKey: 'engineCrit' },
  { group: 'Ток двигателя', hint: 'Пиковый ток замера', unit: '% Iн', warnKey: 'currentWarnPct', critKey: 'currentCritPct' }
]

function InsightIcon({ tone }: { tone: InsightTone }) {
  if (tone === 'crit' || tone === 'warn') return <TriangleAlert size={17} />
  if (tone === 'info') return <Info size={17} />
  return <CheckCircle2 size={17} />
}

function Donut({
  analysis,
  size = 'md'
}: {
  analysis: AnalysisResult
  size?: 'md' | 'sm'
}) {
  const total = analysis.totalMeasurements
  const safeTotal = Math.max(1, total)
  const okDeg = (analysis.statusCounts.ok / safeTotal) * 360
  const warnDeg = okDeg + (analysis.statusCounts.warn / safeTotal) * 360
  const background =
    total === 0
      ? '#E5EAE6'
      : `conic-gradient(#1F8A65 0deg ${okDeg}deg, #D98A1F ${okDeg}deg ${warnDeg}deg, #D9483B ${warnDeg}deg 360deg)`
  return (
    <div className={cx('donut', size === 'sm' && 'donut-sm')} style={{ background }}>
      <div className="donut-hole">
        <strong>{total}</strong>
        <span>{plural(total, 'замер', 'замера', 'замеров')}</span>
      </div>
    </div>
  )
}

function StatusPanel({ analysis }: { analysis: AnalysisResult }) {
  const share = (value: number) =>
    analysis.totalMeasurements ? Math.round((value / analysis.totalMeasurements) * 100) : 0
  return (
    <div className="status-panel">
      <Donut analysis={analysis} />
      <div className="status-legend status-legend-wide">
        <div className="status-legend-row">
          <span className="status-legend-dot" style={{ background: '#1F8A65' }} />
          <span className="status-legend-name">Норма</span>
          <b>{analysis.statusCounts.ok}</b>
          <span className="status-legend-share">{share(analysis.statusCounts.ok)}%</span>
        </div>
        <div className="status-legend-row">
          <span className="status-legend-dot" style={{ background: '#D98A1F' }} />
          <span className="status-legend-name">Внимание</span>
          <b>{analysis.statusCounts.warn}</b>
          <span className="status-legend-share">{share(analysis.statusCounts.warn)}%</span>
        </div>
        <div className="status-legend-row">
          <span className="status-legend-dot" style={{ background: '#D9483B' }} />
          <span className="status-legend-name">Критично</span>
          <b>{analysis.statusCounts.crit}</b>
          <span className="status-legend-share">{share(analysis.statusCounts.crit)}%</span>
        </div>
      </div>
    </div>
  )
}

function ThresholdModal({
  open,
  onClose,
  thresholds,
  onSave
}: {
  open: boolean
  onClose: () => void
  thresholds: Thresholds
  onSave: (next: Thresholds) => void
}) {
  const initial = useMemo(() => toStringDraft(thresholds), [thresholds])
  const [draft, setDraft] = useState<Record<keyof Thresholds, string>>(initial)

  // Re-sync when the modal is reopened with new saved values.
  const [syncKey, setSyncKey] = useState(0)
  if (syncKey !== (open ? 1 : 0)) {
    setSyncKey(open ? 1 : 0)
    if (open) setDraft(toStringDraft(thresholds))
  }

  const validation = useMemo(() => validateThresholdDraft(draft), [draft])
  const parsed = validation.values

  const setValue = (key: keyof Thresholds, value: string) => {
    setDraft((prev) => ({ ...prev, [key]: value }))
    if (!open) setSyncKey(0)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Пороги контроля"
      subtitle="Справочные значения, по которым рассчитываются статусы замеров, аналитика и Excel-отчёты."
      size="lg"
    >
      <div className="threshold-grid">
        {THRESHOLD_FIELDS.map((field) => (
          <div className="threshold-group" key={field.group}>
            <div className="threshold-group-head">
              <b>{field.group}</b>
              <span>{field.hint}</span>
            </div>
            <div className="threshold-inputs">
              <label className="threshold-input threshold-warn">
                <span>Предупреждение</span>
                <div className="input-with-unit">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={draft[field.warnKey]}
                    onChange={(event) => setValue(field.warnKey, event.target.value)}
                    aria-label={`${field.group}: порог предупреждения`}
                  />
                  <em>{field.unit}</em>
                </div>
              </label>
              <label className="threshold-input threshold-crit">
                <span>Критично</span>
                <div className="input-with-unit">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={draft[field.critKey]}
                    onChange={(event) => setValue(field.critKey, event.target.value)}
                    aria-label={`${field.group}: критический порог`}
                  />
                  <em>{field.unit}</em>
                </div>
              </label>
            </div>
          </div>
        ))}
      </div>

      {validation.errors.length > 0 ? (
        <div className="threshold-errors" role="alert">
          <CircleAlert size={17} />
          <div>
            {validation.errors.map((error) => (
              <div key={error}>{error}</div>
            ))}
          </div>
        </div>
      ) : (
        <div className="threshold-hint">
          <Info size={15} />
          <span>Предупреждение должно быть ниже критического порога. Значения применяются ко всем протоколам.</span>
        </div>
      )}

      <div className="modal-actions modal-actions-split">
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => setDraft(toStringDraft(DEFAULT_THRESHOLDS))}
        >
          <RotateCcw size={16} />
          Значения по умолчанию
        </button>
        <div className="modal-actions-right">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Отмена
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!parsed}
            onClick={() => {
              if (parsed) onSave(parsed)
            }}
          >
            Сохранить пороги
          </button>
        </div>
      </div>
    </Modal>
  )
}

function toStringDraft(thresholds: Thresholds): Record<keyof Thresholds, string> {
  return Object.fromEntries(
    Object.entries(thresholds).map(([key, value]) => [key, String(value).replace('.', ',')])
  ) as Record<keyof Thresholds, string>
}

function validateThresholdDraft(draft: Record<keyof Thresholds, string>): {
  values: Thresholds | null
  errors: string[]
} {
  const errors: string[] = []
  const values = {} as Thresholds
  const ranges: Record<keyof Thresholds, [number, number]> = {
    bearingWarn: [-50, 300],
    bearingCrit: [-50, 300],
    supportWarn: [-50, 300],
    supportCrit: [-50, 300],
    housingWarn: [-50, 300],
    housingCrit: [-50, 300],
    engineWarn: [-50, 300],
    engineCrit: [-50, 300],
    currentWarnPct: [1, 500],
    currentCritPct: [1, 500]
  }
  for (const field of THRESHOLD_FIELDS) {
    const warn = parseDecimal(draft[field.warnKey])
    const crit = parseDecimal(draft[field.critKey])
    let fieldOk = true
    if (warn === null || crit === null) {
      errors.push(`${field.group}: укажите числовые значения порогов`)
      fieldOk = false
    } else {
      const [minW, maxW] = ranges[field.warnKey]
      const [minC, maxC] = ranges[field.critKey]
      if (warn < minW || warn > maxW || crit < minC || crit > maxC) {
        errors.push(`${field.group}: значение вне допустимого диапазона`)
        fieldOk = false
      } else if (warn >= crit) {
        errors.push(`${field.group}: порог предупреждения должен быть ниже критического`)
        fieldOk = false
      }
      if (fieldOk) {
        values[field.warnKey] = warn
        values[field.critKey] = crit
      }
    }
  }
  return { values: errors.length === 0 ? values : null, errors }
}

function SensorHeatList({ analysis, thresholds }: { analysis: AnalysisResult; thresholds: Thresholds }) {
  const stats = analysis.sensorStats.filter((s) => s.unit === '°C' && s.group !== 'ambient')
  const ordered = [
    ...stats.filter((s) => s.key === 'gearboxHousing'),
    ...stats.filter((s) => s.key.startsWith('gearboxBearing')),
    ...stats.filter((s) => s.key.startsWith('shaftSupport')),
    ...stats.filter((s) => s.key === 'engine')
  ]
  const maxCrit = Math.max(90, ...ordered.map((s) => (s.critThreshold ?? 85) + 10))
  const scaleMax = Math.max(maxCrit, ...ordered.map((s) => s.max + 6))
  return (
    <div className="heat-list">
      {ordered.map((stat) => {
        const warn = stat.warnThreshold ?? thresholds.bearingWarn
        return (
          <div className="heat-row" key={stat.key}>
            <span className="heat-name">{stat.short}</span>
            <div className="heat-track" title={`Среднее ${fmt(stat.avg, 1)} °C, максимум ${fmt(stat.max, 1)} °C`}>
              <span className="heat-warn-mark" style={{ left: `${Math.min(100, (warn / scaleMax) * 100)}%` }} />
              <span
                className="heat-fill"
                style={{ width: `${Math.max(2, (stat.avg / scaleMax) * 100)}%`, background: stat.chartColor }}
              />
              <span
                className={cx('heat-max-mark', stat.status !== 'ok' && `is-${stat.status}`)}
                style={{ left: `${Math.min(99, (stat.max / scaleMax) * 100)}%` }}
              />
            </div>
            <span className="heat-values">
              <b>{fmt(stat.max, 1)}°</b>
              <small>ср. {fmt(stat.avg, 1)}°</small>
            </span>
          </div>
        )
      })}
      <div className="heat-scale">
        <span>0 °C</span>
        <span>среднее — цветная полоса · максимум — точка · штрих — порог предупреждения</span>
        <span>{fmtCompact(scaleMax, 0)} °C</span>
      </div>
    </div>
  )
}

function TrendLabel({ stat }: { stat: SensorStat }) {
  if (stat.trend.direction === 'stable') {
    return (
      <span className="trend trend-stable">
        <Minus size={14} />
        Стабильно
      </span>
    )
  }
  const up = stat.trend.direction === 'up'
  return (
    <span className={cx('trend', up ? 'trend-up' : 'trend-down')}>
      {up ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
      <span>
        {up ? 'Рост' : 'Снижение'} {up ? '+' : '−'}
        {fmt(Math.abs(stat.trend.delta), 1)} {stat.unit}
      </span>
    </span>
  )
}

function SensorsTable({ analysis }: { analysis: AnalysisResult }) {
  return (
    <div className="sensors-table-wrap">
      <table className="sensors-table">
        <thead>
          <tr>
            <th>Параметр</th>
            <th>Мин.</th>
            <th>Среднее</th>
            <th>Макс.</th>
            <th>Предупр.</th>
            <th>Критично</th>
            <th>Тренд</th>
            <th>Порог предупр.</th>
            <th>Порог критич.</th>
          </tr>
        </thead>
        <tbody>
          {analysis.sensorStats.map((stat) => (
            <tr key={stat.key}>
              <td>
                <div className="sensor-cell-name">
                  <span className="sensor-swatch" style={{ background: stat.chartColor }} />
                  <div>
                    <b>{stat.label}</b>
                    <small>{stat.unit}</small>
                  </div>
                </div>
              </td>
              <td className="num">{fmt(stat.min, 1)}</td>
              <td className="num">{fmt(stat.avg, 1)}</td>
              <td className="num">
                <span className={cx('max-value', stat.status !== 'ok' && `is-${stat.status}`)}>{fmt(stat.max, 1)}</span>
              </td>
              <td className="num">
                <span className={cx('count-chip', stat.warnCount > 0 && 'warn')}>{stat.warnCount}</span>
              </td>
              <td className="num">
                <span className={cx('count-chip', stat.critCount > 0 && 'crit')}>{stat.critCount}</span>
              </td>
              <td>
                <TrendLabel stat={stat} />
              </td>
              <td className="num muted">
                {stat.warnThreshold === null
                  ? '—'
                  : stat.group === 'current'
                    ? `${fmtCompact(stat.warnThreshold, 1)} % Iн`
                    : `${fmtCompact(stat.warnThreshold, 1)} °C`}
              </td>
              <td className="num muted">
                {stat.critThreshold === null
                  ? '—'
                  : stat.group === 'current'
                    ? `${fmtCompact(stat.critThreshold, 1)} % Iн`
                    : `${fmtCompact(stat.critThreshold, 1)} °C`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function DeviationRow({ row, onOpen }: { row: MeasurementRow; onOpen: (id: string) => void }) {
  return (
    <button type="button" className="deviation-row" onClick={() => onOpen(row.protocolId)}>
      <span className="deviation-when">
        <b>{formatDateNumeric(row.date)}</b>
        <span>
          {row.time} · протокол №{row.protocolNumber}
        </span>
      </span>
      <span className="deviation-tags">
        {row.deviations.map((deviation) => (
          <span className={cx('dev-tag', `sev-${deviation.severity}`)} key={deviation.key}>
            <b>{deviation.label}</b>
            <span>{deviation.value}</span>
            <small>порог {deviation.threshold}</small>
          </span>
        ))}
        {row.pressureFlags.map((flag) => (
          <span className="dev-tag sev-info" key={flag.key}>
            <b>{flag.label}</b>
            <span>{fmtCompact(flag.value, 2)}</span>
            <small>ненулевое давление</small>
          </span>
        ))}
      </span>
      <span className="deviation-status">
        <StatusPill status={row.status} label={statusText(row.status)} soft />
      </span>
      <span className="deviation-open">
        <ChevronRight size={17} />
      </span>
    </button>
  )
}

function ThresholdBadge({ value }: { value: string }) {
  return <span className="threshold-badge">{value}</span>
}

function EmptyAnalysis({ onReset, filterActive }: { onReset: () => void; filterActive: boolean }) {
  return (
    <div className="card empty-card analysis-empty">
      {filterActive ? <FilterX size={32} /> : <Gauge size={32} />}
      <h3>{filterActive ? 'По выбранным фильтрам нет данных' : 'Пока нет заполненных замеров'}</h3>
      <p>
        {filterActive
          ? 'Измените период или инженера — анализ строится только по подписанным протоколам с замерами.'
          : 'Завершите и подпишите первый протокол, чтобы увидеть динамику, отклонения и выводы.'}
      </p>
      {filterActive && (
        <button type="button" className="btn btn-secondary" onClick={onReset}>
          <RotateCcw size={16} />
          Сбросить фильтры
        </button>
      )}
    </div>
  )
}

export function AnalysisPage() {
  const { data, updateThresholds, toast, openProtocolDetail } = useApp()
  const latestDate = useMemo(() => latestCompletedDate(data.protocols), [data.protocols])
  const [filter, setFilter] = useState<AnalysisFilter>({ engineer: 'all', period: 'all' })
  const [thresholdsOpen, setThresholdsOpen] = useState(false)
  const [showAllDeviations, setShowAllDeviations] = useState(false)

  const filteredProtocols = useMemo(
    () => filterCompletedProtocols(data.protocols, filter, latestDate),
    [data.protocols, filter, latestDate]
  )
  const analysis = useMemo(() => buildAnalysis(filteredProtocols, data.thresholds), [filteredProtocols, data.thresholds])
  const allAnalysis = useMemo(
    () => buildAnalysis(filterCompletedProtocols(data.protocols, { engineer: 'all', period: 'all' }, latestDate), data.thresholds),
    [data.protocols, latestDate, data.thresholds]
  )

  const filterActive = filter.engineer !== 'all' || filter.period !== 'all'
  const resetFilter = () => setFilter({ engineer: 'all', period: 'all' })

  // Reset pagination when the dataset changes.
  const [lastFilterKey, setLastFilterKey] = useState(`${filter.engineer}|${filter.period}`)
  const filterKey = `${filter.engineer}|${filter.period}`
  if (filterKey !== lastFilterKey) {
    setLastFilterKey(filterKey)
    setShowAllDeviations(false)
  }

  const ratedCurrentA = analysis.rows.at(-1)?.ratedCurrentA ?? 43
  const deviationRows = useMemo(
    () =>
      [...analysis.rows]
        .filter((row) => row.deviations.length > 0 || row.pressureFlags.length > 0)
        .sort((a, b) => `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`)),
    [analysis.rows]
  )
  const visibleDeviations = showAllDeviations ? deviationRows : deviationRows.slice(0, 5)

  const warningTotal = analysis.warningMeasurements
  const critTotal = analysis.criticalMeasurements
  const deviationMeasurementCount = warningTotal + critTotal
  const pressureList = analysis.rows
    .filter((row) => row.pressureFlags.length > 0)
    .sort((a, b) => `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`))

  return (
    <div className="page analysis-page">
      <PageHeader
        eyebrow="Аналитика · заполненные протоколы"
        title="Анализ замеров"
        lead="Динамика температур, нагрузка двигателя, тренды по датчикам и все отклонения — по всем дням в одном месте."
        actions={
          <button type="button" className="btn btn-secondary header-export-btn" onClick={() => setThresholdsOpen(true)}>
            <SlidersHorizontal size={17} />
            Пороги контроля
          </button>
        }
      />

      <section className="filter-card card">
        <div className="filter-group">
          <span className="filter-label">Период</span>
          <div className="filter-chips" role="group" aria-label="Период анализа">
            {PERIOD_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={cx('filter-chip', filter.period === option.value && 'active')}
                aria-pressed={filter.period === option.value}
                onClick={() => setFilter((prev) => ({ ...prev, period: option.value }))}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <div className="filter-divider" />
        <label className="filter-group filter-engineer">
          <span className="filter-label">Инженер</span>
          <div className="select-wrap">
            <select
              value={filter.engineer}
              onChange={(event) =>
                setFilter((prev) => ({
                  ...prev,
                  engineer: event.target.value as AnalysisFilter['engineer']
                }))
              }
              aria-label="Фильтр по инженеру"
            >
              <option value="all">Все инженеры</option>
              {ENGINEERS.map((engineer) => (
                <option key={engineer.id} value={engineer.id}>
                  {engineer.name}
                </option>
              ))}
              <option value="none">Без инженера (импорт)</option>
            </select>
            <ChevronDown size={16} />
          </div>
        </label>
        <div className="filter-summary">
          <span>
            Показано <b>{analysis.totalMeasurements}</b> из {allAnalysis.totalMeasurements}{' '}
            {plural(allAnalysis.totalMeasurements, 'замера', 'замеров', 'замеров')}
            {filter.period !== 'all' && latestDate ? ` · отчёт от ${formatDateNumeric(latestDate)}` : ''}
          </span>
          {filterActive && (
            <button type="button" className="text-link" onClick={resetFilter}>
              <RotateCcw size={14} />
              Сбросить
            </button>
          )}
        </div>
      </section>

      {analysis.totalMeasurements === 0 ? (
        <EmptyAnalysis filterActive={filterActive} onReset={resetFilter} />
      ) : (
        <>
          <section className="analysis-kpis" aria-label="Ключевые показатели">
            <article className="analysis-kpi">
              <div className="analysis-kpi-top">
                <span className="analysis-kpi-icon kpi-icon-forest">
                  <Gauge size={18} />
                </span>
                <span className="analysis-kpi-label">Замеров</span>
              </div>
              <div className="analysis-kpi-value">{analysis.totalMeasurements}</div>
              <div className="analysis-kpi-sub">
                {analysis.protocolCount} {plural(analysis.protocolCount, 'протокол', 'протокола', 'протоколов')} ·{' '}
                {analysis.daily.length} {plural(analysis.daily.length, 'день', 'дня', 'дней')}
              </div>
            </article>
            <article className="analysis-kpi">
              <div className="analysis-kpi-top">
                <span className="analysis-kpi-icon kpi-icon-orange">
                  <Zap size={18} />
                </span>
                <span className="analysis-kpi-label">Средний ток</span>
                {analysis.peakLoadPct !== null && (
                  <span className="analysis-kpi-flag">
                    <StatusPill
                      status={analysis.peakLoadPct >= data.thresholds.currentCritPct ? 'crit' : analysis.peakLoadPct >= data.thresholds.currentWarnPct ? 'warn' : 'ok'}
                      label={`пик ${fmt(analysis.peakLoadPct, 0)} %`}
                      soft
                    />
                  </span>
                )}
              </div>
              <div className="analysis-kpi-value">
                {analysis.avgCurrent !== null ? fmt(analysis.avgCurrent, 1) : '—'}
                <small>А</small>
              </div>
              <div className="analysis-kpi-sub">
                {fmt(analysis.avgLoadPct ?? 0, 0)} % от Iн · пик {analysis.peakCurrent !== null ? `${fmt(analysis.peakCurrent, 1)} А` : '—'}
              </div>
            </article>
            <article className="analysis-kpi">
              <div className="analysis-kpi-top">
                <span className="analysis-kpi-icon kpi-icon-red">
                  <Thermometer size={18} />
                </span>
                <span className="analysis-kpi-label">Макс. температура</span>
              </div>
              <div className="analysis-kpi-value">
                {analysis.maxTempRow ? fmt(analysis.maxTempRow.maxTemp.value, 1) : '—'}
                <small>°C</small>
              </div>
              <div className="analysis-kpi-sub">
                {analysis.maxTempRow
                  ? `${analysis.maxTempRow.maxTemp.short} · ${formatDateNumeric(analysis.maxTempRow.date)}, ${analysis.maxTempRow.time}`
                  : 'нет данных'}
              </div>
            </article>
            <article className="analysis-kpi">
              <div className="analysis-kpi-top">
                <span className="analysis-kpi-icon kpi-icon-amber">
                  <TriangleAlert size={18} />
                </span>
                <span className="analysis-kpi-label">Замеры с отклонениями</span>
              </div>
              <div className="analysis-kpi-value">
                {deviationMeasurementCount}
                <small>/ {analysis.totalMeasurements}</small>
              </div>
              <div className="analysis-kpi-sub">
                {critTotal} {plural(critTotal, 'критичный', 'критичных', 'критичных')} · {warningTotal}{' '}
                {plural(warningTotal, 'внимание', 'внимание', 'внимание')}
              </div>
            </article>
            <article className="analysis-kpi">
              <div className="analysis-kpi-top">
                <span className="analysis-kpi-icon kpi-icon-blue">
                  <Wrench size={18} />
                </span>
                <span className="analysis-kpi-label">Отказы и замечания</span>
              </div>
              <div className="analysis-kpi-value">{analysis.failures.length}</div>
              <div className="analysis-kpi-sub">
                {analysis.failureGroups.length} {plural(analysis.failureGroups.length, 'формулировка', 'формулировки', 'формулировок')} ·{' '}
                {analysis.pressureRows.length} {plural(analysis.pressureRows.length, 'импульс', 'импульса', 'импульсов')} давления
              </div>
            </article>
          </section>

          <section className="card insights-board">
            <div className="card-head">
              <div>
                <h3 className="card-title">Ключевые выводы</h3>
                <p className="card-sub">Автоматический разбор выбранного набора данных</p>
              </div>
              <span className="insight-count">{analysis.insights.length}</span>
            </div>
            <div className="insights-board-grid">
              {analysis.insights.map((insight, index) => (
                <article className={cx('insight-board-item', `tone-${insight.tone}`, index === 0 && 'insight-board-wide')} key={insight.id}>
                  <span className="insight-icon">
                    <InsightIcon tone={insight.tone} />
                  </span>
                  <div>
                    <h4>{insight.title}</h4>
                    <p>{insight.text}</p>
                  </div>
                </article>
              ))}
            </div>
          </section>

          <section className="analysis-chart-grid">
            <article className="card chart-card analysis-chart-main">
              <div className="card-head">
                <div>
                  <h3 className="card-title">Температурная динамика</h3>
                  <p className="card-sub">
                    Tокр., корпус, двигатель и максимальные значения по подшипникам и опорам
                  </p>
                </div>
                <span className="chart-unit">°C</span>
              </div>
              <TemperatureChart data={analysis.chartRows} height={320} />
            </article>

            <article className="card status-card analysis-status-card">
              <div className="card-head">
                <div>
                  <h3 className="card-title">Структура статусов</h3>
                  <p className="card-sub">Доля замеров по уровню отклонений</p>
                </div>
              </div>
              <StatusPanel analysis={analysis} />
              <div className="status-note">
                <Info size={15} />
                <span>Статус определяется по наиболее серьёзному отклонению температуры или пикового тока.</span>
              </div>
            </article>
          </section>

          <section className="analysis-chart-grid analysis-chart-grid-even">
            <article className="card chart-card analysis-chart-main">
              <div className="card-head">
                <div>
                  <h3 className="card-title">Ток двигателя</h3>
                  <p className="card-sub">
                    Средний и пиковый ток в каждом замере · Iн = {fmtCompact(ratedCurrentA, 1)} А
                  </p>
                </div>
                <span className="chart-unit">А</span>
              </div>
              <CurrentChart
                data={analysis.chartRows}
                ratedCurrentA={ratedCurrentA}
                warnPct={data.thresholds.currentWarnPct}
                critPct={data.thresholds.currentCritPct}
                height={320}
              />
            </article>

            <article className="card heat-card">
              <div className="card-head">
                <div>
                  <h3 className="card-title">Нагрев по узлам</h3>
                  <p className="card-sub">Среднее и максимум за период</p>
                </div>
              </div>
              <SensorHeatList analysis={analysis} thresholds={data.thresholds} />
            </article>
          </section>

          <section className="card data-card sensors-card">
            <div className="card-head">
              <div>
                <h3 className="card-title">Датчики и параметры</h3>
                <p className="card-sub">
                  Минимум, среднее, максимум, тренд и число выходов за пороги · {analysis.totalMeasurements}{' '}
                  {plural(analysis.totalMeasurements, 'замер', 'замера', 'замеров')}
                </p>
              </div>
              <span className="side-icon">
                <Gauge size={18} />
              </span>
            </div>
            <SensorsTable analysis={analysis} />
            <div className="data-footnote">
              <Info size={15} />
              <span>
                Тренд — линейная регрессия по хронологии замеров: расчётное изменение показателя от первого замера к
                последнему. «Предупр.» — от порога предупреждения до критического, «Критично» — на критическом пороге и выше.
              </span>
            </div>
          </section>

          <section className="analysis-bottom-grid">
            <article className="card deviations-card">
              <div className="card-head">
                <div>
                  <h3 className="card-title">Замеры с отклонениями</h3>
                  <p className="card-sub">
                    {deviationRows.length} {plural(deviationRows.length, 'замер', 'замера', 'замеров')} с превышениями порогов
                    или ненулевым давлением
                  </p>
                </div>
              </div>
              {deviationRows.length > 0 ? (
                <>
                  <div className="deviation-list">
                    {visibleDeviations.map((row) => (
                      <DeviationRow key={row.id} row={row} onOpen={openProtocolDetail} />
                    ))}
                  </div>
                  {deviationRows.length > 5 && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-full deviations-more"
                      onClick={() => setShowAllDeviations((prev) => !prev)}
                    >
                      {showAllDeviations
                        ? 'Свернуть список'
                        : `Показать все (${deviationRows.length})`}
                    </button>
                  )}
                </>
              ) : (
                <div className="empty-inline empty-inline-padded">Отклонений по порогам нет.</div>
              )}
            </article>

            <div className="analysis-bottom-side">
              <article className="card pressure-card">
                <div className="card-head">
                  <div>
                    <h3 className="card-title">Давление в опорах</h3>
                    <p className="card-sub">Роп.1–Роп.4 · ненулевые показания</p>
                  </div>
                  <span className="side-icon side-icon-blue">
                    <Droplets size={18} />
                  </span>
                </div>
                {pressureList.length > 0 ? (
                  <div className="pressure-list">
                    {pressureList.map((row) => (
                      <button type="button" className="pressure-row" key={row.id} onClick={() => openProtocolDetail(row.protocolId)}>
                        <span className="pressure-when">
                          <b>
                            {formatDateNumeric(row.date)} · {row.time}
                          </b>
                          <small>Протокол №{row.protocolNumber}</small>
                        </span>
                        <span className="pressure-flags">
                          {row.pressureFlags.map((flag) => (
                            <span key={flag.key}>
                              {flag.label} <b>{fmtCompact(flag.value, 2)}</b>
                            </span>
                          ))}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="pressure-empty">
                    <CheckCircle2 size={18} />
                    Во всех замерах давление в опорах равно нулю.
                  </div>
                )}
              </article>

              <article className="card failures-card">
                <div className="card-head">
                  <div>
                    <h3 className="card-title">Отказы и замечания</h3>
                    <p className="card-sub">Сгруппировано по описанию, причине и действиям</p>
                  </div>
                  <span className="insight-count">{analysis.failures.length}</span>
                </div>
                {analysis.failureGroups.length > 0 ? (
                  <div className="failure-groups">
                    {analysis.failureGroups.map((group) => (
                      <div className="failure-group" key={group.key}>
                        <div className="failure-group-head">
                          <b>{group.description}</b>
                          <span className="failure-count">
                            {group.count} {plural(group.count, 'раз', 'раза', 'раз')}
                          </span>
                        </div>
                        <div className="failure-field">
                          <span>Причина</span>
                          <p>{group.cause || '—'}</p>
                        </div>
                        <div className="failure-field">
                          <span>Действия</span>
                          <p>{group.actions || '—'}</p>
                        </div>
                        <div className="failure-dates">
                          {group.records.map((record) => (
                            <span key={record.id}>
                              №{record.protocolNumber} · {formatDateNumeric(record.date)} · {record.time}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="pressure-empty">
                    <CheckCircle2 size={18} />
                    Отказы и замечания не зафиксированы.
                  </div>
                )}
              </article>
            </div>
          </section>

          <div className="analysis-summary-strip">
            <div>
              <span>Протоколы в выборке</span>
              <div className="analysis-protocol-chips">
                {analysis.protocols.map((protocol) => (
                  <button key={protocol.id} type="button" onClick={() => openProtocolDetail(protocol.id)}>
                    №{protocol.number} · {formatDateNumeric(protocol.date)}
                    <ArrowUpRight size={13} />
                  </button>
                ))}
              </div>
            </div>
            <p>
              Пороги: подшипники {fmtCompact(data.thresholds.bearingWarn, 1)}/{fmtCompact(data.thresholds.bearingCrit, 1)} °C ·
              опоры {fmtCompact(data.thresholds.supportWarn, 1)}/{fmtCompact(data.thresholds.supportCrit, 1)} °C · корпус{' '}
              {fmtCompact(data.thresholds.housingWarn, 1)}/{fmtCompact(data.thresholds.housingCrit, 1)} °C · двигатель{' '}
              {fmtCompact(data.thresholds.engineWarn, 1)}/{fmtCompact(data.thresholds.engineCrit, 1)} °C · ток{' '}
              {fmtCompact(data.thresholds.currentWarnPct, 1)}/{fmtCompact(data.thresholds.currentCritPct, 1)} % Iн
            </p>
          </div>
        </>
      )}

      <ThresholdModal
        open={thresholdsOpen}
        onClose={() => setThresholdsOpen(false)}
        thresholds={data.thresholds}
        onSave={(next) => {
          updateThresholds(next)
          setThresholdsOpen(false)
          toast('Пороги контроля обновлены — аналитика пересчитана', 'success')
        }}
      />
    </div>
  )
}
