import type { Cell, Workbook, Worksheet } from 'exceljs'
import { ENGINEER_MAP, EQUIPMENT_SUBTITLE, EQUIPMENT_TITLE, SENSOR_MAP } from '../data/constants'
import { buildAnalysis, engineerLabelForExport, thresholdForSensor, thresholdSummary } from './calc'
import type { AnalysisResult, InsightTone, SensorStat } from './calc'
import { renderExportCharts, stripDataUrl } from './exportCharts'
import type { ExportChartImages } from './exportCharts'
import {
  fmt,
  fmtCompact,
  formatDateCompact,
  formatDateNumeric,
  formatIsoDateTime,
  formatOperating,
  plural
} from './format'
import { downloadBlob } from './storage'
import type { Protocol, Severity, TemperatureKey, ThresholdGroup, Thresholds } from '../types'

type ExcelNS = typeof import('exceljs')

let excelPromise: Promise<ExcelNS> | null = null

async function getExcel(): Promise<ExcelNS> {
  if (!excelPromise) {
    excelPromise = import('exceljs').then((mod) => {
      const m = mod as unknown as { default?: ExcelNS }
      return (m.default ?? (mod as unknown as ExcelNS)) as ExcelNS
    })
  }
  return excelPromise
}

const C = {
  forest: 'FF123D33',
  forestSoft: 'FFE7EEE9',
  deep: 'FF0C2A23',
  orange: 'FFE85D2A',
  orangeSoft: 'FFFFF1E8',
  bg: 'FFF5F7F4',
  paper: 'FFFFFFFF',
  ink: 'FF17231E',
  muted: 'FF63706A',
  border: 'FFD6DED8',
  borderSoft: 'FFE7ECE8',
  label: 'FFF6F8F5',
  ok: 'FF1F8A65',
  okSoft: 'FFE7F5EF',
  warn: 'FFB36B0E',
  warnSoft: 'FFFFF4DF',
  crit: 'FFC63E31',
  critSoft: 'FFFCE8E5',
  info: 'FF2F5FA7',
  infoSoft: 'FFEBF1FA',
  white: 'FFFFFFFF',
  placeholder: 'FFA7B1AC'
}

interface CellStyle {
  fill?: string
  color?: string
  size?: number
  bold?: boolean
  italic?: boolean
  align?: 'left' | 'center' | 'right'
  valign?: 'top' | 'middle' | 'bottom'
  wrap?: boolean
  border?: boolean
  borderColor?: string
  numFmt?: string
  indent?: number
}

const thin = (color: string) => ({ style: 'thin' as const, color: { argb: color } })

function applyStyle(cell: Cell, s: CellStyle): void {
  if (s.fill) {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: s.fill } }
  }
  cell.font = {
    name: 'Segoe UI',
    size: s.size ?? 10,
    bold: s.bold ?? false,
    italic: s.italic ?? false,
    color: { argb: s.color ?? C.ink }
  }
  cell.alignment = {
    horizontal: s.align ?? 'left',
    vertical: s.valign ?? 'middle',
    wrapText: s.wrap ?? false,
    indent: s.indent ?? 0
  }
  if (s.border === false) {
    cell.border = {}
  } else {
    const side = thin(s.borderColor ?? C.border)
    cell.border = { top: side, left: side, bottom: side, right: side }
  }
  if (s.numFmt) cell.numFmt = s.numFmt
}

function colNumber(letters: string): number {
  let n = 0
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n
}

function colLetter(n: number): string {
  let result = ''
  let value = n
  while (value > 0) {
    const rem = (value - 1) % 26
    result = String.fromCharCode(65 + rem) + result
    value = Math.floor((value - 1) / 26)
  }
  return result
}

function parseRef(ref: string): { row: number; col: number } {
  const match = ref.match(/^([A-Z]+)(\d+)$/)
  if (!match) throw new Error(`Некорректная ссылка: ${ref}`)
  return { col: colNumber(match[1]), row: Number(match[2]) }
}

function eachInRange(range: string, cb: (row: number, col: number) => void): void {
  const [startRef, endRef = startRef] = range.split(':')
  const start = parseRef(startRef)
  const end = parseRef(endRef)
  for (let r = start.row; r <= end.row; r += 1) {
    for (let c = start.col; c <= end.col; c += 1) cb(r, c)
  }
}

function applyRange(ws: Worksheet, range: string, style: CellStyle): void {
  eachInRange(range, (row, col) => applyStyle(ws.getCell(row, col), style))
}

function put(ws: Worksheet, ref: string, value: Cell['value'], style: CellStyle = {}): void {
  const cell = ws.getCell(ref)
  applyStyle(cell, style)
  cell.value = value
}

function putMerged(ws: Worksheet, range: string, value: Cell['value'], style: CellStyle = {}): void {
  applyRange(ws, range, style)
  if (range.includes(':')) ws.mergeCells(range)
  ws.getCell(range.split(':')[0]).value = value
}

function estimateLines(text: string, widthChars: number): number {
  if (!text) return 1
  const explicit = text.split('\n')
  return explicit.reduce((sum, part) => sum + Math.max(1, Math.ceil(part.length / Math.max(8, widthChars * 0.92))), 0)
}

function toneColors(tone: InsightTone): { fill: string; color: string } {
  switch (tone) {
    case 'crit':
      return { fill: C.critSoft, color: C.crit }
    case 'warn':
      return { fill: C.warnSoft, color: C.warn }
    case 'info':
      return { fill: C.infoSoft, color: C.info }
    default:
      return { fill: C.okSoft, color: C.ok }
  }
}

function severityStyle(status: Severity): CellStyle {
  if (status === 'crit') return { fill: C.critSoft, color: C.crit, bold: true }
  if (status === 'warn') return { fill: C.warnSoft, color: C.warn, bold: true }
  return {}
}

function severityTextExcel(status: Severity): string {
  if (status === 'crit') return 'Критично'
  if (status === 'warn') return 'Внимание'
  return 'Норма'
}

const EXCEL_DATE_NOW = () => formatIsoDateTime(new Date().toISOString())

// ---------------------------------------------------------------------------
// Daily protocol sheet
// ---------------------------------------------------------------------------

interface DailyRowDef {
  label: string
  kind: 'operating' | 'temperature' | 'current' | 'pressure'
  key?: TemperatureKey
  pressureIndex?: number
}

const DAILY_ROWS: DailyRowDef[] = [
  { label: 'Наработка смесителя', kind: 'operating' },
  { label: 'Т окружающей среды (Токр.),°C', kind: 'temperature', key: 'ambient' },
  { label: 'Т корпуса редуктора (Ткорп.),°C', kind: 'temperature', key: 'gearboxHousing' },
  { label: 'Т подшипника редуктора (Т1),°C', kind: 'temperature', key: 'gearboxBearing1' },
  { label: 'Т подшипника редуктора (Т2),°C', kind: 'temperature', key: 'gearboxBearing2' },
  { label: 'Т подшипника редуктора(Т3),°C', kind: 'temperature', key: 'gearboxBearing3' },
  { label: 'Т подшипника редуктора (Т4),°C', kind: 'temperature', key: 'gearboxBearing4' },
  { label: 'Т подшипника редуктора (Т5),°C', kind: 'temperature', key: 'gearboxBearing5' },
  { label: 'Т опоры вала смесителя(Топ.1),°C', kind: 'temperature', key: 'shaftSupport1' },
  { label: 'Т опоры вала смесителя(Топ.2),°C', kind: 'temperature', key: 'shaftSupport2' },
  { label: 'Т опоры вала смесителя(Топ.3),°C', kind: 'temperature', key: 'shaftSupport3' },
  { label: 'Т опоры вала смесителя(Топ.4),°C', kind: 'temperature', key: 'shaftSupport4' },
  { label: 'Т двигателя(Тдв.),°C', kind: 'temperature', key: 'engine' },
  { label: 'Ток двигателя(Iдв.),А', kind: 'current' },
  { label: 'Давление в опоре вала(Роп.1)', kind: 'pressure', pressureIndex: 0 },
  { label: 'Давление в опоре вала(Роп.2)', kind: 'pressure', pressureIndex: 1 },
  { label: 'Давление в опоре вала(Роп.3)', kind: 'pressure', pressureIndex: 2 },
  { label: 'Давление в опоре вала(Роп.4)', kind: 'pressure', pressureIndex: 3 }
]

