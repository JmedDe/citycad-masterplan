import React, { useMemo, useRef, useState } from 'react'
import {
  GripHorizontal,
  Plus,
  RotateCw,
  Search,
  Sparkles,
  Stamp,
  Trash2,
  X,
} from 'lucide-react'
import { useT } from '../i18n/useT'
import { useEditorStore } from '../store/useEditorStore'
import type { BuildingShape, BuildingStamp } from '../types/masterplan'
import { NeoButton, NeoInput, NeoSelect } from './ui/NeoPrimitives'

export const StampsWindow: React.FC = () => {
  const open = useEditorStore((s) => s.stampsWindowOpen)
  const setOpen = useEditorStore((s) => s.setStampsWindowOpen)
  const stamps = useEditorStore((s) => s.stamps)
  const activeStampId = useEditorStore((s) => s.activeStampId)
  const setActiveStampId = useEditorStore((s) => s.setActiveStampId)
  const stampRotationDeg = useEditorStore((s) => s.stampRotationDeg)
  const setStampRotationDeg = useEditorStore((s) => s.setStampRotationDeg)
  const addStamp = useEditorStore((s) => s.addStamp)
  const deleteStamp = useEditorStore((s) => s.deleteStamp)
  const loadCityCadPresetStamps = useEditorStore((s) => s.loadCityCadPresetStamps)
  const showToast = useEditorStore((s) => s.showToast)
  const t = useT()

  const [pos, setPos] = useState({ x: 256, y: 78 })
  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null)
  const [query, setQuery] = useState('')
  const [catFilter, setCatFilter] = useState('Todas')
  const [showCreateForm, setShowCreateForm] = useState(false)

  const [newName, setNewName] = useState('')
  const [newCat, setNewCat] = useState('Personalizado')
  const [newW, setNewW] = useState(24)
  const [newL, setNewL] = useState(18)
  const [newH, setNewH] = useState(12)
  const [newForma, setNewForma] = useState<BuildingShape>('rect')
  const [newAsset, setNewAsset] = useState('')

  const categories = useMemo(() => {
    const set = new Set<string>(['Todas'])
    for (const s of stamps.sellos) {
      if (s.categoria) set.add(s.categoria)
    }
    return Array.from(set)
  }, [stamps.sellos])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return stamps.sellos.filter((s) => {
      if (catFilter !== 'Todas' && s.categoria !== catFilter) return false
      if (!q) return true
      return (
        s.nombre.toLowerCase().includes(q) ||
        s.asset_ref.toLowerCase().includes(q) ||
        s.categoria.toLowerCase().includes(q) ||
        s.tags.some((t) => t.toLowerCase().includes(q))
      )
    })
  }, [stamps.sellos, query, catFilter])

  if (!open) return null

  const startDrag = (e: React.MouseEvent) => {
    dragRef.current = { sx: e.clientX, sy: e.clientY, ox: pos.x, oy: pos.y }
    const onMove = (ev: MouseEvent) => {
      if (!dragRef.current) return
      const nx = Math.max(
        12,
        Math.min(window.innerWidth - 400, dragRef.current.ox + ev.clientX - dragRef.current.sx),
      )
      const ny = Math.max(
        54,
        Math.min(window.innerHeight - 160, dragRef.current.oy + ev.clientY - dragRef.current.sy),
      )
      setPos({ x: nx, y: ny })
    }
    const onUp = () => {
      dragRef.current = null
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const handleCreateStamp = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newName.trim()) return
    const id = addStamp({
      nombre: newName.trim(),
      categoria: newCat.trim() || 'Personalizado',
      ancho_m: Math.max(2, newW),
      largo_m: Math.max(2, newL),
      altura_m: Math.max(1, newH),
      forma: newForma,
      hueco_ratio: newForma === 'patio' || newForma === 'anillo' ? 0.45 : undefined,
      color: '#38BDF8',
      asset_ref: newAsset.trim(),
      asset_state: newAsset.trim() ? 'real_en_motor' : 'placeholder',
      tags: [],
      notas: '',
    })
    setNewName('')
    setNewAsset('')
    setShowCreateForm(false)
    setActiveStampId(id)
    showToast(`Sello creado y listo para colocar en el plano.`, 'ok')
  }

  const renderPreviewSvg = (s: BuildingStamp) => {
    const color = s.color || '#E5A93C'
    if (s.poligono_local && s.poligono_local.length >= 3) {
      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      for (const [x, y] of s.poligono_local) {
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
      }
      const w = Math.max(1, maxX - minX)
      const h = Math.max(1, maxY - minY)
      const pts = s.poligono_local.map(([x, y]) => `${x},${-y}`).join(' ')
      return (
        <svg viewBox={`${minX - w * 0.12} ${-(maxY + h * 0.12)} ${w * 1.24} ${h * 1.24}`} className="w-11 h-11">
          <polygon points={pts} fill={color} fillOpacity={0.3} stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" />
        </svg>
      )
    }
    const maxDim = Math.max(s.ancho_m, s.largo_m, 1)
    const rw = (s.ancho_m / maxDim) * 32
    const rh = (s.largo_m / maxDim) * 32
    return (
      <svg viewBox="-22 -22 44 44" className="w-11 h-11">
        {s.forma === 'circulo' || s.forma === 'anillo' ? (
          <>
            <ellipse cx={0} cy={0} rx={rw / 2} ry={rh / 2} fill={color} fillOpacity={0.3} stroke={color} strokeWidth={1.6} />
            {s.forma === 'anillo' && (
              <ellipse cx={0} cy={0} rx={(rw / 2) * 0.55} ry={(rh / 2) * 0.55} fill="#0E1117" stroke={color} strokeWidth={1.2} />
            )}
          </>
        ) : (
          <>
            <rect x={-rw / 2} y={-rh / 2} width={rw} height={rh} fill={color} fillOpacity={0.3} stroke={color} strokeWidth={1.6} />
            {s.forma === 'patio' && (
              <rect x={(-rw / 2) * 0.45} y={(-rh / 2) * 0.45} width={rw * 0.45} height={rh * 0.45} fill="#0E1117" stroke={color} strokeWidth={1.2} />
            )}
          </>
        )}
      </svg>
    )
  }

  return (
    <div
      style={{ left: pos.x, top: pos.y }}
      className="fixed z-40 w-[392px] max-h-[78vh] dark-card border border-[#2F394D] shadow-[0_20px_50px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden"
    >
      {/* Header arrastrable */}
      <div
        onMouseDown={startDrag}
        className="px-3 py-2 bg-[#10141C] border-b border-[#242C3B] flex items-center justify-between cursor-move select-none"
      >
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#EDF0F5]">
          <GripHorizontal className="w-3.5 h-3.5 text-[#647088]" />
          <Stamp className="w-3.5 h-3.5 text-[#F0BA52]" />
          <span>{t('Catálogo de Sellos (1:1 m)', 'Stamp Catalog (1:1 m)')}</span>
        </div>
        <button
          onClick={() => setOpen(false)}
          className="p-1 text-[#94A0B8] hover:text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Acciones y filtros */}
      <div className="p-2.5 bg-[#0E1117] border-b border-[#232B3A] space-y-2">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-[#647088] absolute left-2 top-1/2 -translate-y-1/2" />
            <NeoInput
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('Buscar sello o asset...', 'Search stamp or asset...')}
              className="pl-7 text-[11px]"
            />
          </div>
          <NeoButton
            size="sm"
            variant="secondary"
            onClick={() => setShowCreateForm((v) => !v)}
            title={t('Crear sello manual', 'Create manual stamp')}
          >
            <Plus className="w-3.5 h-3.5" />
            {t('Nuevo', 'New')}
          </NeoButton>
        </div>

        <div className="flex items-center gap-1.5 justify-between">
          <NeoSelect
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="text-[11px] flex-1"
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </NeoSelect>
          <NeoButton
            size="sm"
            variant="ghost"
            onClick={() => {
              const added = loadCityCadPresetStamps()
              showToast(
                added > 0
                  ? `${added} sellos base de CityCad agregados al catálogo.`
                  : 'Todos los sellos base de CityCad ya están cargados.',
                'info',
              )
            }}
            title="Cargar catálogo base verificado de CityCad"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#E5A93C]" />
            Presets CityCad
          </NeoButton>
        </div>

        {activeStampId && (
          <div className="flex items-center justify-between gap-2 bg-[#161B24] border border-[#E5A93C]/50 px-2.5 py-1.5 text-[11px]">
            <span className="text-[#F0BA52] font-semibold flex items-center gap-1">
              <RotateCw className="w-3 h-3" />
              Rotación al colocar: {stampRotationDeg}°
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setStampRotationDeg(stampRotationDeg - 15)}
                className="px-1.5 py-0.5 bg-[#0E1117] border border-[#2A3242] hover:border-[#E5A93C] cursor-pointer"
              >
                -15°
              </button>
              <button
                onClick={() => setStampRotationDeg(0)}
                className="px-1.5 py-0.5 bg-[#0E1117] border border-[#2A3242] hover:border-[#E5A93C] cursor-pointer"
              >
                0°
              </button>
              <button
                onClick={() => setStampRotationDeg(stampRotationDeg + 15)}
                className="px-1.5 py-0.5 bg-[#0E1117] border border-[#2A3242] hover:border-[#E5A93C] cursor-pointer"
              >
                +15°
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Formulario rápido de creación */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateStamp}
          className="p-2.5 bg-[#121721] border-b border-[#2A3242] space-y-2 text-[11px]"
        >
          <div className="grid grid-cols-2 gap-1.5">
            <NeoInput
              placeholder="Nombre del sello"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <NeoInput
              placeholder="Categoría"
              value={newCat}
              onChange={(e) => setNewCat(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            <NeoInput
              type="number"
              min={2}
              value={newW}
              onChange={(e) => setNewW(Number(e.target.value) || 2)}
              title="Ancho (m)"
            />
            <NeoInput
              type="number"
              min={2}
              value={newL}
              onChange={(e) => setNewL(Number(e.target.value) || 2)}
              title="Largo (m)"
            />
            <NeoInput
              type="number"
              min={1}
              value={newH}
              onChange={(e) => setNewH(Number(e.target.value) || 1)}
              title="Altura (m)"
            />
            <NeoSelect
              value={newForma}
              onChange={(e) => setNewForma(e.target.value as BuildingShape)}
            >
              <option value="rect">Rect</option>
              <option value="circulo">Círculo</option>
              <option value="patio">Patio</option>
              <option value="anillo">Anillo</option>
            </NeoSelect>
          </div>
          <div className="flex items-center gap-1.5">
            <NeoInput
              placeholder="Blueprint / Asset (ej. BP_CB16)"
              value={newAsset}
              onChange={(e) => setNewAsset(e.target.value)}
              className="flex-1"
            />
            <NeoButton size="sm" variant="primary" type="submit">
              Guardar Sello
            </NeoButton>
          </div>
        </form>
      )}

      {/* Lista de sellos */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
        {filtered.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#647088] space-y-2">
            <p>No hay sellos en este filtro.</p>
            <p className="text-[11px]">
              Pulsa <b>Presets CityCad</b> o selecciona un edificio en el plano y elige <b>Guardar como sello</b>.
            </p>
          </div>
        ) : (
          filtered.map((s) => {
            const isActive = activeStampId === s.id
            return (
              <div
                key={s.id}
                className={`p-2 border flex items-center gap-2.5 transition-colors ${
                  isActive
                    ? 'bg-[#211B11] border-[#E5A93C]'
                    : 'bg-[#0E1117] border-[#242C3B] hover:border-[#3A475E]'
                }`}
              >
                <div className="shrink-0 bg-[#07090D] border border-[#1E2532] flex items-center justify-center">
                  {renderPreviewSvg(s)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[#EDF0F5] truncate">{s.nombre}</div>
                  <div className="text-[10px] font-mono-tech text-[#94A0B8]">
                    {s.ancho_m}×{s.largo_m}m · H {s.altura_m}m · {s.forma}
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className="text-[9px] text-[#647088] truncate">{s.categoria}</span>
                    {s.asset_ref && (
                      <span className="text-[9px] font-mono-tech px-1 bg-[#161B24] border border-[#2A3242] text-[#38BDF8] truncate">
                        {s.asset_ref}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <NeoButton
                    size="sm"
                    variant={isActive ? 'primary' : 'secondary'}
                    onClick={() => setActiveStampId(isActive ? null : s.id)}
                  >
                    {isActive ? 'Activo' : 'Colocar'}
                  </NeoButton>
                  <button
                    onClick={() => deleteStamp(s.id)}
                    className="p-1.5 text-[#647088] hover:text-[#FB7185] cursor-pointer"
                    title="Eliminar sello"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
