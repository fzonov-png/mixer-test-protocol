import { useMemo, useState } from 'react'
import {
  ArrowRight,
  CalendarDays,
  ChevronRight,
  Clock3,
  Droplets,
  FileSpreadsheet,
  Gauge,
  ListChecks,
  Plus,
  Thermometer,
  Trash2,
  Zap
} from 'lucide-react'
import { Badge, ConfirmDialog, PageHeader, StatusPill } from '../components/ui'
import { MAX_MEASUREMENTS, PRESSURE_DEFS, SENSOR_DEFS, engineerName } from '../data/constants'
import { protocolSummary, statusText } from '../lib/calc'
import {
  fmt,
  formatDateLong,
  formatDateNumeric,
  formatOperating,
  formatTodayLong,
  isTodayProtocol,
  plural,
  todayISO
} from '../lib/format'
import { useApp } from '../state'

const WORKFLOW_STEPS = [
  { n: '01', title: 'Смена', text: 'Номер протокола, дата, двигатель' },
  { n: '02', title: 'Замеры', text: 'До 10 точек, последовательно' },
  { n: '03', title: 'Итог', text: 'Проверка, отказы, завершение смены' },
  { n: '04', title: 'Excel', text: 'Дневной протокол и общий отчёт' }
]

const MEASUREMENT_GROUPS = [
  { icon: Thermometer, title: '12 температур', text: 'Среда, корпус, T1–T5, Tоп.1–4, двигатель' },
  { icon: Zap, title: 'Ток двигателя', text: 'Одно значение или диапазон «мин–макс»' },
  { icon: Droplets, title: '4 давления', text: 'Роп.1–Роп.4 в опорах вала' },
  { icon: Clock3, title: 'Время и наработка', text: 'Метка времени и счётчик моточасов' }
]