function safeSheetName(base: string, used: Set<string>): string {
  const cleaned = base.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Лист'
  let name = cleaned
  let index = 2
  while (used.has(name.toLowerCase())) {
    const suffix = ` (${index})`
    name = `${cleaned.slice(0, 31 - suffix.length)}${suffix}`
    index += 1
  }
  used.add(name.toLowerCase())
  return name
}

function sheetBaseName(protocol: Protocol, sameDateCount: number): string {
  const base = formatDateCompact(protocol.date)
  return sameDateCount > 1 ? `${base} №${protocol.number}` : base
}

function tempSeverityForCell(key: TemperatureKey | undefined, value: number, thresholds: Thresholds): Severity {
  if (!key) return 'ok'
  const sensor = SENSOR_MAP[key]
  const pair = thresholdForSensor(sensor, thresholds)
  if (!pair) return 'ok'
  if (value >= pair.crit) return 'crit'
  if (value >= pair.warn) return 'warn'
  return 'ok'
}

export function addDailySheet(
  wb: Workbook,
  ws: Worksheet,
  protocol: Protocol,
  thresholds: Thresholds
): void {
  const widths = [42, 11.5, 11.5, 11.5, 11.5, 11.5, 11.5, 11.5, 11.5, 11.5, 11.5, 24, 9]
  widths.forEach((w, i) => {
    ws.getColumn(i + 1).width = w
  })
  ws.properties.tabColor = { argb: C.orange }
  ws.properties.defaultRowHeight = 18
  ws.views = [{ showGridLines: false }]

  const heights: Record<number, number> = {
    1: 32,
    2: 32,
    3: 23,
    4: 22,
    5: 21,
    6: 21,
    7: 21,
    8: 6,
    9: 23,
    10: 28,
    29: 6,
    30: 25,
    31: 10,
    32: 6,
    33: 23,
    34: 24
  }
  for (let r = 11; r <= 28; r += 1) heights[r] = 19
  Object.entries(heights).forEach(([r, h]) => {
    ws.getRow(Number(r)).height = h
  })

  putMerged(ws, 'A1:M1', 'ЕЖЕДНЕВНЫЙ ПРОТОКОЛ ИСПЫТАНИЙ', {
    fill: C.forest,
    color: C.white,
    size: 17,
    bold: true,
    align: 'left',
    indent: 1,
    border: false
  })
  putMerged(ws, 'A2:M2', `${EQUIPMENT_TITLE} · ${EQUIPMENT_SUBTITLE}`, {
    fill: C.forestSoft,
    color: C.forest,
    size: 9.5,
    italic: true,
    align: 'left',
    indent: 1,
    wrap: true,
    border: false
  })
  putMerged(ws, 'A3:M3', '1. ИДЕНТИФИКАЦИЯ СМЕНЫ', {
    fill: C.forest,
    color: C.white,
    size: 10,
    bold: true,
    align: 'left',
    indent: 1,
    border: false
  })

  const labelStyle: CellStyle = { fill: C.label, color: C.muted, size: 9.5, bold: false }
  const valueStyle: CellStyle = { fill: C.white, color: C.ink, size: 10.5, bold: true, align: 'center' }

  put(ws, 'A4', '№ протокола', labelStyle)
  putMerged(ws, 'B4:C4', protocol.number, { ...valueStyle, size: 12, color: C.orange })
  put(ws, 'D4', '', { fill: C.white })
  putMerged(ws, 'E4:I4', `Установлен электродвигатель ${protocol.motor.model}`, {
    fill: C.white,
    color: C.ink,
    size: 10,
    bold: true
  })
  put(ws, 'J4', `P=${fmtCompact(protocol.motor.powerKw, 2)}кВт`, {
    fill: C.white,
    size: 9.5,
    bold: true,
    align: 'center'
  })
  put(ws, 'K4', `Iн.=${fmtCompact(protocol.motor.ratedCurrentA, 2)}А`, {
    fill: C.white,
    size: 9.5,
    bold: true,
    align: 'center'
  })
  put(ws, 'L4', `Iхх=${fmtCompact(protocol.motor.idleCurrentA, 2)}А`, {
    fill: C.white,
    size: 9.5,
    bold: true,
    align: 'center'
  })
  put(ws, 'M4', '', { fill: C.white })

  put(ws, 'A5', 'Смеситель, зав. №', labelStyle)
  putMerged(ws, 'B5:C5', protocol.mixerSerial, valueStyle)
  putMerged(ws, 'D5:M5', '', { fill: C.white })

  put(ws, 'A6', 'Инженер-испытатель', labelStyle)
  const engineer = engineerLabelForExport(protocol)
  putMerged(ws, 'B6:C6', engineer || '—', {
    ...valueStyle,
    align: 'left',
    color: engineer ? C.ink : C.placeholder
  })
  putMerged(ws, 'D6:M6', '', { fill: C.white })

  put(ws, 'A7', 'Дата', labelStyle)
  putMerged(ws, 'B7:C7', `${formatDateNumeric(protocol.date)}г.`, valueStyle)
  putMerged(ws, 'D7:M7', '', { fill: C.white })

  // Section 2 header
  putMerged(ws, 'A9:M9', '2. РЕЖИМНЫЕ ЗАМЕРЫ (каждый 1 ч)', {
    fill: C.forest,
    color: C.white,
    size: 10,
    bold: true,
    align: 'left',
    indent: 1,
    border: false
  })

  const headerStyle: CellStyle = {
    fill: C.forest,
    color: C.white,
    size: 9.5,
    bold: true,
    align: 'center',
    wrap: true,
    borderColor: C.white
  }
  put(ws, 'A10', 'Параметр', { ...headerStyle, align: 'left', indent: 1 })
  for (let i = 0; i < 10; i += 1) {
    const m = protocol.measurements[i]
    const ref = `${colLetter(2 + i)}10`
    if (m) {
      put(ws, ref, m.time, { ...headerStyle, size: 10.5 })
    } else {
      put(ws, ref, '__:__', { ...headerStyle, color: C.placeholder, italic: true, bold: false })
    }
  }
  putMerged(ws, 'L10:M10', 'Примечание', headerStyle)

  const baseValue: CellStyle = { fill: C.white, align: 'center', size: 10 }
  DAILY_ROWS.forEach((rowDef, rowIndex) => {
    const rowNumber = 11 + rowIndex
    ws.getRow(rowNumber).height = 19
    put(ws, `A${rowNumber}`, rowDef.label, {
      fill: C.label,
      size: 9.5,
      indent: 1,
      borderColor: C.borderSoft
    })
    for (let i = 0; i < 10; i += 1) {
      const ref = `${colLetter(2 + i)}${rowNumber}`
      const measurement = protocol.measurements[i]
      if (!measurement) {
        put(ws, ref, '', { ...baseValue, borderColor: C.borderSoft })
        continue
      }
      let value: Cell['value'] = ''
      let style: CellStyle = { ...baseValue, borderColor: C.borderSoft }
      if (rowDef.kind === 'operating') {
        value = formatOperating(measurement.operatingHours, measurement.operatingMinutes, 'excel')
      } else if (rowDef.kind === 'temperature' && rowDef.key) {
        const temp = measurement.temperatures[rowDef.key]
        value = temp
        const sev = tempSeverityForCell(rowDef.key, temp, thresholds)
        const sevStyle = severityStyle(sev)
        style = { ...style, numFmt: '0.0', ...sevStyle }
      } else if (rowDef.kind === 'current') {
        const single = Math.abs(measurement.current.max - measurement.current.min) < 0.001
        value = single
          ? measurement.current.min
          : `${fmtCompact(measurement.current.min, 6)}-${fmtCompact(measurement.current.max, 6)}`
        const peakLoad = (measurement.current.max / Math.max(0.001, protocol.motor.ratedCurrentA)) * 100
        const sev: Severity =
          peakLoad >= thresholds.currentCritPct ? 'crit' : peakLoad >= thresholds.currentWarnPct ? 'warn' : 'ok'
        style = { ...style, numFmt: single ? '0.##' : undefined, ...severityStyle(sev) }
      } else if (rowDef.kind === 'pressure' && rowDef.pressureIndex !== undefined) {
        const pressure = measurement.pressures[rowDef.pressureIndex]
        value = pressure
        if (Math.abs(pressure) > 0.0001) {
          style = { ...style, numFmt: '0.##', fill: C.infoSoft, color: C.info, bold: true }
        } else {
          style = { ...style, numFmt: '0.##' }
        }
      }
      const cell = ws.getCell(ref)
      applyStyle(cell, style)
      cell.value = value
    }
    putMerged(ws, `L${rowNumber}:M${rowNumber}`, '', { ...baseValue, borderColor: C.borderSoft })
  })

  // Signature
  put(ws, 'A30', 'Инженер-испытатель', { fill: C.forestSoft, color: C.ink, bold: true, size: 10 })
  putMerged(ws, 'B30:G30', engineer ? `${engineer}  /  подпись` : 'подпись / ФИО', {
    fill: C.white,
    size: 10.5,
    bold: Boolean(engineer),
    align: 'left',
    indent: 1,
    color: engineer ? C.ink : C.placeholder
  })
  const signatureNote = protocol.completedAt
    ? `Электронная подпись: ${formatIsoDateTime(protocol.completedAt)}`
    : protocol.source === 'import'
      ? 'Импорт исходного протокола'
      : ''
  putMerged(ws, 'H30:M30', signatureNote, {
    fill: C.white,
    size: 9,
    italic: true,
    color: C.muted,
    align: 'right',
    indent: 1
  })

  // Section 3: failures
  putMerged(ws, 'A33:M33', '3. ОТКАЗЫ, НЕИСПРАВНОСТИ И ЗАМЕЧАНИЯ', {
    fill: C.forest,
    color: C.white,
    size: 10,
    bold: true,
    align: 'left',
    indent: 1,
    border: false
  })
  ws.getRow(34).height = 24
  put(ws, 'A34', 'Время', { ...headerStyle, align: 'center' })
  putMerged(ws, 'B34:D34', 'Описание', headerStyle)
  putMerged(ws, 'E34:G34', 'Причина', headerStyle)
  putMerged(ws, 'H34:M34', 'Действия', headerStyle)

  let cursor = 35
  if (protocol.failures.length === 0) {
    ws.getRow(cursor).height = 23
    putMerged(ws, `A${cursor}:M${cursor}`, 'Отказы, неисправности и замечания не зафиксированы.', {
      fill: C.white,
      color: C.muted,
      italic: true,
      size: 10,
      indent: 1
    })
    cursor += 1
  } else {
    for (const failure of protocol.failures) {
      const descLines = estimateLines(failure.description, 34)
      const causeLines = estimateLines(failure.cause || '—', 34)
      const actionLines = estimateLines(failure.actions || '—', 76)
      ws.getRow(cursor).height = Math.max(23, Math.max(descLines, causeLines, actionLines) * 14 + 9)
      put(ws, `A${cursor}`, failure.time, {
        fill: C.label,
        align: 'center',
        size: 10,
        bold: true,
        valign: 'top',
        numFmt: '@'
      })
      putMerged(ws, `B${cursor}:D${cursor}`, failure.description, {
        fill: C.white,
        size: 9.5,
        wrap: true,
        valign: 'top'
      })
      putMerged(ws, `E${cursor}:G${cursor}`, failure.cause || '—', {
        fill: C.white,
        size: 9.5,
        wrap: true,
        valign: 'top'
      })
      putMerged(ws, `H${cursor}:M${cursor}`, failure.actions || '—', {
        fill: C.white,
        size: 9.5,
        wrap: true,
        valign: 'top'
      })
      cursor += 1
    }
  }

  // Notes block (only when at least one measurement has a note)
  const notes = protocol.measurements
    .filter((m) => m.note.trim().length > 0)
    .map((m) => ({
      label: `${m.time} · ${formatOperating(m.operatingHours, m.operatingMinutes)}`,
      text: m.note.trim()
    }))
  if (notes.length > 0) {
    cursor += 1
    ws.getRow(cursor).height = 23
    putMerged(ws, `A${cursor}:M${cursor}`, 'ПРИМЕЧАНИЯ К ЗАМЕРАМ', {
      fill: C.forestSoft,
      color: C.forest,
      size: 10,
      bold: true,
      align: 'left',
      indent: 1,
      border: false
    })
    cursor += 1
    for (const note of notes) {
      const lines = estimateLines(note.text, 86)
      ws.getRow(cursor).height = Math.max(22, lines * 14 + 8)
      put(ws, `A${cursor}`, note.label, {
        fill: C.label,
        size: 9.5,
        bold: true,
        color: C.muted,
        valign: 'top'
      })
      putMerged(ws, `B${cursor}:M${cursor}`, note.text, {
        fill: C.white,
        size: 9.5,
        wrap: true,
        valign: 'top'
      })
      cursor += 1
    }
  }

  // Footer
  cursor += 1
  ws.getRow(cursor).height = 18
  putMerged(ws, `A${cursor}:M${cursor}`, `Сформировано: ${EXCEL_DATE_NOW()} · Приложение «Протокол испытаний смесителя»`, {
    color: C.placeholder,
    size: 8.5,
    italic: true,
    align: 'right',
    border: false
  })

  const lastRow = cursor
  ws.pageSetup = {
    paperSize: 9,
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    printArea: `A1:M${lastRow}`,
    margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 }
  }
  ws.headerFooter = {
    oddFooter: '&LСмеситель 1100 л · протокол испытаний&C&RСтр. &P из &N'
  }
}

