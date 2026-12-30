import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  CircleAlert,
  Clock3,
  Download,
  Droplets,
  FileSpreadsheet,
  Info,
  LockKeyhole,
  Pencil,
  Plus,
  Save,
  ShieldCheck,
  Thermometer,
  Trash2,
  TriangleAlert,
  X,
  Zap
} from 'lucide-react'
import { MAX_MEASUREMENTS, PRESSURE_DEFS, SENSOR_MAP, engineerName } from '../data/constants'
import {
  buildRow,
  maxSeverity,
  protocolSummary,
  severityRank,
  statusText,
  thresholdSummary
} from '../lib/calc'
import {
  cx,
  fmt,
  fmtCompact,
  formatDateLong,
  formatDateNumeric,
  formatIsoDateTime,
  formatOperating,
  formatTodayLong,
  isValidTime,
  nowTime,
  parseDecimal,
  plural,
  roundTo,
  todayISO,
  uid
} from '../lib/format'
import {
  clearFormDraft,
  loadFormDraft,
  saveFormDraft
} from '../lib/storage'
import { useApp } from '../state'
import type {
  Failure,
  Measurement,
  MotorSpec,
  Protocol,
  Severity,
  TemperatureKey,
  Temperatures,
  ThresholdGroup
} from '../types'
import { BrandMark, ConfirmDialog, Modal, Spinner, StatusPill } from './ui'

type WizardView = 'setup' | 'measure' | 'review' | 'success'
type ReturnTarget = 'next' | 'review'

interface MeasurementFormValues {
  time: string
  hours: string
  minutes: string
  temperatures: Record<TemperatureKey, string>
  currentMode: 'single' | 'range'
  currentSingle: string
  currentMin: string
  currentMax: string
  pressures: [string, string, string, string]
  note: string
}

interface StoredMeasurementForm {
  values: MeasurementFormValues
  returnTo: ReturnTarget
  savedCount: number
}

interface FailureEditorState {
  editIndex: number | null
}

const TEMP_FIELD_HINTS: Record<TemperatureKey, string> = {
  ambient: 'окружающая среда',
  gearboxHousing: 'корпус редуктора',
  gearboxBearing1: 'подшипник 1',
  gearboxBearing2: 'подшипник 2',
  gearboxBearing3: 'подшипник 3',
  gearboxBearing4: 'подшипник 4',
  gearboxBearing5: 'подшипник 5',
  shaftSupport1: 'опора вала 1',
  shaftSupport2: 'опора вала 2',
  shaftSupport3: 'опора вала 3',
  shaftSupport4: 'опора вала 4',
  engine: 'двигатель'
}

const TEMP_SECTIONS: Array<{
  key: string
  title: string
  hint?: string
  thresholdGroup?: ThresholdGroup
  keys: TemperatureKey[]
}> = [
  { key: 'general', title: 'Общие температуры', keys: ['ambient', 'gearboxHousing', 'engine'] },
  {
    key: 'bearings',
    title: 'Подшипники редуктора',
    hint: 'T1–T5',
    thresholdGroup: 'bearing',
    keys: ['gearboxBearing1', 'gearboxBearing2', 'gearboxBearing3', 'gearboxBearing4', 'gearboxBearing5']
  },
  {
    key: 'supports',
    title: 'Опоры вала смесителя',
    hint: 'Tоп.1–Tоп.4',
    thresholdGroup: 'support',
    keys: ['shaftSupport1', 'shaftSupport2', 'shaftSupport3', 'shaftSupport4']
  }
]

function numToInput(value: number): string {
  return Number.isInteger(value) ? String(value) : String(roundTo(value, 2)).replace('.', ',')
}

function createEmptyTemps(): Record<TemperatureKey, string> {
  return {
    ambient: '',
    gearboxHousing: '',
    gearboxBearing1: '',
    gearboxBearing2: '',
    gearboxBearing3: '',
    gearboxBearing4: '',
    gearboxBearing5: '',
    shaftSupport1: '',
    shaftSupport2: '',
    shaftSupport3: '',
    shaftSupport4: '',
    engine: ''
  }
}

function createEmptyForm(): MeasurementFormValues {
  return {
    time: nowTime(),
    hours: '',
    minutes: '',
    temperatures: createEmptyTemps(),
    currentMode: 'single',
    currentSingle: '',
    currentMin: '',
    currentMax: '',
    pressures: ['0', '0', '0', '0'],
    note: ''
  }
}

function isPristineForm(form: MeasurementFormValues): boolean {
  if (form.hours.trim() || form.minutes.trim() || form.note.trim()) return false
  if (form.currentSingle.trim() || form.currentMin.trim() || form.currentMax.trim()) return false
  if (Object.values(form.temperatures).some((value) => value.trim() !== '')) return false
  if (form.pressures.some((value) => value.trim() !== '' && value.trim() !== '0')) return false
  return true
}

function measurementToForm(m: Measurement): MeasurementFormValues {
  const temps = createEmptyTemps()
  ;(Object.keys(temps) as TemperatureKey[]).forEach((key) => {
    temps[key] = numToInput(m.temperatures[key])
  })
  const isSingle = Math.abs(m.current.max - m.current.min) < 0.001
  return {
    time: m.time,
    hours: String(m.operatingHours),
    minutes: String(m.operatingMinutes),
    temperatures: temps,
    currentMode: isSingle ? 'single' : 'range',
    currentSingle: isSingle ? numToInput(m.current.min) : '',
    currentMin: isSingle ? '' : numToInput(m.current.min),
    currentMax: isSingle ? '' : numToInput(m.current.max),
    pressures: [
      numToInput(m.pressures[0]),
      numToInput(m.pressures[1]),
      numToInput(m.pressures[2]),
      numToInput(m.pressures[3])
    ],
    note: m.note
  }
}

function FieldError({ id, message }: { id?: string; message?: string }) {
  if (!message) return null
  return (
    <p className="field-error" id={id} role="alert">
      <CircleAlert size={13} />
      {message}
    </p>
  )
}

