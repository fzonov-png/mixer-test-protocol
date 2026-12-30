import { useMemo, useState } from 'react'
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  LogOut,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  ClipboardList,
  FileSpreadsheet,
  Info,
  Plus,
  ShieldAlert,
  Thermometer,
  TriangleAlert,
  Zap
} from 'lucide-react'
import { CurrentChart, TemperatureChart } from '../components/charts'
import { Badge, PageHeader, StatusPill } from '../components/ui'
import { MAX_MEASUREMENTS, engineerName } from '../data/constants'
import {
  buildAnalysis,
  protocolSummary,
  signedProtocols,
  statusText,
  type InsightTone
} from '../lib/calc'
import {
  cx,
  fmt,
  fmtCompact,
  formatDateCompact,
  formatDateLong,
  formatDateNumeric,
  formatOperating,
  formatTodayLong,
  getGreeting,
  isTodayProtocol,
  parseISO,
  plural,
  todayISO
} from '../lib/format'
import { useApp } from '../state'
import type { Protocol } from '../types'

function monthShort(dateStr: string): string {
  return new Intl.DateTimeFormat('ru-RU', { month: 'short' }).format(parseISO(dateStr)).replace('.', '')
}

function InsightIcon({ tone }: { tone: InsightTone }) {
  if (tone === 'crit' || tone === 'warn') return <TriangleAlert size={17} />
  if (tone === 'info') return <Info size={17} />
  return <CheckCircle2 size={17} />
}

const TONE_RANK: Record<InsightTone, number> = { crit: 4, warn: 3, info: 2, ok: 1 }