function protocolsForDateWorkbook(protocols: Protocol[]): Protocol[] {
  return [...protocols].sort((a, b) => a.number - b.number)
}

export async function buildDailyWorkbook(protocols: Protocol[], thresholds: Thresholds): Promise<Workbook> {
  const Excel = await getExcel()
  const wb = new Excel.Workbook()
  wb.creator = 'Протокол испытаний смесителя'
  wb.created = new Date()
  wb.modified = new Date()
  const sorted = protocolsForDateWorkbook(protocols)
  const perDate = new Map<string, number>()
  sorted.forEach((p) => perDate.set(p.date, (perDate.get(p.date) ?? 0) + 1))
  const used = new Set<string>()
  for (const protocol of sorted) {
    const name = safeSheetName(sheetBaseName(protocol, perDate.get(protocol.date) ?? 1), used)
    const ws = wb.addWorksheet(name)
    addDailySheet(wb, ws, protocol, thresholds)
  }
  return wb
}

export async function buildAllDaysWorkbook(protocols: Protocol[], thresholds: Thresholds): Promise<Workbook> {
  const Excel = await getExcel()
  const wb = new Excel.Workbook()
  wb.creator = 'Протокол испытаний смесителя'
  wb.created = new Date()
  wb.modified = new Date()
  const sorted = [...protocols].sort(
    (a, b) => `${a.date}|${String(a.number).padStart(5, '0')}`.localeCompare(`${b.date}|${String(b.number).padStart(5, '0')}`)
  )
  const perDate = new Map<string, number>()
  sorted.forEach((p) => perDate.set(p.date, (perDate.get(p.date) ?? 0) + 1))
  const used = new Set<string>()
  for (const protocol of sorted) {
    const name = safeSheetName(sheetBaseName(protocol, perDate.get(protocol.date) ?? 1), used)
    const ws = wb.addWorksheet(name)
    addDailySheet(wb, ws, protocol, thresholds)
  }
  return wb
}

