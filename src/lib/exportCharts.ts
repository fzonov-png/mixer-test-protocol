import { fmt, fmtCompact } from './format'
import type { AnalysisResult } from './calc'

export interface ExportChartImages {
  temperature: string
  current: string
  sensors: string
  status: string
}

const FONT = "'Segoe UI', Arial, sans-serif"

function parseColor(hex: string): string {
  return hex
}

function alpha(hex: string, a: number): string {
  const clean = hex.replace('#', '')
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${a})`
}

function baseOptions(title: string, legend = true) {
  return {
    responsive: false,
    maintainAspectRatio: false,
    animation: false as const,
    devicePixelRatio: 1,
    layout: { padding: { top: 6, right: 20, bottom: 6, left: 8 } },
    plugins: {
      title: {
        display: true,
        text: title,
        align: 'start' as const,
        color: '#17231e',
        font: { family: FONT, size: 21, weight: 700 as const },
        padding: { top: 2, bottom: 18 }
      },
      legend: {
        display: legend,
        position: 'bottom' as const,
        labels: {
          color: '#44524c',
          font: { family: FONT, size: 13, weight: 500 as const },
          usePointStyle: true,
          pointStyle: 'circle' as const,
          boxWidth: 8,
          boxHeight: 8,
          padding: 18
        }
      }
    }
  }
}

const axisX = {
  grid: { display: false },
  border: { color: '#d9e0db' },
  ticks: {
    color: '#6a7671',
    font: { family: FONT, size: 12 },
    maxRotation: 0,
    autoSkip: true,
    maxTicksLimit: 10
  }
}

const axisY = {
  grid: { color: '#e8ede9', drawTicks: false },
  border: { display: false },
  ticks: {
    color: '#6a7671',
    font: { family: FONT, size: 12 },
    padding: 8
  }
}

async function renderPng(
  ChartCtor: any,
  width: number,
  height: number,
  config: Record<string, unknown>,
  plugins: unknown[] = []
): Promise<string> {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context is not available')
  const backgroundPlugin = {
    id: 'whiteBackground',
    beforeDraw(chart: any) {
      const { ctx: c, width: w, height: h } = chart
      c.save()
      c.fillStyle = '#ffffff'
      c.fillRect(0, 0, w, h)
      c.restore()
    }
  }
  const chart = new ChartCtor(ctx, { ...config, plugins: [backgroundPlugin, ...plugins] })
  chart.draw()
  const dataUrl = canvas.toDataURL('image/png')
  chart.destroy()
  return dataUrl
}

export async function renderExportCharts(analysis: AnalysisResult): Promise<ExportChartImages> {
  const mod: any = await import('chart.js/auto')
  const ChartCtor = mod.default ?? mod
  ChartCtor.defaults.font.family = FONT
  ChartCtor.defaults.color = '#44524c'

  const rows = analysis.chartRows
  const labels = rows.map((r) => r.label)
  const width = 1200
  const height = 580

  // 1. Temperature dynamics
  const temperatureConfig = {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Tокр.',
          data: rows.map((r) => r.ambient),
          borderColor: '#8a9691',
          backgroundColor: '#8a9691',
          borderWidth: 2,
          borderDash: [7, 5],
          pointRadius: 0,
          tension: 0.32
        },
        {
          label: 'Tкорп.',
          data: rows.map((r) => r.housing),
          borderColor: '#2f7d6b',
          backgroundColor: '#2f7d6b',
          borderWidth: 2.2,
          pointRadius: 2,
          pointHoverRadius: 4,
          tension: 0.32
        },
        {
          label: 'Tдв.',
          data: rows.map((r) => r.engine),
          borderColor: '#d9483b',
          backgroundColor: '#d9483b',
          borderWidth: 2.8,
          pointRadius: 3,
          tension: 0.32
        },
        {
          label: 'Макс. подшипник',
          data: rows.map((r) => r.maxBearing),
          borderColor: '#2f66b3',
          backgroundColor: '#2f66b3',
          borderWidth: 2.6,
          pointRadius: 3,
          tension: 0.32
        },
        {
          label: 'Макс. опора',
          data: rows.map((r) => r.maxSupport),
          borderColor: '#d9772e',
          backgroundColor: '#d9772e',
          borderWidth: 2.6,
          pointRadius: 3,
          tension: 0.32
        }
      ]
    },
    options: {
      ...baseOptions('Температурная динамика, °C'),
      scales: {
        x: axisX,
        y: {
          ...axisY,
          title: { display: true, text: 'Температура, °C', color: '#6a7671', font: { family: FONT, size: 12 } },
          grace: '8%'
        }
      }
    }
  }
  const temperature = await renderPng(ChartCtor, width, height, temperatureConfig)

  // 2. Current chart
  const peakRow = analysis.peakCurrentRow
  const rated = peakRow?.ratedCurrentA ?? rows[0]?.ratedCurrentA ?? 43
  const warnLevel = (rated * (analysis.sensorStats.at(-1)?.warnThreshold ?? 105)) / 100
  const critLevel = (rated * (analysis.sensorStats.at(-1)?.critThreshold ?? 125)) / 100
  const maxCurrentValue = Math.max(...rows.map((r) => Math.max(r.peakCurrent, r.avgCurrent)), critLevel)
  const thresholdLines = [
    { value: rated, color: '#7b8782', dash: [3, 5], label: `Iн ${fmtCompact(rated, 1)} А` },
    { value: warnLevel, color: '#d98a1f', dash: [8, 5], label: `Предупреждение ${fmtCompact(warnLevel, 1)} А` },
    { value: critLevel, color: '#d9483b', dash: [8, 5], label: `Критично ${fmtCompact(critLevel, 1)} А` }
  ]
  const thresholdPlugin = {
    id: 'thresholdLines',
    afterDatasetsDraw(chart: any) {
      const { ctx, chartArea, scales } = chart
      const y = scales.y
      ctx.save()
      ctx.font = `600 12px ${FONT}`
      ctx.textAlign = 'right'
      ctx.textBaseline = 'bottom'
      for (const line of thresholdLines) {
        const py = y.getPixelForValue(line.value)
        if (py < chartArea.top + 2 || py > chartArea.bottom - 2) continue
        ctx.strokeStyle = line.color
        ctx.lineWidth = 1.5
        ctx.setLineDash(line.dash)
        ctx.beginPath()
        ctx.moveTo(chartArea.left, py)
        ctx.lineTo(chartArea.right, py)
        ctx.stroke()
        ctx.setLineDash([])
        ctx.fillStyle = line.color
        ctx.fillText(line.label, chartArea.right - 6, py - 4)
      }
      ctx.restore()
    }
  }
  const currentConfig = {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          type: 'line',
          label: 'Пиковый ток, А',
          data: rows.map((r) => r.peakCurrent),
          borderColor: '#123d33',
          backgroundColor: '#123d33',
          borderWidth: 2.3,
          pointRadius: 3,
          pointBackgroundColor: '#ffffff',
          pointBorderWidth: 2,
          tension: 0.3,
          order: 1
        },
        {
          type: 'bar',
          label: 'Средний ток, А',
          data: rows.map((r) => r.avgCurrent),
          backgroundColor: alpha('#e85d2a', 0.86),
          hoverBackgroundColor: '#e85d2a',
          borderRadius: 5,
          borderSkipped: false,
          barPercentage: 0.64,
          categoryPercentage: 0.8,
          order: 2
        }
      ]
    },
    options: {
      ...baseOptions('Ток двигателя и пороговые уровни, А'),
      scales: {
        x: axisX,
        y: {
          ...axisY,
          beginAtZero: true,
          suggestedMax: Math.ceil((maxCurrentValue * 1.14) / 5) * 5,
          title: { display: true, text: 'Ток, А', color: '#6a7671', font: { family: FONT, size: 12 } }
        }
      }
    }
  }
  const current = await renderPng(ChartCtor, width, height, currentConfig, [thresholdPlugin])

  // 3. Max temperatures by sensor
  const sensorStats = analysis.sensorStats.filter((s) => s.unit === '°C' && s.group !== 'ambient')
  const statusColors: Record<string, string> = { crit: '#d9483b', warn: '#d98a1f', ok: '#2f7d6b' }
  const valueLabelsPlugin = {
    id: 'valueLabels',
    afterDatasetsDraw(chart: any) {
      const { ctx } = chart
      const meta = chart.getDatasetMeta(0)
      ctx.save()
      ctx.fillStyle = '#44524c'
      ctx.font = `600 12px ${FONT}`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      meta.data.forEach((bar: any, index: number) => {
        const value = sensorStats[index]?.max ?? 0
        ctx.fillText(fmt(value, 1), bar.x + 7, bar.y)
      })
      ctx.restore()
    }
  }
  const sensorsConfig = {
    type: 'bar',
    data: {
      labels: sensorStats.map((s) => s.short),
      datasets: [
        {
          label: 'Максимальная температура, °C',
          data: sensorStats.map((s) => s.max),
          backgroundColor: sensorStats.map((s) => alpha(statusColors[s.status], 0.88)),
          hoverBackgroundColor: sensorStats.map((s) => statusColors[s.status]),
          borderRadius: 5,
          borderSkipped: false,
          barPercentage: 0.72,
          categoryPercentage: 0.82
        }
      ]
    },
    options: {
      ...baseOptions('Максимальные температуры по датчикам, °C', false),
      indexAxis: 'y' as const,
      layout: { padding: { top: 6, right: 52, bottom: 6, left: 6 } },
      scales: {
        x: {
          ...axisY,
          beginAtZero: true,
          suggestedMax: Math.ceil((Math.max(...sensorStats.map((s) => s.max), 10) + 6) / 10) * 10,
          title: { display: true, text: 'Температура, °C', color: '#6a7671', font: { family: FONT, size: 12 } }
        },
        y: {
          grid: { display: false },
          border: { display: false },
          ticks: { color: '#44524c', font: { family: FONT, size: 12, weight: 600 as const }, padding: 8 }
        }
      }
    }
  }
  const sensors = await renderPng(ChartCtor, width, height, sensorsConfig, [valueLabelsPlugin])

  // 4. Status donut
  const statusValues = [analysis.statusCounts.ok, analysis.statusCounts.warn, analysis.statusCounts.crit]
  const donutConfig = {
    type: 'doughnut',
    data: {
      labels: ['Норма', 'Внимание', 'Критично'],
      datasets: [
        {
          data: statusValues,
          backgroundColor: ['#1f8a65', '#d98a1f', '#d9483b'],
          hoverBackgroundColor: ['#1f8a65', '#d98a1f', '#d9483b'],
          borderColor: '#ffffff',
          borderWidth: 4,
          hoverOffset: 4
        }
      ]
    },
    options: {
      ...baseOptions('Структура статусов замеров', true),
      cutout: '66%',
      layout: { padding: { top: 6, right: 20, bottom: 8, left: 20 } },
      plugins: {
        ...baseOptions('Структура статусов замеров', true).plugins,
        legend: {
          ...baseOptions('Структура статусов замеров', true).plugins.legend,
          position: 'right' as const
        }
      }
    }
  }
  const donutCenterPlugin = {
    id: 'donutCenter',
    afterDraw(chart: any) {
      const { ctx, chartArea } = chart
      const x = (chartArea.left + chartArea.right) / 2
      const y = (chartArea.top + chartArea.bottom) / 2
      ctx.save()
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#17231e'
      ctx.font = `700 40px ${FONT}`
      ctx.fillText(String(analysis.totalMeasurements), x, y - 8)
      ctx.fillStyle = '#6a7671'
      ctx.font = `500 13px ${FONT}`
      ctx.fillText('замеров', x, y + 26)
      ctx.restore()
    }
  }
  const status = await renderPng(ChartCtor, 900, 520, donutConfig, [donutCenterPlugin])

  return { temperature, current, sensors, status }
}

export function stripDataUrl(dataUrl: string): string {
  const index = dataUrl.indexOf(',')
  return index >= 0 ? dataUrl.slice(index + 1) : dataUrl
}