function SectionTitle({
  index,
  title,
  subtitle,
  icon
}: {
  index: string
  title: string
  subtitle?: string
  icon?: React.ReactNode
}) {
  return (
    <div className="form-section-title">
      <span className="form-section-num">{index}</span>
      <div>
        <h3>{title}</h3>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {icon && <span className="form-section-icon">{icon}</span>}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Setup form
// ---------------------------------------------------------------------------

function SetupView({
  protocol,
  onSave,
  onCancel,
  cancelLabel,
  primaryLabel
}: {
  protocol: Protocol
  onSave: (patch: { date: string; mixerSerial: string; motor: MotorSpec }) => void
  onCancel: () => void
  cancelLabel: string | null
  primaryLabel: string
}) {
  const [date, setDate] = useState(protocol.date)
  const [mixerSerial, setMixerSerial] = useState(protocol.mixerSerial)
  const [model, setModel] = useState(protocol.motor.model)
  const [powerKw, setPowerKw] = useState(numToInput(protocol.motor.powerKw))
  const [ratedCurrentA, setRatedCurrentA] = useState(numToInput(protocol.motor.ratedCurrentA))
  const [idleCurrentA, setIdleCurrentA] = useState(numToInput(protocol.motor.idleCurrentA))
  const [errors, setErrors] = useState<Record<string, string>>({})

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    const next: Record<string, string> = {}
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) next.date = 'Укажите дату проведения испытаний'
    if (!mixerSerial.trim()) next.serial = 'Укажите заводской номер смесителя'
    if (!model.trim()) next.model = 'Укажите модель электродвигателя'
    const power = parseDecimal(powerKw)
    const rated = parseDecimal(ratedCurrentA)
    const idle = parseDecimal(idleCurrentA)
    if (power === null || power <= 0 || power > 1000) next.power = 'Мощность от 0,1 до 1000 кВт'
    if (rated === null || rated <= 0 || rated > 5000) next.rated = 'Ток от 0,1 до 5000 А'
    if (idle === null || idle < 0 || idle > 5000) next.idle = 'Ток холостого хода от 0 до 5000 А'
    if (idle !== null && rated !== null && idle > rated) next.idle = 'Ток холостого хода не может превышать Iн'
    if (Object.keys(next).length > 0) {
      setErrors(next)
      return
    }
    setErrors({})
    onSave({
      date,
      mixerSerial: mixerSerial.trim(),
      motor: {
        model: model.trim(),
        powerKw: power as number,
        ratedCurrentA: rated as number,
        idleCurrentA: idle as number
      }
    })
  }

  return (
    <form className="wizard-form setup-form" onSubmit={submit} noValidate>
      <div className="wizard-heading">
        <span className="step-kicker">Шаг 1 из 3 · Идентификация смены</span>
        <h2>Данные протокола</h2>
        <p>Проверьте номер и дату смены, оборудование и параметры установленного электродвигателя.</p>
      </div>

      <section className="form-section">
        <SectionTitle index="01" title="Смена и оборудование" subtitle="Номер протокола присваивается автоматически" />
        <div className="form-grid form-grid-2">
          <div className="field">
            <label>№ протокола</label>
            <div className="input-shell input-readonly">
              <span className="readonly-value">№{protocol.number}</span>
              <span className="readonly-note">авто</span>
            </div>
          </div>
          <div className="field">
            <label htmlFor="setup-engineer">Инженер-испытатель</label>
            <div className="input-shell input-readonly">
              <span className="readonly-value">{engineerName(protocol.engineerId)}</span>
            </div>
          </div>
          <div className={cx('field', errors.date && 'has-error')}>
            <label htmlFor="setup-date">
              Дата испытаний <span className="req">*</span>
            </label>
            <input
              id="setup-date"
              type="date"
              value={date}
              onChange={(event) => {
                setDate(event.target.value)
                setErrors((prev) => ({ ...prev, date: '' }))
              }}
              aria-invalid={Boolean(errors.date)}
            />
            <FieldError message={errors.date} />
          </div>
          <div className={cx('field', errors.serial && 'has-error')}>
            <label htmlFor="setup-serial">
              Смеситель, зав. № <span className="req">*</span>
            </label>
            <input
              id="setup-serial"
              type="text"
              inputMode="numeric"
              value={mixerSerial}
              onChange={(event) => {
                setMixerSerial(event.target.value)
                setErrors((prev) => ({ ...prev, serial: '' }))
              }}
              placeholder="1"
              aria-invalid={Boolean(errors.serial)}
            />
            <FieldError message={errors.serial} />
          </div>
        </div>
        <div className="form-note-inline">
          <Info size={15} />
          <span>Двухвальный смеситель 1100 л по загрузке · редуктор собственного изготовления · централизованная система смазки</span>
        </div>
      </section>

      <section className="form-section">
        <SectionTitle index="02" title="Электродвигатель" subtitle="Паспортные данные используются для расчёта нагрузки" icon={<Zap size={18} />} />
        <div className="form-grid form-grid-2">
          <div className={cx('field field-span-2', errors.model && 'has-error')}>
            <label htmlFor="setup-model">
              Модель двигателя <span className="req">*</span>
            </label>
            <input
              id="setup-model"
              type="text"
              value={model}
              onChange={(event) => {
                setModel(event.target.value)
                setErrors((prev) => ({ ...prev, model: '' }))
              }}
              placeholder="ELDIN A180S4У2"
              aria-invalid={Boolean(errors.model)}
            />
            <FieldError message={errors.model} />
          </div>
          <div className={cx('field', errors.power && 'has-error')}>
            <label htmlFor="setup-power">
              Номинальная мощность <span className="req">*</span>
            </label>
            <div className="input-with-unit">
              <input
                id="setup-power"
                type="text"
                inputMode="decimal"
                value={powerKw}
                onChange={(event) => {
                  setPowerKw(event.target.value)
                  setErrors((prev) => ({ ...prev, power: '' }))
                }}
                aria-invalid={Boolean(errors.power)}
              />
              <em>кВт</em>
            </div>
            <FieldError message={errors.power} />
          </div>
          <div className={cx('field', errors.rated && 'has-error')}>
            <label htmlFor="setup-rated">
              Номинальный ток Iн <span className="req">*</span>
            </label>
            <div className="input-with-unit">
              <input
                id="setup-rated"
                type="text"
                inputMode="decimal"
                value={ratedCurrentA}
                onChange={(event) => {
                  setRatedCurrentA(event.target.value)
                  setErrors((prev) => ({ ...prev, rated: '' }))
                }}
                aria-invalid={Boolean(errors.rated)}
              />
              <em>А</em>
            </div>
            <FieldError message={errors.rated} />
          </div>
          <div className={cx('field', errors.idle && 'has-error')}>
            <label htmlFor="setup-idle">
              Ток холостого хода Iхх <span className="req">*</span>
            </label>
            <div className="input-with-unit">
              <input
                id="setup-idle"
                type="text"
                inputMode="decimal"
                value={idleCurrentA}
                onChange={(event) => {
                  setIdleCurrentA(event.target.value)
                  setErrors((prev) => ({ ...prev, idle: '' }))
                }}
                aria-invalid={Boolean(errors.idle)}
              />
              <em>А</em>
            </div>
            <FieldError message={errors.idle} />
          </div>
        </div>
      </section>

      <div className="wizard-footer-inline">
        {cancelLabel && (
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            {cancelLabel}
          </button>
        )}
        <button type="submit" className="btn btn-primary btn-lg">
          {primaryLabel}
          <ArrowRight size={18} />
        </button>
      </div>
    </form>
  )
}

// ---------------------------------------------------------------------------
// Measurement form
// ---------------------------------------------------------------------------

interface MeasurementFormProps {
  protocol: Protocol
  form: MeasurementFormValues
  setForm: React.Dispatch<React.SetStateAction<MeasurementFormValues>>
  editingIndex: number | null
  previous?: Measurement
  isSaving: boolean
  onCancel: () => void
  cancelLabel: string
  onSubmit: (event: React.FormEvent) => void
}