// ---------------------------------------------------------------------------
// Summary workbook with charts
// ---------------------------------------------------------------------------

function setWidths(ws: Worksheet, widths: number[]): void {
  widths.forEach((w, i) => {
    ws.getColumn(i + 1).width = w
  })
}

function sectionBar(ws: Worksheet, range: string, title: string): void {
  putMerged(ws, range, title, {
    fill: C.forestSoft,
    color: C.forest,
    size: 10,
    bold: true,
    align: 'left',
    indent: 1,
    border: false
  })
}

function buildSummarySheet(wb: Workbook, analysis: AnalysisResult, thresholds: Thresholds): void {
  const ws = wb.addWorksheet('Сводка')
  ws.properties.tabColor = { argb: C.forest }
  ws.properties.defaultRowHeight = 18
  ws.views = [{ showGridLines: false }]
  setWidths(ws, [3, 27, 20, 21, 21, 26])

  const firstDate = analysis.rows[0]?.date ?? ''
  const lastDate = analysis.rows.at(-1)?.date ?? ''
  const periodText =
    firstDate === lastDate
      ? formatDateNumeric(firstDate)
      : `${formatDateNumeric(firstDate)} — ${formatDateNumeric(lastDate)}`
  const peakRow = analysis.peakCurrentRow
  const maxRow = analysis.maxTempRow
  const maxSensor = maxRow ? SENSOR_MAP[maxRow.maxTemp.key] : null
  const maxPair = maxSensor ? thresholdForSensor(maxSensor, thresholds) : null
  const maxStatus: Severity = !maxRow || !maxPair
    ? 'ok'
    : maxRow.maxTemp.value >= maxPair.crit
      ? 'crit'
      : maxRow.maxTemp.value >= maxPair.warn
        ? 'warn'
        : 'ok'
  const pressurePeak = analysis.rows
    .flatMap((row) => row.pressureFlags.map((flag) => ({ row, flag })))
    .sort((a, b) => Math.abs(b.flag.value) - Math.abs(a.flag.value))[0]
  const topFailure = analysis.failureGroups[0]
  const countRows = analysis.protocols.length

  // Title
  putMerged(ws, 'B1:F1', 'ОБЩИЙ ОТЧЁТ ПО РЕЗУЛЬТАТАМ ИСПЫТАНИЙ', {
    fill: C.forest,
    color: C.white,
    size: 16,
    bold: true,
    align: 'left',
    indent: 1,
    border: false
  })
  ws.getRow(1).height = 38
  putMerged(ws, 'B2:F2', `${EQUIPMENT_TITLE} · ${EQUIPMENT_SUBTITLE}`, {
    fill: C.forestSoft,
    color: C.forest,
    size: 9.5,
    italic: true,
    align: 'left',
    indent: 1,
    wrap: true,
    border: false
  })
  ws.getRow(2).height = 30
  putMerged(ws, 'B3:F3', `Период: ${periodText}  ·  Протоколы: ${analysis.protocols.map((p) => `№${p.number}`).join(', ')}  ·  Сформировано: ${EXCEL_DATE_NOW()}`, {
    fill: C.forestSoft,
    color: C.muted,
    size: 9,
    align: 'left',
    indent: 1,
    border: false
  })
  ws.getRow(3).height = 22
  ws.getRow(4).height = 8

  // KPI table
  sectionBar(ws, 'B5:F5', 'КЛЮЧЕВЫЕ ПОКАЗАТЕЛИ')
  ws.getRow(5).height = 25

  putMerged(ws, 'B6:C6', 'Показатель', {
    fill: C.label,
    color: C.muted,
    size: 9,
    bold: true,
    indent: 1
  })
  put(ws, 'D6', 'Значение', { fill: C.label, color: C.muted, size: 9, bold: true, align: 'center' })
  putMerged(ws, 'E6:F6', 'Комментарий', { fill: C.label, color: C.muted, size: 9, bold: true, indent: 1 })
  ws.getRow(6).height = 22

  interface KpiLine {
    label: string
    value: string
    valueStatus?: Severity
    comment: string
  }
  const kpis: KpiLine[] = [
    {
      label: 'Протоколы и замеры',
      value: `${countRows} ${plural(countRows, 'протокол', 'протокола', 'протоколов')} · ${analysis.totalMeasurements} ${plural(analysis.totalMeasurements, 'замер', 'замера', 'замеров')}`,
      comment: `Период: ${periodText}`
    },
    {
      label: 'Средний ток двигателя',
      value: analysis.avgCurrent !== null ? `${fmt(analysis.avgCurrent, 1)} А · ${fmt(analysis.avgLoadPct ?? 0, 0)} % Iн` : '—',
      valueStatus: (peakRow?.peakLoadPct ?? 0) >= thresholds.currentCritPct ? 'crit' : (peakRow?.peakLoadPct ?? 0) >= thresholds.currentWarnPct ? 'warn' : 'ok',
      comment: peakRow
        ? `Пик ${fmt(peakRow.peakCurrent, 1)} А (${fmt(peakRow.peakLoadPct, 0)} % Iн) — ${formatDateNumeric(peakRow.date)}, ${peakRow.time}, протокол №${peakRow.protocolNumber}`
        : '—'
    },
    {
      label: 'Максимальная температура',
      value: maxRow ? `${fmt(maxRow.maxTemp.value, 1)} °C · ${maxRow.maxTemp.short}` : '—',
      valueStatus: maxStatus,
      comment: maxRow && maxPair
        ? `${formatDateNumeric(maxRow.date)}, ${maxRow.time} · ${maxStatus === 'crit' ? `выше критического порога ${fmtCompact(maxPair.crit, 1)} °C` : maxStatus === 'warn' ? `выше порога предупреждения ${fmtCompact(maxPair.warn, 1)} °C` : `ниже порога предупреждения ${fmtCompact(maxPair.warn, 1)} °C`}`
        : '—'
    },
    {
      label: 'Статусы замеров',
      value: `Норма ${analysis.statusCounts.ok} · Внимание ${analysis.statusCounts.warn} · Критично ${analysis.statusCounts.crit}`,
      valueStatus: analysis.statusCounts.crit > 0 ? 'crit' : analysis.statusCounts.warn > 0 ? 'warn' : 'ok',
      comment: 'Оценка по справочным порогам; детализация — на листе «По датчикам»'
    },
    {
      label: 'Отказы и замечания',
      value: analysis.failures.length
        ? `${analysis.failures.length} ${plural(analysis.failures.length, 'запись', 'записи', 'записей')} · ${analysis.failureGroups.length} ${plural(analysis.failureGroups.length, 'формулировка', 'формулировки', 'формулировок')}`
        : 'Не зафиксированы',
      valueStatus: analysis.failures.length ? 'warn' : 'ok',
      comment: topFailure ? `Чаще всего: «${topFailure.description}» — ${topFailure.count} ${plural(topFailure.count, 'раз', 'раза', 'раз')}` : 'За выбранный период обращений не было'
    },
    {
      label: 'Давление в опорах вала',
      value: analysis.pressureRows.length
        ? `${analysis.pressureRows.length} ${plural(analysis.pressureRows.length, 'замер', 'замера', 'замеров')} с ненулевыми показаниями`
        : 'Нулевое во всех замерах',
      valueStatus: analysis.pressureRows.length ? 'warn' : 'ok',
      comment: pressurePeak
        ? `Пик ${pressurePeak.flag.label} = ${fmtCompact(pressurePeak.flag.value, 2)} — ${formatDateNumeric(pressurePeak.row.date)}, ${pressurePeak.row.time}`
        : 'Отклонений давления не обнаружено'
    },
    {
      label: 'Максимальный нагрев от среды',
      value: analysis.maxRiseRow ? `+${fmt(analysis.maxRiseRow.maxRise.value, 1)} °C · ${analysis.maxRiseRow.maxRise.short}` : '—',
      comment: analysis.maxRiseRow
        ? `${formatDateNumeric(analysis.maxRiseRow.date)}, ${analysis.maxRiseRow.time} · Tокр. ${fmt(analysis.maxRiseRow.measurement.temperatures.ambient, 1)} °C`
        : '—'
    }
  ]

  let row = 7
  kpis.forEach((kpi, index) => {
    const lines = estimateLines(kpi.comment, 48)
    ws.getRow(row).height = Math.max(24, lines * 14 + 10)
    putMerged(ws, `B${row}:C${row}`, kpi.label, {
      fill: index % 2 === 0 ? C.paper : C.bg,
      size: 9.5,
      bold: true,
      indent: 1,
      wrap: true
    })
    const valueStyle: CellStyle = {
      fill: index % 2 === 0 ? C.paper : C.bg,
      size: 10,
      bold: true,
      align: 'center',
      wrap: true,
      ...(kpi.valueStatus ? severityStyle(kpi.valueStatus) : {})
    }
    put(ws, `D${row}`, kpi.value, valueStyle)
    putMerged(ws, `E${row}:F${row}`, kpi.comment, {
      fill: index % 2 === 0 ? C.paper : C.bg,
      size: 9.5,
      color: C.muted,
      wrap: true,
      valign: 'middle'
    })
    row += 1
  })

  row += 1
  sectionBar(ws, `B${row}:F${row}`, 'КЛЮЧЕВЫЕ ВЫВОДЫ')
  ws.getRow(row).height = 25
  row += 1
  analysis.insights.forEach((insight) => {
    const tone = toneColors(insight.tone)
    const lines = estimateLines(insight.text, 70)
    ws.getRow(row).height = Math.max(26, lines * 14 + 10)
    putMerged(ws, `B${row}:C${row}`, insight.title, {
      fill: tone.fill,
      color: tone.color,
      size: 9.5,
      bold: true,
      indent: 1,
      wrap: true
    })
    putMerged(ws, `D${row}:F${row}`, insight.text, {
      fill: C.paper,
      size: 9.5,
      wrap: true,
      valign: 'middle'
    })
    row += 1
  })

  row += 1
  sectionBar(ws, `B${row}:F${row}`, 'СПРАВОЧНЫЕ ПОРОГОВЫЕ ЗНАЧЕНИЯ')
  ws.getRow(row).height = 25
  row += 1
  putMerged(ws, `B${row}:C${row}`, 'Узел / параметр', { fill: C.label, color: C.muted, size: 9, bold: true, indent: 1 })
  put(ws, `D${row}`, 'Предупреждение', { fill: C.label, color: C.muted, size: 9, bold: true, align: 'center', wrap: true })
  put(ws, `E${row}`, 'Критично', { fill: C.label, color: C.muted, size: 9, bold: true, align: 'center', wrap: true })
  put(ws, `F${row}`, 'Обозначение', { fill: C.label, color: C.muted, size: 9, bold: true, align: 'center', wrap: true })
  ws.getRow(row).height = 24
  row += 1
  const thresholdRows: Array<[string, ThresholdGroup, string]> = [
    ['Подшипники редуктора', 'bearing', 'Т1–Т5'],
    ['Опоры вала смесителя', 'support', 'Топ.1–4'],
    ['Корпус редуктора', 'housing', 'Ткорп.'],
    ['Электродвигатель', 'engine', 'Тдв.']
  ]
  thresholdRows.forEach(([label, group, mark], i) => {
    const pair = thresholdSummary(group, thresholds)
    const fill = i % 2 === 0 ? C.paper : C.bg
    putMerged(ws, `B${row}:C${row}`, label, { fill, size: 9.5, indent: 1 })
    put(ws, `D${row}`, `${fmtCompact(pair.warn, 1)} °C`, { fill: C.warnSoft, color: C.warn, size: 9.5, bold: true, align: 'center' })
    put(ws, `E${row}`, `${fmtCompact(pair.crit, 1)} °C`, { fill: C.critSoft, color: C.crit, size: 9.5, bold: true, align: 'center' })
    put(ws, `F${row}`, mark, { fill, size: 9.5, color: C.muted, align: 'center' })
    ws.getRow(row).height = 21
    row += 1
  })
  putMerged(ws, `B${row}:C${row}`, 'Ток двигателя (пиковый в замере)', { fill: C.paper, size: 9.5, indent: 1 })
  put(ws, `D${row}`, `${fmtCompact(thresholds.currentWarnPct, 1)} % Iн`, { fill: C.warnSoft, color: C.warn, size: 9.5, bold: true, align: 'center' })
  put(ws, `E${row}`, `${fmtCompact(thresholds.currentCritPct, 1)} % Iн`, { fill: C.critSoft, color: C.crit, size: 9.5, bold: true, align: 'center' })
  put(ws, `F${row}`, 'Iдв. / Iн', { fill: C.paper, size: 9.5, color: C.muted, align: 'center' })
  ws.getRow(row).height = 21
  row += 2

  putMerged(ws, `B${row}:F${row}`, 'Методика оценки: статус замера определяется по наиболее серьёзному отклонению температуры или тока. Давление в опорах и отказы фиксируются отдельно и не изменяют статус замера. Пороговые значения являются справочными и могут быть изменены в приложении.', {
    fill: C.bg,
    color: C.muted,
    size: 8.5,
    italic: true,
    wrap: true,
    valign: 'middle',
    border: false
  })
  ws.getRow(row).height = 40

  ws.pageSetup = {
    paperSize: 9,
    orientation: 'portrait',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    printArea: `A1:G${row}`,
    margins: { left: 0.4, right: 0.4, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 }
  }
  ws.headerFooter = { oddFooter: '&LОбщий отчёт по испытаниям смесителя&C&RСтр. &P из &N' }
}

