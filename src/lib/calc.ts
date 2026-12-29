import {
  ENGINEER_MAP,
  PRESSURE_DEFS,
  SENSOR_DEFS,
  SENSOR_MAP,
  TEMPERATURE_KEYS
} from '../data/constants'
import type {
  Deviation,
  EngineerId,
  Failure,
  Measurement,
  PressureFlag,
  Protocol,
  SensorDef,
  Severity,
  Temperatures,
  ThresholdGroup,
  Thresholds,
  TemperatureKey
} from '../types'
import {
  addDaysISO,
  fmt,
  fmtCompact,
  formatDateCompact,
  formatDateNumeric,
  plural
} from './format'

export interface MeasurementRow {
  id: string
  protocolId: string
  protocolNumber: number
  date: string
  time: string
  engineerId: EngineerId | null
  source: Protocol['source']
  measurementIndex: number
  measurement: Measurement
  ratedCurrentA: number
  maxBearing: { key: TemperatureKey; short: string; value: number }
  maxSupport: { key: TemperatureKey; short: string; value: number }
  maxTemp: { key: TemperatureKey; short: string; value: number }
  maxRise: { key: TemperatureKey; short: string; value: number }
  avgCurrent: number
  peakCurrent: number
  avgLoadPct: number
  peakLoadPct: number
  pressures: number[]
  pressureFlags: PressureFlag[]
  deviations: Deviation[]
  status: Severity
}

export interface SensorStat {
  key: string
  label: string
  short: string
  unit: string
  group: ThresholdGroup | 'ambient' | 'current'
  chartColor: string
  values: number[]
  min: number
  avg: number
  max: number
  warnCount: number
  critCount: number
  status: Severity
  trend: { direction: 'up' | 'down' | 'stable'; delta: number }
  maxRow: MeasurementRow | null
  warnThreshold: number | null
  critThreshold: number | null
}

export type InsightTone = Severity | 'info'

export interface Insight {
  id: string
  tone: InsightTone
  title: string
  text: string
}

export interface FailureGroup {
  key: string
  description: string
  cause: string
  actions: string
  count: number
  records: Array<{
    id: string
    protocolId: string
    protocolNumber: number
    date: string
    time: string
    engineerId: EngineerId | null
  }>
}

export interface DailySummary {
  date: string
  protocolNumbers: number[]
  measurementCount: number
  maxTemp: { value: number; label: string; time: string } | null
  avgTemp: number | null
  avgCurrent: number | null
  avgLoadPct: number | null
  peakCurrent: number | null
  peakLoadPct: number | null
  warnCount: number
  critCount: number
  okCount: number
  failures: number
  status: Severity
}

export interface AnalysisResult {
  rows: MeasurementRow[]
  protocols: Protocol[]
  protocolCount: number
  totalMeasurements: number
  avgCurrent: number | null
  avgLoadPct: number | null
  peakCurrent: number | null
  peakLoadPct: number | null
  peakCurrentRow: MeasurementRow | null
  maxTempRow: MeasurementRow | null
  maxRiseRow: MeasurementRow | null
  avgMaxTemp: number | null
  statusCounts: Record<Severity, number>
  deviationsCount: number
  criticalMeasurements: number
  warningMeasurements: number
  pressureRows: MeasurementRow[]
  pressureFlagsCount: number
  sensorStats: SensorStat[]
  failures: Array<{ protocol: Protocol; failure: Failure }>
  failureGroups: FailureGroup[]
  insights: Insight[]
  daily: DailySummary[]
  chartRows: ChartRow[]
}

export interface ChartRow {
  id: string
  label: string
  shortLabel: string
  date: string
  time: string
  protocolNumber: number
  ambient: number
  housing: number
  engine: number
  maxBearing: number
  maxSupport: number
  maxTemp: number
  avgCurrent: number
  peakCurrent: number
  ratedCurrentA: number
  loadPct: number
  peakLoadPct: number
  maxPressure: number
}

export interface SeverityCounts {
  ok: number
  warn: number
  crit: number
}

export interface AnalysisFilter {
  engineer: 'all' | 'none' | EngineerId
  period: 'all' | '7d' | '30d'
}