function MeasurementForm({
  protocol,
  form,
  setForm,
  editingIndex,
  previous,
  isSaving,
  onCancel,
  cancelLabel,
  onSubmit
}: MeasurementFormProps) {
  const formRef = useRef<HTMLFormElement>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const thresholds = useApp().data.thresholds

  // Clear stale errors when switching between new/editing measurement.
  const modeKey = editingIndex === null ? 'new' : `edit-${editingIndex}`
  const [lastMode, setLastMode] = useState(modeKey)
  if (lastMode !== modeKey) {
    setLastMode(modeKey)
    setErrors({})
  }

  const patch = (partial: Partial<MeasurementFormValues>) => setForm((prev) => ({ ...prev, ...partial }))
  const clearError = (key: string) => {
    setErrors((prev) => {
      if (!prev[key]) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
  }
  const setTemp = (key: TemperatureKey, value: string) => {
    setForm((prev) => ({ ...prev, temperatures: { ...prev.temperatures, [key]: value } }))
    clearError(`temp.${key}`)
  }
  const setPressure = (index: number, value: string) => {
    setForm((prev) => {
      const next = [...prev.pressures] as [string, string, string, string]
      next[index] = value
      return { ...prev, pressures: next }
    })
    clearError(`pressure.${index}`)
  }

  const validate = (): Measurement => {
    const nextErrors: Record<string, string> = {}
    const time = form.time.trim()
    if (!isValidTime(time)) nextErrors.time = 'Укажите время в формате ЧЧ:ММ'

    const hours = parseDecimal(form.hours)
    if (hours === null || !Number.isInteger(hours) || hours < 0 || hours > 99999) {
      nextErrors.hours = 'Целое число часов'
    }
    const minutes = parseDecimal(form.minutes)
    if (minutes === null || !Number.isInteger(minutes) || minutes < 0 || minutes > 59) {
      nextErrors.minutes = 'От 0 до 59 минут'
    }

    const temperatures = {} as Temperatures
    for (const key of Object.keys(form.temperatures) as TemperatureKey[]) {
      const value = parseDecimal(form.temperatures[key])
      if (value === null) nextErrors[`temp.${key}`] = 'Укажите значение'
      else if (value < -50 || value > 250) nextErrors[`temp.${key}`] = 'От −50 до 250 °C'
      else temperatures[key] = value
    }

    let currentMin = 0
    let currentMax = 0
    if (form.currentMode === 'single') {
      const single = parseDecimal(form.currentSingle)
      if (single === null) nextErrors.currentSingle = 'Укажите ток двигателя'
      else if (single < 0 || single > 500) nextErrors.currentSingle = 'От 0 до 500 А'
      else {
        currentMin = single
        currentMax = single
      }
    } else {
      const min = parseDecimal(form.currentMin)
      const max = parseDecimal(form.currentMax)
      if (min === null) nextErrors.currentMin = 'Укажите минимум'
      else if (min < 0 || min > 500) nextErrors.currentMin = 'От 0 до 500 А'
      if (max === null) nextErrors.currentMax = 'Укажите максимум'
      else if (max < 0 || max > 500) nextErrors.currentMax = 'От 0 до 500 А'
      if (min !== null && max !== null && min >= 0 && max >= 0 && min <= 500 && max <= 500 && min > max) {
        nextErrors.currentMin = 'Минимум не может быть больше максимума'
      }
      if (min !== null && max !== null) {
        currentMin = min
        currentMax = max
      }
    }

    const pressures: [number, number, number, number] = [0, 0, 0, 0]
    form.pressures.forEach((raw, index) => {
      const value = parseDecimal(raw)
      if (value === null) nextErrors[`pressure.${index}`] = 'Укажите число'
      else if (value < -100 || value > 1000) nextErrors[`pressure.${index}`] = 'От −100 до 1000'
      else pressures[index] = value
    })

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      window.setTimeout(() => {
        const firstInvalid = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')
        firstInvalid?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        firstInvalid?.focus?.({ preventScroll: true })
      }, 30)
      return null as unknown as Measurement
    }

    setErrors({})
    const existing = editingIndex !== null ? protocol.measurements[editingIndex] : null
    return {
      id: existing?.id ?? uid('m'),
      time,
      operatingHours: hours as number,
      operatingMinutes: minutes as number,
      temperatures,
      current: { min: roundTo(currentMin, 3), max: roundTo(currentMax, 3) },
      pressures,
      note: form.note.trim(),
      createdAt: existing?.createdAt ?? new Date().toISOString()
    }
  }

  // Expose latest validate to parent via a hidden callback prop is awkward; bind submit handler here.
  const handleValidatedSubmit = () => {
    // The parent provides `onSubmit`, but validation lives here. We attach the validator to the form element.
  }
  void handleValidatedSubmit

  // Parent passes onSubmit expecting a validated Measurement via custom event detail.
  // Simpler: call parent-provided onSubmit with event, and store validate on ref via closure.
  const formApiRef = useRef<{ validate: () => Measurement | null }>({ validate: () => null })
  formApiRef.current.validate = () => {
    const result = validate()
    return result
  }
  // Store API on the form DOM node so parent's onSubmit handler can access it.
  useEffect(() => {
    const node = formRef.current as (HTMLFormElement & { __validate?: () => Measurement | null }) | null
    if (node) node.__validate = () => formApiRef.current.validate()
  })

  const singleValue = parseDecimal(form.currentSingle)
  const rangeMin = parseDecimal(form.currentMin)
  const rangeMax = parseDecimal(form.currentMax)
  const rated = protocol.motor.ratedCurrentA
  const currentPreview = (() => {
    if (form.currentMode === 'single' && singleValue !== null) {
      return { avgPct: (singleValue / rated) * 100, peakPct: (singleValue / rated) * 100, valid: true }
    }
    if (form.currentMode === 'range' && rangeMin !== null && rangeMax !== null && rangeMin <= rangeMax) {
      return {
        avgPct: (((rangeMin + rangeMax) / 2) / rated) * 100,
        peakPct: (rangeMax / rated) * 100,
        valid: true
      }
    }
    return { avgPct: 0, peakPct: 0, valid: false }
  })()
  const previewSeverity: Severity =
    currentPreview.peakPct >= thresholds.currentCritPct
      ? 'crit'
      : currentPreview.peakPct >= thresholds.currentWarnPct
        ? 'warn'
        : 'ok'
  const errorCount = Object.keys(errors).length
  const nextNumber = editingIndex === null ? protocol.measurements.length + 1 : editingIndex + 1

  return (
    <form
      ref={formRef}
      className="wizard-form measurement-form"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit(event)
      }}
      noValidate
    >
      <div className="wizard-heading">
        <span className="step-kicker">
          Шаг 2 из 3 · {editingIndex === null ? `Замер ${nextNumber} из ${MAX_MEASUREMENTS}` : 'Редактирование замера'}
        </span>
        <h2>{editingIndex === null ? `Замер №${nextNumber}` : `Замер №${nextNumber}: изменения`}</h2>
        <p>
          {editingIndex === null
            ? 'Заполните группы полей сверху вниз. Обязательные значения отмечены звёздочкой.'
            : 'Исправьте параметры сохранённого замера. Изменения применятся после нажатия «Сохранить изменения».'}
        </p>
      </div>

      {editingIndex !== null && (
        <div className="edit-banner">
          <Pencil size={16} />
          <span>Редактируется сохранённый замер от {protocol.measurements[editingIndex]?.time}. Отмена вернёт к итогам без изменений.</span>
        </div>
      )}

      {errorCount > 0 && (
        <div className="form-error-banner" role="alert">
          <CircleAlert size={18} />
          <span>
            Проверьте выделенные поля: {errorCount} {plural(errorCount, 'ошибка', 'ошибки', 'ошибок')}. Замер не сохранён.
          </span>
        </div>
      )}

      <section className="form-section">
        <SectionTitle index="01" title="Время и наработка" subtitle="Когда выполнен замер и сколько отработал смеситель" icon={<Clock3 size={18} />} />
        <div className="form-grid form-grid-2">
          <div className={cx('field', errors.time && 'has-error')}>
            <label htmlFor="m-time">
              Время замера <span className="req">*</span>
            </label>
            <input
              id="m-time"
              type="time"
              value={form.time}
              onChange={(event) => {
                patch({ time: event.target.value })
                clearError('time')
              }}
              aria-invalid={Boolean(errors.time)}
            />
            <FieldError message={errors.time} />
          </div>
          <div className="field">
            <label>
              Наработка смесителя <span className="req">*</span>
            </label>
            <div className="operating-inputs">
              <div className={cx('input-with-unit', errors.hours && 'invalid')}>
                <input
                  type="text"
                  inputMode="numeric"
                  value={form.hours}
                  onChange={(event) => {
                    patch({ hours: event.target.value })
                    clearError('hours')
                  }}
                  placeholder={previous ? String(previous.operatingHours) : '13'}
                  aria-label="Наработка, часы"
                  aria-invalid={Boolean(errors.hours)}
                />
                <em>ч</em>
              </div>
              <div className={cx('input-with-unit', errors.minutes && 'invalid')}>
                <input
                  type="text"
                  inputMode="numeric"
                  value={form.minutes}
                  onChange={(event) => {
                    patch({ minutes: event.target.value })
                    clearError('minutes')
                  }}
                  placeholder={previous ? String(previous.operatingMinutes).padStart(2, '0') : '08'}
                  aria-label="Наработка, минуты"
                  aria-invalid={Boolean(errors.minutes)}
                />
                <em>м</em>
              </div>
            </div>
            {(errors.hours || errors.minutes) && (
              <FieldError message={errors.hours || errors.minutes} />
            )}
            <p className="field-hint">
              {previous
                ? `Предыдущее показание: ${formatOperating(previous.operatingHours, previous.operatingMinutes)}.`
                : 'Показание счётчика моточасов на момент замера.'}
            </p>
          </div>
        </div>
      </section>

      <section className="form-section">
        <SectionTitle
          index="02"
          title="Температуры"
          subtitle="12 датчиков, °C · допускается десятая доля через запятую"
          icon={<Thermometer size={18} />}
        />
        <div className="temp-sections">
          {TEMP_SECTIONS.map((section) => {
            const pair = section.thresholdGroup ? thresholdSummary(section.thresholdGroup, thresholds) : null
            return (
              <div className="temp-group" key={section.key}>
                <div className="temp-group-head">
                  <div>
                    <b>{section.title}</b>
                    {section.hint && <span>{section.hint}</span>}
                  </div>
                  {pair && (
                    <span className="temp-group-limit" title="Справочные пороги для оценки в анализе">
                      предупреждение {fmtCompact(pair.warn, 1)} °C · критично {fmtCompact(pair.crit, 1)} °C
                    </span>
                  )}
                </div>
                <div className="temp-grid">
                  {section.keys.map((key) => {
                    const sensor = SENSOR_MAP[key]
                    const error = errors[`temp.${key}`]
                    const inputId = `m-temp-${key}`
                    return (
                      <div className={cx('field temp-field', error && 'has-error')} key={key}>
                        <label htmlFor={inputId}>
                          <span className="temp-short">{sensor.short}</span>
                          <span className="temp-name">{TEMP_FIELD_HINTS[key]}</span>
                        </label>
                        <div className="input-with-unit">
                          <input
                            id={inputId}
                            type="text"
                            inputMode="decimal"
                            autoComplete="off"
                            value={form.temperatures[key]}
                            onChange={(event) => setTemp(key, event.target.value)}
                            placeholder="—"
                            aria-invalid={Boolean(error)}
                          />
                          <em>°C</em>
                        </div>
                        <FieldError message={error} />
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      </section>

      <section className="form-section">
        <SectionTitle
          index="03"
          title="Электрика"
          subtitle={`Ток двигателя и нагрузка относительно Iн = ${fmtCompact(rated, 2)} А`}
          icon={<Zap size={18} />}
        />
        <div className="current-panel">
          <div className="current-controls">
            <div className="mode-toggle" role="group" aria-label="Формат записи тока">
              <button
                type="button"
                className={cx(form.currentMode === 'single' && 'active')}
                onClick={() => {
                  patch({ currentMode: 'single' })
                  clearError('currentSingle')
                  clearError('currentMin')
                  clearError('currentMax')
                }}
              >
                Одно значение
              </button>
              <button
                type="button"
                className={cx(form.currentMode === 'range' && 'active')}
                onClick={() => {
                  patch({ currentMode: 'range' })
                  clearError('currentSingle')
                  clearError('currentMin')
                  clearError('currentMax')
                }}
              >
                Диапазон мин–макс
              </button>
            </div>
            {form.currentMode === 'single' ? (
              <div className={cx('field', errors.currentSingle && 'has-error')}>
                <label htmlFor="m-current">
                  Ток двигателя Iдв. <span className="req">*</span>
                </label>
                <div className="input-with-unit">
                  <input
                    id="m-current"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={form.currentSingle}
                    onChange={(event) => {
                      patch({ currentSingle: event.target.value })
                      clearError('currentSingle')
                    }}
                    placeholder="54"
                    aria-invalid={Boolean(errors.currentSingle)}
                  />
                  <em>А</em>
                </div>
                <FieldError message={errors.currentSingle} />
              </div>
            ) : (
              <div className="current-range-grid">
                <div className={cx('field', errors.currentMin && 'has-error')}>
                  <label htmlFor="m-current-min">
                    Минимальный ток <span className="req">*</span>
                  </label>
                  <div className="input-with-unit">
                    <input
                      id="m-current-min"
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      value={form.currentMin}
                      onChange={(event) => {
                        patch({ currentMin: event.target.value })
                        clearError('currentMin')
                      }}
                      placeholder="41"
                      aria-invalid={Boolean(errors.currentMin)}
                    />
                    <em>А</em>
                  </div>
                  <FieldError message={errors.currentMin} />
                </div>
                <div className={cx('field', errors.currentMax && 'has-error')}>
                  <label htmlFor="m-current-max">
                    Максимальный ток <span className="req">*</span>
                  </label>
                  <div className="input-with-unit">
                    <input
                      id="m-current-max"
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      value={form.currentMax}
                      onChange={(event) => {
                        patch({ currentMax: event.target.value })
                        clearError('currentMax')
                      }}
                      placeholder="68"
                      aria-invalid={Boolean(errors.currentMax)}
                    />
                    <em>А</em>
                  </div>
                  <FieldError message={errors.currentMax} />
                </div>
              </div>
            )}
          </div>
          <div className={cx('current-preview', currentPreview.valid ? `sev-${previewSeverity}` : 'is-empty')}>
            <span className="current-preview-label">Нагрузка двигателя</span>
            {currentPreview.valid ? (
              <>
                <strong>{fmt(currentPreview.peakPct, 0)}%</strong>
                <span className="current-preview-sub">
                  от Iн
                  {form.currentMode === 'range' &&
                    ` · средняя ${fmt(currentPreview.avgPct, 0)}% · пиковая ${fmt(currentPreview.peakPct, 0)}%`}
                </span>
                <StatusPill status={previewSeverity} label={statusText(previewSeverity)} />
              </>
            ) : (
              <>
                <strong>—</strong>
                <span className="current-preview-sub">Введите ток, чтобы увидеть нагрузку и статус</span>
              </>
            )}
          </div>
        </div>
      </section>

      <section className="form-section">
        <SectionTitle
          index="04"
          title="Давление в опорах вала"
          subtitle="Роп.1–Роп.4 · если показание нулевое, оставьте 0"
          icon={<Droplets size={18} />}
        />
        <div className="pressure-grid">
          {PRESSURE_DEFS.map((pressure) => {
            const error = errors[`pressure.${pressure.index}`]
            const inputId = `m-pressure-${pressure.index}`
            return (
              <div className={cx('field', error && 'has-error')} key={pressure.key}>
                <label htmlFor={inputId}>
                  <span className="field-label-short">{pressure.short}</span>
                  <span className="temp-name">опора {pressure.index + 1}</span>
                </label>
                <input
                  id={inputId}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={form.pressures[pressure.index]}
                  onChange={(event) => setPressure(pressure.index, event.target.value)}
                  placeholder="0"
                  aria-invalid={Boolean(error)}
                />
                <FieldError message={error} />
              </div>
            )
          })}
        </div>
      </section>

      <section className="form-section">
        <SectionTitle index="05" title="Примечание к замеру" subtitle="Необязательно: наблюдения, условия работы, особенности" icon={<Info size={18} />} />
        <div className="field">
          <label htmlFor="m-note" className="sr-only">
            Примечание к замеру
          </label>
          <textarea
            id="m-note"
            rows={3}
            maxLength={500}
            value={form.note}
            onChange={(event) => patch({ note: event.target.value })}
            placeholder="Например: замер выполнен после плановой остановки, наблюдался повышенный шум…"
          />
          <div className="field-counter">{form.note.length} / 500</div>
        </div>
      </section>

      <div className="wizard-footer-inline">
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          <ArrowLeft size={17} />
          {cancelLabel}
        </button>
        <button type="submit" className="btn btn-primary btn-lg" disabled={isSaving}>
          {editingIndex === null ? <Save size={18} /> : <Check size={18} />}
          {editingIndex === null ? 'Сохранить замер' : 'Сохранить изменения'}
        </button>
      </div>
    </form>
  )
}

// ---------------------------------------------------------------------------
// Failure editor modal
// ---------------------------------------------------------------------------

function FailureEditor({
  initial,
  defaultTime,
  onClose,
  onSave
}: {
  initial: Failure | null
  defaultTime: string
  onClose: () => void
  onSave: (failure: Failure) => void
}) {
  const [time, setTime] = useState(initial?.time ?? defaultTime)
  const [description, setDescription] = useState(initial?.description ?? '')
  const [cause, setCause] = useState(initial?.cause ?? '')
  const [actions, setActions] = useState(initial?.actions ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    const next: Record<string, string> = {}
    if (!isValidTime(time)) next.time = 'Укажите время в формате ЧЧ:ММ'
    if (!description.trim()) next.description = 'Опишите событие или замечание'
    if (Object.keys(next).length > 0) {
      setErrors(next)
      return
    }
    onSave({
      id: initial?.id ?? uid('f'),
      time,
      description: description.trim(),
      cause: cause.trim(),
      actions: actions.trim()
    })
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={initial ? 'Редактировать запись' : 'Новый отказ или замечание'}
      subtitle="Запись попадёт в раздел 3 протокола и в дневной Excel-файл."
      size="md"
      sheetOnMobile
    >
      <form className="failure-form" onSubmit={submit} noValidate>
        <div className={cx('field', errors.time && 'has-error')}>
          <label htmlFor="failure-time">
            Время <span className="req">*</span>
          </label>
          <input
            id="failure-time"
            type="time"
            value={time}
            onChange={(event) => {
              setTime(event.target.value)
              setErrors((prev) => ({ ...prev, time: '' }))
            }}
            aria-invalid={Boolean(errors.time)}
          />
          <FieldError message={errors.time} />
        </div>
        <div className={cx('field', errors.description && 'has-error')}>
          <label htmlFor="failure-description">
            Описание <span className="req">*</span>
          </label>
          <textarea
            id="failure-description"
            rows={2}
            maxLength={300}
            value={description}
            onChange={(event) => {
              setDescription(event.target.value)
              setErrors((prev) => ({ ...prev, description: '' }))
            }}
            placeholder="Что произошло: сработала защита, появился шум, замечание…"
            aria-invalid={Boolean(errors.description)}
          />
          <FieldError message={errors.description} />
        </div>
        <div className="field">
          <label htmlFor="failure-cause">Причина</label>
          <textarea
            id="failure-cause"
            rows={2}
            maxLength={300}
            value={cause}
            onChange={(event) => setCause(event.target.value)}
            placeholder="Необязательно. Например: не настроено тепловое реле"
          />
        </div>
        <div className="field">
          <label htmlFor="failure-actions">Действия</label>
          <textarea
            id="failure-actions"
            rows={2}
            maxLength={400}
            value={actions}
            onChange={(event) => setActions(event.target.value)}
            placeholder="Необязательно. Что сделано для устранения"
          />
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Отмена
          </button>
          <button type="submit" className="btn btn-primary">
            {initial ? 'Сохранить изменения' : 'Добавить запись'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ---------------------------------------------------------------------------
// Main Wizard
// ---------------------------------------------------------------------------

export function Wizard({ protocol, onClose }: { protocol: Protocol; onClose: () => void }) {
  const {
    data,
    engineer,
    updateProtocol,
    saveMeasurement,
    deleteMeasurement,
    saveFailure,
    deleteFailure,
    completeProtocol,
    toast,
    setTab
  } = useApp()

  const thresholds = data.thresholds
  const initialDraftRef = useRef<StoredMeasurementForm | null>(
    loadFormDraft<StoredMeasurementForm>(protocol.id)
  )
  const initialDraft =
    initialDraftRef.current && initialDraftRef.current.savedCount === protocol.measurements.length
      ? initialDraftRef.current
      : null
  const initialViewRef = useRef<WizardView>(
    initialDraft
      ? 'measure'
      : protocol.measurements.length === 0
        ? 'setup'
        : protocol.measurements.length >= MAX_MEASUREMENTS
          ? 'review'
          : 'measure'
  )

  const [view, setView] = useState<WizardView>(initialViewRef.current)
  const [form, setForm] = useState<MeasurementFormValues>(() => initialDraft?.values ?? createEmptyForm())
  const [editingIndex, setEditingIndex] = useState<number | null>(null)
  const [returnTo, setReturnTo] = useState<ReturnTarget>(() => initialDraft?.returnTo ?? 'next')
  const [setupReturnView, setSetupReturnView] = useState<'measure' | 'review'>(
    initialViewRef.current === 'review' ? 'review' : 'measure'
  )
  const [deleteIndex, setDeleteIndex] = useState<number | null>(null)
  const [failureEditor, setFailureEditor] = useState<FailureEditorState | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const [signing, setSigning] = useState(false)
  const [completedAt, setCompletedAt] = useState<string | null>(null)
  const [excelState, setExcelState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle')
  const [summaryBusy, setSummaryBusy] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  const measurementCount = protocol.measurements.length
  const nextNumber = editingIndex === null ? measurementCount + 1 : editingIndex + 1

  useEffect(() => {
    if (initialDraftRef.current && initialDraft) {
      toast('Восстановлен несохранённый замер', 'info')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Persist the active new-measurement form so accidental reloads lose nothing.
  useEffect(() => {
    if (view !== 'measure' || editingIndex !== null || protocol.status !== 'active' || measurementCount >= MAX_MEASUREMENTS) {
      return
    }
    if (isPristineForm(form)) {
      clearFormDraft(protocol.id)
      return
    }
    saveFormDraft<StoredMeasurementForm>(protocol.id, {
      values: form,
      returnTo,
      savedCount: measurementCount
    })
  }, [form, returnTo, view, editingIndex, protocol.id, protocol.status, measurementCount])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
  }, [view])

  useEffect(() => {
    const node = scrollRef.current
    if (node) node.scrollTop = 0
  }, [editingIndex])

  const goToStep = (step: 1 | 2 | 3) => {
    if (step === 1) {
      if (view === 'measure' || view === 'review') setSetupReturnView(view)
      setView('setup')
      return
    }
    if (step === 2) {
      if (view === 'setup' || view === 'review') {
        if (measurementCount >= MAX_MEASUREMENTS) {
          setView('review')
          return
        }
        if (view === 'review') {
          if (editingIndex !== null) {
            setEditingIndex(null)
            setForm(createEmptyForm())
          }
          setReturnTo('review')
        }
        setView('measure')
      }
      return
    }
    if (editingIndex !== null) {
      setEditingIndex(null)
      setForm(createEmptyForm())
      clearFormDraft(protocol.id)
    }
    setView('review')
  }

  const startNewFromReview = () => {
    if (measurementCount >= MAX_MEASUREMENTS) return
    if (editingIndex !== null) {
      setEditingIndex(null)
      setForm(createEmptyForm())
    }
    setReturnTo('review')
    setView('measure')
  }

  const startEditMeasurement = (index: number) => {
    const target = protocol.measurements[index]
    if (!target) return
    setEditingIndex(index)
    setForm(measurementToForm(target))
    setReturnTo('review')
    setView('measure')
  }

  const cancelEditMeasurement = () => {
    setEditingIndex(null)
    setForm(createEmptyForm())
    clearFormDraft(protocol.id)
    setView('review')
  }

  const handleSetupSave = (patch: { date: string; mixerSerial: string; motor: MotorSpec }) => {
    updateProtocol(protocol.id, (prev) => ({
      ...prev,
      date: patch.date,
      mixerSerial: patch.mixerSerial,
      motor: patch.motor
    }))
    toast('Данные смены сохранены', 'success')
    if (setupReturnView === 'review') setView('review')
    else if (measurementCount >= MAX_MEASUREMENTS) setView('review')
    else setView('measure')
  }

  const handleMeasurementSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    const formEl = event.currentTarget as HTMLFormElement & { __validate?: () => Measurement | null }
    const measurement = formEl.__validate?.() ?? null
    if (!measurement) return
    saveMeasurement(protocol.id, measurement, editingIndex)
    clearFormDraft(protocol.id)

    if (editingIndex !== null) {
      setEditingIndex(null)
      setForm(createEmptyForm())
      setReturnTo('next')
      setView('review')
      toast(`Изменения замера №${nextNumber} сохранены`, 'success')
      return
    }

    const newCount = measurementCount + 1
    if (returnTo === 'review') {
      setForm(createEmptyForm())
      setReturnTo('next')
      setView('review')
      toast(`Замер №${newCount} добавлен в протокол`, 'success')
    } else if (newCount >= MAX_MEASUREMENTS) {
      setForm(createEmptyForm())
      setReturnTo('next')
      setView('review')
      toast(`Замер №${newCount} сохранён. Протокол готов к проверке.`, 'success')
    } else {
      setForm(createEmptyForm())
      toast(`Замер №${newCount} сохранён. Следующий шаг — замер №${newCount + 1}.`, 'success')
      window.setTimeout(() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' }), 40)
    }
  }

  const handleFailureSave = (failure: Failure) => {
    if (!failureEditor) return
    saveFailure(protocol.id, failure, failureEditor.editIndex)
    toast(failureEditor.editIndex === null ? 'Запись добавлена в протокол' : 'Запись обновлена', 'success')
    setFailureEditor(null)
  }

  const handleComplete = async () => {
    if (!confirmed || measurementCount === 0 || signing) return
    setSigning(true)
    const completedTimestamp = new Date().toISOString()
    setCompletedAt(completedTimestamp)
    const completedProtocol: Protocol = {
      ...protocol,
      status: 'completed',
      completedAt: completedTimestamp,
      lastEditedBy: engineer.id
    }
    const protocolsForDate = [
      ...data.protocols.filter(
        (p) => p.id !== protocol.id && p.date === protocol.date && p.status === 'completed' && p.measurements.length > 0
      ),
      completedProtocol
    ]
    completeProtocol(protocol.id)
    clearFormDraft(protocol.id)
    setExcelState('loading')
    setView('success')
    try {
      const { downloadDailyWorkbook } = await import('../lib/excel')
      await downloadDailyWorkbook(protocol.date, protocolsForDate, thresholds)
      setExcelState('done')
    } catch (error) {
      console.error(error)
      setExcelState('error')
    } finally {
      setSigning(false)
    }
  }

  const retryDailyExcel = async () => {
    if (excelState === 'loading') return
    setExcelState('loading')
    try {
      const { downloadDailyWorkbook } = await import('../lib/excel')
      const dayProtocols = data.protocols.filter(
        (p) => p.date === protocol.date && p.status === 'completed' && p.measurements.length > 0
      )
      await downloadDailyWorkbook(protocol.date, dayProtocols, thresholds)
      setExcelState('done')
    } catch (error) {
      console.error(error)
      setExcelState('error')
      toast('Не удалось сформировать Excel-файл', 'error')
    }
  }

  const downloadSummaryFromSuccess = async () => {
    if (summaryBusy) return
    setSummaryBusy(true)
    try {
      const { downloadSummaryWorkbook } = await import('../lib/excel')
      const completed = data.protocols.filter((p) => p.status === 'completed' && p.measurements.length > 0)
      await downloadSummaryWorkbook(completed, thresholds)
      toast('Общий отчёт с графиками сформирован', 'success')
    } catch (error) {
      console.error(error)
      toast('Не удалось сформировать общий отчёт', 'error')
    } finally {
      setSummaryBusy(false)
    }
  }

  const closeSuccessToDashboard = () => {
    onClose()
    setTab('dashboard')
  }

  const summary = useMemo(() => protocolSummary(protocol, thresholds), [protocol, thresholds])
  const currentStep = view === 'setup' ? 1 : view === 'review' ? 3 : 2
  const stepState = (step: 1 | 2 | 3): string =>
    cx('wizard-step', currentStep === step && 'active', currentStep > step && 'done')
  const progressWidth = view === 'setup' ? '0%' : view === 'review' || view === 'success' ? '100%' : '50%'

  const content = (
    <div className="wizard-overlay" role="dialog" aria-modal="true" aria-label={`Протокол испытаний №${protocol.number}`}>
      <header className="wizard-top">
        <div className="wizard-top-inner">
          <div className="wizard-top-left">
            <button type="button" className="icon-btn wizard-close" onClick={onClose} aria-label="Закрыть мастер замеров">
              <X size={21} />
            </button>
            <BrandMark size={36} />
            <div className="wizard-top-title">
              <b>Протокол №{protocol.number}</b>
              <span>{protocol.status === 'completed' ? 'Заполнен' : `В работе · ${formatDateNumeric(protocol.date)}`}</span>
            </div>
          </div>
          <div className="wizard-top-right">
            {protocol.status === 'active' && (
              <span className="autosave-label">
                <CheckCircle2 size={15} />
                Протокол в работе · данные видны всем инженерам
              </span>
            )}
            <button type="button" className="btn btn-ghost btn-sm wizard-close-text" onClick={onClose}>
              Свернуть
            </button>
          </div>
        </div>
      </header>

      {view !== 'success' && (
        <div className="wizard-progress-wrap">
          <div className="wizard-progress-inner">
            <div className="wizard-progress-line" aria-hidden="true">
              <span style={{ width: progressWidth }} />
            </div>
            <button type="button" className={stepState(1)} onClick={() => goToStep(1)}>
              <span className="wizard-step-dot">{currentStep > 1 ? <Check size={15} /> : '1'}</span>
              <span className="wizard-step-text">
                <b>Смена</b>
                <small>реквизиты</small>
              </span>
            </button>
            <button type="button" className={stepState(2)} onClick={() => goToStep(2)}>
              <span className="wizard-step-dot">{currentStep > 2 ? <Check size={15} /> : '2'}</span>
              <span className="wizard-step-text">
                <b>Замеры</b>
                <small>
                  {measurementCount} из {MAX_MEASUREMENTS}
                </small>
              </span>
            </button>
            <button type="button" className={stepState(3)} onClick={() => goToStep(3)}>
              <span className="wizard-step-dot">3</span>
              <span className="wizard-step-text">
                <b>Итог</b>
                <small>проверка и завершение</small>
              </span>
            </button>
          </div>
        </div>
      )}

      <div className="wizard-scroll" ref={scrollRef}>
        <div className={cx('wizard-container', view === 'success' && 'wizard-container-success')}>
          {view === 'setup' && (
            <SetupView
              protocol={protocol}
              onSave={handleSetupSave}
              onCancel={() => setView(setupReturnView)}
              cancelLabel={initialViewRef.current === 'setup' && initialDraftRef.current === null ? null : 'Отмена'}
              primaryLabel={measurementCount === 0 ? 'Сохранить и перейти к замеру 1' : 'Сохранить и продолжить'}
            />
          )}

          {view === 'measure' && (
            <MeasurementForm
              protocol={protocol}
              form={form}
              setForm={setForm}
              editingIndex={editingIndex}
              previous={
                editingIndex === null || editingIndex === 0
                  ? protocol.measurements[measurementCount - 1]
                  : protocol.measurements[editingIndex - 1]
              }
              isSaving={false}
              onCancel={editingIndex !== null ? cancelEditMeasurement : () => goToStep(1)}
              cancelLabel={editingIndex !== null ? 'Отмена' : 'К смене'}
              onSubmit={handleMeasurementSubmit}
            />
          )}

          {view === 'review' && (
            <div className="wizard-form review-view">
              <div className="wizard-heading">
                <span className="step-kicker">Шаг 3 из 3 · Проверка и завершение смены</span>
                <h2>Итог протокола №{protocol.number}</h2>
                <p>
                  Проверьте реквизиты смены, {measurementCount ? `${measurementCount} ${plural(measurementCount, 'замер', 'замера', 'замеров')} и журнал отказов` : 'добавьте первый замер'} перед завершением смены.
                </p>
              </div>

              <section className="review-section">
                <div className="review-section-head">
                  <h3>Идентификация смены</h3>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => goToStep(1)}>
                    <Pencil size={14} /> Изменить
                  </button>
                </div>
                <div className="review-id-grid">
                  <div>
                    <span>Протокол</span>
                    <b>№{protocol.number}</b>
                  </div>
                  <div>
                    <span>Дата</span>
                    <b>{formatDateLong(protocol.date)}</b>
                  </div>
                  <div>
                    <span>Инженер-испытатель</span>
                    <b>{engineerName(protocol.engineerId)}</b>
                  </div>
                  <div>
                    <span>Смеситель, зав. №</span>
                    <b>{protocol.mixerSerial}</b>
                  </div>
                  <div className="review-id-wide">
                    <span>Электродвигатель</span>
                    <b>
                      {protocol.motor.model} · {fmtCompact(protocol.motor.powerKw, 2)} кВт · Iн {fmtCompact(protocol.motor.ratedCurrentA, 2)} А · Iхх {fmtCompact(protocol.motor.idleCurrentA, 2)} А
                    </b>
                  </div>
                </div>
              </section>

              <section className="review-section">
                <div className="review-section-head">
                  <div>
                    <h3>
                      Замеры <span className="review-count">{measurementCount} / {MAX_MEASUREMENTS}</span>
                    </h3>
                    <p>Каждый замер можно отредактировать или удалить, пока протокол в работе. После завершения смены его могут просматривать все инженеры.</p>
                  </div>
                </div>

                {measurementCount === 0 ? (
                  <div className="review-empty">
                    <span className="review-empty-icon">
                      <Thermometer size={24} />
                    </span>
                    <div>
                      <b>В протоколе пока нет замеров</b>
                      <p>Добавьте первый замер, чтобы сформировать итог и завершить смену.</p>
                    </div>
                    <button type="button" className="btn btn-primary" onClick={startNewFromReview}>
                      <Plus size={17} /> Добавить замер
                    </button>
                  </div>
                ) : (
                  <div className="review-points">
                    {protocol.measurements.map((m, index) => {
                      const row = buildRow(protocol, m, index, thresholds)
                      const pressuresZero = row.pressures.every((p) => Math.abs(p) < 0.0001)
                      return (
                        <article className="review-point" key={m.id}>
                          <div className="review-point-head">
                            <span className="review-point-num">{String(index + 1).padStart(2, '0')}</span>
                            <div className="review-point-title">
                              <b>
                                {m.time} <span>·</span> {formatOperating(m.operatingHours, m.operatingMinutes)}
                              </b>
                              <span>
                                Ток {Math.abs(m.current.max - m.current.min) < 0.001 ? `${fmtCompact(m.current.min, 2)} А` : `${fmtCompact(m.current.min, 2)}–${fmtCompact(m.current.max, 2)} А`}
                                {' · '}
                                {fmt(row.peakLoadPct, 0)} % Iн
                              </span>
                            </div>
                            <StatusPill status={row.status} label={statusText(row.status)} soft />
                            <div className="review-point-actions">
                              <button
                                type="button"
                                className="icon-btn icon-btn-sm"
                                onClick={() => startEditMeasurement(index)}
                                aria-label={`Редактировать замер ${index + 1}`}
                                title="Редактировать замер"
                              >
                                <Pencil size={16} />
                              </button>
                              <button
                                type="button"
                                className="icon-btn icon-btn-sm icon-btn-danger"
                                onClick={() => setDeleteIndex(index)}
                                aria-label={`Удалить замер ${index + 1}`}
                                title="Удалить замер"
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          </div>
                          <div className="review-point-grid">
                            <div>
                              <span>Tокр.</span>
                              <b>{fmt(m.temperatures.ambient, 1)} °C</b>
                            </div>
                            <div>
                              <span>Tкорп.</span>
                              <b>{fmt(m.temperatures.gearboxHousing, 1)} °C</b>
                            </div>
                            <div>
                              <span>Tдв.</span>
                              <b className={cx(row.maxTemp.key === 'engine' && row.maxTemp.value >= thresholds.engineCrit && 'val-crit', row.maxTemp.key === 'engine' && row.maxTemp.value >= thresholds.engineWarn && row.maxTemp.value < thresholds.engineCrit && 'val-warn')}>
                                {fmt(m.temperatures.engine, 1)} °C
                              </b>
                            </div>
                            <div>
                              <span>Макс. подшипник</span>
                              <b>
                                {row.maxBearing.short} · {fmt(row.maxBearing.value, 1)} °C
                              </b>
                            </div>
                            <div>
                              <span>Макс. опора</span>
                              <b>
                                {row.maxSupport.short} · {fmt(row.maxSupport.value, 1)} °C
                              </b>
                            </div>
                            <div>
                              <span>Давление Роп</span>
                              <b>
                                {pressuresZero
                                  ? '0 / 0 / 0 / 0'
                                  : row.pressures.map((p) => fmtCompact(p, 2)).join(' / ')}
                              </b>
                            </div>
                          </div>
                          {m.note.trim() && (
                            <div className="review-point-note">
                              <Info size={14} />
                              <span>{m.note}</span>
                            </div>
                          )}
                        </article>
                      )
                    })}
                  </div>
                )}

                {measurementCount < MAX_MEASUREMENTS && (
                  <button type="button" className="btn btn-secondary btn-full review-add-btn" onClick={startNewFromReview}>
                    <Plus size={17} />
                    {measurementCount === 0 ? 'Добавить замер' : `Добавить замер №${measurementCount + 1}`}
                  </button>
                )}
              </section>

              <section className="review-section">
                <div className="review-section-head">
                  <div>
                    <h3>
                      Отказы, неисправности и замечания <span className="review-count">{protocol.failures.length}</span>
                    </h3>
                    <p>Необязательный раздел. Записи попадут в дневной Excel-протокол.</p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setFailureEditor({ editIndex: null })}
                  >
                    <Plus size={15} /> Добавить запись
                  </button>
                </div>

                {protocol.failures.length === 0 ? (
                  <div className="review-no-failures">
                    <CheckCircle2 size={18} />
                    <span>Отказы и замечания не зафиксированы. При необходимости добавьте запись — это необязательно.</span>
                  </div>
                ) : (
                  <div className="review-failures">
                    {protocol.failures.map((failure, index) => (
                      <article className="review-failure" key={failure.id}>
                        <span className="review-failure-time">{failure.time}</span>
                        <div className="review-failure-main">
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
                        <div className="review-point-actions">
                          <button
                            type="button"
                            className="icon-btn icon-btn-sm"
                            onClick={() => setFailureEditor({ editIndex: index })}
                            aria-label={`Редактировать запись об отказе ${index + 1}`}
                            title="Редактировать"
                          >
                            <Pencil size={16} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn icon-btn-sm icon-btn-danger"
                            onClick={() => {
                              deleteFailure(protocol.id, failure.id)
                              toast('Запись удалена из протокола', 'info')
                            }}
                            aria-label={`Удалить запись об отказе ${index + 1}`}
                            title="Удалить"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>

              <section className={cx('sign-card', measurementCount === 0 && 'sign-card-disabled')}>
                <div className="sign-card-head">
                  <span className="sign-icon">
                    <ShieldCheck size={22} />
                  </span>
                  <div>
                    <h3>Завершение смены</h3>
                    <p>
                      После завершения смены протокол получит статус «Заполнен», попадёт в архив и «Анализ замеров», а приложение автоматически сформирует Excel-файл за день.
                    </p>
                  </div>
                </div>
                <div className="sign-summary">
                  <span>
                    Замеров: <b>{measurementCount}</b>
                  </span>
                  <span>
                    Макс. температура: <b>{summary.maxTemp !== null ? `${fmt(summary.maxTemp, 1)} °C` : '—'}</b>
                  </span>
                  <span>
                    Отказов: <b>{protocol.failures.length}</b>
                  </span>
                </div>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(event) => setConfirmed(event.target.checked)}
                    disabled={measurementCount === 0}
                  />
                  <span className="checkbox-box" aria-hidden="true">
                    <Check size={14} />
                  </span>
                  <span>
                    Подтверждаю, что смена завершена, а данные протокола внесены корректно. Завершает смену инженер{' '}
                    <b>{engineer.name}</b>.
                  </span>
                </label>
                <button
                  type="button"
                  className="btn btn-primary btn-lg btn-full"
                  disabled={!confirmed || measurementCount === 0 || signing}
                  onClick={handleComplete}
                >
                  {signing ? <Spinner size={18} light /> : <ShieldCheck size={18} />}
                  {signing ? 'Завершаем смену и формируем Excel…' : 'Завершить смену и скачать Excel'}
                </button>
                <p className="sign-hint">
                  <LockKeyhole size={14} />
                  В протоколе фиксируются имя инженера и время завершения смены. Пока протокол в работе, его могут заполнять другие инженеры.
                </p>
              </section>
            </div>
          )}

          {view === 'success' && (
            <div className="success-view">
              <div className="success-badge">
                <Check size={34} strokeWidth={2.6} />
              </div>
              <span className="step-kicker">Протокол заполнен</span>
              <h2>Смена завершена</h2>
              <p className="success-lead">
                Протокол №{protocol.number} от {formatDateLong(protocol.date)} завершён инженером {engineer.name}. Статус: «Заполнен». Данные доступны всем инженерам в архиве и анализе замеров.
              </p>

              <div className="success-stats">
                <div>
                  <span>Замеров</span>
                  <b>{measurementCount}</b>
                </div>
                <div>
                  <span>Макс. температура</span>
                  <b>{summary.maxTemp !== null ? `${fmt(summary.maxTemp, 1)} °C` : '—'}</b>
                </div>
                <div>
                  <span>Отказов и замечаний</span>
                  <b>{protocol.failures.length}</b>
                </div>
                <div>
                  <span>Время завершения</span>
                  <b>{formatIsoDateTime(completedAt ?? protocol.completedAt)}</b>
                </div>
              </div>

              <div className={cx('excel-status-card', `excel-${excelState}`)}>
                <span className="excel-status-icon">
                  {excelState === 'loading' && <Spinner size={20} />}
                  {excelState === 'done' && <FileSpreadsheet size={24} />}
                  {excelState === 'error' && <TriangleAlert size={24} />}
                  {excelState === 'idle' && <FileSpreadsheet size={24} />}
                </span>
                <div>
                  <b>
                    {excelState === 'loading' && 'Формируем Excel-протокол за день…'}
                    {excelState === 'done' && 'Excel-протокол за день сформирован'}
                    {excelState === 'error' && 'Не удалось автоматически сформировать Excel'}
                    {excelState === 'idle' && 'Excel-протокол за день'}
                  </b>
                  <p>
                    {excelState === 'error'
                      ? 'Файл не был скачан. Нажмите кнопку ниже, чтобы сформировать его повторно.'
                      : `Файл «Протокол_испытаний_${formatDateNumeric(protocol.date)}.xlsx» сохранён в загрузки устройства.`}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={retryDailyExcel}
                  disabled={excelState === 'loading'}
                >
                  <Download size={15} />
                  {excelState === 'error' ? 'Сформировать' : 'Скачать ещё раз'}
                </button>
              </div>

              <div className="success-actions">
                <button type="button" className="btn btn-orange btn-lg" onClick={downloadSummaryFromSuccess} disabled={summaryBusy}>
                  {summaryBusy ? <Spinner size={18} light /> : <FileSpreadsheet size={18} />}
                  {summaryBusy ? 'Формируем отчёт…' : 'Скачать общий отчёт с графиками'}
                </button>
                <button type="button" className="btn btn-primary btn-lg" onClick={closeSuccessToDashboard}>
                  Перейти к обзору
                  <ArrowRight size={18} />
                </button>
              </div>
              <p className="success-hint">
                Общий отчёт содержит все дни, четыре диаграммы, таблицы замеров и выводы. Повторно скачать его можно во
                вкладке «Протоколы».
              </p>
            </div>
          )}
        </div>
      </div>

      {view !== 'success' && (
        <div className="wizard-mobile-foot" aria-hidden="true">
          <span>
            {view === 'setup' ? 'Шаг 1 · Смена' : view === 'review' ? 'Шаг 3 · Итог' : `Замер ${nextNumber} из ${MAX_MEASUREMENTS}`}
          </span>
          <div className="wizard-mobile-dots">
            {Array.from({ length: MAX_MEASUREMENTS }).map((_, index) => (
              <i key={index} className={cx(index < measurementCount && 'done', view === 'measure' && editingIndex === null && index === measurementCount && 'current')} />
            ))}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={deleteIndex !== null}
        title="Удалить замер?"
        message={
          <>
            Замер <b>№{(deleteIndex ?? 0) + 1}</b> будет удалён из протокола. Нумерация оставшихся замеров сохранится по порядку.
          </>
        }
        confirmLabel="Удалить замер"
        tone="danger"
        onCancel={() => setDeleteIndex(null)}
        onConfirm={() => {
          if (deleteIndex !== null) {
            deleteMeasurement(protocol.id, deleteIndex)
            toast(`Замер №${deleteIndex + 1} удалён`, 'info')
          }
          setDeleteIndex(null)
        }}
      />

      {failureEditor && (
        <FailureEditor
          initial={failureEditor.editIndex !== null ? protocol.failures[failureEditor.editIndex] ?? null : null}
          defaultTime={nowTime()}
          onClose={() => setFailureEditor(null)}
          onSave={handleFailureSave}
        />
      )}
    </div>
  )

  return createPortal(content, document.body)
}