function buildChartsSheet(
  wb: Workbook,
  analysis: AnalysisResult,
  images: ExportChartImages
): void {
  const ws = wb.addWorksheet('Графики')
  ws.properties.tabColor = { argb: C.orange }
  ws.properties.defaultRowHeight = 15
  ws.views = [{ showGridLines: false, zoomScale: 80 }]
  setWidths(ws, [2.5, ...Array.from({ length: 16 }, () => 9.2), 2.5])

  const firstDate = analysis.rows[0]?.date ?? ''
  const lastDate = analysis.rows.at(-1)?.date ?? ''
  const periodText =
    firstDate === lastDate
      ? formatDateNumeric(firstDate)
      : `${formatDateNumeric(firstDate)} — ${formatDateNumeric(lastDate)}`

  putMerged(ws, 'A1:R1', 'ГРАФИКИ И ДИАГРАММЫ', {
    fill: C.forest,
    color: C.white,
    size: 16,
    bold: true,
    align: 'left',
    indent: 1,
    border: false
  })
  ws.getRow(1).height = 36
  putMerged(ws, 'A2:R2', `${EQUIPMENT_TITLE} · период: ${periodText} · замеров: ${analysis.totalMeasurements}`, {
    fill: C.forestSoft,
    color: C.forest,
    size: 9.5,
    italic: true,
    align: 'left',
    indent: 1,
    border: false
  })
  ws.getRow(2).height = 22

  const temperatureId = wb.addImage({
    base64: stripDataUrl(images.temperature),
    extension: 'png'
  })
  const currentId = wb.addImage({
    base64: stripDataUrl(images.current),
    extension: 'png'
  })
  const sensorsId = wb.addImage({
    base64: stripDataUrl(images.sensors),
    extension: 'png'
  })
  const statusId = wb.addImage({
    base64: stripDataUrl(images.status),
    extension: 'png'
  })

  ws.addImage(temperatureId, { tl: { col: 1, row: 3 }, ext: { width: 960, height: 464 } })
  ws.addImage(currentId, { tl: { col: 1, row: 28 }, ext: { width: 960, height: 464 } })
  ws.addImage(sensorsId, { tl: { col: 1, row: 53 }, ext: { width: 960, height: 464 } })
  ws.addImage(statusId, { tl: { col: 2.25, row: 78 }, ext: { width: 800, height: 462 } })

  const footerRow = 103
  ws.getRow(footerRow).height = 18
  putMerged(ws, `A${footerRow}:R${footerRow}`, `Сформировано: ${EXCEL_DATE_NOW()} · Приложение «Протокол испытаний смесителя»`, {
    color: C.placeholder,
    size: 8.5,
    italic: true,
    align: 'right',
    border: false
  })

  ws.pageSetup = {
    paperSize: 9,
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    printArea: `A1:R${footerRow}`,
    margins: { left: 0.25, right: 0.25, top: 0.35, bottom: 0.35, header: 0.2, footer: 0.2 }
  }
  ws.headerFooter = { oddFooter: '&LГрафики испытаний смесителя&C&RСтр. &P из &N' }
}

