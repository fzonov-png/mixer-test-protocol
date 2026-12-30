import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  BarChart3,
  CheckCircle2,
  ClipboardList,
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  Info,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
  Upload,
  X
} from 'lucide-react'
import { Wizard } from './components/Wizard'
import { Onboarding } from './components/Onboarding'
import { BrandMark, ConfirmDialog, Modal, Spinner, StatusPill } from './components/ui'
import { ENGINEERS, ENGINEER_MAP, MAX_MEASUREMENTS, engineerName } from './data/constants'
import seed from './data/seed.json'
import { protocolSummary, statusText } from './lib/calc'
import {
  cx,
  fmt,
  formatDateCompact,
  formatDateNumeric,
  formatIsoDateTime,
  formatOperating,
  formatTodayLong,
  isTodayProtocol,
  plural,
  protocolStatusLabel,
  todayISO,
  uid
} from './lib/format'
import {
  ACTIVE_SESSION_KEY,
  ACTIVE_SESSION_TTL_MS,
  claimActiveSession,
  clearActiveSession,
  clearFormDraft,
  createSeedData,
  downloadBlob,
  loadActiveSession,
  loadData,
  loadFormDraft,
  loadSessionEngineer,
  saveData,
  saveSessionEngineer,
  touchActiveSession,
  validateAppData,
  FORM_DRAFT_PREFIX,
  STORAGE_KEY
} from './lib/storage'
import { AnalysisPage } from './pages/AnalysisPage'
import { DashboardPage } from './pages/DashboardPage'
import { MeasurementsPage } from './pages/MeasurementsPage'
import { ProtocolsPage } from './pages/ProtocolsPage'
import { AppContext, useApp, type AppContextValue, type ToastTone } from './state'
import type {
  AppData,
  EngineerId,
  Failure,
  Measurement,
  Protocol,
  TabId,
  Thresholds
} from './types'

interface ToastItem {
  id: string
  text: string
  tone: ToastTone
}

/** Number of archive protocols imported from the source workbook. */
const seedProtocolCount = seed.protocols.length

const NAV_ITEMS: Array<{ id: TabId; label: string; short: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Обзор', short: 'Обзор', icon: LayoutDashboard },
  { id: 'measurements', label: 'Замеры', short: 'Замеры', icon: ClipboardList },
  { id: 'analysis', label: 'Анализ замеров', short: 'Анализ', icon: BarChart3 },
  { id: 'protocols', label: 'Протоколы', short: 'Протоколы', icon: FileSpreadsheet }
]

const TAB_TITLES: Record<TabId, string> = {
  dashboard: 'Обзор',
  measurements: 'Замеры',
  analysis: 'Анализ замеров',
  protocols: 'Протоколы и отчёты'
}

function nextNumber(protocols: Protocol[]): number {
  return protocols.reduce((max, p) => Math.max(max, p.number), 0) + 1
}

function createActiveProtocol(protocols: Protocol[], engineerId: EngineerId): Protocol {
  const now = new Date().toISOString()
  return {
    id: uid('p'),
    number: nextNumber(protocols),
    date: todayISO(),
    mixerSerial: '1',
    engineerId,
    lastEditedBy: engineerId,
    motor: { model: 'ELDIN A180S4У2', powerKw: 22, ratedCurrentA: 43, idleCurrentA: 23 },
    status: 'active',
    measurements: [],
    failures: [],
    createdAt: now,
    openedAt: now,
    completedAt: null,
    source: 'app'
  }
}

// ---------------------------------------------------------------------------
// Protocol detail modal
// ---------------------------------------------------------------------------

