import React, { useEffect, useState } from 'react'
import {
  ChevronDown,
  FileCode2,
  FolderOpen,
  Layers,
  LogOut,
  Redo2,
  Save,
  Sparkles,
  Stamp,
  Undo2,
} from 'lucide-react'
import { useLocale, useT } from '../i18n/useT'
import { getViewModes } from '../modes/viewModes'
import { useEditorStore } from '../store/useEditorStore'
import type { SaveModalTab } from '../types/masterplan'
import { NeoButton } from './ui/NeoPrimitives'

interface TopBarProps {
  onSave: () => Promise<void>
  onExportAi: () => Promise<void>
  onOpenFolder: () => void
  onOpenSaveModal: (tab?: SaveModalTab) => void
  onRequestCloseProject: () => void
  autosaveMinutes: number
  busy: boolean
}

export const TopBar: React.FC<TopBarProps> = ({
  onSave,
  onExportAi,
  onOpenFolder,
  onOpenSaveModal,
  onRequestCloseProject,
  autosaveMinutes,
  busy,
}) => {
  const projectIndex = useEditorStore((s) => s.projectIndex)
  const dirtyModules = useEditorStore((s) => s.dirtyModules)
  const viewMode = useEditorStore((s) => s.viewMode)
  const setViewMode = useEditorStore((s) => s.setViewMode)
  const layersWindowOpen = useEditorStore((s) => s.layersWindowOpen)
  const toggleLayersWindow = useEditorStore((s) => s.toggleLayersWindow)
  const stampsWindowOpen = useEditorStore((s) => s.stampsWindowOpen)
  const toggleStampsWindow = useEditorStore((s) => s.toggleStampsWindow)
  const setCadImportModalOpen = useEditorStore((s) => s.setCadImportModalOpen)
  const undo = useEditorStore((s) => s.undo)
  const redo = useEditorStore((s) => s.redo)
  const locale = useLocale()
  const t = useT()

  const [historyCounts, setHistoryCounts] = useState({ past: 0, future: 0 })

  useEffect(() => {
    const sync = () => {
      const t = useEditorStore.temporal.getState()
      setHistoryCounts({ past: t.pastStates.length, future: t.futureStates.length })
    }
    sync()
    const unsub = useEditorStore.temporal.subscribe(sync)
    return unsub
  }, [])

  const viewModes = getViewModes(locale)
  const mainMode = viewModes.find((m) => m.id === 'atmosferico')!
  const spatialModes = viewModes.filter((m) =>
    ['zonificacion', 'alturas', 'movilidad'].includes(m.id),
  )
  const narrativeModes = viewModes.filter((m) =>
    ['tension', 'narrativo', 'activos'].includes(m.id),
  )

  return (
    <header
      className="h-13 shrink-0 border-b border-[#2A3242] px-3 flex items-center justify-between gap-2 shadow-[0_6px_20px_rgba(0,0,0,0.45)] z-20"
      style={{
        background: 'linear-gradient(180deg, #191E28 0%, #11151C 100%)',
      }}
    >
      {/* Bloque Izquierdo: Proyecto + Historial + Guardar */}
      <div className="flex items-center gap-1.5 min-w-0">
        <span className="bg-gradient-to-b from-[#F0BA52] to-[#C88B22] text-[#0B0D11] font-extrabold px-2 py-1 text-[10px] tracking-[0.14em] uppercase shrink-0 border border-[#F5CA72]/60">
          CITYCAD
        </span>
        <span className="font-semibold text-xs text-[#EDF0F5] truncate max-w-[130px] hidden sm:inline">
          {projectIndex?.nombre || t('Proyecto', 'Project')}
        </span>
        <span
          title={
            dirtyModules.length > 0
              ? t(
                  `${dirtyModules.length} módulos con cambios sin guardar`,
                  `${dirtyModules.length} modules with unsaved changes`,
                )
              : t('Todo sincronizado en disco', 'All synced to disk')
          }
          className={`px-1.5 py-0.5 text-[10px] font-mono-tech border shrink-0 ${
            dirtyModules.length > 0
              ? 'bg-[#3D1520] border-[#F43F5E]/60 text-[#FDA4AF]'
              : 'bg-[#0F261F] border-[#34D399]/40 text-[#34D399]'
          }`}
        >
          {dirtyModules.length > 0 ? `${dirtyModules.length}*` : 'OK'}
        </span>

        <div className="h-5 w-px bg-[#2A3242] mx-0.5" />

        <NeoButton
          size="sm"
          variant="secondary"
          disabled={historyCounts.past === 0}
          title={t(`Deshacer (Ctrl+Z) · ${historyCounts.past} pasos`, `Undo (Ctrl+Z) · ${historyCounts.past} steps`)}
          onClick={undo}
        >
          <Undo2 className="w-3.5 h-3.5" />
        </NeoButton>
        <NeoButton
          size="sm"
          variant="secondary"
          disabled={historyCounts.future === 0}
          title={t(`Rehacer (Ctrl+Y) · ${historyCounts.future} pasos`, `Redo (Ctrl+Y) · ${historyCounts.future} steps`)}
          onClick={redo}
        >
          <Redo2 className="w-3.5 h-3.5" />
        </NeoButton>
        <NeoButton
          size="sm"
          variant={dirtyModules.length > 0 ? 'mint' : 'secondary'}
          disabled={busy || dirtyModules.length === 0}
          title={t('Guardar cambios incrementales (Ctrl+S)', 'Save incremental changes (Ctrl+S)')}
          onClick={onSave}
        >
          <Save className="w-3.5 h-3.5" />
          <span className="hidden md:inline">{t('Guardar', 'Save')}</span>
        </NeoButton>
        <button
          onClick={() => onOpenSaveModal('save')}
          title={
            autosaveMinutes > 0
              ? t(
                  `Opciones de guardado, Versiones A/B y Formatos (Auto-guardado: ${autosaveMinutes}m)`,
                  `Save options, A/B Versions & Formats (Autosave: ${autosaveMinutes}m)`,
                )
              : t(
                  'Opciones de guardado, Versiones A/B y Exportar formatos (Ctrl+Shift+S)',
                  'Save options, A/B Versions & Export formats (Ctrl+Shift+S)',
                )
          }
          className="relative px-1.5 py-1.5 bg-[#161B24] hover:bg-[#1F2736] border border-[#2A3242] text-[#94A0B8] hover:text-white cursor-pointer"
        >
          <ChevronDown className="w-3.5 h-3.5" />
          {autosaveMinutes > 0 && (
            <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#34D399] border border-[#0B0D11]" />
          )}
        </button>
      </div>

      {/* Bloque Centro: Vistas agrupadas intuitivamente */}
      <div className="flex items-center gap-1.5 overflow-x-auto py-1">
        <NeoButton
          size="sm"
          variant="ghost"
          active={viewMode === mainMode.id}
          title={mainMode.hint}
          onClick={() => setViewMode(mainMode.id)}
          className="border-[#E5A93C]/40"
        >
          {mainMode.label}
        </NeoButton>

        <div className="flex items-center bg-[#0D1016] border border-[#232B3A] p-0.5 gap-0.5">
          {spatialModes.map((m) => (
            <button
              key={m.id}
              title={m.hint}
              onClick={() => setViewMode(m.id)}
              className={`px-2 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                viewMode === m.id
                  ? 'bg-[#261E11] text-[#F0BA52] border border-[#E5A93C]/70'
                  : 'text-[#94A0B8] hover:text-[#EDF0F5] border border-transparent'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex items-center bg-[#0D1016] border border-[#232B3A] p-0.5 gap-0.5">
          {narrativeModes.map((m) => (
            <button
              key={m.id}
              title={m.hint}
              onClick={() => setViewMode(m.id)}
              className={`px-2 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                viewMode === m.id
                  ? 'bg-[#102230] text-[#38BDF8] border border-[#38BDF8]/70'
                  : 'text-[#94A0B8] hover:text-[#EDF0F5] border border-transparent'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Bloque Derecho: Sellos + DXF + Capas + Exportar IA + Carpeta + Salir */}
      <div className="flex items-center gap-1.5 shrink-0">
        <NeoButton
          size="sm"
          variant="secondary"
          active={stampsWindowOpen}
          title={t('Abrir/cerrar Catálogo de Sellos a escala real (K)', 'Toggle 1:1 Stamp Catalog (K)')}
          onClick={toggleStampsWindow}
        >
          <Stamp className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">{t('Sellos', 'Stamps')}</span>
          <span className="text-[10px] font-mono-tech opacity-60 hidden lg:inline">K</span>
        </NeoButton>

        <NeoButton
          size="sm"
          variant="secondary"
          title={t('Auditar e importar archivo CAD (.DXF)', 'Audit and import CAD file (.DXF)')}
          onClick={() => setCadImportModalOpen(true)}
        >
          <FileCode2 className="w-3.5 h-3.5 text-[#38BDF8]" />
          <span className="hidden xl:inline">DXF</span>
        </NeoButton>

        <NeoButton
          size="sm"
          variant="secondary"
          active={layersWindowOpen}
          title={t('Abrir/cerrar ventana de Capas, Árbol y Ambientación (L)', 'Toggle Layers, Tree & Atmosphere (L)')}
          onClick={() => toggleLayersWindow()}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>{t('Capas', 'Layers')}</span>
          <span className="text-[10px] font-mono-tech opacity-60 hidden lg:inline">L</span>
        </NeoButton>

        <NeoButton
          size="sm"
          variant="primary"
          disabled={busy}
          title={t('Sincroniza index.json y genera exports/mapa_actual.png', 'Sync index.json and generate exports/mapa_actual.png')}
          onClick={onExportAi}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">{t('Exportar IA', 'Export AI')}</span>
        </NeoButton>

        <NeoButton
          size="sm"
          variant="ghost"
          title={t('Abrir carpeta del proyecto en el Explorador', 'Open project folder in Explorer')}
          onClick={onOpenFolder}
        >
          <FolderOpen className="w-3.5 h-3.5" />
        </NeoButton>

        <NeoButton
          size="sm"
          variant="ghost"
          title={t('Cerrar proyecto y volver a inicio', 'Close project and return home')}
          onClick={onRequestCloseProject}
        >
          <LogOut className="w-3.5 h-3.5" />
        </NeoButton>
      </div>
    </header>
  )
}