export function DashboardPage() {
  const { data, engineer, setTab, startOrResumeActive, openWizard, openProtocolDetail, toast, requestSignOut } = useApp()
  const [chartMode, setChartMode] = useState<'temp' | 'current'>('temp')

  const active = data.protocols.find((p) => p.status === 'active')
  const today = todayISO()
  const todayProtocol = !active
    ? [...data.protocols]
        .filter((p) => isTodayProtocol(p, today))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.number - a.number)[0] ?? null
    : null
  const completed = useMemo(() => signedProtocols(data.protocols), [data.protocols])
  const analysis = useMemo(() => buildAnalysis(completed, data.thresholds), [completed, data.thresholds])

  const recent = useMemo(
    () =>
      [...completed]
        .sort((a, b) => `${b.date}|${String(b.number).padStart(5, '0')}`.localeCompare(`${a.date}|${String(a.number).padStart(5, '0')}`))
        .slice(0, 4),
    [completed]
  )

  const activeRows = useMemo(() => {
    if (!active) return []
    return active.measurements.map((m) => ({ ...m }))
  }, [active])

  const handleStart = () => {
    const id = startOrResumeActive()
    if (!id) return
    const protocol = data.protocols.find((p) => p.id === id)
    if (protocol?.status === 'completed') {
      openProtocolDetail(id)
      return
    }
    openWizard(id)
  }

  const handleExportSummary = async () => {
    if (!completed.length) {
      toast('Пока нет заполненных протоколов для отчёта', 'info')
      return
    }
    try {
      const { downloadSummaryWorkbook } = await import('../lib/excel')
      await downloadSummaryWorkbook(completed, data.thresholds)
      toast('Общий отчёт с графиками сформирован', 'success')
    } catch (error) {
      console.error(error)
      toast('Не удалось сформировать Excel-отчёт', 'error')
    }
  }

  const maxTempRow = analysis.maxTempRow
  const recentStatuses = useMemo(() => {
    const map = new Map<string, ReturnType<typeof protocolSummary>>()
    recent.forEach((p) => map.set(p.id, protocolSummary(p, data.thresholds)))
    return map
  }, [recent, data.thresholds])

  const priorityInsights = useMemo(
    () => [...analysis.insights].sort((a, b) => TONE_RANK[b.tone] - TONE_RANK[a.tone]).slice(0, 3),
    [analysis.insights]
  )

  const statusTotal = Math.max(1, analysis.totalMeasurements)
  const okEnd = (analysis.statusCounts.ok / statusTotal) * 360
  const warnEnd = okEnd + (analysis.statusCounts.warn / statusTotal) * 360
  const donutStyle = {
    background: `conic-gradient(#1F8A65 0deg ${okEnd}deg, #D98A1F ${okEnd}deg ${warnEnd}deg, #D9483B ${warnEnd}deg 360deg)`
  }
  const progress = active ? active.measurements.length : 0
  const progressRatio = Math.min(1, progress / MAX_MEASUREMENTS)
  const circumference = 2 * Math.PI * 78

  return (
    <div className="page dashboard-page">
      <PageHeader
        eyebrow={formatTodayLong()}
        title={`${getGreeting()}, ${engineer.name}`}
        lead="Смена, последние замеры и состояние оборудования — на одном экране."
        actions={
          <button type="button" className="btn btn-secondary header-export-btn" onClick={handleExportSummary}>
            <FileSpreadsheet size={17} />
            Общий отчёт
          </button>
        }
      />

      <section className="dash-hero-grid">
        <article className="shift-card">
          <div className="shift-art" aria-hidden="true">
            <svg viewBox="0 0 200 200" fill="none">
              <circle cx="100" cy="100" r="86" stroke="rgba(255,255,255,0.10)" strokeWidth="1.5" />
              <circle cx="100" cy="100" r="64" stroke="rgba(255,255,255,0.08)" strokeWidth="1.2" strokeDasharray="3 7" />
              <circle
                cx="100"
                cy="100"
                r="78"
                stroke="#FF8A57"
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={`${progressRatio * circumference} ${circumference}`}
                transform="rotate(-90 100 100)"
              />
              <text x="100" y="98" textAnchor="middle" fill="#FFFFFF" fontSize="30" fontWeight="800" fontFamily="Manrope, sans-serif">
                {progress}
              </text>
              <text x="100" y="120" textAnchor="middle" fill="rgba(255,255,255,0.55)" fontSize="10.5" fontFamily="IBM Plex Mono, monospace">
                ИЗ {MAX_MEASUREMENTS} ЗАМЕРОВ
              </text>
            </svg>
          </div>

          <div className="shift-card-top">
            <span className="shift-state">
              <span className={cx('live-dot', active && 'live-dot-pulse')} />
              {active ? 'Протокол в работе' : 'Смена не начата'}
            </span>
            <span className="shift-date">{formatDateLong(active ? active.date : todayISO())}</span>
          </div>

          {active ? (
            <>
              <h2 className="shift-title">Протокол №{active.number} · в работе</h2>
              <p className="shift-text">
                {active.measurements.length > 0
                  ? `Сохранено ${active.measurements.length} ${plural(active.measurements.length, 'замер', 'замера', 'замеров')}. Последний — в ${active.measurements[active.measurements.length - 1].time}. Номер протокола не меняется, данные видны всем инженерам.`
                  : 'Протокол открыт. Любой инженер может продолжить заполнение в течение дня. Номер протокола не меняется.'}
              </p>
              {activeRows.length > 0 && (
                <div className="shift-points" aria-label="Сохранённые замеры">
                  {Array.from({ length: MAX_MEASUREMENTS }).map((_, index) => (
                    <span
                      key={index}
                      className={cx('shift-point', index < progress && 'shift-point-done', index === progress && 'shift-point-current')}
                      title={index < progress ? activeRows[index]?.time : `Замер ${index + 1}`}
                    >
                      {index < progress ? activeRows[index]?.time.slice(0, 2) : index + 1}
                    </span>
                  ))}
                </div>
              )}
              <div className="shift-actions">
                <button type="button" className="btn btn-light btn-lg" onClick={() => openWizard(active.id)}>
                  {active.measurements.length ? 'Продолжить замеры' : 'Перейти к первому замеру'}
                  <ArrowRight size={18} />
                </button>
                {active.measurements.length > 0 && (
                  <span className="shift-meta">
                    {active.measurements.length === 1
                      ? formatOperating(active.measurements[0].operatingHours, active.measurements[0].operatingMinutes)
                      : `Наработка ${formatOperating(active.measurements[active.measurements.length - 1].operatingHours, active.measurements[active.measurements.length - 1].operatingMinutes)}`}
                  </span>
                )}
              </div>
            </>
          ) : todayProtocol ? (
            <>
              <h2 className="shift-title">Протокол №{todayProtocol.number} · {todayProtocol.status === 'completed' ? 'заполнен' : 'за сегодня'}</h2>
              <p className="shift-text">
                Протокол на сегодня уже создан. В течение дня можно вести только один протокол: новый создать нельзя, пока текущий день не завершён новым протоколом на следующую дату.
              </p>
              <div className="shift-actions">
                <button type="button" className="btn btn-light btn-lg" onClick={() => (todayProtocol.status === 'active' ? openWizard(todayProtocol.id) : openProtocolDetail(todayProtocol.id))}>
                  Открыть протокол
                  <ArrowRight size={18} />
                </button>
                <span className="shift-meta">Номер протокола не меняется · {formatDateLong(todayProtocol.date)}</span>
              </div>
            </>
          ) : (
            <>
              <h2 className="shift-title">Начните новый протокол</h2>
              <p className="shift-text">
                Замеры записываются последовательно, до {MAX_MEASUREMENTS} точек. После открытия протокол получает статус «В работе» и доступен всем инженерам. После окончания смены он переводится в статус «Заполнен».
              </p>
              <div className="shift-actions">
                <button type="button" className="btn btn-light btn-lg" onClick={handleStart}>
                  <Plus size={19} />
                  Начать протокол
                </button>
                <span className="shift-meta">Протокол №{analysis.protocols.length ? Math.max(...data.protocols.map((p) => p.number)) + 1 : 1} · {engineer.name}</span>
              </div>
            </>
          )}
        </article>

        <div className="dash-kpis">
          <article className="kpi-card">
            <div className="kpi-icon kpi-icon-forest">
              <ClipboardList size={19} />
            </div>
            <div className="kpi-label">Протоколов</div>
            <div className="kpi-value">{analysis.protocolCount}</div>
            <div className="kpi-sub">заполнено за всё время</div>
          </article>
          <article className="kpi-card">
            <div className="kpi-icon kpi-icon-blue">
              <Activity size={19} />
            </div>
            <div className="kpi-label">Замеров</div>
            <div className="kpi-value">{analysis.totalMeasurements}</div>
            <div className="kpi-sub">в архиве и новых</div>
          </article>
          <article className="kpi-card">
            <div className="kpi-icon kpi-icon-orange">
              <Thermometer size={19} />
            </div>
            <div className="kpi-label">Макс. температура</div>
            <div className="kpi-value">
              {maxTempRow ? (
                <>
                  {fmt(maxTempRow.maxTemp.value, 1)}
                  <small>°C</small>
                </>
              ) : (
                '—'
              )}
            </div>
            <div className="kpi-sub">
              {maxTempRow ? `${maxTempRow.maxTemp.short} · ${formatDateNumeric(maxTempRow.date)}` : 'нет данных'}
            </div>
          </article>
          <article className="kpi-card">
            <div className="kpi-icon kpi-icon-red">
              <Zap size={19} />
            </div>
            <div className="kpi-label">Средний ток</div>
            <div className="kpi-value">
              {analysis.avgCurrent !== null ? (
                <>
                  {fmt(analysis.avgCurrent, 1)}
                  <small>А</small>
                </>
              ) : (
                '—'
              )}
            </div>
            <div className="kpi-sub">
              {analysis.avgLoadPct !== null ? `${fmt(analysis.avgLoadPct, 0)} % от Iн` : 'нет данных'}
            </div>
          </article>
        </div>
      </section>

      <section className="dash-chart-grid">
        <article className="card chart-card">
          <div className="card-head">
            <div>
              <h3 className="card-title">Динамика показателей</h3>
              <p className="card-sub">
                {analysis.totalMeasurements} {plural(analysis.totalMeasurements, 'замер', 'замера', 'замеров')} по всем
                заполненным протоколам
              </p>
            </div>
            <div className="segmented" role="tablist" aria-label="Показатель на графике">
              <button
                type="button"
                role="tab"
                aria-selected={chartMode === 'temp'}
                className={cx(chartMode === 'temp' && 'active')}
                onClick={() => setChartMode('temp')}
              >
                Температуры
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={chartMode === 'current'}
                className={cx(chartMode === 'current' && 'active')}
                onClick={() => setChartMode('current')}
              >
                Ток двигателя
              </button>
            </div>
          </div>
          {analysis.chartRows.length > 0 ? (
            chartMode === 'temp' ? (
              <TemperatureChart data={analysis.chartRows} height={300} />
            ) : (
              <CurrentChart
                data={analysis.chartRows}
                ratedCurrentA={analysis.rows.at(-1)?.ratedCurrentA ?? 43}
                warnPct={data.thresholds.currentWarnPct}
                critPct={data.thresholds.currentCritPct}
                height={300}
              />
            )
          ) : (
            <div className="chart-empty">Нет заполненных замеров для построения графика</div>
          )}
        </article>

        <article className="card status-card">
          <div className="card-head">
            <div>
              <h3 className="card-title">Статус замеров</h3>
              <p className="card-sub">По справочным порогам</p>
            </div>
            <button type="button" className="text-link" onClick={() => setTab('analysis')}>
              Анализ <ArrowUpRight size={15} />
            </button>
          </div>
          <div className="status-body">
            <div className="donut" style={donutStyle}>
              <div className="donut-hole">
                <strong>{analysis.totalMeasurements}</strong>
                <span>{plural(analysis.totalMeasurements, 'замер', 'замера', 'замеров')}</span>
              </div>
            </div>
            <div className="status-legend">
              <div className="status-legend-row">
                <span className="status-legend-dot" style={{ background: '#1F8A65' }} />
                <span className="status-legend-name">Норма</span>
                <b>{analysis.statusCounts.ok}</b>
              </div>
              <div className="status-legend-row">
                <span className="status-legend-dot" style={{ background: '#D98A1F' }} />
                <span className="status-legend-name">Внимание</span>
                <b>{analysis.statusCounts.warn}</b>
              </div>
              <div className="status-legend-row">
                <span className="status-legend-dot" style={{ background: '#D9483B' }} />
                <span className="status-legend-name">Критично</span>
                <b>{analysis.statusCounts.crit}</b>
              </div>
            </div>
          </div>
          <div className="status-note">
            <ShieldAlert size={16} />
            <span>
              {analysis.statusCounts.crit > 0
                ? `В ${analysis.statusCounts.crit} ${plural(analysis.statusCounts.crit, 'замере', 'замерах', 'замерах')} есть отклонения по току или температуре.`
                : 'Отклонений по току и температуре не обнаружено.'}
            </span>
          </div>
        </article>
      </section>

      <section className="dash-bottom-grid">
        <article className="card recent-card">
          <div className="card-head">
            <div>
              <h3 className="card-title">Последние протоколы</h3>
              <p className="card-sub">Нажмите, чтобы открыть данные смены</p>
            </div>
            <button type="button" className="text-link" onClick={() => setTab('protocols')}>
              Все протоколы <ArrowUpRight size={15} />
            </button>
          </div>
          <div className="recent-list">
            {recent.map((protocol) => {
              const summary = recentStatuses.get(protocol.id)
              return (
                <button
                  key={protocol.id}
                  type="button"
                  className="recent-row"
                  onClick={() => openProtocolDetail(protocol.id)}
                >
                  <span className="recent-date">
                    <b>{formatDateNumeric(protocol.date).slice(0, 2)}</b>
                    <span>{monthShort(protocol.date)}</span>
                  </span>
                  <span className="recent-main">
                    <span className="recent-title">
                      Протокол №{protocol.number}
                      {protocol.source === 'import' && <Badge tone="neutral">Архив</Badge>}
                    </span>
                    <span className="recent-sub">
                      {protocol.measurements.length} {plural(protocol.measurements.length, 'замер', 'замера', 'замеров')} ·{' '}
                      {protocol.engineerId ? engineerName(protocol.engineerId) : 'инженер не указан'}
                    </span>
                  </span>
                  {summary && (
                    <span className="recent-status">
                      <StatusPill status={summary.status} label={statusText(summary.status)} soft />
                    </span>
                  )}
                  <span className="recent-arrow">
                    <ChevronRight size={18} />
                  </span>
                </button>
              )
            })}
                        {recent.length === 0 && <div className="empty-inline">Заполненных протоколов пока нет.</div>}
          </div>
          <div className="recent-foot">
            <span>
              <FileSpreadsheet size={15} /> Excel за каждый день и общий отчёт с графиками — во вкладке «Протоколы»
            </span>
          </div>
        </article>

        <article className="card insights-card">
          <div className="card-head">
            <div>
              <h3 className="card-title">Что требует внимания</h3>
              <p className="card-sub">Ключевые выводы по всем данным</p>
            </div>
            <span className="insight-count">{analysis.insights.length}</span>
          </div>
          <div className="insight-list">
            {priorityInsights.map((insight) => (
              <button
                key={insight.id}
                type="button"
                className={cx('insight-row', `tone-${insight.tone}`)}
                onClick={() => setTab('analysis')}
              >
                <span className="insight-icon">
                  <InsightIcon tone={insight.tone} />
                </span>
                <span className="insight-copy">
                  <strong>{insight.title}</strong>
                  <span>{insight.text}</span>
                </span>
              </button>
            ))}
            {priorityInsights.length === 0 && <div className="empty-inline">Недостаточно данных для выводов.</div>}
          </div>
          <button type="button" className="btn btn-secondary btn-full" onClick={() => setTab('analysis')}>
            Открыть анализ замеров
            <ArrowRight size={16} />
          </button>
        </article>
      </section>

      <div className="mobile-quick-actions">
        <button type="button" className="btn btn-secondary" onClick={requestSignOut}>
          <LogOut size={16} /> Выход
        </button>
        <button type="button" className="btn btn-secondary" onClick={handleExportSummary}>
          <FileSpreadsheet size={16} /> Общий отчёт
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => setTab('analysis')}>
          <CircleAlert size={16} /> Анализ
        </button>
      </div>
    </div>
  )
}
