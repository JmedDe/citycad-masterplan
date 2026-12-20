import React, { useCallback, useEffect, useState } from 'react'
import {
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileCode2,
  FolderOpen,
  History,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { desktopApi } from '../api/bridge'
import { useT } from '../i18n/useT'
import { useEditorStore } from '../store/useEditorStore'
import type {
  ExportFormatResult,
  ProjectVersionMeta,
  SaveModalTab,
} from '../types/masterplan'
import { NeoButton, NeoInput } from './ui/NeoPrimitives'

interface SaveExportModalProps {
  onSave: () => Promise<void>
  onExportAi: () => Promise<void>
  autosaveMinutes: number
  onChangeAutosaveMinutes: (mins: number) => void
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function formatIsoShort(iso: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

type SemVerTuple = [number, number, number]

const SEMVER_RE = /\bv?(\d+)\.(\d+)(?:\.(\d+))?\b/i

function parseSemVer(text: string): SemVerTuple | null {
  const m = text.match(SEMVER_RE)
  if (!m) return null
  return [Number(m[1]), Number(m[2]), m[3] !== undefined ? Number(m[3]) : 0]
}

function compareSemVer(a: SemVerTuple, b: SemVerTuple): number {
  if (a[0] !== b[0]) return a[0] - b[0]
  if (a[1] !== b[1]) return a[1] - b[1]
  return a[2] - b[2]
}

function formatSemVer(v: SemVerTuple): string {
  return `v${v[0]}.${v[1]}.${v[2]}`
}

function bumpSemVer(base: SemVerTuple, part: 'patch' | 'minor' | 'major'): string {
  if (part === 'major') return `v${base[0] + 1}.0.0`
  if (part === 'minor') return `v${base[0]}.${base[1] + 1}.0`
  return `v${base[0]}.${base[1]}.${base[2] + 1}`
}

function detectLatestSemVer(
  versions: ProjectVersionMeta[],
  projectName: string,
): SemVerTuple {
  let best: SemVerTuple | null = null
  for (const v of versions) {
    if (v.nombre.startsWith('auto_antes_de_')) continue
    const parsed = parseSemVer(v.nombre)
    if (parsed && (!best || compareSemVer(parsed, best) > 0)) {
      best = parsed
    }
  }
  if (best) return best
  const fromProject = parseSemVer(projectName)
  if (fromProject) return fromProject
  return [0, 1, 0]
}

function applyVersionToName(rawName: string, nextVer: string): string {
  const trimmed = rawName.trim()
  if (!trimmed) return nextVer
  if (SEMVER_RE.test(trimmed)) {
    return trimmed.replace(SEMVER_RE, nextVer)
  }
  const withoutCopy = trimmed.replace(/\s*\(Copia\)\s*$/i, '').trim()
  return withoutCopy ? `${withoutCopy} ${nextVer}` : nextVer
}

function applyVersionToLabel(rawLabel: string, nextVer: string): string {
  const trimmed = rawLabel.trim()
  if (!trimmed) return nextVer
  if (SEMVER_RE.test(trimmed)) {
    return trimmed.replace(SEMVER_RE, nextVer)
  }
  if (trimmed.startsWith('_') || trimmed.startsWith('-')) {
    return `${nextVer}${trimmed}`
  }
  return `${nextVer}_${trimmed}`
}

export const SaveExportModal: React.FC<SaveExportModalProps> = ({
  onSave,
  onExportAi,
  autosaveMinutes,
  onChangeAutosaveMinutes,
}) => {
  const t = useT()
  const activeTab = useEditorStore((s) => s.saveModalTab)
  const setActiveTab = useEditorStore((s) => s.setSaveModalTab)
  const projectPath = useEditorStore((s) => s.projectPath)
  const projectIndex = useEditorStore((s) => s.projectIndex)
  const dirtyModules = useEditorStore((s) => s.dirtyModules)
  const loadProjectData = useEditorStore((s) => s.loadProjectData)
  const showToast = useEditorStore((s) => s.showToast)

  const [working, setWorking] = useState(false)
  const [versions, setVersions] = useState<ProjectVersionMeta[]>([])
  const [loadingVersions, setLoadingVersions] = useState(false)
  const [versionLabel, setVersionLabel] = useState('')
  const [versionNote, setVersionNote] = useState('')

  const [copyName, setCopyName] = useState('')
  const [openCopyAfter, setOpenCopyAfter] = useState(true)
  const [includeVersionsInCopy, setIncludeVersionsInCopy] = useState(false)

  const [lastExport, setLastExport] = useState<ExportFormatResult | null>(null)

  const refreshVersions = useCallback(async () => {
    if (!projectPath) return
    setLoadingVersions(true)
    try {
      const list = await desktopApi.listVersions(projectPath)
      setVersions(list)
    } catch (e) {
      showToast((e as Error).message, 'err')
    } finally {
      setLoadingVersions(false)
    }
  }, [projectPath, showToast])

  useEffect(() => {
    if (!activeTab) return
    if (!copyName && projectIndex?.nombre) {
      setCopyName(`${projectIndex.nombre} (Copia)`)
    }
    if (activeTab === 'versions' || activeTab === 'save') {
      refreshVersions()
    }
  }, [activeTab, copyName, projectIndex?.nombre, refreshVersions])

  useEffect(() => {
    if (!activeTab) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveTab(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeTab, setActiveTab])

  if (!activeTab || !projectPath) return null

  const currentSemVer = detectLatestSemVer(versions, projectIndex?.nombre || '')
  const currentVerStr = formatSemVer(currentSemVer)
  const nextPatch = bumpSemVer(currentSemVer, 'patch')
  const nextMinor = bumpSemVer(currentSemVer, 'minor')
  const nextMajor = bumpSemVer(currentSemVer, 'major')

  const handleQuickBackup = async () => {
    setWorking(true)
    try {
      if (dirtyModules.length > 0) await onSave()
      const stampLabel = `respaldo_${new Date().toLocaleTimeString('es-ES', {
        hour: '2-digit',
        minute: '2-digit',
      }).replace(':', 'h')}`
      const res = await desktopApi.createVersion(projectPath, stampLabel, 'Respaldo rápido manual')
      setVersions(res.versions)
      showToast(`Respaldo creado: ${res.version.nombre}`, 'ok')
    } catch (e) {
      showToast((e as Error).message, 'err')
    } finally {
      setWorking(false)
    }
  }

  const handleSaveAs = async () => {
    setWorking(true)
    try {
      const picked = await desktopApi.pickFolder('Elegir carpeta destino para Guardar copia como...')
      if (!picked.path) return
      if (dirtyModules.length > 0) await onSave()
      const res = await desktopApi.saveProjectAs(
        projectPath,
        picked.path,
        copyName.trim() || null,
        includeVersionsInCopy,
      )
      if (openCopyAfter) {
        loadProjectData(res.project)
        showToast(`Copia creada y abierta: ${res.target_path}`, 'ok')
      } else {
        showToast(`Copia guardada en: ${res.target_path}`, 'ok')
      }
      setActiveTab(null)
    } catch (e) {
      showToast((e as Error).message, 'err')
    } finally {
      setWorking(false)
    }
  }

  const handleCreateVersion = async () => {
    setWorking(true)
    try {
      if (dirtyModules.length > 0) await onSave()
      const label = versionLabel.trim() || `v_${versions.length + 1}`
      const res = await desktopApi.createVersion(projectPath, label, versionNote.trim())
      setVersions(res.versions)
      setVersionLabel('')
      setVersionNote('')
      showToast(`Snapshot "${res.version.nombre}" guardado.`, 'ok')
    } catch (e) {
      showToast((e as Error).message, 'err')
    } finally {
      setWorking(false)
    }
  }

  const handleRestoreVersion = async (v: ProjectVersionMeta) => {
    const ok = window.confirm(
      `¿Restaurar la versión "${v.nombre}"?\n\nSe creará automáticamente un respaldo del estado actual antes de restaurar.`,
    )
    if (!ok) return
    setWorking(true)
    try {
      const res = await desktopApi.restoreVersion(projectPath, v.id)
      loadProjectData(res.project)
      setVersions(res.versions)
      showToast(`Restaurada "${v.nombre}" (con respaldo previo automático).`, 'ok')
    } catch (e) {
      showToast((e as Error).message, 'err')
    } finally {
      setWorking(false)
    }
  }

  const handleDeleteVersion = async (v: ProjectVersionMeta) => {
    if (!window.confirm(`¿Eliminar permanentemente el snapshot "${v.nombre}"?`)) return
    setWorking(true)
    try {
      const next = await desktopApi.deleteVersion(projectPath, v.id)
      setVersions(next)
      showToast(`Snapshot "${v.nombre}" eliminado.`, 'info')
    } catch (e) {
      showToast((e as Error).message, 'err')
    } finally {
      setWorking(false)
    }
  }

  const handleExportFmt = async (fmt: 'dxf' | 'svg' | 'geojson') => {
    setWorking(true)
    try {
      if (dirtyModules.length > 0) await onSave()
      const res = await desktopApi.exportFormat(projectPath, fmt)
      setLastExport(res)
      showToast(`Exportado ${fmt.toUpperCase()} (${formatBytes(res.size_bytes)})`, 'ok')
    } catch (e) {
      showToast((e as Error).message, 'err')
    } finally {
      setWorking(false)
    }
  }

  const tabs: Array<{ id: SaveModalTab; label: string; icon: React.ReactNode }> = [
    { id: 'save', label: t('Guardado', 'Save'), icon: <Save className="w-3.5 h-3.5" /> },
    { id: 'versions', label: t('Versiones A/B', 'A/B Versions'), icon: <History className="w-3.5 h-3.5" /> },
    { id: 'export', label: t('Exportar Formatos', 'Export Formats'), icon: <Download className="w-3.5 h-3.5" /> },
  ]

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setActiveTab(null)
      }}
    >
      <div className="w-[640px] max-w-[95vw] dark-card border border-[#2F394D] shadow-[0_24px_64px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="px-4 py-2.5 bg-[#10141C] border-b border-[#242C3B] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Save className="w-4 h-4 text-[#E5A93C]" />
            <span className="text-xs font-bold uppercase tracking-wider text-[#EDF0F5]">
              {t('Guardado, Versiones y Formatos', 'Save, Versions & Formats')}
            </span>
          </div>
          <button
            onClick={() => setActiveTab(null)}
            className="p-1 text-[#94A0B8] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Pestañas */}
        <div className="px-3 pt-2 bg-[#0E1117] border-b border-[#232B3A] flex items-center gap-1 shrink-0">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-2 text-[11px] font-semibold flex items-center gap-1.5 border-b-2 cursor-pointer transition-colors ${
                activeTab === t.id
                  ? 'border-[#E5A93C] text-[#F0BA52] bg-[#161C27]'
                  : 'border-transparent text-[#94A0B8] hover:text-white'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        {/* Contenido */}
        <div className="p-4 overflow-y-auto bg-[#0B0D11] space-y-4">
          {activeTab === 'save' && (
            <>
              {/* Estado actual */}
              <div className="p-3 bg-[#10141C] border border-[#242C3B] flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 text-xs">
                  <div className="font-semibold text-[#EDF0F5] flex items-center gap-2">
                    {dirtyModules.length > 0 ? (
                      <>
                        <span className="w-2 h-2 bg-[#F43F5E] rounded-full" />
                        <span>
                          {dirtyModules.length} {t('módulo(s) con cambios sin guardar', 'module(s) with unsaved changes')}
                        </span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#34D399]" />
                        <span>{t('Todo sincronizado en disco', 'All synced to disk')}</span>
                      </>
                    )}
                  </div>
                  <div className="text-[10.5px] font-mono-tech text-[#7D8BA3]">
                    {t('Última escritura:', 'Last write:')} {formatIsoShort(projectIndex?.actualizado_el || '') || '—'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <NeoButton
                    size="sm"
                    variant="secondary"
                    disabled={working}
                    onClick={handleQuickBackup}
                  >
                    <History className="w-3.5 h-3.5 text-[#38BDF8]" />
                    {t('Respaldo rápido', 'Quick backup')}
                  </NeoButton>
                  <NeoButton
                    size="sm"
                    variant={dirtyModules.length > 0 ? 'mint' : 'secondary'}
                    disabled={working || dirtyModules.length === 0}
                    onClick={onSave}
                  >
                    <Save className="w-3.5 h-3.5" />
                    Guardar (Ctrl+S)
                  </NeoButton>
                </div>
              </div>

              {/* Auto-guardado */}
              <div className="p-3 bg-[#10141C] border border-[#242C3B] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[#EDF0F5] flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#34D399]" />
                      Auto-guardado incremental
                    </div>
                    <div className="text-[10.5px] text-[#7D8BA3]">
                      Solo escribe en disco los módulos modificados cuando haya cambios pendientes.
                    </div>
                  </div>
                  <div className="flex items-center gap-1 bg-[#0B0D11] p-0.5 border border-[#232B3A]">
                    {[
                      { val: 0, label: 'OFF' },
                      { val: 2, label: '2m' },
                      { val: 5, label: '5m' },
                      { val: 10, label: '10m' },
                    ].map((opt) => (
                      <button
                        key={opt.val}
                        onClick={() => onChangeAutosaveMinutes(opt.val)}
                        className={`px-2 py-1 text-[10.5px] font-mono-tech cursor-pointer ${
                          autosaveMinutes === opt.val
                            ? 'bg-[#0F2922] text-[#6EE7B7] border border-[#34D399]/70 font-bold'
                            : 'text-[#94A0B8] hover:text-white border border-transparent'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Guardar copia como */}
              <div className="p-3 bg-[#10141C] border border-[#242C3B] space-y-2.5">
                <div className="text-xs font-semibold text-[#EDF0F5] flex items-center gap-1.5">
                  <Copy className="w-3.5 h-3.5 text-[#E5A93C]" />
                  Guardar copia como... (Ctrl+Shift+S)
                </div>
                <NeoInput
                  value={copyName}
                  onChange={(e) => setCopyName(e.target.value)}
                  placeholder="Nombre de la nueva copia del proyecto"
                />
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono-tech">
                  <span className="text-[#7D8BA3]">Actual: {currentVerStr}</span>
                  {(
                    [
                      ['patch', nextPatch, 'Ajuste menor'],
                      ['minor', nextMinor, 'Zona o ruta nueva'],
                      ['major', nextMajor, 'Hito / rediseño'],
                    ] as const
                  ).map(([part, nextVer, title]) => (
                    <button
                      key={part}
                      type="button"
                      title={`${title} → ${nextVer}`}
                      onClick={() =>
                        setCopyName(
                          applyVersionToName(
                            copyName || projectIndex?.nombre || 'Proyecto',
                            nextVer,
                          ),
                        )
                      }
                      className="px-2 py-0.5 bg-[#0B0D11] hover:bg-[#1D2535] border border-[#2A3242] text-[#E5A93C] cursor-pointer"
                    >
                      +{part.charAt(0).toUpperCase() + part.slice(1)} ({nextVer})
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#94A0B8]">
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={openCopyAfter}
                        onChange={(e) => setOpenCopyAfter(e.target.checked)}
                        className="accent-[#E5A93C]"
                      />
                      Abrir copia al terminar
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeVersionsInCopy}
                        onChange={(e) => setIncludeVersionsInCopy(e.target.checked)}
                        className="accent-[#38BDF8]"
                      />
                      Incluir historial A/B
                    </label>
                  </div>
                  <NeoButton
                    size="sm"
                    variant="primary"
                    disabled={working}
                    onClick={handleSaveAs}
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Elegir carpeta y clonar
                  </NeoButton>
                </div>
              </div>
            </>
          )}

          {activeTab === 'versions' && (
            <>
              <div className="p-3 bg-[#10141C] border border-[#242C3B] space-y-2.5">
                <div className="text-[11px] text-[#94A0B8]">
                  Crea puntos de control en <code className="text-[#38BDF8]">versiones/</code> sin afectar <code className="text-[#E5A93C]">index.json</code> ni el contexto de IA. Al restaurar siempre se crea un respaldo previo automático.
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono-tech">
                  <span className="text-[#7D8BA3]">Actual: {currentVerStr}</span>
                  {(
                    [
                      ['patch', nextPatch, 'Ajuste menor / retoque'],
                      ['minor', nextMinor, 'Zona, distrito o ruta nueva'],
                      ['major', nextMajor, 'Hito o rediseño grande'],
                    ] as const
                  ).map(([part, nextVer, title]) => (
                    <button
                      key={part}
                      type="button"
                      title={`${title} → ${nextVer}`}
                      onClick={() => setVersionLabel((prev) => applyVersionToLabel(prev, nextVer))}
                      className="px-2 py-0.5 bg-[#0B0D11] hover:bg-[#1D2535] border border-[#2A3242] text-[#38BDF8] cursor-pointer"
                    >
                      +{part.charAt(0).toUpperCase() + part.slice(1)} ({nextVer})
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <NeoInput
                    value={versionLabel}
                    onChange={(e) => setVersionLabel(e.target.value)}
                    placeholder={`Ej. ${nextPatch}_plaza`}
                  />
                  <NeoInput
                    value={versionNote}
                    onChange={(e) => setVersionNote(e.target.value)}
                    placeholder="Nota breve (opcional)"
                  />
                </div>
                <div className="flex justify-end">
                  <NeoButton
                    size="sm"
                    variant="primary"
                    disabled={working}
                    onClick={handleCreateVersion}
                  >
                    <History className="w-3.5 h-3.5" />
                    Crear snapshot
                  </NeoButton>
                </div>
              </div>

              <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                {loadingVersions ? (
                  <div className="text-xs text-[#7D8BA3] py-6 text-center">
                    Cargando versiones...
                  </div>
                ) : versions.length === 0 ? (
                  <div className="text-xs text-[#7D8BA3] py-6 text-center border border-dashed border-[#242C3B]">
                    Aún no hay snapshots guardados en este proyecto.
                  </div>
                ) : (
                  versions.map((v) => (
                    <div
                      key={v.id}
                      className="p-2.5 bg-[#10141C] border border-[#242C3B] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="text-xs font-semibold text-[#EDF0F5] truncate">
                          {v.nombre}
                        </div>
                        {v.nota && (
                          <div className="text-[10.5px] text-[#94A0B8] truncate">{v.nota}</div>
                        )}
                        <div className="text-[10px] font-mono-tech text-[#647088]">
                          {formatIsoShort(v.creado_en)} · {v.stats?.distritos ?? 0}D ·{' '}
                          {v.stats?.edificios ?? 0}E · {v.stats?.caminos ?? 0}C ·{' '}
                          {v.stats?.pois ?? 0}P
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <NeoButton
                          size="sm"
                          variant="secondary"
                          disabled={working}
                          onClick={() => handleRestoreVersion(v)}
                          title="Restaurar esta versión (crea respaldo previo automático)"
                        >
                          <RotateCcw className="w-3 h-3 text-[#34D399]" />
                          Restaurar
                        </NeoButton>
                        <button
                          disabled={working}
                          onClick={() => handleDeleteVersion(v)}
                          className="p-1.5 text-[#94A0B8] hover:text-[#FDA4AF] hover:bg-[#3A1722] border border-transparent hover:border-[#F43F5E]/40 cursor-pointer"
                          title="Eliminar snapshot"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {activeTab === 'export' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="p-3 bg-[#10141C] border border-[#242C3B] flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-[#38BDF8] flex items-center gap-1.5">
                      <FileCode2 className="w-4 h-4" />
                      DXF 2D (1:1 metros)
                    </div>
                    <div className="text-[10.5px] text-[#94A0B8] mt-1">
                      Capas separadas (`DISTRITOS`, `EDIFICIOS`, `CAMINOS`, `PAISAJE`, `POIS`) listas para AutoCAD o Blender.
                    </div>
                  </div>
                  <NeoButton
                    size="sm"
                    variant="secondary"
                    disabled={working}
                    onClick={() => handleExportFmt('dxf')}
                  >
                    <Download className="w-3.5 h-3.5" />
                    Exportar .DXF
                  </NeoButton>
                </div>

                <div className="p-3 bg-[#10141C] border border-[#242C3B] flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-[#34D399] flex items-center gap-1.5">
                      <FileCode2 className="w-4 h-4" />
                      SVG Vectorial
                    </div>
                    <div className="text-[10.5px] text-[#94A0B8] mt-1">
                      Lámina limpia en capas agrupadas con soporte de patios (`evenodd`) para Figma, Illustrator o presentación.
                    </div>
                  </div>
                  <NeoButton
                    size="sm"
                    variant="secondary"
                    disabled={working}
                    onClick={() => handleExportFmt('svg')}
                  >
                    <Download className="w-3.5 h-3.5" />
                    Exportar .SVG
                  </NeoButton>
                </div>

                <div className="p-3 bg-[#10141C] border border-[#242C3B] flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-[#F0BA52] flex items-center gap-1.5">
                      <FileCode2 className="w-4 h-4" />
                      GeoJSON Estructurado
                    </div>
                    <div className="text-[10.5px] text-[#94A0B8] mt-1">
                      Polígonos con huecos, líneas y puntos con metadatos (`altura_m`, `cota_m`, `blueprint`, `tipo`) para Unreal PCG / Blender Python.
                    </div>
                  </div>
                  <NeoButton
                    size="sm"
                    variant="secondary"
                    disabled={working}
                    onClick={() => handleExportFmt('geojson')}
                  >
                    <Download className="w-3.5 h-3.5" />
                    Exportar .GeoJSON
                  </NeoButton>
                </div>

                <div className="p-3 bg-[#10141C] border border-[#242C3B] flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-[#EDF0F5] flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-[#E5A93C]" />
                      Paquete para IA
                    </div>
                    <div className="text-[10.5px] text-[#94A0B8] mt-1">
                      Genera `exports/mapa_actual.png` de alto contraste y sincroniza `index.json` ligero.
                    </div>
                  </div>
                  <NeoButton
                    size="sm"
                    variant="primary"
                    disabled={working}
                    onClick={async () => {
                      setWorking(true)
                      try {
                        await onExportAi()
                      } finally {
                        setWorking(false)
                      }
                    }}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Exportar para IA
                  </NeoButton>
                </div>
              </div>

              {lastExport && (
                <div className="p-2.5 bg-[#0F261F] border border-[#34D399]/50 flex items-center justify-between gap-3 text-[11px]">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-[#6EE7B7]">
                      Exportado {lastExport.format.toUpperCase()} ({formatBytes(lastExport.size_bytes)})
                    </div>
                    <div className="font-mono-tech text-[10px] text-[#94A0B8] truncate" title={lastExport.path}>
                      {lastExport.path}
                    </div>
                  </div>
                  <NeoButton
                    size="sm"
                    variant="secondary"
                    onClick={() => desktopApi.openInExplorer(`${projectPath}\\exports`)}
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Abrir carpeta
                  </NeoButton>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
