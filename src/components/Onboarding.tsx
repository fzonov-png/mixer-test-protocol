import type { CSSProperties } from 'react'
import { ArrowRight, BarChart3, Check, FileSpreadsheet, LockKeyhole, ShieldCheck } from 'lucide-react'
import { ENGINEERS } from '../data/constants'
import { plural } from '../lib/format'
import type { EngineerId, Protocol } from '../types'
import type { ActiveSessionLock } from '../lib/storage'
import { BrandMark } from './ui'

function MixerBlueprint() {
  const paddlesTop = [95, 135, 175, 215, 255, 295, 335, 375, 415, 455]
  const paddlesBottom = [105, 145, 185, 225, 265, 305, 345, 385, 425, 465]
  return (
    <svg className="blueprint-svg" viewBox="0 0 720 390" fill="none" aria-hidden="true">
      {/* outer trough */}
      <rect x="38" y="150" width="498" height="136" rx="44" stroke="rgba(255,255,255,0.55)" strokeWidth="2.5" />
      <path d="M38 218h498" stroke="rgba(255,255,255,0.13)" strokeWidth="1.5" strokeDasharray="5 7" />
      <path d="M60 172h454" stroke="rgba(255,255,255,0.16)" strokeWidth="1.5" />

      {/* shafts */}
      <path d="M68 195h486" stroke="#DDEBE5" strokeWidth="3" strokeLinecap="round" />
      <path d="M68 241h486" stroke="#DDEBE5" strokeWidth="3" strokeLinecap="round" />

      {/* paddles top */}
      {paddlesTop.map((x, i) => (
        <g key={`t-${x}`}>
          <path d={`M${x} 181v28`} stroke={i === 3 || i === 7 ? '#FF8A57' : 'rgba(221,235,229,0.82)'} strokeWidth="4" strokeLinecap="round" />
          <circle cx={x} cy="195" r="3.2" fill="#123D33" stroke="#DDEBE5" strokeWidth="1.8" />
        </g>
      ))}
      {/* paddles bottom */}
      {paddlesBottom.map((x, i) => (
        <g key={`b-${x}`}>
          <path d={`M${x} 227v28`} stroke={i === 2 || i === 6 ? '#FF8A57' : 'rgba(221,235,229,0.82)'} strokeWidth="4" strokeLinecap="round" />
          <circle cx={x} cy="241" r="3.2" fill="#123D33" stroke="#DDEBE5" strokeWidth="1.8" />
        </g>
      ))}

      {/* bearing blocks */}
      {[68, 508].map((x) => (
        <g key={x}>
          <rect x={x - 11} y="180" width="22" height="76" rx="6" fill="#123D33" stroke="rgba(255,255,255,0.55)" strokeWidth="2" />
          <path d={`M${x - 5} 188v60M${x + 5} 188v60`} stroke="rgba(255,255,255,0.32)" strokeWidth="1.5" />
        </g>
      ))}

      {/* gearbox + motor */}
      <rect x="536" y="173" width="60" height="90" rx="14" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.55)" strokeWidth="2.5" />
      <circle cx="566" cy="206" r="14" stroke="#FF8A57" strokeWidth="2.5" />
      <circle cx="566" cy="206" r="4" fill="#FF8A57" />
      <circle cx="566" cy="236" r="9" stroke="rgba(255,255,255,0.55)" strokeWidth="2" />
      <path d="M596 218h24" stroke="#DDEBE5" strokeWidth="3" />
      <rect x="620" y="184" width="76" height="68" rx="18" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.62)" strokeWidth="2.5" />
      <path d="M640 202h36M640 212h36M640 222h24" stroke="rgba(255,255,255,0.45)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="684" cy="203" r="3" fill="#FF8A57" />
      <text x="658" y="272" textAnchor="middle" fill="rgba(255,255,255,0.7)" fontSize="10" fontFamily="IBM Plex Mono, monospace" letterSpacing="0.8">
        22 кВт
      </text>
      <text x="566" y="281" textAnchor="middle" fill="rgba(255,255,255,0.55)" fontSize="9.5" fontFamily="IBM Plex Mono, monospace" letterSpacing="0.6">
        РЕДУКТОР
      </text>

      {/* callout labels */}
      <g fontFamily="IBM Plex Mono, monospace" fontSize="10" fill="rgba(255,255,255,0.65)" letterSpacing="0.8">
        <path d="M95 168V96h44" stroke="rgba(255,255,255,0.25)" strokeDasharray="3 4" />
        <circle cx="95" cy="168" r="3" fill="#FF8A57" />
        <text x="147" y="99.5">T1–T5 · ПОДШИПНИКИ</text>

        <path d="M455 256v68h42" stroke="rgba(255,255,255,0.25)" strokeDasharray="3 4" />
        <circle cx="455" cy="256" r="3" fill="#FF8A57" />
        <text x="505" y="327.5">Tоп.1–4 · ОПОРЫ ВАЛА</text>

        <path d="M68 140V74H30" stroke="rgba(255,255,255,0.25)" strokeDasharray="3 4" />
        <circle cx="68" cy="140" r="3" fill="#FF8A57" />
        <text x="30" y="64">Tокр.</text>
      </g>

      {/* load label */}
      <g>
        <path d="M150 314h270" stroke="rgba(255,255,255,0.35)" strokeWidth="1.5" />
        <path d="M150 307v14M420 307v14" stroke="rgba(255,255,255,0.35)" strokeWidth="1.5" />
        <rect x="235" y="301" width="100" height="26" rx="13" fill="#0C2A23" stroke="rgba(255,255,255,0.18)" />
        <text x="285" y="318" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="700" fontFamily="Manrope, sans-serif">
          1100 л
        </text>
      </g>

      {/* motion arcs */}
      <path d="M108 114c-6-13 6-24 18-18" stroke="rgba(255,138,87,0.65)" strokeWidth="2" strokeLinecap="round" />
      <path d="M126 114c-6-13 6-24 18-18" stroke="rgba(255,138,87,0.3)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