const ALL_MEASUREMENTS_HEADERS = [
  '№',
  'Дата',
  'Время',
  'Протокол №',
  'Инженер',
  'Наработка',
  'Tокр., °C',
  'Tкорп., °C',
  'T1, °C',
  'T2, °C',
  'T3, °C',
  'T4, °C',
  'T5, °C',
  'Tоп.1, °C',
  'Tоп.2, °C',
  'Tоп.3, °C',
  'Tоп.4, °C',
  'Tдв., °C',
  'Iдв. ср., А',
  'Iдв. мин., А',
  'Iдв. макс., А',
  'Нагрузка ср., % Iн',
  'Нагрузка пик, % Iн',
  'Pоп.1',
  'Pоп.2',
  'Pоп.3',
  'Pоп.4',
  'T макс. подш., °C',
  'T макс. опор, °C',
  'T макс., °C',
  'Нагрев над Tокр., °C',
  'Статус',
  'Отказы и замечания (протокол)',
  'Примечание к замеру'
]

const ALL_MEASUREMENTS_WIDTHS = [
  5, 12, 8, 9, 19, 12, 9, 9, 8, 8, 8, 8, 8, 9, 9, 9, 9, 8, 9, 9, 9, 11, 11, 8, 8, 8, 8, 11, 11, 9, 11, 10, 38, 34
]

function buildAllMeasurementsSheet(
  wb: Workbook,
  analysis: AnalysisResult,
  protocolMap: Map<string, Protocol>
): void {
  const ws = wb.addWorksheet('Все замеры')
  ws.properties.tabColor = { argb: C.info }
  setWidths(ws, ALL_MEASUREMENTS_WIDTHS)
  ws.views = [{ state: 'frozen', xSplit: 4, ySplit: 2, showGridLines: false }]

  const lastCol = colLetter(ALL_MEASUREMENTS_HEADERS.length)
  putMerged(ws, `A1:${lastCol}1`, `ВСЕ ЗАМЕРЫ · ${analysis.protocols.length} ${plural(analysis.protocols.length, 'протокол', 'протокола', 'протоколов')} · ${analysis.totalMeasurements} ${plural(analysis.totalMeasurements, 'замер', 'замера', 'замеров')}`, {
    fill: C.forest,
    color: C.white,
    size: 14,
    bold: true,
    align: 'left',
    indent: 1,
    border: false
  })
  ws.getRow(1).height = 32

  ALL_MEASUREMENTS_HEADERS.forEach((header, index) => {
    const cell = ws.getCell(2, index + 1)
    applyStyle(cell, {
      fill: C.forestSoft,
      color: C.forest,
      size: 9,
      bold: true,
      align: 'center',
      wrap: true,
      valign: 'middle'
    })
    cell.value = header
  })
  ws.getRow(2).height = 38

  analysis.rows.forEach((row, rowIndex) => {
    const r = 3 + rowIndex
    ws.getRow(r).height = 20
    const protocol = protocolMap.get(row.protocolId)
    const failuresText = protocol?.failures.length
      ? protocol.failures.map((f) => f.description).join('; ')
      : '—'
    const t = row.measurement.temperatures
    const values: Array<string | number> = [
      rowIndex + 1,
      formatDateNumeric(row.date),
      row.time,
      row.protocolNumber,
      row.engineerId ? ENGINEER_MAP[row.engineerId].name : 'Не указан',
      formatOperating(row.measurement.operatingHours, row.measurement.operatingMinutes, 'excel'),
      t.ambient,
      t.gearboxHousing,
      t.gearboxBearing1,
      t.gearboxBearing2,
      t.gearboxBearing3,
      t.gearboxBearing4,
      t.gearboxBearing5,
      t.shaftSupport1,
      t.shaftSupport2,
      t.shaftSupport3,
      t.shaftSupport4,
      t.engine,
      row.avgCurrent,
      row.measurement.current.min,
      row.measurement.current.max,
      row.avgLoadPct,
      row.peakLoadPct,
      row.pressures[0],
      row.pressures[1],
      row.pressures[2],
      row.pressures[3],
      row.maxBearing.value,
      row.maxSupport.value,
      row.maxTemp.value,
      row.maxRise.value,
      severityTextExcel(row.status),
      failuresText,
      row.measurement.note || '—'
    ]
    const baseFill = rowIndex % 2 === 0 ? C.paper : C.bg
    values.forEach((value, colIndex) => {
      const cell = ws.getCell(r, colIndex + 1)
      const isStatus = colIndex === 31
      const isNumeric = typeof value === 'number'
      const isLoad = colIndex === 21 || colIndex === 22
      const isTemp = (colIndex >= 6 && colIndex <= 17) || colIndex === 27 || colIndex === 28 || colIndex === 29 || colIndex === 30
      let style: CellStyle = {
        fill: baseFill,
        size: 9.5,
        borderColor: C.borderSoft,
        align: isNumeric ? 'center' : colIndex === 32 || colIndex === 33 ? 'left' : 'center',
        wrap: colIndex === 32 || colIndex === 33
      }
      if (isTemp) style = { ...style, numFmt: '0.0' }
      if (isLoad) style = { ...style, numFmt: '0.0' }
      if (colIndex === 18 || colIndex === 19 || colIndex === 20) style = { ...style, numFmt: '0.##' }
      if (colIndex >= 23 && colIndex <= 26) style = { ...style, numFmt: '0.##' }
      if (isStatus) style = { ...style, ...severityStyle(row.status), borderColor: C.borderSoft }
      if (colIndex === 4 && row.engineerId === null) style = { ...style, color: C.muted, italic: true }
      applyStyle(cell, style)
      cell.value = value
    })
  })

  const lastRow = 2 + analysis.rows.length
  ws.autoFilter = { from: { row: 2, column: 1 }, to: { row: lastRow, column: ALL_MEASUREMENTS_HEADERS.length } }
  ws.pageSetup = {
    paperSize: 9,
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    printTitlesRow: '1:2',
    printArea: `A1:${lastCol}${lastRow}`,
    margins: { left: 0.2, right: 0.2, top: 0.35, bottom: 0.35, header: 0.2, footer: 0.2 }
  }
}