function thresholdPair(group: ThresholdGroup, thresholds: Thresholds): { warn: number; crit: number } {
  switch (group) {
    case 'bearing':
      return { warn: thresholds.bearingWarn, crit: thresholds.bearingCrit }
    case 'support':
      return { warn: thresholds.supportWarn, crit: thresholds.supportCrit }
    case 'housing':
      return { warn: thresholds.housingWarn, crit: thresholds.housingCrit }
    case 'engine':
      return { warn: thresholds.engineWarn, crit: thresholds.engineCrit }
  }
}

export function thresholdForSensor(
  sensor: SensorDef,
  thresholds: Thresholds
): { warn: number; crit: number } | null {
  if (sensor.group === 'ambient') return null
  return thresholdPair(sensor.group, thresholds)
}

function tempSeverity(value: number, pair: { warn: number; crit: number } | null): Severity {
  if (!pair) return 'ok'
  if (value >= pair.crit) return 'crit'
  if (value >= pair.warn) return 'warn'
  return 'ok'
}

export function severityRank(status: Severity): number {
  return status === 'crit' ? 2 : status === 'warn' ? 1 : 0
}

export function maxSeverity(a: Severity, b: Severity): Severity {
  return severityRank(a) >= severityRank(b) ? a : b
}

export function findMaxSensor(
  temps: Temperatures,
  keys: TemperatureKey[]
): { key: TemperatureKey; short: string; value: number } {
  let bestKey: TemperatureKey = keys[0]
  let bestValue = temps[bestKey]
  for (const key of keys) {
    if (temps[key] > bestValue) {
      bestValue = temps[key]
      bestKey = key
    }
  }
  return { key: bestKey, short: SENSOR_MAP[bestKey].short, value: bestValue }
}

export function buildRow(
  protocol: Protocol,
  measurement: Measurement,
  index: number,
  thresholds: Thresholds
): MeasurementRow {
  const temps = measurement.temperatures
  const nonAmbient = TEMPERATURE_KEYS.filter((k) => k !== 'ambient')
  const maxBearing = findMaxSensor(temps, nonAmbient.filter((k) => SENSOR_MAP[k].group === 'bearing'))
  const maxSupport = findMaxSensor(temps, nonAmbient.filter((k) => SENSOR_MAP[k].group === 'support'))
  const maxTemp = findMaxSensor(temps, nonAmbient)
  const maxRise = findMaxSensor(
    Object.fromEntries(nonAmbient.map((k) => [k, temps[k] - temps.ambient])) as unknown as Temperatures,
    nonAmbient
  )

  const avgCurrent = (measurement.current.min + measurement.current.max) / 2
  const peakCurrent = measurement.current.max
  const ratedCurrentA = Math.max(0.001, protocol.motor.ratedCurrentA)
  const avgLoadPct = (avgCurrent / ratedCurrentA) * 100
  const peakLoadPct = (peakCurrent / ratedCurrentA) * 100

  const deviations: Deviation[] = []
  for (const key of nonAmbient) {
    const sensor = SENSOR_MAP[key]
    const pair = thresholdForSensor(sensor, thresholds)
    if (!pair) continue
    const severity = tempSeverity(temps[key], pair)
    if (severity !== 'ok') {
      deviations.push({
        key,
        label: sensor.short,
        value: `${fmt(temps[key], 1)} °C`,
        threshold: `≥ ${fmtCompact(severity === 'crit' ? pair.crit : pair.warn, 1)} °C`,
        severity,
        kind: 'temperature'
      })
    }
  }

  const currentSeverity: Severity =
    peakLoadPct >= thresholds.currentCritPct
      ? 'crit'
      : peakLoadPct >= thresholds.currentWarnPct
        ? 'warn'
        : 'ok'
  if (currentSeverity !== 'ok') {
    const limitPct = currentSeverity === 'crit' ? thresholds.currentCritPct : thresholds.currentWarnPct
    const limitA = (limitPct / 100) * ratedCurrentA
    deviations.push({
      key: 'current',
      label: 'Ток двигателя',
      value: `${fmtCompact(peakCurrent, 1)} А (${fmt(peakLoadPct, 0)} % Iн)`,
      threshold: `≥ ${fmt(limitA, 1)} А`,
      severity: currentSeverity,
      kind: 'current'
    })
  }

  let status: Severity = 'ok'
  for (const d of deviations) status = maxSeverity(status, d.severity)

  const pressureFlags: PressureFlag[] = []
  measurement.pressures.forEach((value, pressureIndex) => {
    if (Math.abs(value) > 0.0001) {
      const def = PRESSURE_DEFS[pressureIndex]
      pressureFlags.push({ key: def.key, label: def.short, value })
    }
  })

  return {
    id: `${protocol.id}:${measurement.id}`,
    protocolId: protocol.id,
    protocolNumber: protocol.number,
    date: protocol.date,
    time: measurement.time,
    engineerId: protocol.engineerId,
    source: protocol.source,
    measurementIndex: index,
    measurement,
    ratedCurrentA,
    maxBearing,
    maxSupport,
    maxTemp,
    maxRise,
    avgCurrent,
    peakCurrent,
    avgLoadPct,
    peakLoadPct,
    pressures: [...measurement.pressures],
    pressureFlags,
    deviations,
    status
  }
}

