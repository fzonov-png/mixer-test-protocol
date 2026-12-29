export type EngineerId = 'karpov' | 'gribov' | 'zonov' | 'troshin' | 'tikhonov'

export interface Engineer {
  id: EngineerId
  name: string
  initials: string
  accent: string
  soft: string
}

export type TemperatureKey =
  | 'ambient'
  | 'gearboxHousing'
  | 'gearboxBearing1'
  | 'gearboxBearing2'
  | 'gearboxBearing3'
  | 'gearboxBearing4'
  | 'gearboxBearing5'
  | 'shaftSupport1'
  | 'shaftSupport2'
  | 'shaftSupport3'
  | 'shaftSupport4'
  | 'engine'

export type ThresholdGroup = 'housing' | 'bearing' | 'support' | 'engine'

export interface Temperatures {
  ambient: number
  gearboxHousing: number
  gearboxBearing1: number
  gearboxBearing2: number
  gearboxBearing3: number
  gearboxBearing4: number
  gearboxBearing5: number
  shaftSupport1: number
  shaftSupport2: number
  shaftSupport3: number
  shaftSupport4: number
  engine: number
}

export interface Measurement {
  id: string
  time: string
  operatingHours: number
  operatingMinutes: number
  temperatures: Temperatures
  current: { min: number; max: number }
  pressures: [number, number, number, number]
  note: string
  createdAt: string
}

export interface Failure {
  id: string
  time: string
  description: string
  cause: string
  actions: string
}

export interface MotorSpec {
  model: string
  powerKw: number
  ratedCurrentA: number
  idleCurrentA: number
}

export type ProtocolStatus = 'active' | 'completed'

export interface Protocol {
  id: string
  number: number
  date: string
  mixerSerial: string
  /** Engineer who opened the protocol (kept for compatibility); editing is shared. */
  engineerId: EngineerId | null
  /** Last engineer who edited/saved data in the protocol. */
  lastEditedBy: EngineerId | null
  motor: MotorSpec
  status: ProtocolStatus
  measurements: Measurement[]
  failures: Failure[]
  createdAt: string
  openedAt: string | null
  completedAt: string | null
  source: 'import' | 'app'
  sheetName?: string
}

export interface Thresholds {
  bearingWarn: number
  bearingCrit: number
  supportWarn: number
  supportCrit: number
  housingWarn: number
  housingCrit: number
  engineWarn: number
  engineCrit: number
  currentWarnPct: number
  currentCritPct: number
}

export interface AppData {
  version: 1
  protocols: Protocol[]
  thresholds: Thresholds
}

export type Severity = 'ok' | 'warn' | 'crit'

export interface Deviation {
  key: string
  label: string
  value: string
  threshold: string
  severity: Exclude<Severity, 'ok'>
  kind: 'temperature' | 'current'
}

export interface PressureFlag {
  key: string
  label: string
  value: number
}

export type TabId = 'dashboard' | 'measurements' | 'analysis' | 'protocols'

export interface SensorDef {
  key: TemperatureKey
  label: string
  short: string
  excelLabel: string
  group: 'ambient' | ThresholdGroup
  chartColor: string
}