function buildSensorsSheet(wb: Workbook, analysis: AnalysisResult): void {
  const ws = wb.addWorksheet('По датчикам')
  ws.properties.tabColor = { argb: C.info }
  ws.properties.defaultRowHeight = 20
  ws.views = [{ state: 'frozen', ySplit: 2, showGridLines: false }]
  setWidths(ws, [5, 36, 9, 11, 11, 11, 13, 13, 18, 14, 14])

  putMerged(ws, 'A1:K1', 'СВОДКА ПО ДАТЧИКАМ И ПАРАМЕТРАМ', {
    fill: C.forest,
    color: C.white,
    size: 14,
    bold: true,
    align: 'left',
    indent: 1,
    border: false
  })
  ws.getRow(1).height = 32

  const headers = ['№', 'Параметр', 'Ед.', 'Мин.', 'Среднее', 'Макс.', 'Предупр.', 'Критич.', 'Тренд', 'Порог предупр.', 'Порог критич.']
  headers.forEach((h, i) => {
    const cell = ws.getCell(2, i + 1)
    applyStyle(cell, {
      fill: C.forestSoft,
      color: C.forest,
      size: 9,
      bold: true,
      align: 'center',
      wrap: true
    })
    cell.value = h
  })
  ws.getRow(2).height = 32

  const trendText = (stat: SensorStat): string => {
    if (stat.trend.direction === 'stable') return 'Стабильно'
    const sign = stat.trend.delta > 0 ? '+' : '−'
    return `${stat.trend.direction === 'up' ? 'Рост' : 'Снижение'} ${sign}${fmt(Math.abs(stat.trend.delta), 1)} ${stat.unit}`
  }

  analysis.sensorStats.forEach((stat, index) => {
    const r = 3 + index
    const fill = index % 2 === 0 ? C.paper : C.bg
    ws.getRow(r).height = 22
    const numFmt = '0.0'
    put(ws, `A${r}`, index + 1, { fill, size: 9.5, align: 'center', borderColor: C.borderSoft })
    put(ws, `B${r}`, stat.label, { fill, size: 9.5, indent: 1, borderColor: C.borderSoft })
    put(ws, `C${r}`, stat.unit, { fill, size: 9.5, align: 'center', borderColor: C.borderSoft })
    put(ws, `D${r}`, stat.min, { fill, size: 9.5, align: 'center', numFmt, borderColor: C.borderSoft })
    put(ws, `E${r}`, stat.avg, { fill, size: 9.5, bold: true, align: 'center', numFmt, borderColor: C.borderSoft })
    put(ws, `F${r}`, stat.max, { fill, size: 9.5, bold: true, align: 'center', numFmt, borderColor: C.borderSoft, ...severityStyle(stat.status) })
    put(ws, `G${r}`, stat.warnCount, {
      fill: stat.warnCount > 0 ? C.warnSoft : fill,
      color: stat.warnCount > 0 ? C.warn : C.muted,
      size: 9.5,
      bold: stat.warnCount > 0,
      align: 'center',
      borderColor: C.borderSoft
    })
    put(ws, `H${r}`, stat.critCount, {
      fill: stat.critCount > 0 ? C.critSoft : fill,
      color: stat.critCount > 0 ? C.crit : C.muted,
      size: 9.5,
      bold: stat.critCount > 0,
      align: 'center',
      borderColor: C.borderSoft
    })
    put(ws, `I${r}`, trendText(stat), { fill, size: 9.5, align: 'center', color: stat.trend.direction === 'up' ? C.orange : stat.trend.direction === 'down' ? C.info : C.muted, borderColor: C.borderSoft })
    if (stat.warnThreshold === null || stat.critThreshold === null) {
      put(ws, `J${r}`, '—', { fill, size: 9.5, align: 'center', color: C.muted, borderColor: C.borderSoft })
      put(ws, `K${r}`, '—', { fill, size: 9.5, align: 'center', color: C.muted, borderColor: C.borderSoft })
    } else if (stat.group === 'current') {
      put(ws, `J${r}`, `${fmtCompact(stat.warnThreshold, 1)} % Iн`, { fill: C.warnSoft, color: C.warn, size: 9.5, bold: true, align: 'center', borderColor: C.borderSoft })
      put(ws, `K${r}`, `${fmtCompact(stat.critThreshold, 1)} % Iн`, { fill: C.critSoft, color: C.crit, size: 9.5, bold: true, align: 'center', borderColor: C.borderSoft })
    } else {
      put(ws, `J${r}`, `${fmtCompact(stat.warnThreshold, 1)} °C`, { fill: C.warnSoft, color: C.warn, size: 9.5, bold: true, align: 'center', borderColor: C.borderSoft })
      put(ws, `K${r}`, `${fmtCompact(stat.critThreshold, 1)} °C`, { fill: C.critSoft, color: C.crit, size: 9.5, bold: true, align: 'center', borderColor: C.borderSoft })
    }
  })

  const noteRow = 3 + analysis.sensorStats.length + 1
  putMerged(ws, `A${noteRow}:K${noteRow}`, 'Тренд рассчитан методом линейной регрессии по хронологической последовательности замеров и показывает расчётное изменение показателя от первого замера к последнему. «Предупр.» — значения от порога предупреждения до критического; «Критич.» — значения на критическом пороге и выше.', {
    fill: C.bg,
    color: C.muted,
    size: 8.5,
    italic: true,
    wrap: true,
    border: false,
    valign: 'middle'
  })
  ws.getRow(noteRow).height = 42
  ws.autoFilter = {
    from: { row: 2, column: 1 },
    to: { row: 2 + analysis.sensorStats.length, column: headers.length }
  }
  ws.pageSetup = {
    paperSize: 9,
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    printArea: `A1:K${noteRow}`,
    margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 }
  }
}

