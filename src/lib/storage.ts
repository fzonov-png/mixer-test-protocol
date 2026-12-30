import seed from '../data/seed.json'
import { ENGINEERS, MAX_MEASUREMENTS } from '../data/constants'
import type {
  AppData,
  EngineerId,
  Failure,
  Measurement,
  MotorSpec,
  Protocol,
  Temperatures,
  Thresholds
} from '../types'

export const STORAGE_KEY = 'mixer-protocol-data-v1'
export const ENGINEER_SESSION_KEY = 'mixer-protocol-engineer-session'
export const FORM_DRAFT_PREFIX = 'mixer-protocol-form-v1:'
export const ACTIVE_SESSION_KEY = 'mixer-protocol-active-session-v1'
export const ACTIVE_SESSION_TTL_MS = 2 * 60 * 1000

export interface ActiveSessionLock {
  engineerId: EngineerId
  engineerName: string
  at: number
}

/** Seed protocols are stored in an older raw format (e.g. status "signed"), so normalize them on read. */
function normalizedSeedProtocols(): Protocol[] {
  const copy = JSON.parse(JSON.stringify(seed)) as { protocols: unknown[]; thresholds: Thresholds }
  return copy.protocols.map((raw) => validateProtocol(raw))
}

export function createSeedData(): AppData {
  const copy = JSON.parse(JSON.stringify(seed)) as { protocols: unknown[]; thresholds: Thresholds }
  return { version: 1, protocols: normalizedSeedProtocols(), thresholds: copy.thresholds }
}

/**
 * The imported archive always mirrors the source workbook (seed.json).
 * When the workbook is re-extracted, previously stored import copies are replaced
 * with the fresh ones, while protocols created in the app and custom thresholds
 * are left untouched. This also refreshes old localStorage data and old backups.
 */
function syncSeedImports(data: AppData): AppData {
  const seedCopy = JSON.parse(JSON.stringify(seed)) as { protocols: unknown[]; thresholds: Thresholds }
  const seedProtocols = seedCopy.protocols.map((raw) => validateProtocol(raw))
  const own = data.protocols
    .filter((p) => p.source !== 'import')
    .sort((a, b) => a.number - b.number || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
  // App-created protocols signed before the workbook grew (e.g. №5) must not clash with
  // the newly imported archive numbers — shift only the conflicting tail.
  const maxSeedNumber = seedProtocols.reduce((max, p) => Math.max(max, p.number), 0)
  const hasConflict = own.some(
    (p, index) => p.number <= maxSeedNumber || (index > 0 && p.number <= own[index - 1].number)
  )
  let cursor = maxSeedNumber + 1
  const protocols = hasConflict ? own.map((p) => ({ ...p, number: cursor++ })) : own
  return { ...data, protocols: [...seedProtocols, ...protocols] }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isEngineerId(value: unknown): value is EngineerId {
  return typeof value === 'string' && ENGINEERS.some((e) => e.id === value)
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
}

function validateTemperature(value: unknown, field: string): number {
  if (!isFiniteNumber(value)) throw new Error(`Повреждено поле температур: ${field}`)
  return value
}

function validateMeasurement(raw: unknown, index: number): Measurement {
  if (!isRecord(raw)) throw new Error(`Повреждён замер №${index + 1}`)
  const t = raw.temperatures
  if (!isRecord(t)) throw new Error(`Повреждены температуры замера №${index + 1}`)
  const temperatures: Temperatures = {
    ambient: validateTemperature(t.ambient, 'Tокр.'),
    gearboxHousing: validateTemperature(t.gearboxHousing, 'Tкорп.'),
    gearboxBearing1: validateTemperature(t.gearboxBearing1, 'T1'),
    gearboxBearing2: validateTemperature(t.gearboxBearing2, 'T2'),
    gearboxBearing3: validateTemperature(t.gearboxBearing3, 'T3'),
    gearboxBearing4: validateTemperature(t.gearboxBearing4, 'T4'),
    gearboxBearing5: validateTemperature(t.gearboxBearing5, 'T5'),
    shaftSupport1: validateTemperature(t.shaftSupport1, 'Tоп.1'),
    shaftSupport2: validateTemperature(t.shaftSupport2, 'Tоп.2'),
    shaftSupport3: validateTemperature(t.shaftSupport3, 'Tоп.3'),
    shaftSupport4: validateTemperature(t.shaftSupport4, 'Tоп.4'),
    engine: validateTemperature(t.engine, 'Tдв.')
  }
  const current = raw.current
  if (!isRecord(current) || !isFiniteNumber(current.min) || !isFiniteNumber(current.max)) {
    throw new Error(`Повреждён ток двигателя в замере №${index + 1}`)
  }
  if (!Array.isArray(raw.pressures) || raw.pressures.length !== 4 || !raw.pressures.every(isFiniteNumber)) {
    throw new Error(`Повреждены давления в замере №${index + 1}`)
  }
  if (typeof raw.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(raw.time)) {
    throw new Error(`Повреждено время замера №${index + 1}`)
  }
  if (!isFiniteNumber(raw.operatingHours) || !isFiniteNumber(raw.operatingMinutes)) {
    throw new Error(`Повреждена наработка в замере №${index + 1}`)
  }
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `m-${Date.now()}-${index}`,
    time: raw.time,
    operatingHours: raw.operatingHours,
    operatingMinutes: raw.operatingMinutes,
    temperatures,
    current: { min: current.min, max: current.max },
    pressures: [raw.pressures[0], raw.pressures[1], raw.pressures[2], raw.pressures[3]],
    note: typeof raw.note === 'string' ? raw.note : '',
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString()
  }
}

function validateFailure(raw: unknown, index: number): Failure {
  if (!isRecord(raw)) throw new Error(`Повреждена запись об отказе №${index + 1}`)
  if (typeof raw.time !== 'string' || typeof raw.description !== 'string') {
    throw new Error(`Повреждена запись об отказе №${index + 1}`)
  }
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `f-${Date.now()}-${index}`,
    time: raw.time,
    description: raw.description,
    cause: typeof raw.cause === 'string' ? raw.cause : '',
    actions: typeof raw.actions === 'string' ? raw.actions : ''
  }
}

