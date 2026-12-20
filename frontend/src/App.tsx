import { useCallback, useEffect, useRef, useState } from 'react'
import { desktopApi } from './api/bridge'
import {
  MasterplanCanvas,
  type MasterplanCanvasHandle,
} from './canvas/MasterplanCanvas'
import { CadImportModal } from './components/CadImportModal'
import { CommandBar } from './components/CommandBar'
import { ContextMenu } from './components/ContextMenu'
import { InspectorPanel } from './components/InspectorPanel'
import { LayersWindow } from './components/LayersWindow'
import { LeftSidebar } from './components/LeftSidebar'
import { OsnapSettingsModal } from './components/OsnapSettingsModal'
import { QuickCommandModal } from './components/QuickCommandModal'
import { SaveExportModal } from './components/SaveExportModal'
import { StampsWindow } from './components/StampsWindow'
import { StatusBar } from './components/StatusBar'
import { TopBar } from './components/TopBar'
import { WelcomeScreen } from './components/WelcomeScreen'
import { WindowTitleBar } from './components/WindowTitleBar'
import { useT } from './i18n/useT'
import { useEditorStore } from './store/useEditorStore'
import type { AppInfo } from './types/masterplan'

export function App() {
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const [contextMenuPos, setContextMenuPos] = useState<{ x: number; y: number } | null>(null)
  const [closePromptMode, setClosePromptMode] = useState<null | 'app' | 'project'>(null)
  const [autosaveMinutes, setAutosaveMinutes] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem('citycad_autosave_min') || '0')
      return [0, 2, 5, 10].includes(saved) ? saved : 0
    } catch {
      return 0
    }
  })
  const canvasRef = useRef<MasterplanCanvasHandle | null>(null)

  const handleChangeAutosaveMinutes = useCallback((mins: number) => {
    setAutosaveMinutes(mins)
    try {
      window.localStorage.setItem('citycad_autosave_min', String(mins))
    } catch {
      // ignorar si localStorage no está disponible
    }
  }, [])

  const projectPath = useEditorStore((s) => s.projectPath)
  const projectIndex = useEditorStore((s) => s.projectIndex)
  const dirtyModules = useEditorStore((s) => s.dirtyModules)
  const toastMessage = useEditorStore((s) => s.toastMessage)
  const buildDirtyPayload = useEditorStore((s) => s.buildDirtyPayload)
  const markSaved = useEditorStore((s) => s.markSaved)
  const showToast = useEditorStore((s) => s.showToast)
  const setActiveTool = useEditorStore((s) => s.setActiveTool)
  const deleteSelected = useEditorStore((s) => s.deleteSelected)
  const duplicateSelected = useEditorStore((s) => s.duplicateSelected)
  const toggleOrtho = useEditorStore((s) => s.toggleOrtho)
  const toggleLayersWindow = useEditorStore((s) => s.toggleLayersWindow)
  const toggleStampsWindow = useEditorStore((s) => s.toggleStampsWindow)
  const toggleLayerVisibility = useEditorStore((s) => s.toggleLayerVisibility)
  const toggleXrayMode = useEditorStore((s) => s.toggleXrayMode)
  const setSaveModalTab = useEditorStore((s) => s.setSaveModalTab)
  const closeProject = useEditorStore((s) => s.closeProject)
  const requestFitAll = useEditorStore((s) => s.requestFitAll)
  const undo = useEditorStore((s) => s.undo)
  const redo = useEditorStore((s) => s.redo)
  const t = useT()

  const refreshAppInfo = useCallback(async () => {
    try {
      const info = await desktopApi.getAppInfo()
      setAppInfo(info)
    } catch (e) {
      showToast((e as Error).message, 'err')
    }
  }, [showToast])

  useEffect(() => {
    refreshAppInfo()
  }, [refreshAppInfo])

  useEffect(() => {
    if (!toastMessage) return
    const timer = window.setTimeout(() => {
      useEditorStore.setState({ toastMessage: null })
    }, 4200)
    return () => window.clearTimeout(timer)
  }, [toastMessage])

  const handleSave = useCallback(async () => {
    if (!projectPath || dirtyModules.length === 0) return
    setBusy(true)
    try {
      const payload = buildDirtyPayload()
      const res = await desktopApi.saveChanges(projectPath, payload)
      markSaved(res.index, res.timestamp)
      showToast(`Guardado incremental (${res.saved_files.length} archivos)`, 'ok')
    } catch (e) {
      showToast((e as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }, [buildDirtyPayload, dirtyModules.length, markSaved, projectPath, showToast])

  const handleExportAi = useCallback(async () => {
    if (!projectPath || !canvasRef.current) return
    setBusy(true)
    try {
      const pngBase64 = await canvasRef.current.exportAiPng()
      const payload = dirtyModules.length > 0 ? buildDirtyPayload() : null
      const res = await desktopApi.exportAiPackage(projectPath, pngBase64, payload)
      markSaved(res.index, res.timestamp)
      showToast(
        `Exportado para IA: mapa_actual.png + index.json (${res.index_size_bytes} B)`,
        'ok',
      )
    } catch (e) {
      showToast((e as Error).message, 'err')
    } finally {
      setBusy(false)
    }
  }, [buildDirtyPayload, dirtyModules.length, markSaved, projectPath, showToast])

  // Auto-guardado incremental periódico opcional
  useEffect(() => {
    if (!projectPath || autosaveMinutes <= 0) return
    const timer = window.setInterval(() => {
      const st = useEditorStore.getState()
      if (st.projectPath && st.dirtyModules.length > 0 && !busy) {
        handleSave()
      }
    }, autosaveMinutes * 60 * 1000)
    return () => window.clearInterval(timer)
  }, [autosaveMinutes, busy, handleSave, projectPath])

  // Guardia de cierre con cambios sin guardar (pywebview nativo + respaldo beforeunload)
  useEffect(() => {
    const hasUnsaved = Boolean(projectPath) && dirtyModules.length > 0
    desktopApi.setUnsavedState(hasUnsaved).catch(() => {
      // ignorar si aún no está listo el puente
    })
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!hasUnsaved) return
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirtyModules.length, projectPath])

  useEffect(() => {
    const onRequestClose = () => {
      const st = useEditorStore.getState()
      if (st.projectPath && st.dirtyModules.length > 0) {
        setClosePromptMode('app')
      } else {
        desktopApi.confirmCloseApp().catch(() => {})
      }
    }
    window.addEventListener('citycad:request-close', onRequestClose)
    return () => window.removeEventListener('citycad:request-close', onRequestClose)
  }, [])

  // Atajos globales de teclado
  useEffect(() => {
    if (!projectPath) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      const tag = (e.target as HTMLElement | null)?.tagName
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'

      if (e.ctrlKey && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (e.shiftKey) setSaveModalTab('save')
        else handleSave()
        return
      }

      if (useEditorStore.getState().quickCmdOpen) {
        return
      }

      if (e.key === 'F3') {
        e.preventDefault()
        const curr = useEditorStore.getState().snapEnabled
        useEditorStore.getState().setSnapEnabled(!curr)
        return
      }

      if (e.key === 'F8') {
        e.preventDefault()
        toggleOrtho()
        return
      }

      if (e.key === 'F11') {
        e.preventDefault()
        useEditorStore.getState().toggleSnapTracking()
        return
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'x') {
        e.preventDefault()
        toggleXrayMode()
        return
      }

      if (isTyping) return

      if ((e.ctrlKey && e.key.toLowerCase() === 'k') || e.key === '/') {
        e.preventDefault()
        useEditorStore.getState().openQuickCmd('')
        return
      }

      if (e.ctrlKey && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
        return
      }

      if (e.ctrlKey && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        redo()
        return
      }

      if (e.ctrlKey && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        duplicateSelected()
        return
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        deleteSelected()
        return
      }

      const stNow = useEditorStore.getState()
      const hasSelection =
        stNow.selected !== null || stNow.selectedBuildings.length > 0

      // Estilo AutoCAD: con algo seleccionado en modo selección, teclear cualquier letra o Enter abre la caja flotante de comandos
      if (
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey &&
        stNow.activeTool === 'select' &&
        hasSelection
      ) {
        if (e.key === 'Enter') {
          e.preventDefault()
          stNow.openQuickCmd('')
          return
        }
        if (/^[a-zA-Z]$/.test(e.key)) {
          e.preventDefault()
          stNow.openQuickCmd(e.key)
          return
        }
      }

      const key = e.key.toLowerCase()
      if (key === 'v') setActiveTool('select')
      else if (key === 'h') setActiveTool('pan')
      else if (key === 'd') setActiveTool('district')
      else if (key === 'b') setActiveTool('building')
      else if (key === 'r') setActiveTool('road')
      else if (key === 'g') setActiveTool('landscape')
      else if (key === 'p') setActiveTool('poi')
      else if (key === 'm') setActiveTool('ruler')
      else if (key === 'l') toggleLayersWindow()
      else if (key === 'k') toggleStampsWindow()
      else if (key === 't') toggleLayerVisibility('labels')
      else if (key === 'x') toggleXrayMode()
      else if (key === 'f') requestFitAll()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    deleteSelected,
    duplicateSelected,
    handleSave,
    projectPath,
    redo,
    requestFitAll,
    setActiveTool,
    setSaveModalTab,
    toggleLayerVisibility,
    toggleLayersWindow,
    toggleOrtho,
    toggleStampsWindow,
    toggleXrayMode,
    undo,
  ])

  const handleRequestCloseApp = useCallback(() => {
    if (projectPath && dirtyModules.length > 0) {
      setClosePromptMode('app')
    } else {
      void desktopApi.confirmCloseApp()
    }
  }, [dirtyModules.length, projectPath])

  return (
    <div className="h-full w-full flex flex-col overflow-hidden bg-[#0B0D11] border border-[#222938]">
      <WindowTitleBar
        version={appInfo?.version || '1.0.0'}
        projectName={projectPath ? projectIndex?.nombre || projectPath : null}
        hasUnsaved={Boolean(projectPath && dirtyModules.length > 0)}
        onRequestCloseApp={handleRequestCloseApp}
      />

      {!projectPath ? (
        <div className="flex-1 min-h-0 overflow-hidden">
          <WelcomeScreen
            appInfo={appInfo}
            onRefreshInfo={refreshAppInfo}
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#0B0D11]">
      <TopBar
        busy={busy}
        autosaveMinutes={autosaveMinutes}
        onSave={handleSave}
        onExportAi={handleExportAi}
        onOpenFolder={() => desktopApi.openInExplorer(projectPath)}
        onOpenSaveModal={(tab = 'save') => setSaveModalTab(tab)}
        onRequestCloseProject={() => {
          if (dirtyModules.length > 0) setClosePromptMode('project')
          else closeProject()
        }}
      />

      <main className="relative flex-1 flex min-h-0 overflow-hidden">
        <LeftSidebar />
        <MasterplanCanvas
          ref={canvasRef}
          onOpenContextMenu={(pos) => setContextMenuPos(pos)}
          onCloseContextMenu={() => setContextMenuPos(null)}
        />
        <InspectorPanel />
        <LayersWindow />
        <StampsWindow />
      </main>

      <CommandBar onSave={handleSave} onExportAi={handleExportAi} />
      <QuickCommandModal onSave={handleSave} onExportAi={handleExportAi} />
      <CadImportModal />
      <SaveExportModal
        onSave={handleSave}
        onExportAi={handleExportAi}
        autosaveMinutes={autosaveMinutes}
        onChangeAutosaveMinutes={handleChangeAutosaveMinutes}
      />
      <OsnapSettingsModal />
      <ContextMenu
        position={contextMenuPos}
        onClose={() => setContextMenuPos(null)}
        onSave={handleSave}
        onExportAi={handleExportAi}
      />
      <StatusBar />

      {/* Modal brutalista de protección al cerrar con cambios sin guardar */}
      {closePromptMode && (
        <div
          className="fixed inset-0 z-[70] bg-black/75 flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !busy) setClosePromptMode(null)
          }}
        >
          <div className="w-[440px] max-w-[94vw] dark-card border border-[#3B465C] border-t-2 border-t-[#F43F5E] shadow-[0_24px_64px_rgba(0,0,0,0.9)] p-5 space-y-4">
            <div className="space-y-1.5">
              <h2 className="text-sm font-bold text-[#EDF0F5]">
                {t('¿Guardar cambios antes de salir?', 'Save changes before exiting?')}
              </h2>
              <p className="text-xs text-[#94A0B8] leading-relaxed">
                {t('Tienes', 'You have')}{' '}
                <b className="text-[#FDA4AF]">
                  {dirtyModules.length} {t('módulo(s)', 'module(s)')}
                </b>{' '}
                {t(
                  'con cambios sin guardar en este proyecto. Si sales ahora sin guardar, perderás esas modificaciones.',
                  'with unsaved changes in this project. Exiting without saving will discard those edits.',
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => setClosePromptMode(null)}
                className="px-3 py-1.5 text-xs font-semibold bg-[#161B24] hover:bg-[#1F2736] border border-[#2A3242] text-[#EDF0F5] cursor-pointer"
              >
                {t('Cancelar', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const mode = closePromptMode
                  setClosePromptMode(null)
                  if (mode === 'app') {
                    await desktopApi.confirmCloseApp()
                  } else {
                    closeProject()
                  }
                }}
                className="px-3 py-1.5 text-xs font-semibold bg-[#3D1520] hover:bg-[#521C2A] border border-[#F43F5E]/70 text-[#FDA4AF] cursor-pointer"
              >
                {t('Salir sin guardar', 'Exit without saving')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const mode = closePromptMode
                  await handleSave()
                  if (useEditorStore.getState().dirtyModules.length === 0) {
                    setClosePromptMode(null)
                    if (mode === 'app') {
                      await desktopApi.confirmCloseApp()
                    } else {
                      closeProject()
                    }
                  }
                }}
                className="px-3 py-1.5 text-xs font-bold bg-[#34D399] hover:bg-[#6EE7B7] border border-[#6EE7B7] text-[#0B0D11] cursor-pointer"
              >
                {t('Guardar y salir', 'Save and exit')}
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMessage && (
        <div
          className={`fixed bottom-16 right-4 z-50 border px-4 py-2 text-xs font-semibold shadow-[0_8px_24px_rgba(0,0,0,0.65)] ${
            toastMessage.kind === 'ok'
              ? 'bg-[#0F2922] border-[#34D399] text-[#6EE7B7]'
              : toastMessage.kind === 'err'
                ? 'bg-[#3D1520] border-[#F43F5E] text-[#FDA4AF]'
                : 'bg-[#261E11] border-[#E5A93C] text-[#F0BA52]'
          }`}
        >
          {toastMessage.text}
        </div>
      )}
        </div>
      )}
    </div>
  )
}

export default App