function buildDailySheet(wb: Workbook, analysis: AnalysisResult): void {
  const ws = wb.addWorksheet('По дням')
  ws.properties.tabColor = { argb: C.ok }
  ws.properties.defaultRowHeight = 21
  ws.views = [{ state: 'frozen', ySplit: 2, showGridLines: false }]
  setWidths(ws, [5, 13, 13, 9, 13, 13, 12, 12, 14, 14, 9, 10, 10, 9, 13])

  putMerged(ws, 'A1:O1', 'СВОДКА ПО ДНЯМ', {
    fill: C.forest,
    color: C.white,
    size: 14,
    bold: true,
    align: 'left',
    indent: 1,
    border: false
  })
  ws.getRow(1).height = 32

  const headers = [
    '№',
    'Дата',
    'Протоколы',
    'Замеров',
    'Ср. макс. T, °C',
    'Макс. T, °C',
    'Ср. ток, А',
    'Пик тока, А',
    'Ср. нагрузка, % Iн',
    'Пик нагрузка, % Iн',
    'Норма',
    'Внимание',
    'Критично',
    'Отказов',
    'Статус'
  ]
  headers.forEach((h, i) => {
    const cell = ws.getCell(2, i + 1)
    applyStyle(cell, {
      fill: C.forestSoft,
      color: C.forest,
      size: 9,
      bold: true,
      align: 'center',
      wrap: true
    })
    cell.value = h
  })
  ws.getRow(2).height = 38

  analysis.daily.forEach((day, index) => {
    const r = 3 + index
    ws.getRow(r).height = 23
    const fill = index % 2 === 0 ? C.paper : C.bg
    const values: Array<string | number> = [
      index + 1,
      formatDateNumeric(day.date),
      day.protocolNumbers.map((n) => `№${n}`).join(', '),
      day.measurementCount,
      day.avgTemp ?? '—',
      day.maxTemp?.value ?? '—',
      day.avgCurrent ?? '—',
      day.peakCurrent ?? '—',
      day.avgLoadPct ?? '—',
      day.peakLoadPct ?? '—',
      day.okCount,
      day.warnCount,
      day.critCount,
      day.failures,
      severityTextExcel(day.status)
    ]
    values.forEach((value, colIndex) => {
      const cell = ws.getCell(r, colIndex + 1)
      const isNum = typeof value === 'number'
      const decimalCols = new Set([4, 5, 6, 7, 8, 9])
      const isStatus = colIndex === 14
      const style: CellStyle = {
        fill: baseFillSafe(fill),
        size: 9.5,
        align: 'center',
        borderColor: C.borderSoft,
        numFmt: isNum && decimalCols.has(colIndex) ? '0.0' : undefined,
        ...(isStatus ? severityStyle(day.status) : {}),
        ...(colIndex === 11 && day.warnCount > 0 ? { fill: C.warnSoft, color: C.warn, bold: true } : {}),
        ...(colIndex === 12 && day.critCount > 0 ? { fill: C.critSoft, color: C.crit, bold: true } : {})
      }
      applyStyle(cell, style)
      cell.value = value
    })
  })

  const lastRow = 2 + analysis.daily.length
  ws.pageSetup = {
    paperSize: 9,
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    printArea: `A1:O${lastRow}`,
    margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 }
  }
}

function baseFillSafe(fill: string): string {
  return fill
}

function buildFailuresSheet(wb: Workbook, analysis: AnalysisResult): void {
  const ws = wb.addWorksheet('Отказы')
  ws.properties.tabColor = { argb: C.warn }
  ws.properties.defaultRowHeight = 21
  ws.views = [{ state: 'frozen', ySplit: 2, showGridLines: false }]
  setWidths(ws, [12, 9, 11, 20, 42, 36, 44])

  putMerged(ws, 'A1:G1', 'ОТКАЗЫ, НЕИСПРАВНОСТИ И ЗАМЕЧАНИЯ', {
    fill: C.forest,
    color: C.white,
    size: 14,
    bold: true,
    align: 'left',
    indent: 1,
    border: false
  })
  ws.getRow(1).height = 32

  const headers = ['Дата', 'Время', 'Протокол №', 'Инженер', 'Описание', 'Причина', 'Действия']
  headers.forEach((h, i) => {
    const cell = ws.getCell(2, i + 1)
    applyStyle(cell, {
      fill: C.forestSoft,
      color: C.forest,
      size: 9,
      bold: true,
      align: 'center',
      wrap: true
    })
    cell.value = h
  })
  ws.getRow(2).height = 28

  if (analysis.failures.length === 0) {
    ws.getRow(3).height = 24
    putMerged(ws, 'A3:G3', 'За выбранный период отказы, неисправности и замечания не зафиксированы.', {
      fill: C.white,
      color: C.muted,
      italic: true,
      indent: 1
    })
  } else {
    analysis.failures.forEach(({ protocol, failure }, index) => {
      const r = 3 + index
      const lines = Math.max(
        estimateLines(failure.description, 42),
        estimateLines(failure.cause || '—', 36),
        estimateLines(failure.actions || '—', 44)
      )
      ws.getRow(r).height = Math.max(24, lines * 14 + 9)
      const fill = index % 2 === 0 ? C.paper : C.bg
      const values = [
        formatDateNumeric(protocol.date),
        failure.time,
        `№${protocol.number}`,
        protocol.engineerId ? ENGINEER_MAP[protocol.engineerId].name : 'Не указан',
        failure.description,
        failure.cause || '—',
        failure.actions || '—'
      ]
      values.forEach((value, colIndex) => {
        put(ws, `${colLetter(colIndex + 1)}${r}`, value, {
          fill,
          size: 9.5,
          align: colIndex <= 3 ? 'center' : 'left',
          wrap: colIndex >= 4,
          valign: colIndex >= 4 ? 'top' : 'middle',
          borderColor: C.borderSoft,
          color: colIndex === 3 && protocol.engineerId === null ? C.muted : C.ink
        })
      })
    })
  }

  const lastRow = 2 + Math.max(1, analysis.failures.length)
  ws.autoFilter = { from: { row: 2, column: 1 }, to: { row: lastRow, column: headers.length } }
  ws.pageSetup = {
    paperSize: 9,
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    printTitlesRow: '1:2',
    printArea: `A1:G${lastRow}`,
    margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 }
  }
}

export async function buildSummaryWorkbook(
  protocols: Protocol[],
  thresholds: Thresholds,
  chartImages?: ExportChartImages
): Promise<Workbook> {
  const Excel = await getExcel()
  const analysis = buildAnalysis(protocols, thresholds)
  const images = chartImages ?? (await renderExportCharts(analysis))
  const wb = new Excel.Workbook()
  wb.creator = 'Протокол испытаний смесителя'
  wb.created = new Date()
  wb.modified = new Date()
  wb.title = 'Общий отчёт по результатам испытаний смесителя'
  wb.subject = 'Двухвальный смеситель 1100 л по загрузке'

  const protocolMap = new Map(analysis.protocols.map((p) => [p.id, p]))
  buildSummarySheet(wb, analysis, thresholds)
  buildChartsSheet(wb, analysis, images)
  buildAllMeasurementsSheet(wb, analysis, protocolMap)
  buildSensorsSheet(wb, analysis)
  buildDailySheet(wb, analysis)
  buildFailuresSheet(wb, analysis)

  return wb
}

async function workbookToBlob(wb: Workbook): Promise<Blob> {
  const buffer = await wb.xlsx.writeBuffer()
  return new Blob([buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  })
}

export function dateFilePart(dateStr: string): string {
  return formatDateNumeric(dateStr)
}

export function periodFilePart(protocols: Protocol[]): string {
  const dates = protocols.map((p) => p.date).sort()
  if (!dates.length) return ''
  const first = dates[0]
  const last = dates[dates.length - 1]
  return first === last ? formatDateNumeric(first) : `${formatDateNumeric(first)}-${formatDateNumeric(last)}`
}

export async function downloadDailyWorkbook(
  dateStr: string,
  protocols: Protocol[],
  thresholds: Thresholds
): Promise<void> {
  const wb = await buildDailyWorkbook(protocols, thresholds)
  const blob = await workbookToBlob(wb)
  downloadBlob(blob, `Протокол_испытаний_${dateFilePart(dateStr)}.xlsx`)
}

export async function downloadAllDaysWorkbook(protocols: Protocol[], thresholds: Thresholds): Promise<void> {
  const wb = await buildAllDaysWorkbook(protocols, thresholds)
  const blob = await workbookToBlob(wb)
  downloadBlob(blob, `Протоколы_по_дням_${periodFilePart(protocols)}.xlsx`)
}

export async function downloadSummaryWorkbook(protocols: Protocol[], thresholds: Thresholds): Promise<void> {
  const wb = await buildSummaryWorkbook(protocols, thresholds)
  const blob = await workbookToBlob(wb)
  downloadBlob(blob, `Общий_отчёт_испытаний_${periodFilePart(protocols)}.xlsx`)
}

// Re-exported for tests and potential future programmatic use.
export const __excelInternals = {
  addDailySheet,
  buildSummaryWorkbook,
  buildDailyWorkbook,
  buildAllDaysWorkbook
}