function validateMotor(raw: unknown): MotorSpec {
  if (!isRecord(raw)) throw new Error('Повреждены данные электродвигателя')
  if (
    typeof raw.model !== 'string' ||
    !isFiniteNumber(raw.powerKw) ||
    !isFiniteNumber(raw.ratedCurrentA) ||
    !isFiniteNumber(raw.idleCurrentA)
  ) {
    throw new Error('Повреждены данные электродвигателя')
  }
  return {
    model: raw.model,
    powerKw: raw.powerKw,
    ratedCurrentA: raw.ratedCurrentA,
    idleCurrentA: raw.idleCurrentA
  }
}

function normalizeStatus(value: unknown): Protocol['status'] | null {
  if (value === 'active' || value === 'draft') return 'active'
  if (value === 'completed' || value === 'signed') return 'completed'
  return null
}

function validateProtocol(raw: unknown): Protocol {
  if (!isRecord(raw)) throw new Error('Повреждён протокол')
  if (!isFiniteNumber(raw.number) || !isIsoDate(raw.date)) throw new Error('Повреждены номер или дата протокола')
  const status = normalizeStatus(raw.status)
  if (!status) throw new Error('Повреждён статус протокола')
  if (!Array.isArray(raw.measurements) || raw.measurements.length > MAX_MEASUREMENTS) {
    throw new Error('Повреждён список замеров протокола')
  }
  if (raw.engineerId !== null && raw.engineerId !== undefined && !isEngineerId(raw.engineerId)) {
    throw new Error('Неизвестный инженер в протоколе')
  }
  if (raw.lastEditedBy !== null && raw.lastEditedBy !== undefined && !isEngineerId(raw.lastEditedBy)) {
    throw new Error('Неизвестный инженер в протоколе')
  }
  const measurements = raw.measurements.map((m, i) => validateMeasurement(m, i))
  const failures = Array.isArray(raw.failures) ? raw.failures.map((f, i) => validateFailure(f, i)) : []
  const createdAt = typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString()
  const openedAt = typeof raw.openedAt === 'string' ? raw.openedAt : status === 'active' ? createdAt : null
  const completedAt =
    typeof raw.completedAt === 'string'
      ? raw.completedAt
      : typeof raw.signedAt === 'string'
        ? raw.signedAt
        : null
  const engineerId = (raw.engineerId as EngineerId | null | undefined) ?? null
  const lastEditedBy = (raw.lastEditedBy as EngineerId | null | undefined) ?? engineerId
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `p-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    number: raw.number,
    date: raw.date,
    mixerSerial: typeof raw.mixerSerial === 'string' ? raw.mixerSerial : '1',
    engineerId,
    lastEditedBy,
    motor: validateMotor(raw.motor),
    status,
    measurements,
    failures,
    createdAt,
    openedAt,
    completedAt,
    source: raw.source === 'import' ? 'import' : 'app',
    sheetName: typeof raw.sheetName === 'string' ? raw.sheetName : undefined
  }
}

function validateThresholds(raw: unknown): Thresholds {
  if (!isRecord(raw)) throw new Error('Повреждены пороговые значения')
  const keys: Array<keyof Thresholds> = [
    'bearingWarn',
    'bearingCrit',
    'supportWarn',
    'supportCrit',
    'housingWarn',
    'housingCrit',
    'engineWarn',
    'engineCrit',
    'currentWarnPct',
    'currentCritPct'
  ]
  const result = {} as Thresholds
  for (const key of keys) {
    if (!isFiniteNumber(raw[key])) throw new Error('Повреждены пороговые значения')
    result[key] = raw[key] as number
  }
  return result
}

export function validateAppData(raw: unknown): AppData {
  if (!isRecord(raw)) throw new Error('Файл резервной копии имеет неверный формат')
  if (!Array.isArray(raw.protocols)) throw new Error('В файле отсутствует список протоколов')
  const protocols = raw.protocols.map(validateProtocol)
  const thresholds = validateThresholds(raw.thresholds)
  return syncSeedImports({ version: 1, protocols, thresholds })
}

export function loadData(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return createSeedData()
    return validateAppData(JSON.parse(raw))
  } catch (error) {
    console.warn('Не удалось загрузить сохранённые данные, используются исходные данные.', error)
    return createSeedData()
  }
}

export function saveData(data: AppData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
  } catch (error) {
    console.warn('Не удалось сохранить данные в localStorage.', error)
  }
}

export function hasSavedData(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null
  } catch {
    return false
  }
}

export function loadSessionEngineer(): EngineerId | null {
  try {
    const value = sessionStorage.getItem(ENGINEER_SESSION_KEY)
    return isEngineerId(value) ? value : null
  } catch {
    return null
  }
}

export function saveSessionEngineer(id: EngineerId | null): void {
  try {
    if (id) sessionStorage.setItem(ENGINEER_SESSION_KEY, id)
    else sessionStorage.removeItem(ENGINEER_SESSION_KEY)
  } catch {
    // sessionStorage may be unavailable in private mode — selection lives in memory then.
  }
}

export function loadFormDraft<T>(protocolId: string): T | null {
  try {
    const raw = localStorage.getItem(FORM_DRAFT_PREFIX + protocolId)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

export function saveFormDraft<T>(protocolId: string, draft: T): void {
  try {
    localStorage.setItem(FORM_DRAFT_PREFIX + protocolId, JSON.stringify(draft))
  } catch {
    // ignore storage quota issues
  }
}

export function clearFormDraft(protocolId: string): void {
  try {
    localStorage.removeItem(FORM_DRAFT_PREFIX + protocolId)
  } catch {
    // ignore
  }
}

function readActiveSession(): ActiveSessionLock | null {
  try {
    const raw = localStorage.getItem(ACTIVE_SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    if (!isRecord(parsed)) return null
    if (!isEngineerId(parsed.engineerId)) return null
    if (typeof parsed.engineerName !== 'string' || !parsed.engineerName.trim()) return null
    if (!isFiniteNumber(parsed.at)) return null
    return {
      engineerId: parsed.engineerId,
      engineerName: parsed.engineerName,
      at: parsed.at
    }
  } catch {
    return null
  }
}

export function loadActiveSession(): ActiveSessionLock | null {
  const session = readActiveSession()
  if (!session) return null
  if (Date.now() - session.at > ACTIVE_SESSION_TTL_MS) {
    clearActiveSession()
    return null
  }
  return session
}

export function claimActiveSession(engineerId: EngineerId, engineerName: string): { ok: true } | { ok: false; holder: ActiveSessionLock } {
  const current = loadActiveSession()
  if (current && current.engineerId !== engineerId) {
    return { ok: false, holder: current }
  }
  const next: ActiveSessionLock = { engineerId, engineerName, at: Date.now() }
  try {
    localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(next))
  } catch {
    // ignore
  }
  return { ok: true }
}

export function touchActiveSession(engineerId: EngineerId, engineerName: string): void {
  try {
    localStorage.setItem(
      ACTIVE_SESSION_KEY,
      JSON.stringify({ engineerId, engineerName, at: Date.now() } satisfies ActiveSessionLock)
    )
  } catch {
    // ignore
  }
}

export function clearActiveSession(engineerId?: EngineerId): void {
  try {
    if (engineerId) {
      const current = readActiveSession()
      if (current && current.engineerId !== engineerId) return
    }
    localStorage.removeItem(ACTIVE_SESSION_KEY)
  } catch {
    // ignore
  }
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 4000)
}