function ProtocolDetail({
  protocol,
  onClose,
  onContinue
}: {
  protocol: Protocol | null
  onClose: () => void
  onContinue: (id: string) => void
}) {
  const app = useApp()
  if (!protocol) return null
  const thresholds = app.data.thresholds
  const summary = protocolSummary(protocol, thresholds)
  const isActive = protocol.status === 'active'
  const dayProtocols = app.data.protocols.filter(
    (p) => p.date === protocol.date && p.status === 'completed' && p.measurements.length > 0
  )

  const exportDay = async () => {
    if (!protocol) return
    try {
      const { downloadDailyWorkbook } = await import('./lib/excel')
      const list = protocol.status === 'completed' ? dayProtocols : [protocol]
      await downloadDailyWorkbook(protocol.date, list, thresholds)
      app.toast(`Excel за ${formatDateNumeric(protocol.date)} сформирован`, 'success')
    } catch (error) {
      console.error(error)
      app.toast('Не удалось сформировать Excel', 'error')
    }
  }

  return (
    <Modal
      open={Boolean(protocol)}
      onClose={onClose}
      title={`Протокол №${protocol.number}`}
      subtitle={`${formatDateNumeric(protocol.date)} · ${protocolStatusLabel(protocol.status).toLowerCase()} · ${engineerName(protocol.engineerId)}`}
      size="xl"
    >
      <div className="detail-meta-grid">
        <div>
          <span>Смеситель</span>
          <b>зав. №{protocol.mixerSerial} · 1100 л</b>
        </div>
        <div>
          <span>Электродвигатель</span>
          <b>
            {protocol.motor.model} · {fmt(protocol.motor.powerKw, 1)} кВт
          </b>
        </div>
        <div>
          <span>Номинальный ток</span>
          <b>Iн {fmt(protocol.motor.ratedCurrentA, 1)} А · Iхх {fmt(protocol.motor.idleCurrentA, 1)} А</b>
        </div>
        <div>
          <span>{protocol.status === 'completed' ? 'Завершён' : 'Открыт'}</span>
          <b>
            {protocol.status === 'completed'
              ? protocol.completedAt
                ? formatIsoDateTime(protocol.completedAt)
                : formatDateNumeric(protocol.date)
              : formatIsoDateTime(protocol.openedAt ?? protocol.createdAt)}
          </b>
        </div>
      </div>

      {protocol.measurements.length > 0 && summary && (
        <div className="detail-status-line">
          <StatusPill status={summary.status} label={statusText(summary.status)} />
          <span>
            Замеров: <b>{protocol.measurements.length}</b>
          </span>
          <span>
            Макс. температура: <b>{summary.maxTemp !== null ? `${fmt(summary.maxTemp, 1)} °C` : '—'}</b>
          </span>
          <span>
            Макс. ток: <b>{summary.maxCurrent !== null ? `${fmt(summary.maxCurrent, 1)} А` : '—'}</b>
          </span>
        </div>
      )}

      <div className="detail-section-head">
        <h3>Замеры</h3>
        <span>
          {protocol.measurements.length} из {MAX_MEASUREMENTS}
        </span>
      </div>

      {protocol.measurements.length > 0 ? (
        <div className="detail-table-wrap">
          <table className="detail-table">
            <thead>
              <tr>
                <th>№</th>
                <th>Время</th>
                <th>Наработка</th>
                <th>Tокр.</th>
                <th>Tкорп.</th>
                <th>Подшипники T1–T5</th>
                <th>Опоры Tоп.1–4</th>
                <th>Tдв.</th>
                <th>Ток, А</th>
                <th>Роп.1–4</th>
                <th>Статус</th>
              </tr>
            </thead>
            <tbody>
              {protocol.measurements.map((m, index) => {
                const row = summary.rows[index]
                return (
                  <tr key={m.id}>
                    <td className="num">{index + 1}</td>
                    <td className="num">{m.time}</td>
                    <td className="num">{formatOperating(m.operatingHours, m.operatingMinutes, 'compact')}</td>
                    <td className="num">{fmt(m.temperatures.ambient, 1)}</td>
                    <td className="num">{fmt(m.temperatures.gearboxHousing, 1)}</td>
                    <td className="num">
                      {[
                        m.temperatures.gearboxBearing1,
                        m.temperatures.gearboxBearing2,
                        m.temperatures.gearboxBearing3,
                        m.temperatures.gearboxBearing4,
                        m.temperatures.gearboxBearing5
                      ].map((v) => fmt(v, 1)).join(' · ')}
                    </td>
                    <td className="num">
                      {[
                        m.temperatures.shaftSupport1,
                        m.temperatures.shaftSupport2,
                        m.temperatures.shaftSupport3,
                        m.temperatures.shaftSupport4
                      ].map((v) => fmt(v, 1)).join(' · ')}
                    </td>
                    <td className="num">{fmt(m.temperatures.engine, 1)}</td>
                    <td className="num">
                      {Math.abs(m.current.max - m.current.min) < 0.001
                        ? fmt(m.current.min, 1)
                        : `${fmt(m.current.min, 1)}–${fmt(m.current.max, 1)}`}
                    </td>
                    <td className="num">{m.pressures.map((p) => fmt(p, 1)).join(' / ')}</td>
                    <td>{row ? <StatusPill status={row.status} label={statusText(row.status)} soft /> : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty-inline empty-inline-padded">В протоколе ещё нет замеров.</div>
      )}

      {protocol.failures.length > 0 && (
        <>
          <div className="detail-section-head">
            <h3>Отказы и замечания</h3>
            <span>{protocol.failures.length}</span>
          </div>
          <div className="detail-failures">
            {protocol.failures.map((failure) => (
              <div className="detail-failure" key={failure.id}>
                <span className="detail-failure-time">{failure.time}</span>
                <div>
                  <b>{failure.description}</b>
                  {failure.cause && (
                    <p>
                      <span>Причина:</span> {failure.cause}
                    </p>
                  )}
                  {failure.actions && (
                    <p>
                      <span>Действия:</span> {failure.actions}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="modal-actions">
        {isActive ? (
          <button type="button" className="btn btn-primary" onClick={() => onContinue(protocol.id)}>
            Открыть и заполнить
          </button>
        ) : (
          <button type="button" className="btn btn-secondary" onClick={exportDay}>
            <Download size={16} />
            Excel за {formatDateNumeric(protocol.date)}
          </button>
        )}
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Закрыть
        </button>
      </div>
    </Modal>
  )
}

// ---------------------------------------------------------------------------
// Backup modal
// ---------------------------------------------------------------------------

function BackupModal({
  open,
  onClose,
  data,
  onImport,
  onReset
}: {
  open: boolean
  onClose: () => void
  data: AppData
  onImport: (next: AppData) => void
  onReset: () => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)

  const exportBackup = () => {
    const json = JSON.stringify(data, null, 2)
    const blob = new Blob([json], { type: 'application/json' })
    downloadBlob(blob, `Резервная_копия_протоколов_${todayISO()}.json`)
  }

  const handleFile = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    setImporting(true)
    try {
      const text = await file.text()
      const parsed = JSON.parse(text) as unknown
      const next = validateAppData(parsed)
      onImport(next)
      onClose()
    } catch (err) {
      console.error(err)
      setError(err instanceof Error ? err.message : 'Не удалось прочитать файл резервной копии')
    } finally {
      setImporting(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const totalActive = data.protocols.filter((p) => p.status === 'active').length
  const totalCompleted = data.protocols.filter((p) => p.status === 'completed').length

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Данные и резервные копии"
      subtitle="Все протоколы хранятся локально в этом браузере. Сделайте копию, чтобы перенести данные на другое устройство."
      size="md"
    >
      <div className="backup-stats">
        <div>
          <span>Заполнено</span>
          <b>{totalCompleted}</b>
        </div>
        <div>
          <span>В работе</span>
          <b>{totalActive}</b>
        </div>
        <div>
          <span>Замеров</span>
          <b>{data.protocols.reduce((sum, p) => sum + p.measurements.length, 0)}</b>
        </div>
      </div>

      <div className="backup-actions">
        <button type="button" className="backup-action" onClick={exportBackup}>
          <span className="backup-action-icon">
            <Download size={19} />
          </span>
          <span>
            <b>Скачать резервную копию</b>
            <small>JSON-файл со всеми протоколами, порогами и текущими замерами</small>
          </span>
        </button>
        <button type="button" className="backup-action" onClick={() => fileRef.current?.click()} disabled={importing}>
          <span className="backup-action-icon">
            {importing ? <Spinner size={18} /> : <Upload size={19} />}
          </span>
          <span>
            <b>Загрузить из резервной копии</b>
            <small>Текущие данные на устройстве будут заменены данными из файла</small>
          </span>
        </button>
        <button type="button" className="backup-action backup-action-danger" onClick={onReset}>
          <span className="backup-action-icon">
            <RefreshCw size={19} />
          </span>
          <span>
            <b>Сбросить к исходным данным</b>
            <small>Вернуть {seedProtocolCount} архивных протоколов и значения порогов по умолчанию</small>
          </span>
        </button>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        onChange={(event) => void handleFile(event.target.files?.[0])}
      />

      {error && (
        <div className="form-error-banner" role="alert">
          <TriangleAlert size={17} />
          <span>{error}</span>
        </div>
      )}

      <div className="backup-note">
        <ShieldCheck size={16} />
        <span>
          Данные не отправляются в интернет. Резервная копия содержит те же сведения, что и Excel-отчёты.
        </span>
      </div>
    </Modal>
  )
}

// ---------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------

export default function App() {
  const [data, setData] = useState<AppData>(() => loadData())
  const [engineerId, setEngineerId] = useState<EngineerId | null>(() => {
    const id = loadSessionEngineer()
    if (!id) return null
    const claim = claimActiveSession(id, ENGINEER_MAP[id].name)
    return claim.ok ? id : null
  })
  const [lockHolder, setLockHolder] = useState(() => {
    const sessionId = loadSessionEngineer()
    const current = loadActiveSession()
    if (!current) return null
    if (sessionId && current.engineerId === sessionId) return null
    return current
  })
  const [tab, setTabState] = useState<TabId>('dashboard')
  const [wizardId, setWizardId] = useState<string | null>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [profileOpen, setProfileOpen] = useState(false)
  const [backupOpen, setBackupOpen] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)
  const [signOutOpen, setSignOutOpen] = useState(false)
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const toastTimers = useRef<number[]>([])

  useEffect(() => {
    saveData(data)
  }, [data])

  useEffect(() => {
    if (!engineerId) return
    const name = ENGINEER_MAP[engineerId].name
    const tick = () => {
      const current = loadActiveSession()
      if (current && current.engineerId !== engineerId) {
        setLockHolder(current)
        setEngineerId(null)
        saveSessionEngineer(null)
        return
      }
      touchActiveSession(engineerId, name)
    }
    const releaseOnClose = () => {
      // Release the single-engineer lock on close/reload. The engineer selection lives in
      // sessionStorage, so a real tab/app close still signs out, while F5 keeps the session.
      clearActiveSession(engineerId)
    }
    tick()
    const timer = window.setInterval(tick, 15000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick()
    }
    const onPageHide = () => {
      releaseOnClose()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pagehide', onPageHide)
    window.addEventListener('beforeunload', onPageHide)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('beforeunload', onPageHide)
    }
  }, [engineerId])

  // Keep tabs in sync: data saved in one tab and the single-engineer lock changes
  // (login/logout/close) must be reflected in every other tab of this browser.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) {
        const next = loadData()
        setData((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
        return
      }
      if (event.key === ACTIVE_SESSION_KEY || event.key === null) {
        const current = loadActiveSession()
        if (engineerId) {
          if (current && current.engineerId !== engineerId) {
            setLockHolder(current)
            setEngineerId(null)
            saveSessionEngineer(null)
          }
          return
        }
        setLockHolder(current)
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [engineerId])

  useEffect(() => {
    return () => {
      toastTimers.current.forEach((timer) => window.clearTimeout(timer))
    }
  }, [])

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [tab])

  const toast = useCallback((text: string, tone: ToastTone = 'info') => {
    const id = uid('toast')
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }])
    const timer = window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id))
    }, 4200)
    toastTimers.current.push(timer)
  }, [])

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const engineer = engineerId ? ENGINEER_MAP[engineerId] : null

  const setTab = useCallback((next: TabId) => {
    setTabState(next)
  }, [])

  const selectEngineer = useCallback(
    (id: EngineerId) => {
      const claim = claimActiveSession(id, ENGINEER_MAP[id].name)
      if (!claim.ok) {
        setLockHolder(claim.holder)
        toast(`Сейчас в приложении работает ${claim.holder.engineerName}. Дождитесь завершения или выхода.`, 'error')
        return
      }
      setLockHolder(null)
      setEngineerId(id)
      saveSessionEngineer(id)
      setTabState('dashboard')
      toast(`Добро пожаловать, ${ENGINEER_MAP[id].name}`, 'success')
    },
    [toast]
  )

  const updateProtocol = useCallback((id: string, updater: (protocol: Protocol) => Protocol) => {
    setData((prev) => ({
      ...prev,
      protocols: prev.protocols.map((p) => (p.id === id ? updater(p) : p))
    }))
  }, [])

  const startOrResumeActive = useCallback(() => {
    if (!engineerId) return ''
    const active = data.protocols.find((p) => p.status === 'active')
    if (active) {
      if (active.engineerId !== engineerId || !active.openedAt) {
        const openedAt = active.openedAt ?? new Date().toISOString()
        updateProtocol(active.id, (p) => ({ ...p, openedAt: p.openedAt ?? openedAt, lastEditedBy: engineerId }))
      }
      return active.id
    }

    const today = todayISO()
    const todays = data.protocols
      .filter((p) => isTodayProtocol(p, today))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.number - a.number)
    if (todays.length > 0) {
      toast('Протокол на сегодня уже создан. В течение дня можно вести только один протокол.', 'info')
      return todays[0].id
    }

    const protocol = createActiveProtocol(data.protocols, engineerId)
    setData((prev) => ({ ...prev, protocols: [...prev.protocols, protocol] }))
    return protocol.id
  }, [data.protocols, engineerId, updateProtocol, toast])

  const openWizard = useCallback((protocolId: string) => {
    setDetailId(null)
    setWizardId(protocolId)
  }, [])

  const saveMeasurement = useCallback(
    (protocolId: string, measurement: Measurement, editIndex: number | null) => {
      updateProtocol(protocolId, (protocol) => {
        let measurements: Measurement[]
        if (editIndex !== null) {
          measurements = protocol.measurements.map((m, index) => (index === editIndex ? measurement : m))
        } else {
          if (protocol.measurements.length >= MAX_MEASUREMENTS) return protocol
          measurements = [...protocol.measurements, measurement]
        }
        return { ...protocol, measurements, lastEditedBy: engineerId ?? protocol.lastEditedBy }
      })
    },
    [updateProtocol, engineerId]
  )

  const deleteMeasurement = useCallback(
    (protocolId: string, index: number) => {
      updateProtocol(protocolId, (protocol) => ({
        ...protocol,
        measurements: protocol.measurements.filter((_, i) => i !== index),
        lastEditedBy: engineerId ?? protocol.lastEditedBy
      }))
    },
    [updateProtocol, engineerId]
  )

  const saveFailure = useCallback(
    (protocolId: string, failure: Failure, editIndex: number | null) => {
      updateProtocol(protocolId, (protocol) => {
        const failures =
          editIndex !== null
            ? protocol.failures.map((f, index) => (index === editIndex ? failure : f))
            : [...protocol.failures, failure]
        return { ...protocol, failures, lastEditedBy: engineerId ?? protocol.lastEditedBy }
      })
    },
    [updateProtocol, engineerId]
  )

  const deleteFailure = useCallback(
    (protocolId: string, failureId: string) => {
      updateProtocol(protocolId, (protocol) => ({
        ...protocol,
        failures: protocol.failures.filter((f) => f.id !== failureId),
        lastEditedBy: engineerId ?? protocol.lastEditedBy
      }))
    },
    [updateProtocol, engineerId]
  )

  const completeProtocol = useCallback(
    (protocolId: string) => {
      const completedAt = new Date().toISOString()
      updateProtocol(protocolId, (protocol) => ({
        ...protocol,
        status: 'completed',
        completedAt,
        lastEditedBy: engineerId ?? protocol.lastEditedBy
      }))
    },
    [updateProtocol, engineerId]
  )

  const deleteProtocol = useCallback((protocolId: string) => {
    clearFormDraft(protocolId)
    setData((prev) => ({ ...prev, protocols: prev.protocols.filter((p) => p.id !== protocolId) }))
  }, [])

  const updateThresholds = useCallback((thresholds: Thresholds) => {
    setData((prev) => ({ ...prev, thresholds }))
  }, [])

  const replaceData = useCallback(
    (next: AppData) => {
      // Drop persisted in-progress measurement forms so they cannot leak into imported protocols.
      try {
        Object.keys(localStorage)
          .filter((key) => key.startsWith(FORM_DRAFT_PREFIX))
          .forEach((key) => localStorage.removeItem(key))
      } catch {
        // ignore
      }
      setWizardId(null)
      setDetailId(null)
      setData(next)
      toast('Данные загружены из резервной копии', 'success')
    },
    [toast]
  )

  const resetToSeed = useCallback(() => {
    try {
      Object.keys(localStorage)
        .filter((key) => key.startsWith(FORM_DRAFT_PREFIX))
        .forEach((key) => localStorage.removeItem(key))
    } catch {
      // ignore
    }
    setWizardId(null)
    setDetailId(null)
    setData(createSeedData())
    setResetOpen(false)
    toast('Данные сброшены к исходным протоколам', 'info')
  }, [toast])

  const openProtocolDetail = useCallback((protocolId: string) => {
    setDetailId(protocolId)
  }, [])

  const switchEngineer = useCallback(
    (id: EngineerId) => {
      clearActiveSession(engineerId ?? undefined)
      const claim = claimActiveSession(id, ENGINEER_MAP[id].name)
      if (!claim.ok) {
        // Restore current lock if switch failed (should be rare).
        if (engineerId) touchActiveSession(engineerId, ENGINEER_MAP[engineerId].name)
        toast(`Сейчас в приложении работает ${claim.holder.engineerName}.`, 'error')
        return
      }
      setEngineerId(id)
      saveSessionEngineer(id)
      setProfileOpen(false)
      setTabState('dashboard')
      toast(`Вы вошли как ${ENGINEER_MAP[id].name}`, 'success')
    },
    [toast, engineerId]
  )

  const signOut = useCallback(() => {
    clearActiveSession(engineerId ?? undefined)
    setEngineerId(null)
    saveSessionEngineer(null)
    setProfileOpen(false)
    setWizardId(null)
    setDetailId(null)
  }, [engineerId])

  const activeProtocol = useMemo(() => data.protocols.find((p) => p.status === 'active') ?? null, [data.protocols])
  const wizardProtocol = wizardId ? data.protocols.find((p) => p.id === wizardId) ?? null : null
  const detailProtocol = detailId ? data.protocols.find((p) => p.id === detailId) ?? null : null

  // If the wizard's protocol disappears (deleted or data replaced), close the wizard safely.
  useEffect(() => {
    if (wizardId && !wizardProtocol) setWizardId(null)
  }, [wizardId, wizardProtocol])

  const contextValue = useMemo<AppContextValue | null>(() => {
    if (!engineer) return null
    return {
      data,
      engineer,
      tab,
      setTab,
      toast,
      openProfile: () => setProfileOpen(true),
      requestSignOut: () => setSignOutOpen(true),
      startOrResumeActive,
      openWizard,
      updateProtocol,
      saveMeasurement,
      deleteMeasurement,
      saveFailure,
      deleteFailure,
      completeProtocol,
      deleteProtocol,
      updateThresholds,
      replaceData,
      resetToSeed,
      openProtocolDetail,
      switchEngineer,
      signOut
    }
  }, [
    data,
    engineer,
    tab,
    setTab,
    toast,
    startOrResumeActive,
    openWizard,
    updateProtocol,
    saveMeasurement,
    deleteMeasurement,
    saveFailure,
    deleteFailure,
    completeProtocol,
    deleteProtocol,
    updateThresholds,
    replaceData,
    resetToSeed,
    openProtocolDetail,
    switchEngineer,
    signOut
  ])

  const toastHost = (
    <div className="toast-host" aria-live="polite" aria-atomic="false">
      {toasts.map((item) => (
        <div className={cx('toast', `toast-${item.tone}`)} key={item.id} role="status">
          <span className="toast-icon">
            {item.tone === 'success' && <CheckCircle2 size={18} />}
            {item.tone === 'error' && <TriangleAlert size={18} />}
            {item.tone === 'info' && <Info size={18} />}
          </span>
          <span className="toast-text">{item.text}</span>
          <button type="button" className="toast-close" onClick={() => dismissToast(item.id)} aria-label="Скрыть уведомление">
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  )

  if (!engineer || !contextValue) {
    return (
      <>
        <Onboarding protocols={data.protocols} onSelect={selectEngineer} lockHolder={lockHolder} />
        {toastHost}
      </>
    )
  }

  const activeBadge = activeProtocol ? activeProtocol.measurements.length : 0

  return (
    <AppContext.Provider value={contextValue}>
      <div className="app-shell">
        <aside className="sidebar" aria-label="Основная навигация">
          <div className="sidebar-brand">
            <BrandMark size={42} />
            <div>
              <b>Смеситель 1100</b>
              <span>электронный протокол</span>
            </div>
          </div>

          <nav className="sidebar-nav">
            <span className="sidebar-nav-label">Рабочее пространство</span>
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon
              const active = tab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  className={cx('sidebar-link', active && 'active')}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setTab(item.id)}
                >
                  <Icon size={19} />
                  <span>{item.label}</span>
                  {item.id === 'measurements' && activeProtocol && (
                    <em className="nav-badge">{activeBadge > 0 ? `${activeBadge}/10` : 'в работе'}</em>
                  )}
                </button>
              )
            })}
          </nav>

          <div className="sidebar-bottom">
            <button type="button" className="sidebar-data-btn" onClick={() => setBackupOpen(true)}>
              <DatabaseBackup size={18} />
              <span>
                <b>Данные и резервные копии</b>
                <small>
                  {data.protocols.filter((p) => p.status === 'completed').length} заполнено · {data.protocols.filter((p) => p.status === 'active').length} в работе
                </small>
              </span>
            </button>

            <button type="button" className="sidebar-profile" onClick={() => setProfileOpen(true)}>
              <span className="avatar" style={{ background: engineer.soft, color: engineer.accent }}>
                {engineer.initials}
              </span>
              <span className="sidebar-profile-text">
                <b>{engineer.name}</b>
                <small>Инженер-испытатель</small>
              </span>
              <span className="sidebar-profile-more">•••</span>
            </button>
            <button type="button" className="btn btn-ghost btn-full" onClick={() => setSignOutOpen(true)} style={{ justifyContent: 'center' }}>
              <LogOut size={17} />
              Выход
            </button>
          </div>
        </aside>

        <div className="app-frame">
          <header className="mobile-top">
            <div className="mobile-brand">
              <BrandMark size={34} />
              <div>
                <b>{TAB_TITLES[tab]}</b>
                <span>{formatTodayLong()}</span>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 'none' }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSignOutOpen(true)} aria-label="Выход из программы">
                <LogOut size={16} />
                Выход
              </button>
              <button type="button" className="mobile-avatar-btn" onClick={() => setProfileOpen(true)} aria-label="Профиль инженера">
                <span className="avatar" style={{ background: engineer.soft, color: engineer.accent }}>
                  {engineer.initials}
                </span>
              </button>
            </div>
          </header>

          <main className="app-main" id="main">
            {tab === 'dashboard' && <DashboardPage />}
            {tab === 'measurements' && <MeasurementsPage />}
            {tab === 'analysis' && <AnalysisPage />}
            {tab === 'protocols' && <ProtocolsPage />}
          </main>
        </div>

        <nav className="bottom-nav" aria-label="Навигация">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const active = tab === item.id
            return (
              <button
                key={item.id}
                type="button"
                className={cx('bottom-nav-link', active && 'active')}
                aria-current={active ? 'page' : undefined}
                onClick={() => setTab(item.id)}
              >
                <span className="bottom-nav-icon">
                  <Icon size={21} />
                  {item.id === 'measurements' && activeProtocol && (
                    <i className="bottom-nav-dot">{activeProtocol.measurements.length > 0 ? activeProtocol.measurements.length : '•'}</i>
                  )}
                </span>
                <span>{item.short}</span>
              </button>
            )
          })}
        </nav>

        {/* Profile menu: bottom sheet on mobile, centered on desktop */}
        <Modal
          open={profileOpen}
          onClose={() => setProfileOpen(false)}
          title="Профиль инженера"
          subtitle="Выберите инженера, от имени которого заполняется протокол."
          size="sm"
        >
          <div className="profile-list">
            {ENGINEERS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={cx('profile-row', item.id === engineer.id && 'active')}
                onClick={() => switchEngineer(item.id)}
              >
                <span className="avatar" style={{ background: item.soft, color: item.accent }}>
                  {item.initials}
                </span>
                <span className="profile-row-name">{item.name}</span>
                {item.id === engineer.id && <em>текущий</em>}
              </button>
            ))}
          </div>
          <div className="profile-actions">
            <button
              type="button"
              className="btn btn-secondary btn-full"
              onClick={() => {
                setProfileOpen(false)
                setBackupOpen(true)
              }}
            >
              <DatabaseBackup size={17} />
              Данные и резервные копии
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-full"
              onClick={() => {
                setProfileOpen(false)
                setSignOutOpen(true)
              }}
            >
              <LogOut size={17} />
              Выход
            </button>
          </div>
        </Modal>

        <ProtocolDetail
          protocol={detailProtocol}
          onClose={() => setDetailId(null)}
          onContinue={(id) => openWizard(id)}
        />

        <BackupModal
          open={backupOpen}
          onClose={() => setBackupOpen(false)}
          data={data}
          onImport={replaceData}
          onReset={() => {
            setBackupOpen(false)
            setResetOpen(true)
          }}
        />

        <ConfirmDialog
          open={resetOpen}
          title="Сбросить все данные?"
          message={
            <>
              Все добавленные протоколы, незавершённые замеры и изменённые пороги будут удалены. Останутся только{' '}
              <b>{seedProtocolCount} исходных архивных протоколов</b>. Сначала можно скачать резервную копию.
            </>
          }
          confirmLabel="Сбросить данные"
          tone="danger"
          onCancel={() => setResetOpen(false)}
          onConfirm={resetToSeed}
        />

        <ConfirmDialog
          open={signOutOpen}
          title="Выйти из программы?"
          message={
            <>
              Инженер <b>{engineer.name}</b> выйдет из приложения. Текущий протокол и данные сохранятся — другой инженер сможет войти и продолжить работу.
            </>
          }
          confirmLabel="Выйти"
          tone="danger"
          onCancel={() => setSignOutOpen(false)}
          onConfirm={() => {
            setSignOutOpen(false)
            signOut()
          }}
        />

        {wizardProtocol && <Wizard protocol={wizardProtocol} onClose={() => setWizardId(null)} />}

        {toastHost}
      </div>
    </AppContext.Provider>
  )
}