export function Onboarding({
  protocols,
  onSelect,
  lockHolder
}: {
  protocols: Protocol[]
  onSelect: (id: EngineerId) => void
  lockHolder?: ActiveSessionLock | null
}) {
  const signed = protocols.filter((p) => p.status === 'completed')
  const measurements = signed.reduce((sum, p) => sum + p.measurements.length, 0)

  return (
    <div className="onboarding">
      <section className="onboarding-hero">
        <div className="hero-grid" aria-hidden="true" />
        <div className="hero-top">
          <div className="hero-brand">
            <BrandMark size={42} />
            <div>
              <div className="hero-brand-name">СМЕСИТЕЛЬ · 1100 Л</div>
              <div className="hero-brand-sub">электронный протокол испытаний</div>
            </div>
          </div>
          <div className="hero-status">
            <span className="live-dot" />
            Рабочий контур
          </div>
        </div>

        <div className="hero-copy">
          <div className="hero-eyebrow">Двухвальный смеситель · редуктор · смазка</div>
          <h1>
            Испытания{' '}
            <br />
            <em>смесителя</em> —{' '}
            <br />
            шаг за шагом.
          </h1>
          <p className="hero-lead">
            Фиксируйте температуры, ток и давление по ходу смены. Приложение соберёт дневной протокол, общий отчёт
            с графиками и анализ всех замеров.
          </p>
          <div className="hero-features">
            <span>
              <Check size={14} strokeWidth={2.6} /> Пошаговый ввод
            </span>
            <span>
              <FileSpreadsheet size={14} /> Excel и графики
            </span>
            <span>
              <BarChart3 size={14} /> Анализ отклонений
            </span>
          </div>
        </div>

        <div className="hero-blueprint">
          <div className="blueprint-caption">
            <span>Схема контроля</span>
            <span>16 датчиков · 1 линия тока</span>
          </div>
          <MixerBlueprint />
        </div>

        <div className="hero-footer">
          <div className="hero-archive">
            <span className="hero-archive-num">{signed.length}</span>
            <span>
              {plural(signed.length, 'протокол', 'протокола', 'протоколов')} в архиве
              <br />
              {measurements} {plural(measurements, 'замер', 'замера', 'замеров')} наблюдений
            </span>
          </div>
          <div className="hero-secure">
            <ShieldCheck size={16} />
            Локальное хранение
          </div>
        </div>
      </section>

      <section className="onboarding-panel">
        <div className="onboarding-panel-inner">
          <div className="panel-eyebrow">
            <span>01</span> Вход в смену
          </div>
          <h2>Выберите инженера-испытателя</h2>
          <p className="panel-lead">
            Укажите свою фамилию. Протокол открыт один на смену: номер не меняется, а данные видны всем инженерам.
          </p>
          {lockHolder && (
            <div className="panel-note" style={{ marginBottom: 16, background: 'rgba(232,93,42,0.08)', borderColor: 'rgba(232,93,42,0.28)' }}>
              <LockKeyhole size={15} />
              <span>
                Сейчас приложение занято: <b>{lockHolder.engineerName}</b> уже работает с протоколом. Одновременно заполнять может только один инженер. Дождитесь, пока он выйдет, или попробуйте позже.
              </span>
            </div>
          )}

          <div className="engineer-list" role="list">
            {ENGINEERS.map((engineer, index) => (
              <button
                key={engineer.id}
                type="button"
                className="engineer-card"
                role="listitem"
                style={
                  {
                    '--eng-accent': engineer.accent,
                    '--eng-soft': engineer.soft
                  } as CSSProperties
                }
                onClick={() => onSelect(engineer.id)}
                disabled={Boolean(lockHolder && lockHolder.engineerId !== engineer.id)}
              >
                <span className="engineer-index">{String(index + 1).padStart(2, '0')}</span>
                <span className="engineer-avatar">{engineer.initials}</span>
                <span className="engineer-info">
                  <span className="engineer-name">{engineer.name}</span>
                  <span className="engineer-role">Инженер-испытатель</span>
                </span>
                <span className="engineer-arrow" aria-hidden="true">
                  <ArrowRight size={18} />
                </span>
              </button>
            ))}
          </div>

          <div className="panel-note">
            <LockKeyhole size={15} />
            <span>Данные сохраняются на этом устройстве. Протокол в статусе «В работе» можно продолжать в течение дня.</span>
          </div>
        </div>
      </section>
    </div>
  )
}
