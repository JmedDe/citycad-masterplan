import React, { useMemo, useState } from 'react'
import { FileCode2, FolderSearch, Layers, Loader2, Sparkles, X } from 'lucide-react'
import { desktopApi } from '../api/bridge'
import { useT } from '../i18n/useT'
import { useEditorStore } from '../store/useEditorStore'
import type { CadImportTarget, DxfAuditResult } from '../types/masterplan'
import { NeoButton, NeoInput } from './ui/NeoPrimitives'

const TARGET_LABELS: Record<CadImportTarget, string> = {
  overlay_only: 'Calco apagable (Overlay)',
  district: 'Distritos',
  building: 'Edificios',
  landscape: 'Paisaje / Plazas',
  road: 'Caminos / Rutas',
  ignore: 'Ignorar',
}

export const CadImportModal: React.FC = () => {
  const open = useEditorStore((s) => s.cadImportModalOpen)
  const setOpen = useEditorStore((s) => s.setCadImportModalOpen)
  const projectPath = useEditorStore((s) => s.projectPath)
  const loadProjectData = useEditorStore((s) => s.loadProjectData)
  const showToast = useEditorStore((s) => s.showToast)
  const t = useT()

  const [filePath, setFilePath] = useState('')
  const [auditing, setAuditing] = useState(false)
  const [importing, setImporting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [audit, setAudit] = useState<DxfAuditResult | null>(null)
  const [targets, setTargets] = useState<Record<string, CadImportTarget>>({})
  const [hoveredLayer, setHoveredLayer] = useState<string | null>(null)

  const [scaleFactor, setScaleFactor] = useState(1)
  const [centerAtOrigin, setCenterAtOrigin] = useState(false)
  const [offsetX, setOffsetX] = useState(0)
  const [offsetY, setOffsetY] = useState(0)

  const previewViewBox = useMemo(() => {
    if (!audit || audit.global_bbox.length !== 4) return '-100 -100 200 200'
    const [minX, minY, maxX, maxY] = audit.global_bbox
    const w = Math.max(10, maxX - minX)
    const h = Math.max(10, maxY - minY)
    const pad = Math.max(w, h) * 0.06
    return `${minX - pad} ${-(maxY + pad)} ${w + pad * 2} ${h + pad * 2}`
  }, [audit])

  if (!open) return null

  const runAudit = async (pathToAudit: string) => {
    const clean = pathToAudit.trim()
    if (!clean) return
    setAuditing(true)
    setErrorMsg(null)
    try {
      const res = await desktopApi.auditDxf(clean)
      setAudit(res)
      const initialTargets: Record<string, CadImportTarget> = {}
      for (const l of res.layers) {
        initialTargets[l.name] = l.suggested_target
      }
      setTargets(initialTargets)
    } catch (e) {
      setAudit(null)
      setErrorMsg((e as Error).message)
    } finally {
      setAuditing(false)
    }
  }

  const handlePickFile = async () => {
    try {
      const picked = await desktopApi.pickDxf()
      if (!picked.path) return
      setFilePath(picked.path)
      await runAudit(picked.path)
    } catch (e) {
      setErrorMsg((e as Error).message)
    }
  }

  const handleImport = async () => {
    if (!projectPath || !audit) return
    setImporting(true)
    setErrorMsg(null)
    try {
      const mappings = audit.layers.map((l) => ({
        layer_name: l.name,
        target: targets[l.name] ?? l.suggested_target,
      }))
      const res = await desktopApi.importDxf(
        projectPath,
        audit.resolved_dxf_path,
        mappings,
        scaleFactor || 1,
        offsetX || 0,
        offsetY || 0,
        centerAtOrigin,
      )
      loadProjectData(res.project)
      const sum = res.summary as Record<string, number>
      showToast(
        `DXF importado: ${sum.overlay_layers ?? 0} capas calco · ${sum.districts ?? 0} distritos · ${sum.buildings ?? 0} edificios · ${sum.roads ?? 0} caminos.`,
        'ok',
      )
      setOpen(false)
    } catch (e) {
      setErrorMsg((e as Error).message)
    } finally {
      setImporting(false)
    }
  }

  const applyAllTarget = (t: CadImportTarget) => {
    if (!audit) return
    const next: Record<string, CadImportTarget> = {}
    for (const l of audit.layers) {
      next[l.name] = l.entity_count > 0 ? t : 'ignore'
    }
    setTargets(next)
  }

  const applySuggested = () => {
    if (!audit) return
    const next: Record<string, CadImportTarget> = {}
    for (const l of audit.layers) next[l.name] = l.suggested_target
    setTargets(next)
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-[980px] max-w-[96vw] max-h-[90vh] dark-card border border-[#2F394D] shadow-[0_24px_64px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 bg-[#10141C] border-b border-[#242C3B] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <FileCode2 className="w-4 h-4 text-[#38BDF8]" />
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#EDF0F5]">
                {t('Auditor e Importador CAD (.DXF)', 'CAD Auditor & Importer (.DXF)')}
              </h2>
              <p className="text-[11px] text-[#8E9BB3]">
                {t(
                  'Inspecciona capas por conteo, migra selectivamente o conserva como calco apagable en',
                  'Inspect layers by count, migrate selectively, or keep as a toggleable underlay in',
                )}{' '}
                <code>referencias_cad/</code>.
              </p>
            </div>
          </div>
          <button
            onClick={() => setOpen(false)}
            className="p-1.5 text-[#94A0B8] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Selector de archivo */}
        <div className="p-3 bg-[#0E1117] border-b border-[#232B3A] flex flex-wrap items-center gap-2">
          <NeoButton size="sm" variant="primary" onClick={handlePickFile} disabled={auditing}>
            <FolderSearch className="w-3.5 h-3.5" />
            {t('Elegir DXF...', 'Browse DXF...')}
          </NeoButton>
          <NeoInput
            value={filePath}
            onChange={(e) => setFilePath(e.target.value)}
            placeholder={t('Ruta del archivo .dxf (ej. D:\\...\\CITY.dxf)', 'Path to .dxf file (e.g. D:\\...\\CITY.dxf)')}
            className="flex-1 min-w-[260px] font-mono-tech text-[11px]"
          />
          <NeoButton
            size="sm"
            variant="secondary"
            disabled={!filePath.trim() || auditing}
            onClick={() => runAudit(filePath)}
          >
            {auditing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : t('Auditar', 'Audit')}
          </NeoButton>
        </div>

        {errorMsg && (
          <div className="mx-4 mt-3 p-3 bg-[#3D1520] border border-[#F43F5E]/70 text-xs text-[#FECDD3] leading-relaxed">
            {errorMsg}
          </div>
        )}

        {/* Contenido principal */}
        {!audit ? (
          <div className="p-10 text-center text-xs text-[#8E9BB3] space-y-2">
            <Layers className="w-8 h-8 text-[#38BDF8]/50 mx-auto" />
            <p>
              {t(
                'Selecciona un archivo .dxf para auditar sus capas antes de escribir nada en tu proyecto.',
                'Select a .dxf file to audit its layers before writing anything to your project.',
              )}
            </p>
            <p className="text-[11px] text-[#647088]">
              {t(
                'El archivo original se copiará intacto en referencias_cad/ junto a un calco vectorial ligero apagable por capa.',
                'The original file will be copied intact into referencias_cad/ along with a lightweight per-layer vector underlay.',
              )}
            </p>
          </div>
        ) : (
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_320px] overflow-hidden">
            {/* Tabla de auditoría por capas */}
            <div className="flex flex-col min-h-0 border-r border-[#232B3A]">
              <div className="px-3 py-2 bg-[#121721] border-b border-[#232B3A] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="font-mono-tech text-[#94A0B8]">
                  <b className="text-[#EDF0F5]">{audit.file_name}</b> · {audit.dxf_version} ·{' '}
                  <b className="text-[#38BDF8]">{audit.total_entities}</b> vectores ·{' '}
                  {audit.layers.length} capas
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => applyAllTarget('overlay_only')}
                    className="px-2 py-0.5 bg-[#171C26] border border-[#2A3242] hover:border-[#38BDF8] text-[10px] text-[#94A0B8] hover:text-white cursor-pointer"
                  >
                    {t('Todo a Calco', 'All to Underlay')}
                  </button>
                  <button
                    onClick={applySuggested}
                    className="px-2 py-0.5 bg-[#171C26] border border-[#2A3242] hover:border-[#E5A93C] text-[10px] text-[#F0BA52] cursor-pointer flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" />
                    {t('Auto-sugerencias', 'Auto-suggest')}
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-[#1D2330]">
                {audit.layers.map((layer) => {
                  const currentTarget = targets[layer.name] ?? layer.suggested_target
                  const isHov = hoveredLayer === layer.name
                  return (
                    <div
                      key={layer.name}
                      onMouseEnter={() => setHoveredLayer(layer.name)}
                      onMouseLeave={() => setHoveredLayer(null)}
                      className={`px-3 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                        isHov ? 'bg-[#171D28]' : 'bg-[#0D1016]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 shrink-0 border border-white/20"
                            style={{ backgroundColor: layer.color }}
                          />
                          <span className="text-xs font-bold font-mono-tech text-[#EDF0F5] truncate">
                            {layer.name}
                          </span>
                          <span className="text-[10px] font-mono-tech px-1.5 bg-[#171C26] border border-[#2A3242] text-[#38BDF8]">
                            {layer.entity_count} vec
                          </span>
                          <span className="text-[10px] font-mono-tech text-[#647088]">
                            ({layer.closed_count} cerr · {layer.open_count} ab)
                          </span>
                          <span className="text-[10px] font-mono-tech text-[#8E9BB3]">
                            {layer.span_w_m}×{layer.span_h_m}m
                          </span>
                        </div>
                        <div className="text-[10px] text-[#7D8BA3] mt-0.5 truncate">
                          {layer.reason}
                        </div>
                      </div>

                      <select
                        value={currentTarget}
                        onChange={(e) =>
                          setTargets((prev) => ({
                            ...prev,
                            [layer.name]: e.target.value as CadImportTarget,
                          }))
                        }
                        className="bg-[#161B24] border border-[#2E3748] text-[11px] text-[#EDF0F5] px-2 py-1 shrink-0 focus:outline-none focus:border-[#38BDF8]"
                      >
                        {(Object.keys(TARGET_LABELS) as CadImportTarget[]).map((k) => (
                          <option key={k} value={k}>
                            {TARGET_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Columna derecha: Preview + Opciones de Escala */}
            <div className="p-3 bg-[#0B0D11] flex flex-col gap-3 overflow-y-auto">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1.5">
                  Previsualización {hoveredLayer ? `· ${hoveredLayer}` : '(plano completo)'}
                </div>
                <div className="w-full h-56 bg-[#06080B] border border-[#242C3B] flex items-center justify-center overflow-hidden">
                  <svg viewBox={previewViewBox} className="w-full h-full">
                    {audit.layers.map((layer) => {
                      const target = targets[layer.name] ?? layer.suggested_target
                      if (target === 'ignore') return null
                      const dimmed = hoveredLayer !== null && hoveredLayer !== layer.name
                      return (
                        <g
                          key={layer.name}
                          stroke={layer.color}
                          fill="none"
                          opacity={dimmed ? 0.14 : 0.9}
                        >
                          {layer.preview_items.map((item, idx) => {
                            const d =
                              item.puntos
                                .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x} ${-y}`)
                                .join(' ') + (item.closed ? ' Z' : '')
                            return (
                              <path
                                key={idx}
                                d={d}
                                vectorEffect="non-scaling-stroke"
                                strokeWidth={hoveredLayer === layer.name ? 1.8 : 1.0}
                              />
                            )
                          })}
                        </g>
                      )
                    })}
                  </svg>
                </div>
              </div>

              <div className="bg-[#10141C] border border-[#232B3A] p-2.5 space-y-2 text-[11px]">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#94A0B8]">
                  Calibración (Metros reales)
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-0.5 text-[10px] text-[#8E9BB3]">
                    <span>Escala</span>
                    <NeoInput
                      type="number"
                      step={0.1}
                      min={0.001}
                      value={scaleFactor}
                      onChange={(e) => setScaleFactor(Number(e.target.value) || 1)}
                    />
                  </label>
                  <label className="flex items-center gap-2 pt-4 text-[11px] text-[#EDF0F5] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={centerAtOrigin}
                      onChange={(e) => setCenterAtOrigin(e.target.checked)}
                    />
                    Centrar en (0,0)
                  </label>
                  <label className="space-y-0.5 text-[10px] text-[#8E9BB3]">
                    <span>Offset X (m)</span>
                    <NeoInput
                      type="number"
                      value={offsetX}
                      onChange={(e) => setOffsetX(Number(e.target.value) || 0)}
                    />
                  </label>
                  <label className="space-y-0.5 text-[10px] text-[#8E9BB3]">
                    <span>Offset Y (m)</span>
                    <NeoInput
                      type="number"
                      value={offsetY}
                      onChange={(e) => setOffsetY(Number(e.target.value) || 0)}
                    />
                  </label>
                </div>
                <div className="text-[10px] font-mono-tech text-[#647088]">
                  BBox original: [{audit.global_bbox.join(', ')}]
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-4 py-3 bg-[#10141C] border-t border-[#242C3B] flex items-center justify-between">
          <span className="text-[11px] text-[#7D8BA3]">
            Las capas migradas quedan ocultas en el calco para evitar duplicación visual; puedes encenderlas en Capas (L).
          </span>
          <div className="flex items-center gap-2">
            <NeoButton size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </NeoButton>
            <NeoButton
              size="sm"
              variant="primary"
              disabled={!audit || importing}
              onClick={handleImport}
            >
              {importing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              Importar al Proyecto
            </NeoButton>
          </div>
        </div>
      </div>
    </div>
  )
}
