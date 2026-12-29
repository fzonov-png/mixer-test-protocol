import type { Engineer, EngineerId, SensorDef, TemperatureKey, Thresholds } from '../types'

export const ENGINEERS: Engineer[] = [
  { id: 'karpov', name: 'Карпов Ю.Н.', initials: 'КЮ', accent: '#E85D2A', soft: '#FFF0E6' },
  { id: 'gribov', name: 'Грибов Е.А.', initials: 'ГЕ', accent: '#1F7A68', soft: '#E6F4F0' },
  { id: 'zonov', name: 'Зонов Ф.А.', initials: 'ЗФ', accent: '#2F5FA7', soft: '#E9F0FB' },
  { id: 'troshin', name: 'Трошин С.С.', initials: 'ТС', accent: '#8A5A35', soft: '#F6EDE4' },
  { id: 'tikhonov', name: 'Тихонов М.А.', initials: 'ТМ', accent: '#6A4C9C', soft: '#F0EAF9' }
]

export const ENGINEER_MAP: Record<EngineerId, Engineer> = Object.fromEntries(
  ENGINEERS.map((e) => [e.id, e])
) as Record<EngineerId, Engineer>

export function engineerName(id: EngineerId | null | undefined): string {
  return id ? ENGINEER_MAP[id]?.name ?? 'Инженер' : 'Не указан'
}

export const MAX_MEASUREMENTS = 10

export const DEFAULT_THRESHOLDS: Thresholds = {
  bearingWarn: 70,
  bearingCrit: 85,
  supportWarn: 70,
  supportCrit: 85,
  housingWarn: 70,
  housingCrit: 85,
  engineWarn: 70,
  engineCrit: 85,
  currentWarnPct: 105,
  currentCritPct: 125
}

export const DEFAULT_MOTOR = {
  model: 'ELDIN A180S4У2',
  powerKw: 22,
  ratedCurrentA: 43,
  idleCurrentA: 23
}

export const EQUIPMENT_TITLE = 'Двухвальный смеситель 1100 л по загрузке'
export const EQUIPMENT_SUBTITLE =
  'редуктор собственного изготовления · централизованная система смазки с автосмазчиком'

export const SENSOR_DEFS: SensorDef[] = [
  {
    key: 'ambient',
    label: 'Т окружающей среды',
    short: 'Tокр.',
    excelLabel: 'Т окружающей среды (Токр.),°C',
    group: 'ambient',
    chartColor: '#8A9691'
  },
  {
    key: 'gearboxHousing',
    label: 'Т корпуса редуктора',
    short: 'Tкорп.',
    excelLabel: 'Т корпуса редуктора (Ткорп.),°C',
    group: 'housing',
    chartColor: '#2F7D6B'
  },
  {
    key: 'gearboxBearing1',
    label: 'Т подшипника редуктора Т1',
    short: 'T1',
    excelLabel: 'Т подшипника редуктора (Т1),°C',
    group: 'bearing',
    chartColor: '#2F66B3'
  },
  {
    key: 'gearboxBearing2',
    label: 'Т подшипника редуктора Т2',
    short: 'T2',
    excelLabel: 'Т подшипника редуктора (Т2),°C',
    group: 'bearing',
    chartColor: '#3D7ED0'
  },
  {
    key: 'gearboxBearing3',
    label: 'Т подшипника редуктора Т3',
    short: 'T3',
    excelLabel: 'Т подшипника редуктора(Т3),°C',
    group: 'bearing',
    chartColor: '#2A4F8F'
  },
  {
    key: 'gearboxBearing4',
    label: 'Т подшипника редуктора Т4',
    short: 'T4',
    excelLabel: 'Т подшипника редуктора (Т4),°C',
    group: 'bearing',
    chartColor: '#5B8FD9'
  },
  {
    key: 'gearboxBearing5',
    label: 'Т подшипника редуктора Т5',
    short: 'T5',
    excelLabel: 'Т подшипника редуктора (Т5),°C',
    group: 'bearing',
    chartColor: '#3B6FB8'
  },
  {
    key: 'shaftSupport1',
    label: 'Т опоры вала смесителя Топ.1',
    short: 'Tоп.1',
    excelLabel: 'Т опоры вала смесителя(Топ.1),°C',
    group: 'support',
    chartColor: '#D9772E'
  },
  {
    key: 'shaftSupport2',
    label: 'Т опоры вала смесителя Топ.2',
    short: 'Tоп.2',
    excelLabel: 'Т опоры вала смесителя(Топ.2),°C',
    group: 'support',
    chartColor: '#E38D45'
  },
  {
    key: 'shaftSupport3',
    label: 'Т опоры вала смесителя Топ.3',
    short: 'Tоп.3',
    excelLabel: 'Т опоры вала смесителя(Топ.3),°C',
    group: 'support',
    chartColor: '#C66322'
  },
  {
    key: 'shaftSupport4',
    label: 'Т опоры вала смесителя Топ.4',
    short: 'Tоп.4',
    excelLabel: 'Т опоры вала смесителя(Топ.4),°C',
    group: 'support',
    chartColor: '#F0A45E'
  },
  {
    key: 'engine',
    label: 'Т двигателя',
    short: 'Tдв.',
    excelLabel: 'Т двигателя(Тдв.),°C',
    group: 'engine',
    chartColor: '#D9483B'
  }
]

export const SENSOR_MAP: Record<TemperatureKey, SensorDef> = Object.fromEntries(
  SENSOR_DEFS.map((s) => [s.key, s])
) as Record<TemperatureKey, SensorDef>

export const TEMPERATURE_KEYS = SENSOR_DEFS.map((s) => s.key)

export const TEMP_GROUPS: Array<{ key: 'ambient' | 'housing' | 'bearing' | 'support' | 'engine'; title: string; keys: TemperatureKey[] }> = [
  { key: 'ambient', title: 'Общие', keys: ['ambient', 'gearboxHousing', 'engine'] },
  { key: 'bearing', title: 'Подшипники редуктора', keys: ['gearboxBearing1', 'gearboxBearing2', 'gearboxBearing3', 'gearboxBearing4', 'gearboxBearing5'] },
  { key: 'support', title: 'Опоры вала смесителя', keys: ['shaftSupport1', 'shaftSupport2', 'shaftSupport3', 'shaftSupport4'] }
]

export const PRESSURE_DEFS = [
  { key: 'pressure1', index: 0, short: 'Pоп.1', label: 'Давление в опоре вала Роп.1', excelLabel: 'Давление в опоре вала(Роп.1)' },
  { key: 'pressure2', index: 1, short: 'Pоп.2', label: 'Давление в опоре вала Роп.2', excelLabel: 'Давление в опоре вала(Роп.2)' },
  { key: 'pressure3', index: 2, short: 'Pоп.3', label: 'Давление в опоре вала Роп.3', excelLabel: 'Давление в опоре вала(Роп.3)' },
  { key: 'pressure4', index: 3, short: 'Pоп.4', label: 'Давление в опоре вала Роп.4', excelLabel: 'Давление в опоре вала(Роп.4)' }
] as const

export const SECTION_TITLES: Record<string, string> = {
  dashboard: 'Обзор',
  measurements: 'Замеры',
  analysis: 'Анализ замеров',
  protocols: 'Протоколы и отчёты'
}