export function completedProtocols(protocols: Protocol[]): Protocol[] {
  return protocols.filter((p) => p.status === 'completed')
}

export function signedProtocols(protocols: Protocol[]): Protocol[] {
  return completedProtocols(protocols)
}

export function flattenProtocols(protocols: Protocol[], thresholds: Thresholds, onlySigned = true): MeasurementRow[] {
  const list = onlySigned ? protocols.filter((p) => p.status === 'completed') : protocols
  const rows: MeasurementRow[] = []
  for (const protocol of list) {
    protocol.measurements.forEach((measurement, index) => {
      rows.push(buildRow(protocol, measurement, index, thresholds))
    })
  }
  return rows.sort((a, b) => {
    const keyA = `${a.date}T${a.time}|${String(a.protocolNumber).padStart(5, '0')}|${String(a.measurementIndex).padStart(3, '0')}`
    const keyB = `${b.date}T${b.time}|${String(b.protocolNumber).padStart(5, '0')}|${String(b.measurementIndex).padStart(3, '0')}`
    return keyA.localeCompare(keyB)
  })
}

export function countStatuses(rows: MeasurementRow[]): SeverityCounts {
  const counts: SeverityCounts = { ok: 0, warn: 0, crit: 0 }
  for (const row of rows) counts[row.status] += 1
  return counts
}

function mean(values: number[]): number {
  if (!values.length) return 0
  return values.reduce((sum, v) => sum + v, 0) / values.length
}

export function linearTrend(values: number[], totTolerance: number): SensorStat['trend'] {
  const n = values.length
  if (n < 2) return { direction: 'stable', delta: 0 }
  const xMean = (n - 1) / 2
  const yMean = mean(values)
  let num = 0
  let den = 0
  values.forEach((y, x) => {
    num += (x - xMean) * (y - yMean)
    den += (x - xMean) ** 2
  })
  const slope = den === 0 ? 0 : num / den
  const delta = slope * (n - 1)
  if (Math.abs(delta) < totTolerance) return { direction: 'stable', delta: 0 }
  return { direction: delta > 0 ? 'up' : 'down', delta }
}

