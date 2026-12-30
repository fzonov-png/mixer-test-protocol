import { useMemo, useState } from 'react'
import {
  ArrowRight,
  CalendarDays,
  ChevronDown,
  Download,
  FileSpreadsheet,
  Files,
  Search,
  Sheet,
  Sparkles,
  UserRound
} from 'lucide-react'
import { Badge, PageHeader, Spinner, StatusPill } from '../components/ui'
import { engineerName } from '../data/constants'
import { protocolSummary, signedProtocols, statusText } from '../lib/calc'
import {
  cx,
  fmtCompact,
  formatDateLong,
  formatDateNumeric,
  formatWeekday,
  plural
} from '../lib/format'
import { useApp } from '../state'
import type { Protocol } from '../types'

type StatusFilter = 'all' | 'completed' | 'active'

function matchesQuery(protocol: Protocol, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const haystack = [
    `№${protocol.number}`,
    String(protocol.number),
    protocol.date,
    formatDateNumeric(protocol.date),
    engineerName(protocol.engineerId),
    protocol.status === 'active' ? 'в работе' : 'заполнен',
    protocol.motor.model
  ]
    .join(' ')
    .toLowerCase()
  return haystack.includes(q)
}

export function ProtocolsPage() {
  const { data, engineer, openProtocolDetail, openWizard, toast } = useApp()
  const thresholds = data.thresholds
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [busy, setBusy] = useState<string | null>(null)

  const completed = useMemo(() => signedProtocols(data.protocols), [data.protocols])
  const completedSorted = useMemo(
    () =>
      [...completed].sort((a, b) => `${b.date}|${String(b.number).padStart(5, '0')}`.localeCompare(`${a.date}|${String(a.number).padStart(5, '0')}`)),
    [completed]
  )

  const dayGroups = useMemo(() => {
    const map = new Map<string, Protocol[]>()
    completedSorted.forEach((p) => {
      const list = map.get(p.date) ?? []
      list.push(p)
      map.set(p.date, list)
    })
    return [...map.entries()]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([date, protocols]) => ({
        date,
        protocols: protocols.sort((a, b) => a.number - b.number),
        measurements: protocols.reduce((sum, p) => sum + p.measurements.length, 0),
        failures: protocols.reduce((sum, p) => sum + p.failures.length, 0)
      }))
  }, [completedSorted])

  const allSorted = useMemo(
    () =>
      [...data.protocols].sort((a, b) => {
        const statusRankA = a.status === 'active' ? 0 : 1
        const statusRankB = b.status === 'active' ? 0 : 1
        if (statusRankA !== statusRankB) return statusRankA - statusRankB
        return `${b.date}|${String(b.number).padStart(5, '0')}`.localeCompare(`${a.date}|${String(a.number).padStart(5, '0')}`)
      }),
    [data.protocols]
  )

  const filtered = useMemo(
    () =>
      allSorted.filter((p) => {
        if (statusFilter === 'completed' && p.status !== 'completed') return false
        if (statusFilter === 'active' && p.status !== 'active') return false
        return matchesQuery(p, query)
      }),
    [allSorted, statusFilter, query]
  )

  const completedSummary = useMemo(() => buildSignedSummary(completed, thresholds), [completed, thresholds])

  const withBusy = async (key: string, action: () => Promise<void>, successMessage: string) => {
    if (busy) return
    setBusy(key)
    try {
      await action()
      toast(successMessage, 'success')
    } catch (error) {
      console.error(error)
      toast('Не удалось сформировать Excel-файл. Попробуйте ещё раз.', 'error')
    } finally {
      setBusy(null)
    }
  }

  const handleSummary = () => {
    if (!completed.length) {
      toast('Нет заполненных протоколов для общего отчёта', 'info')
      return
    }
    void withBusy(
      'summary',
      async () => {
        const { downloadSummaryWorkbook } = await import('../lib/excel')
        await downloadSummaryWorkbook(completed, thresholds)
      },
      'Общий отчёт с графиками сформирован'
    )
  }

  const handleAllDays = () => {
    if (!completed.length) {
      toast('Нет заполненных протоколов для выгрузки', 'info')
      return
    }
    void withBusy(
      'all-days',
      async () => {
        const { downloadAllDaysWorkbook } = await import('../lib/excel')
        await downloadAllDaysWorkbook(completed, thresholds)
      },
      'Все дневные протоколы собраны в один файл'
    )
  }

  const handleDay = (date: string, protocols: Protocol[]) => {
    void withBusy(
      `day:${date}`,
      async () => {
        const { downloadDailyWorkbook } = await import('../lib/excel')
        await downloadDailyWorkbook(date, protocols, thresholds)
      },
      `Протокол за ${formatDateNumeric(date)} сформирован`
    )
  }

  return (
    <div className="page protocols-page">
      <PageHeader
        eyebrow="Архив и выгрузка"
        title="Протоколы и отчёты"
        lead="Данные по дням, полный архив испытаний и Excel-документы для печати и передачи."
        actions={
          <button type="button" className="btn btn-primary header-export-btn" onClick={handleSummary} disabled={busy !== null || !completed.length}>
            {busy === 'summary' ? <Spinner size={16} light /> : <FileSpreadsheet size={17} />}
            Скачать общий отчёт
          </button>
        }
      />

      <section className="report-hero">
        <div className="report-hero-copy">
          <div className="report-kicker">
            <Sparkles size={15} />
            Общий документ за все дни
          </div>
          <h2>Все испытания — в одной книге Excel</h2>
          <p>
            Сводка ключевых показателей, четыре диаграммы, полная таблица замеров, статистика по датчикам, итоги по дням
            и журнал отказов. Готово к печати и дальнейшей работе в Excel.
          </p>
          <div className="report-features">
            <span>
              <i>6</i> листов
            </span>
            <span>
              <i>4</i> график
            </span>
            <span>
              <i>{completedSummary.protocolCount}</i> {plural(completedSummary.protocolCount, 'протокол', 'протокола', 'протоколов')}
            </span>
            <span>
              <i>{completedSummary.measurementCount}</i> {plural(completedSummary.measurementCount, 'замер', 'замера', 'замеров')}
            </span>
          </div>
          <div className="report-hero-actions">
            <button type="button" className="btn btn-orange btn-lg" onClick={handleSummary} disabled={busy !== null || !completed.length}>
              {busy === 'summary' ? <Spinner size={18} light /> : <Download size={18} />}
              {busy === 'summary' ? 'Формируем документ…' : 'Скачать общий отчёт (.xlsx)'}
            </button>
            <span className="report-period">
              {completedSummary.firstDate
                ? `${formatDateNumeric(completedSummary.firstDate)} — ${formatDateNumeric(completedSummary.lastDate ?? completedSummary.firstDate)}`
                : 'нет данных'}
            </span>
          </div>
        </div>

        <div className="report-preview" aria-hidden="true">
          <div className="preview-sheet preview-sheet-back">
            <div className="preview-line w40" />
            <div className="preview-line w70" />
            <div className="preview-line w55" />
          </div>
          <div className="preview-sheet preview-sheet-front">
            <div className="preview-head">
              <span className="preview-brand-dot" />
              <div>
                <div className="preview-line w50 dark" />
                <div className="preview-line w30" />
              </div>
              <span className="preview-xlsx">XLSX</span>
            </div>
            <div className="preview-kpis">
              <div>
                <small>Замеров</small>
                <b>{completedSummary.measurementCount}</b>
              </div>
              <div>
                <small>Макс. T</small>
                <b>{completedSummary.maxTemp !== null ? `${fmtCompact(completedSummary.maxTemp, 1)}°` : '—'}</b>
              </div>
              <div>
                <small>Ср. ток</small>
                <b>{completedSummary.avgCurrent !== null ? `${fmtCompact(completedSummary.avgCurrent, 1)} А` : '—'}</b>
              </div>
            </div>
            <div className="preview-chart">
              {[42, 58, 48, 72, 65, 84, 76, 92, 70].map((height, index) => (
                <span key={index} style={{ height: `${height}%` }} className={index === 5 ? 'accent' : ''} />
              ))}
              <svg viewBox="0 0 220 80" preserveAspectRatio="none">
                <polyline points="4,62 30,48 56,56 82,34 108,42 134,22 160,30 188,12 216,22" fill="none" stroke="#123D33" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div className="preview-rows">
              <span />
              <span />
              <span />
              <span />
            </div>
          </div>
        </div>
      </section>

      <section className="days-section">
        <div className="section-head">
          <div>
            <h2 className="section-title">Протоколы по дням</h2>
            <p className="section-sub">
              {dayGroups.length} {plural(dayGroups.length, 'день', 'дня', 'дней')} с заполненными протоколами · Excel формируется
              по каждому дню
            </p>
          </div>
          <button type="button" className="btn btn-secondary" onClick={handleAllDays} disabled={busy !== null || !completed.length}>
            {busy === 'all-days' ? <Spinner size={16} /> : <Files size={17} />}
            Все дни одним файлом
          </button>
        </div>

        {dayGroups.length > 0 ? (
          <div className="day-list">
            {dayGroups.map((group) => (
              <article className="day-card" key={group.date}>
                <div className="day-date-block">
                  <span className="day-day">{formatDateNumeric(group.date).slice(0, 2)}</span>
                  <div>
                    <b>{formatDateLong(group.date)}</b>
                    <span>{formatWeekday(group.date)}</span>
                  </div>
                </div>
                <div className="day-content">
                  <div className="day-protocol-pills">
                    {group.protocols.map((protocol) => (
                      <button
                        type="button"
                        className="day-protocol-pill"
                        key={protocol.id}
                        onClick={() => openProtocolDetail(protocol.id)}
                      >
                        <span className="pill-num">№{protocol.number}</span>
                        <span>{protocol.measurements.length} {plural(protocol.measurements.length, 'замер', 'замера', 'замеров')}</span>
                        <ArrowRight size={13} />
                      </button>
                    ))}
                  </div>
                  <div className="day-meta">
                    <span>
                      <UserRound size={14} />
                      {[...new Set(group.protocols.map((p) => (p.engineerId ? engineerName(p.engineerId) : 'Инженер не указан')))].join(', ')}
                    </span>
                    <span>
                      <CalendarDays size={14} />
                      {group.measurements} {plural(group.measurements, 'замер', 'замера', 'замеров')}
                    </span>
                    {group.failures > 0 && (
                      <span className="day-meta-warn">
                        {group.failures} {plural(group.failures, 'запись', 'записи', 'записей')} об отказах
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary day-download"
                  onClick={() => handleDay(group.date, group.protocols)}
                  disabled={busy !== null}
                >
                  {busy === `day:${group.date}` ? <Spinner size={16} /> : <Sheet size={17} />}
                  Excel за день
                </button>
              </article>
            ))}
          </div>
        ) : (
          <div className="card empty-card">
            <FileSpreadsheet size={30} />
            <h3>Заполненных протоколов пока нет</h3>
            <p>Завершите смену — дневной Excel-протокол и общий отчёт появятся здесь автоматически.</p>
          </div>
        )}
      </section>

      <section className="archive-section">
        <div className="section-head">
          <div>
            <h2 className="section-title">Все протоколы</h2>
            <p className="section-sub">Архив, импортированные данные и протоколы в работе</p>
          </div>
          <div className="archive-tools">
            <label className="search-field">
              <Search size={16} />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Номер, дата, инженер…"
                aria-label="Поиск по протоколам"
              />
            </label>
            <label className="select-field">
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
                aria-label="Фильтр по статусу"
              >
                <option value="all">Все статусы</option>
                <option value="completed">Заполненные</option>
                <option value="active">В работе</option>
              </select>
              <ChevronDown size={15} />
            </label>
          </div>
        </div>

        {filtered.length > 0 ? (
          <div className="protocol-table-wrap card">
            <div className="protocol-table-head">
              <span>Протокол</span>
              <span>Дата</span>
              <span>Инженер</span>
              <span>Замеры</span>
              <span>Статус</span>
              <span />
            </div>
            <div className="protocol-table-body">
              {filtered.map((protocol) => {
                const summary = protocol.status === 'completed' ? protocolSummary(protocol, thresholds) : null
                const isActive = protocol.status === 'active'
                return (
                  <div className="protocol-table-row" key={protocol.id}>
                    <div className="protocol-cell-main">
                      <span className="protocol-num">№{protocol.number}</span>
                      <span className="protocol-motor">
                        {protocol.motor.model}
                        {protocol.source === 'import' && <Badge tone="neutral">Импорт</Badge>}
                      </span>
                    </div>
                    <div className="protocol-cell-date">{formatDateNumeric(protocol.date)}</div>
                    <div className="protocol-cell-engineer">
                      {protocol.engineerId ? engineerName(protocol.engineerId) : <span className="muted">Не указан</span>}
                    </div>
                    <div className="protocol-cell-count">
                      <b>{protocol.measurements.length}</b>
                      <span>
                        {protocol.failures.length > 0
                          ? `· ${protocol.failures.length} ${plural(protocol.failures.length, 'отказ', 'отказа', 'отказов')}`
                          : ''}
                      </span>
                    </div>
                    <div className="protocol-cell-status">
                      {protocol.status === 'active' ? (
                        <Badge tone="orange">В работе</Badge>
                      ) : (
                        <>
                          <Badge tone="ok">Заполнен</Badge>
                          {summary && <StatusPill status={summary.status} label={statusText(summary.status)} soft />}
                        </>
                      )}
                    </div>
                    <div className="protocol-cell-action">
                      <button
                        type="button"
                        className={cx('btn', isActive ? 'btn-primary' : 'btn-secondary', 'btn-sm')}
                        onClick={() => (isActive ? openWizard(protocol.id) : openProtocolDetail(protocol.id))}
                      >
                        Открыть
                        <ArrowRight size={15} />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ) : (
          <div className="card empty-card empty-card-sm">
            <Search size={24} />
            <h3>Ничего не найдено</h3>
            <p>Измените запрос или статус фильтра.</p>
          </div>
        )}
      </section>
    </div>
  )
}

function buildSignedSummary(protocols: Protocol[], thresholds: Parameters<typeof protocolSummary>[1]) {
  const rows = protocols.flatMap((p) => protocolSummary(p, thresholds).rows)
  const dates = protocols.map((p) => p.date).sort()
  const maxTemp = rows.length ? Math.max(...rows.map((r) => r.maxTemp.value)) : null
  const avgCurrent = rows.length ? rows.reduce((sum, r) => sum + r.avgCurrent, 0) / rows.length : null
  return {
    protocolCount: protocols.length,
    measurementCount: rows.length,
    firstDate: dates[0] ?? null,
    lastDate: dates.at(-1) ?? null,
    maxTemp,
    avgCurrent
  }
}
