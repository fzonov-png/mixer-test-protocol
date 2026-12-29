import { createContext, useContext } from 'react'
import type { AppData, Engineer, EngineerId, Failure, Measurement, Protocol, TabId, Thresholds } from './types'

export type ToastTone = 'success' | 'error' | 'info'

export interface AppContextValue {
  data: AppData
  engineer: Engineer
  tab: TabId
  setTab: (tab: TabId) => void
  toast: (text: string, tone?: ToastTone) => void
  openProfile: () => void
  startOrResumeActive: () => string
  openWizard: (protocolId: string) => void
  updateProtocol: (id: string, updater: (protocol: Protocol) => Protocol) => void
  saveMeasurement: (protocolId: string, measurement: Measurement, editIndex: number | null) => void
  deleteMeasurement: (protocolId: string, index: number) => void
  saveFailure: (protocolId: string, failure: Failure, editIndex: number | null) => void
  deleteFailure: (protocolId: string, failureId: string) => void
  completeProtocol: (protocolId: string) => void
  deleteProtocol: (protocolId: string) => void
  updateThresholds: (thresholds: Thresholds) => void
  replaceData: (data: AppData) => void
  resetToSeed: () => void
  openProtocolDetail: (protocolId: string) => void
  switchEngineer: (id: EngineerId) => void
  requestSignOut: () => void
  signOut: () => void
}

export const AppContext = createContext<AppContextValue | null>(null)

export function useApp(): AppContextValue {
  const value = useContext(AppContext)
  if (!value) throw new Error('AppContext is not available')
  return value
}