export function computeSensorStats(rows: MeasurementRow[], thresholds: Thresholds): SensorStat[] {
  const stats: SensorStat[] = []

  for (const sensor of SENSOR_DEFS) {
    const values = rows.map((r) => r.measurement.temperatures[sensor.key])
    const pair = thresholdForSensor(sensor, thresholds)
    let warnCount = 0
    let critCount = 0
    if (pair) {
      for (const value of values) {
        if (value >= pair.crit) critCount += 1
        else if (value >= pair.warn) warnCount += 1
      }
    }
    const avg = values.length ? mean(values) : 0
    const status: Severity = critCount > 0 ? 'crit' : warnCount > 0 ? 'warn' : 'ok'
    const max = values.length ? Math.max(...values) : 0
    const min = values.length ? Math.min(...values) : 0
    stats.push({
      key: sensor.key,
      label: sensor.label,
      short: sensor.short,
      unit: '°C',
      group: sensor.group,
      chartColor: sensor.chartColor,
      values,
      min,
      avg,
      max,
      warnCount,
      critCount,
      status,
      trend: linearTrend(values, Math.max(1, Math.abs(avg) * 0.015)),
      maxRow: rows.find((r) => r.measurement.temperatures[sensor.key] === max) ?? null,
      warnThreshold: pair?.warn ?? null,
      critThreshold: pair?.crit ?? null
    })
  }

  const peakValues = rows.map((r) => r.peakCurrent)
  let currentWarn = 0
  let currentCrit = 0
  for (const row of rows) {
    if (row.peakLoadPct >= thresholds.currentCritPct) currentCrit += 1
    else if (row.peakLoadPct >= thresholds.currentWarnPct) currentWarn += 1
  }
  const avgPeak = peakValues.length ? mean(peakValues) : 0
  const maxPeak = peakValues.length ? Math.max(...peakValues) : 0
  const minPeak = peakValues.length ? Math.min(...peakValues) : 0
  stats.push({
    key: 'currentPeak',
    label: 'Ток двигателя (пиковый в замере)',
    short: 'Iдв. пик',
    unit: 'А',
    group: 'current',
    chartColor: '#E85D2A',
    values: peakValues,
    min: minPeak,
    avg: avgPeak,
    max: maxPeak,
    warnCount: currentWarn,
    critCount: currentCrit,
    status: currentCrit > 0 ? 'crit' : currentWarn > 0 ? 'warn' : 'ok',
    trend: linearTrend(peakValues, Math.max(1, Math.abs(avgPeak) * 0.02)),
    maxRow: rows.find((r) => r.peakCurrent === maxPeak) ?? null,
    warnThreshold: thresholds.currentWarnPct,
    critThreshold: thresholds.currentCritPct
  })

  return stats
}