export function MeasurementsPage() {
  const { data, engineer, startOrResumeActive, openWizard, openProtocolDetail, deleteProtocol, toast } = useApp()
  const [deleteOpen, setDeleteOpen] = useState(false)

  const active = data.protocols.find((p) => p.status === 'active')
  const today = todayISO()
  const todayProtocol = !active
    ? [...data.protocols].filter((p) => isTodayProtocol(p, today)).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.number - a.number)[0] ?? null
    : null
  const completedProtocols = useMemo(
    () =>
      data.protocols
        .filter((p) => p.status === 'completed')
        .sort((a, b) => `${b.date}|${String(b.number).padStart(5, '0')}`.localeCompare(`${a.date}|${String(a.number).padStart(5, '0')}`)),
    [data.protocols]
  )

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

  return (
    <div className="page measurements-page">
      <PageHeader
        eyebrow={formatTodayLong()}
        title="Замеры"
        lead="Рабочая область смены: один общий протокол в статусе «В работе», последовательный ввод замеров и завершение смены."
        actions={
          !active && !todayProtocol ? (
            <button type="button" className="btn btn-primary header-export-btn" onClick={handleStart}>
              <Plus size={18} />
              Новый протокол
            </button>
          ) : todayProtocol ? (
            <button type="button" className="btn btn-primary header-export-btn" onClick={() => (todayProtocol.status === 'active' ? openWizard(todayProtocol.id) : openProtocolDetail(todayProtocol.id))}>
              <ArrowRight size={18} />
              Открыть протокол №{todayProtocol.number}
            </button>
          ) : undefined
        }
      />

      {active ? (
        <div className="measure-grid">
          <section className="card draft-card">
            <div className="draft-head">
              <div>
                <div className="draft-badges">
                  <Badge tone="orange">В работе</Badge>
                  <span className="draft-date">
                    <CalendarDays size={14} /> {formatDateLong(active.date)}
                  </span>
                </div>
                <h2 className="draft-title">Протокол №{active.number}</h2>
                <p className="draft-sub">
                  {engineerName(active.engineerId)} · смеситель зав. №{active.mixerSerial} · {active.motor.model},{' '}
                  {fmt(active.motor.powerKw, 0)} кВт
                </p>
              </div>
              <div className="draft-progress-ring" aria-label={`Сохранено ${active.measurements.length} из ${MAX_MEASUREMENTS} замеров`}>
                <strong>{active.measurements.length}</strong>
                <span>из {MAX_MEASUREMENTS}</span>
              </div>
            </div>

            <div className="draft-progress">
              <div className="draft-progress-labels">
                <span>Заполнено замеров</span>
                <b>{Math.round((active.measurements.length / MAX_MEASUREMENTS) * 100)}%</b>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{ width: `${(active.measurements.length / MAX_MEASUREMENTS) * 100}%` }}
                />
              </div>
              <div className="progress-ticks" aria-hidden="true">
                {Array.from({ length: MAX_MEASUREMENTS }).map((_, index) => (
                  <span key={index} className={index < active.measurements.length ? 'done' : ''} />
                ))}
              </div>
            </div>

            {active.measurements.length > 0 ? (
              <div className="draft-points">
                <div className="draft-points-head">
                  <h3>Сохранённые замеры</h3>
                  <span>{active.failures.length ? `${active.failures.length} ${plural(active.failures.length, 'запись', 'записи', 'записей')} об отказах` : 'Отказы не зафиксированы'}</span>
                </div>
                <div className="draft-point-list">
                  {active.measurements.map((m, index) => {
                    const temps = Object.values(m.temperatures).filter((_, i) => i > 0)
                    const maxTemp = Math.max(...temps)
                    const currentText =
                      Math.abs(m.current.max - m.current.min) < 0.001
                        ? `${fmt(m.current.max, 1)} А`
                        : `${fmt(m.current.min, 1)}–${fmt(m.current.max, 1)} А`
                    return (
                      <div className="draft-point" key={m.id}>
                        <span className="draft-point-num">{String(index + 1).padStart(2, '0')}</span>
                        <span className="draft-point-time">
                          <b>{m.time}</b>
                          <small>{formatOperating(m.operatingHours, m.operatingMinutes)}</small>
                        </span>
                        <span className="draft-point-metric">
                          <small>Макс. T</small>
                          <b>{fmt(maxTemp, 1)} °C</b>
                        </span>
                        <span className="draft-point-metric">
                          <small>Ток</small>
                          <b>{currentText}</b>
                        </span>
                        {m.note.trim() && (
                          <span className="draft-point-note" title={m.note}>
                            {m.note}
                          </span>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : (
              <div className="draft-empty">
                <span className="draft-empty-icon">
                  <Gauge size={24} />
                </span>
                <div>
                  <h3>Первый замер ещё не внесён</h3>
                  <p>Откройте пошаговый мастер: сначала проверьте данные смены, затем заполните параметры первой точки.</p>
                </div>
              </div>
            )}

            <div className="draft-actions">
              <button type="button" className="btn btn-primary btn-lg" onClick={() => openWizard(active.id)}>
                {active.measurements.length ? 'Продолжить замеры' : 'Перейти к первому замеру'}
                <ArrowRight size={18} />
              </button>
              <button type="button" className="btn btn-ghost-danger" onClick={() => setDeleteOpen(true)}>
                <Trash2 size={16} />
                Удалить протокол
              </button>
            </div>
          </section>

          <aside className="measure-side">
            <section className="card protocol-rules-card">
              <div className="card-head">
                <div>
                  <h3 className="card-title">Регламент замера</h3>
                  <p className="card-sub">Что фиксируется на каждом шаге</p>
                </div>
                <span className="side-icon">
                  <ListChecks size={18} />
                </span>
              </div>
              <ol className="rules-list">
                <li>
                  <span>1</span>
                  <div>
                    <b>Время и наработка</b>
                    <p>Метка времени подставляется автоматически, наработку укажите по счётчику моточасов.</p>
                  </div>
                </li>
                <li>
                  <span>2</span>
                  <div>
                    <b>12 температур</b>
                    <p>Среда, корпус редуктора, подшипники T1–T5, опоры вала Tоп.1–Tоп.4 и двигатель.</p>
                  </div>
                </li>
                <li>
                  <span>3</span>
                  <div>
                    <b>Ток и давление</b>
                    <p>Ток двигателя — одним числом или диапазоном. Давления Роп.1–Роп.4 по умолчанию нулевые.</p>
                  </div>
                </li>
                <li>
                  <span>4</span>
                  <div>
                    <b>Примечание</b>
                    <p>Необязательное поле для наблюдений. Отказы и замечания добавляются на шаге «Итог».</p>
                  </div>
                </li>
              </ol>
              <div className="rules-note">
                <Clock3 size={15} />
                <span>Регламентные замеры выполняются каждый час. В протокол можно внести до {MAX_MEASUREMENTS} замеров.</span>
              </div>
            </section>

            <section className="card hint-card">
              <FileSpreadsheet size={20} />
              <div>
                <b>Excel формируется автоматически</b>
                <p>После завершения смены приложение сразу скачает дневной файл. Общий отчёт с графиками доступен во вкладке «Протоколы».</p>
              </div>
            </section>
          </aside>
        </div>
      ) : (
        <>
          <section className="card start-card">
            <div className="start-card-glow" aria-hidden="true" />
            <div className="start-copy">
              <span className="panel-eyebrow">
                <span>01</span> {todayProtocol ? 'Протокол за сегодня' : 'Новая смена'}
              </span>
              <h2>{todayProtocol ? `Протокол №${todayProtocol.number} уже создан` : 'Начните протокол испытаний'}</h2>
              <p>
                {todayProtocol
                  ? 'На сегодня протокол уже есть. В течение дня можно вести только один протокол — новый создать нельзя. Номер протокола не меняется, данные видны всем инженерам.'
                  : 'Приложение последовательно проведёт через идентификацию смены, замеры и итоговую проверку. Протокол сохраняется автоматически — его можно продолжать в течение дня, а номер не меняется.'}
              </p>
              <div className="start-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={() => {
                    if (!todayProtocol) {
                      handleStart()
                      return
                    }
                    if (todayProtocol.status === 'active') openWizard(todayProtocol.id)
                    else openProtocolDetail(todayProtocol.id)
                  }}
                >
                  {todayProtocol ? <ArrowRight size={19} /> : <Plus size={19} />}
                  {todayProtocol ? (todayProtocol.status === 'active' ? 'Открыть протокол' : 'Посмотреть протокол') : 'Начать протокол'}
                </button>
                <span className="start-hint">
                  Инженер: <b>{engineer.name}</b>
                </span>
              </div>
            </div>
            <div className="start-steps" aria-label="Этапы работы">
              {WORKFLOW_STEPS.map((step, index) => (
                <div className="start-step" key={step.n}>
                  <span className="start-step-n">{step.n}</span>
                  <div>
                    <b>{step.title}</b>
                    <p>{step.text}</p>
                  </div>
                  {index < WORKFLOW_STEPS.length - 1 && <ChevronRight size={16} className="start-step-arrow" />}
                </div>
              ))}
            </div>
          </section>

          <div className="measure-info-grid">
            <section className="card params-card">
              <div className="card-head">
                <div>
                  <h3 className="card-title">Что входит в один замер</h3>
                  <p className="card-sub">17 параметров, наработка и примечание</p>
                </div>
                <span className="side-icon">
                  <Gauge size={18} />
                </span>
              </div>
              <div className="params-grid">
                {MEASUREMENT_GROUPS.map((group) => (
                  <div className="param-item" key={group.title}>
                    <span className="param-icon">
                      <group.icon size={19} />
                    </span>
                    <div>
                      <b>{group.title}</b>
                      <p>{group.text}</p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="params-tags">
                {SENSOR_DEFS.map((s) => (
                  <span key={s.key}>{s.short}</span>
                ))}
                {PRESSURE_DEFS.map((p) => (
                  <span key={p.key}>{p.short}</span>
                ))}
              </div>
            </section>

            <section className="card my-protocols-card">
              <div className="card-head">
                <div>
                  <h3 className="card-title">Заполненные протоколы</h3>
                  <p className="card-sub">Общие заполненные протоколы</p>
                </div>
                <span className="insight-count">{completedProtocols.length}</span>
              </div>
              {completedProtocols.length > 0 ? (
                <div className="my-protocol-list">
                  {completedProtocols.slice(0, 4).map((protocol) => {
                    const summary = protocolSummary(protocol, data.thresholds)
                    return (
                      <button
                        key={protocol.id}
                        type="button"
                        className="my-protocol-row"
                        onClick={() => openProtocolDetail(protocol.id)}
                      >
                        <span className="my-protocol-date">
                          <b>{formatDateNumeric(protocol.date)}</b>
                          <small>№{protocol.number}</small>
                        </span>
                        <span className="my-protocol-meta">
                          {protocol.measurements.length} {plural(protocol.measurements.length, 'замер', 'замера', 'замеров')}
                        </span>
                        <StatusPill status={summary.status} label={statusText(summary.status)} soft />
                        <ChevronRight size={16} />
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div className="empty-inline empty-inline-padded">
                  После завершения смены протоколы появятся здесь. Текущий протокол в статусе «В работе» общий для всех инженеров и доступен во вкладке
                  «Протоколы».
                </div>
              )}
            </section>
          </div>
        </>
      )}

      <ConfirmDialog
        open={deleteOpen}
        title="Удалить протокол?"
        message={
          <>
            Протокол <b>№{active?.number}</b> и все внесённые в него замеры будут удалены без возможности восстановления.
          </>
        }
        confirmLabel="Удалить"
        tone="danger"
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => {
          if (active) {
            deleteProtocol(active.id)
            toast('Протокол удалён', 'info')
          }
          setDeleteOpen(false)
        }}
      />
    </div>
  )
}