export function groupFailures(protocols: Protocol[]): FailureGroup[] {
  const map = new Map<string, FailureGroup>()
  for (const protocol of protocols) {
    for (const failure of protocol.failures) {
      const key = [failure.description.trim().toLowerCase(), failure.cause.trim().toLowerCase(), failure.actions.trim().toLowerCase()].join('|')
      let group = map.get(key)
      if (!group) {
        group = {
          key,
          description: failure.description,
          cause: failure.cause,
          actions: failure.actions,
          count: 0,
          records: []
        }
        map.set(key, group)
      }
      group.count += 1
      group.records.push({
        id: `${protocol.id}:${failure.id}`,
        protocolId: protocol.id,
        protocolNumber: protocol.number,
        date: protocol.date,
        time: failure.time,
        engineerId: protocol.engineerId
      })
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.description.localeCompare(b.description, 'ru'))
}

export function buildDailySummaries(rows: MeasurementRow[], protocols: Protocol[]): DailySummary[] {
  const dates = [...new Set(rows.map((r) => r.date))].sort()
  const result: DailySummary[] = []
  for (const date of dates) {
    const dayRows = rows.filter((r) => r.date === date)
    const dayProtocols = protocols.filter((p) => p.date === date && p.measurements.length > 0)
    const counts = countStatuses(dayRows)
    const maxRow = [...dayRows].sort((a, b) => b.maxTemp.value - a.maxTemp.value)[0] ?? null
    const peakRow = [...dayRows].sort((a, b) => b.peakCurrent - a.peakCurrent)[0] ?? null
    const status: Severity = counts.crit > 0 ? 'crit' : counts.warn > 0 ? 'warn' : 'ok'
    result.push({
      date,
      protocolNumbers: [...new Set(dayProtocols.map((p) => p.number))].sort((a, b) => a - b),
      measurementCount: dayRows.length,
      maxTemp: maxRow ? { value: maxRow.maxTemp.value, label: maxRow.maxTemp.short, time: maxRow.time } : null,
      avgTemp: dayRows.length ? mean(dayRows.map((r) => r.maxTemp.value)) : null,
      avgCurrent: dayRows.length ? mean(dayRows.map((r) => r.avgCurrent)) : null,
      avgLoadPct: dayRows.length ? mean(dayRows.map((r) => r.avgLoadPct)) : null,
      peakCurrent: peakRow?.peakCurrent ?? null,
      peakLoadPct: peakRow?.peakLoadPct ?? null,
      warnCount: counts.warn,
      critCount: counts.crit,
      okCount: counts.ok,
      failures: dayProtocols.reduce((sum, p) => sum + p.failures.length, 0),
      status
    })
  }
  return result
}

export function toChartRows(rows: MeasurementRow[]): ChartRow[] {
  return rows.map((row) => ({
    id: row.id,
    label: `${formatDateCompact(row.date)} ${row.time}`,
    shortLabel: formatDateCompact(row.date),
    date: row.date,
    time: row.time,
    protocolNumber: row.protocolNumber,
    ambient: row.measurement.temperatures.ambient,
    housing: row.measurement.temperatures.gearboxHousing,
    engine: row.measurement.temperatures.engine,
    maxBearing: row.maxBearing.value,
    maxSupport: row.maxSupport.value,
    maxTemp: row.maxTemp.value,
    avgCurrent: row.avgCurrent,
    peakCurrent: row.peakCurrent,
    ratedCurrentA: row.ratedCurrentA,
    loadPct: row.avgLoadPct,
    peakLoadPct: row.peakLoadPct,
    maxPressure: Math.max(...row.pressures, 0)
  }))
}

export function buildInsights(
  rows: MeasurementRow[],
  protocols: Protocol[],
  sensorStats: SensorStat[],
  thresholds: Thresholds,
  failureGroups: FailureGroup[]
): Insight[] {
  if (!rows.length) return []
  const insights: Insight[] = []
  const fmtPoint = (row: MeasurementRow) => `${formatDateNumeric(row.date)}, ${row.time}`

  // 1. Engine current
  const avgCurrent = mean(rows.map((r) => r.avgCurrent))
  const avgLoadPct = mean(rows.map((r) => r.avgLoadPct))
  const peakRow = [...rows].sort((a, b) => b.peakCurrent - a.peakCurrent)[0]
  const currentCritCount = rows.filter((r) => r.peakLoadPct >= thresholds.currentCritPct).length
  const currentWarnCount = rows.filter(
    (r) => r.peakLoadPct >= thresholds.currentWarnPct && r.peakLoadPct < thresholds.currentCritPct
  ).length
  const currentOverCount = rows.filter((r) => r.peakLoadPct >= thresholds.currentWarnPct).length
  const currentTone: InsightTone = currentCritCount > 0 ? 'crit' : currentWarnCount > 0 ? 'warn' : 'ok'
  let currentText = `Средний ток — ${fmt(avgCurrent, 1)} А, средняя нагрузка — ${fmt(avgLoadPct, 0)} % от Iн. Пик — ${fmt(peakRow.peakCurrent, 1)} А (${fmt(peakRow.peakLoadPct, 0)} % от Iн ${fmtCompact(peakRow.ratedCurrentA, 1)} А) в замере ${fmtPoint(peakRow)}.`
  if (currentCritCount > 0) {
    currentText += ` Критический порог ${fmtCompact(thresholds.currentCritPct, 1)} % Iн превышен в ${currentCritCount} из ${rows.length} ${plural(rows.length, 'замера', 'замеров', 'замеров')} (по пиковому току).`
  } else if (currentWarnCount > 0) {
    currentText += ` Предупреждающий порог ${fmtCompact(thresholds.currentWarnPct, 1)} % Iн превышен в ${currentWarnCount} из ${rows.length} ${plural(rows.length, 'замера', 'замеров', 'замеров')}.`
  } else {
    currentText += ' Ток во всех замерах в пределах пороговых значений.'
  }
  insights.push({
    id: 'current',
    tone: currentTone,
    title: 'Нагрузка электродвигателя',
    text: currentText
  })

  // 2. Peak temperature
  const maxRow = [...rows].sort((a, b) => b.maxTemp.value - a.maxTemp.value)[0]
  const maxSensor = SENSOR_MAP[maxRow.maxTemp.key]
  const maxPair = thresholdForSensor(maxSensor, thresholds)
  let tempTone: InsightTone = 'ok'
  let tempTail = 'в пределах справочных порогов.'
  if (maxPair) {
    if (maxRow.maxTemp.value >= maxPair.crit) {
      tempTone = 'crit'
      tempTail = `выше критического порога ${fmtCompact(maxPair.crit, 1)} °C.`
    } else if (maxRow.maxTemp.value >= maxPair.warn) {
      tempTone = 'warn'
      tempTail = `выше порога предупреждения ${fmtCompact(maxPair.warn, 1)} °C.`
    } else {
      tempTail = `ниже порога предупреждения ${fmtCompact(maxPair.warn, 1)} °C.`
    }
  }
  insights.push({
    id: 'max-temp',
    tone: tempTone,
    title: 'Максимальная температура',
    text: `Максимум — ${maxRow.maxTemp.short} ${fmt(maxRow.maxTemp.value, 1)} °C (${fmtPoint(maxRow)}, протокол № ${maxRow.protocolNumber}); ${tempTail}`
  })

  // 3. Hottest bearing & support, max rise
  const bearingRows = rows.map((r) => r.maxBearing)
  const supportRows = rows.map((r) => r.maxSupport)
  const hottestBearing = bearingRows.reduce((best, cur) => (cur.value > best.value ? cur : best), bearingRows[0])
  const hottestSupport = supportRows.reduce((best, cur) => (cur.value > best.value ? cur : best), supportRows[0])
  const riseRow = [...rows].sort((a, b) => b.maxRise.value - a.maxRise.value)[0]
  const bearingStat = sensorStats.find((s) => s.key === hottestBearing.key)
  const supportStat = sensorStats.find((s) => s.key === hottestSupport.key)
  const mechTone: InsightTone =
    bearingStat?.status === 'crit' || supportStat?.status === 'crit'
      ? 'crit'
      : bearingStat?.status === 'warn' || supportStat?.status === 'warn'
        ? 'warn'
        : 'ok'
  insights.push({
    id: 'mechanical',
    tone: mechTone,
    title: 'Подшипники и опоры вала',
    text: `Самый горячий подшипник редуктора — ${hottestBearing.short}: ${fmt(hottestBearing.value, 1)} °C; опора вала — ${hottestSupport.short}: ${fmt(hottestSupport.value, 1)} °C. Максимальный нагрев относительно среды — +${fmt(riseRow.maxRise.value, 1)} °C (${riseRow.maxRise.short}, ${fmtPoint(riseRow)}).`
  })

  // 4. Pressure
  const pressureRows = rows.filter((r) => r.pressureFlags.length > 0)
  if (pressureRows.length > 0) {
    let best = pressureRows[0]
    let bestFlag = pressureRows[0].pressureFlags[0]
    for (const row of pressureRows) {
      for (const flag of row.pressureFlags) {
        if (Math.abs(flag.value) > Math.abs(bestFlag.value)) {
          best = row
          bestFlag = flag
        }
      }
    }
    insights.push({
      id: 'pressure',
      tone: 'info',
      title: 'Давление в опорах вала',
      text: `Ненулевые показания давления — в ${pressureRows.length} из ${rows.length} ${plural(rows.length, 'замера', 'замеров', 'замеров')}. Пик — ${bestFlag.label} = ${fmtCompact(bestFlag.value, 2)} (${fmtPoint(best)}). Рекомендуется проверить причину импульса давления.`
    })
  } else {
    insights.push({
      id: 'pressure',
      tone: 'ok',
      title: 'Давление в опорах вала',
      text: `Во всех ${rows.length} ${plural(rows.length, 'замере', 'замерах', 'замерах')} давление в опорах вала равно нулю.`
    })
  }

  // 5. Failures
  const failuresCount = protocols.reduce((sum, p) => sum + p.failures.length, 0)
  if (failuresCount > 0) {
    const top = failureGroups[0]
    insights.push({
      id: 'failures',
      tone: 'warn',
      title: 'Отказы и замечания',
      text: `Зафиксировано ${failuresCount} ${plural(failuresCount, 'запись', 'записи', 'записей')} в ${protocols.length} ${plural(protocols.length, 'протоколе', 'протоколах', 'протоколах')}; уникальных формулировок — ${failureGroups.length}. Чаще всего: «${top.description}» — ${top.count} ${plural(top.count, 'раз', 'раза', 'раз')}.`
    })
  } else {
    insights.push({
      id: 'failures',
      tone: 'ok',
      title: 'Отказы и замечания',
      text: 'За выбранный период отказы, неисправности и замечания не зафиксированы.'
    })
  }

  return insights
}

export function buildAnalysis(protocolsInput: Protocol[], thresholds: Thresholds): AnalysisResult {
  const protocols = protocolsInput
    .filter((p) => p.status === 'completed' && p.measurements.length > 0)
    .sort((a, b) => `${a.date}|${String(a.number).padStart(5, '0')}`.localeCompare(`${b.date}|${String(b.number).padStart(5, '0')}`))
  const rows = flattenProtocols(protocols, thresholds, true)
  const statusCounts = countStatuses(rows)
  const pressureRows = rows.filter((r) => r.pressureFlags.length > 0)
  const sensorStats = computeSensorStats(rows, thresholds)
  const failureGroups = groupFailures(protocols)
  const failures = protocols.flatMap((protocol) => protocol.failures.map((failure) => ({ protocol, failure })))
  const maxTempRow = rows.length ? [...rows].sort((a, b) => b.maxTemp.value - a.maxTemp.value)[0] : null
  const peakCurrentRow = rows.length ? [...rows].sort((a, b) => b.peakCurrent - a.peakCurrent)[0] : null
  const maxRiseRow = rows.length ? [...rows].sort((a, b) => b.maxRise.value - a.maxRise.value)[0] : null
  const insights = buildInsights(rows, protocols, sensorStats, thresholds, failureGroups)
  const daily = buildDailySummaries(rows, protocols)

  return {
    rows,
    protocols,
    protocolCount: protocols.length,
    totalMeasurements: rows.length,
    avgCurrent: rows.length ? mean(rows.map((r) => r.avgCurrent)) : null,
    avgLoadPct: rows.length ? mean(rows.map((r) => r.avgLoadPct)) : null,
    peakCurrent: peakCurrentRow?.peakCurrent ?? null,
    peakLoadPct: peakCurrentRow?.peakLoadPct ?? null,
    peakCurrentRow,
    maxTempRow,
    maxRiseRow,
    avgMaxTemp: rows.length ? mean(rows.map((r) => r.maxTemp.value)) : null,
    statusCounts,
    deviationsCount: rows.reduce((sum, r) => sum + r.deviations.length, 0),
    criticalMeasurements: statusCounts.crit,
    warningMeasurements: statusCounts.warn,
    pressureRows,
    pressureFlagsCount: rows.reduce((sum, r) => sum + r.pressureFlags.length, 0),
    sensorStats,
    failures,
    failureGroups,
    insights,
    daily,
    chartRows: toChartRows(rows)
  }
}

export function latestCompletedDate(protocols: Protocol[]): string | null {
  const completed = protocols.filter((p) => p.status === 'completed' && p.measurements.length > 0)
  if (!completed.length) return null
  return completed.map((p) => p.date).sort().at(-1) ?? null
}

export function filterCompletedProtocols(
  protocols: Protocol[],
  filter: AnalysisFilter,
  latestDate: string | null
): Protocol[] {
  let list = protocols.filter((p) => p.status === 'completed' && p.measurements.length > 0)
  if (filter.engineer === 'none') list = list.filter((p) => p.engineerId === null)
  else if (filter.engineer !== 'all') list = list.filter((p) => p.engineerId === filter.engineer)

  if (filter.period !== 'all' && latestDate) {
    const days = filter.period === '7d' ? 7 : 30
    const cutoff = addDaysISO(latestDate, -(days - 1))
    list = list.filter((p) => p.date >= cutoff && p.date <= latestDate)
  }
  return list
}

export function protocolSummary(protocol: Protocol, thresholds: Thresholds): {
  rows: MeasurementRow[]
  counts: SeverityCounts
  maxTemp: number | null
  maxCurrent: number | null
  status: Severity
} {
  const rows = protocol.measurements.map((m, i) => buildRow(protocol, m, i, thresholds))
  const counts = countStatuses(rows)
  const status: Severity = counts.crit > 0 ? 'crit' : counts.warn > 0 ? 'warn' : 'ok'
  return {
    rows,
    counts,
    maxTemp: rows.length ? Math.max(...rows.map((r) => r.maxTemp.value)) : null,
    maxCurrent: rows.length ? Math.max(...rows.map((r) => r.peakCurrent)) : null,
    status
  }
}

export function nextProtocolNumber(protocols: Protocol[]): number {
  return protocols.reduce((max, p) => Math.max(max, p.number), 0) + 1
}

export function engineerLabelForExport(protocol: Protocol): string {
  return protocol.engineerId ? ENGINEER_MAP[protocol.engineerId].name : ''
}

export function statusText(status: Severity): string {
  if (status === 'crit') return 'Критично'
  if (status === 'warn') return 'Внимание'
  return 'Норма'
}

export function thresholdSummary(group: ThresholdGroup, thresholds: Thresholds): { warn: number; crit: number } {
  return thresholdPair(group, thresholds)
}
