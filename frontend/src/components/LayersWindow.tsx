import React, { useMemo, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  FolderTree,
  GripHorizontal,
  Image as ImageIcon,
  Layers,
  Lock,
  Search,
  Unlock,
  X,
} from 'lucide-react'
import { desktopApi } from '../api/bridge'
import { getBackdropUrl } from '../canvas/assetLoader'
import { buildingCentroid, computeDistrictHierarchy } from '../canvas/coords'
import { useT } from '../i18n/useT'
import { useEditorStore } from '../store/useEditorStore'
import { BACKDROP_PRESETS, POI_TYPE_COLORS } from '../theme/palettes'
import type {
  BackdropPreset,
  LayerLock,
  LayerVisibility,
} from '../types/masterplan'
import { NeoButton, NeoInput } from './ui/NeoPrimitives'

const LAYER_ROWS: Array<{
  key: keyof LayerVisibility
  lockKey?: keyof LayerLock
  labelEs: string
  labelEn: string
  descEs: string
  descEn: string
}> = [
  { key: 'backdrop', labelEs: 'Fondo 2D', labelEn: '2D Backdrop', descEs: 'Imagen atmosférica base del mapa', descEn: 'Base atmospheric map image' },
  { key: 'cadOverlay', labelEs: 'Calco CAD (.DXF)', labelEn: 'CAD Underlay (.DXF)', descEs: 'Vectores originales apagables de referencia', descEn: 'Toggleable reference CAD vectors' },
  { key: 'grid', labelEs: 'Grilla metros', labelEn: 'Meter Grid', descEs: 'Retícula y cotas en metros reales', descEn: 'Grid and labels in real meters' },
  { key: 'districts', lockKey: 'districts', labelEs: 'Distritos', labelEn: 'Districts', descEs: 'Zonas y polígonos maestros', descEn: 'Zones and master polygons' },
  { key: 'landscape', lockKey: 'landscape', labelEs: 'Paisaje / Agua', labelEn: 'Landscape / Water', descEs: 'Áreas verdes, fuentes, lagos y plazas', descEn: 'Parks, fountains, lakes, and plazas' },
  { key: 'roads', lockKey: 'roads', labelEs: 'Caminos y Rutas', labelEn: 'Paths & Routes', descEs: 'Bulevares, vías rápidas y accesos', descEn: 'Boulevards, fast lanes, and access ways' },
  { key: 'buildings', lockKey: 'buildings', labelEs: 'Edificios y Bloques', labelEn: 'Buildings & Blocks', descEs: 'Huellas 2D y techos', descEn: '2D footprints and roofs' },
  { key: 'pois', lockKey: 'pois', labelEs: 'Hitos / POIs', labelEn: 'Landmarks / POIs', descEs: 'Eventos narrativos y spawns', descEn: 'Events, landmarks, and spawns' },
  { key: 'labels', labelEs: 'Etiquetas e IDs', labelEn: 'Labels & IDs', descEs: 'Identificadores sobre el plano', descEn: 'Identifiers on the map' },
]

export const LayersWindow: React.FC = () => {
  const t = useT()
  const open = useEditorStore((s) => s.layersWindowOpen)
  const tab = useEditorStore((s) => s.layersWindowTab)
  const setTab = useEditorStore((s) => s.setLayersWindowTab)
  const setOpen = useEditorStore((s) => s.setLayersWindowOpen)

  const projectPath = useEditorStore((s) => s.projectPath)
  const projectIndex = useEditorStore((s) => s.projectIndex)
  const districts = useEditorStore((s) => s.districts)
  const roads = useEditorStore((s) => s.roads)
  const landscape = useEditorStore((s) => s.landscape)
  const events = useEditorStore((s) => s.events)
  const selected = useEditorStore((s) => s.selected)
  const layerVisibility = useEditorStore((s) => s.layerVisibility)
  const layerLock = useEditorStore((s) => s.layerLock)

  const toggleLayerVisibility = useEditorStore((s) => s.toggleLayerVisibility)
  const toggleLayerLock = useEditorStore((s) => s.toggleLayerLock)
  const cadOverlay = useEditorStore((s) => s.cadOverlay)
  const toggleCadOverlayLayer = useEditorStore((s) => s.toggleCadOverlayLayer)
  const setCadOverlayLayerOpacity = useEditorStore((s) => s.setCadOverlayLayerOpacity)
  const setAllCadOverlayLayersVisible = useEditorStore((s) => s.setAllCadOverlayLayersVisible)
  const setCadImportModalOpen = useEditorStore((s) => s.setCadImportModalOpen)
  const setSelected = useEditorStore((s) => s.setSelected)
  const focusAt = useEditorStore((s) => s.focusAt)
  const updateProjectSettings = useEditorStore((s) => s.updateProjectSettings)
  const setCustomBackdropDataUrl = useEditorStore((s) => s.setCustomBackdropDataUrl)
  const showToast = useEditorStore((s) => s.showToast)

  const [pos, setPos] = useState({ x: 252, y: 74 })
  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null)
  const [query, setQuery] = useState('')
  const [expandedDistricts, setExpandedDistricts] = useState<Record<string, boolean>>({})

  const ambientacion = projectIndex?.ambientacion ?? {
    fondo_preset: 'estepa_fria' as BackdropPreset,
    fondo_opacidad: 0.45,
    fondo_ruta_personalizada: '',
  }

  const districtHierarchy = useMemo(() => computeDistrictHierarchy(districts), [districts])
  const orderedDistricts = useMemo(() => {
    const byId = new Map(districts.map((d) => [d.meta.id, d]))
    return districtHierarchy.orderedIds
      .map((id) => byId.get(id))
      .filter((d): d is (typeof districts)[number] => Boolean(d))
  }, [districtHierarchy.orderedIds, districts])

  const counts: Record<keyof LayerVisibility, string> = useMemo(() => {
    const totalBuildings = districts.reduce((acc, d) => acc + d.geometry.edificios.length, 0)
    return {
      backdrop: ambientacion.fondo_preset === 'ninguno' ? 'OFF' : '1',
      cadOverlay:
        cadOverlay.layers.length > 0
          ? `${cadOverlay.layers.filter((l) => l.visible).length}/${cadOverlay.layers.length}`
          : '0',
      grid: 'AUTO',
      districts: String(districts.length),
      landscape: String(landscape.zonas.length),
      roads: String(roads.caminos.length),
      buildings: String(totalBuildings),
      pois: String(events.pois.length),
      labels: 'LOD',
    }
  }, [ambientacion.fondo_preset, cadOverlay.layers, districts, events.pois.length, landscape.zonas.length, roads.caminos.length])

  if (!open) return null

  const startDrag = (e: React.MouseEvent) => {
    dragRef.current = { sx: e.clientX, sy: e.clientY, ox: pos.x, oy: pos.y }
    const onMove = (ev: MouseEvent) => {
      if (!dragRef.current) return
      const nx = Math.max(12, Math.min(window.innerWidth - 380, dragRef.current.ox + ev.clientX - dragRef.current.sx))
      const ny = Math.max(54, Math.min(window.innerHeight - 160, dragRef.current.oy + ev.clientY - dragRef.current.sy))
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

  const handleImportBackdrop = async () => {
    if (!projectPath) return
    try {
      const picked = await desktopApi.pickImage('Elegir imagen de fondo 2D')
      if (!picked.path) return
      const res = await desktopApi.importCustomBackdrop(projectPath, picked.path)
      setCustomBackdropDataUrl(res.data_url)
      useEditorStore.setState({ projectIndex: res.index })
      showToast('Fondo personalizado guardado en referencias_cad/', 'ok')
    } catch (e) {
      showToast((e as Error).message, 'err')
    }
  }

  const q = query.trim().toLowerCase()

  return (
    <div
      style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
      className="fixed z-40 w-[370px] h-[540px] dark-card flex flex-col overflow-hidden border border-[#394459] shadow-[0_20px_50px_rgba(0,0,0,0.75)]"
    >
      {/* Barra de título arrastrable */}
      <div
        onMouseDown={startDrag}
        className="h-9 shrink-0 bg-gradient-to-b from-[#202735] to-[#151A24] border-b border-[#2A3242] px-3 flex items-center justify-between cursor-grab active:cursor-grabbing select-none"
      >
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#EDF0F5]">
          <GripHorizontal className="w-3.5 h-3.5 text-[#E5A93C]" />
          <span>{t('Gestor de Escena y Capas', 'Scene & Layer Manager')}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setPos({ x: 252, y: 74 })}
            title={t('Posicionar a la izquierda', 'Dock left')}
            className="text-[10px] font-mono-tech px-1.5 py-0.5 bg-[#0E1117] border border-[#2A3242] text-[#94A0B8] hover:text-white cursor-pointer"
          >
            {t('IZQ', 'L')}
          </button>
          <button
            onClick={() => setPos({ x: Math.max(252, window.innerWidth - 710), y: 74 })}
            title={t('Posicionar a la derecha', 'Dock right')}
            className="text-[10px] font-mono-tech px-1.5 py-0.5 bg-[#0E1117] border border-[#2A3242] text-[#94A0B8] hover:text-white cursor-pointer"
          >
            {t('DER', 'R')}
          </button>
          <button
            onClick={() => setOpen(false)}
            title={t('Cerrar (L)', 'Close (L)')}
            className="p-1 text-[#94A0B8] hover:text-[#F43F5E] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 border-b border-[#2A3242] bg-[#0E1117]">
        <button
          onClick={() => setTab('layers')}
          className={`py-2 text-[11px] font-semibold flex items-center justify-center gap-1.5 border-b-2 cursor-pointer ${
            tab === 'layers'
              ? 'border-[#E5A93C] text-[#F0BA52] bg-[#161B24]'
              : 'border-transparent text-[#94A0B8] hover:text-[#EDF0F5]'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          {t('Capas', 'Layers')}
        </button>
        <button
          onClick={() => setTab('tree')}
          className={`py-2 text-[11px] font-semibold flex items-center justify-center gap-1.5 border-b-2 cursor-pointer ${
            tab === 'tree'
              ? 'border-[#E5A93C] text-[#F0BA52] bg-[#161B24]'
              : 'border-transparent text-[#94A0B8] hover:text-[#EDF0F5]'
          }`}
        >
          <FolderTree className="w-3.5 h-3.5" />
          {t('Árbol', 'Tree')}
        </button>
        <button
          onClick={() => setTab('backdrop')}
          className={`py-2 text-[11px] font-semibold flex items-center justify-center gap-1.5 border-b-2 cursor-pointer ${
            tab === 'backdrop'
              ? 'border-[#E5A93C] text-[#F0BA52] bg-[#161B24]'
              : 'border-transparent text-[#94A0B8] hover:text-[#EDF0F5]'
          }`}
        >
          <ImageIcon className="w-3.5 h-3.5" />
          {t('Fondo 2D', '2D Backdrop')}
        </button>
      </div>

      {/* Contenido */}
      {tab === 'layers' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {LAYER_ROWS.map((row) => {
            const visible = layerVisibility[row.key]
            const locked = row.lockKey ? layerLock[row.lockKey] : false
            return (
              <div
                key={row.key}
                className="flex items-center justify-between gap-3 bg-[#0E1117] border border-[#242C3B] px-3 py-2 hover:border-[#394459]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-[#EDF0F5]">
                      {t(row.labelEs, row.labelEn)}
                    </span>
                    <span className="text-[10px] font-mono-tech px-1.5 py-0.2 bg-[#171C26] border border-[#2A3242] text-[#94A0B8]">
                      {counts[row.key]}
                    </span>
                  </div>
                  <div className="text-[10px] text-[#647088] truncate">{t(row.descEs, row.descEn)}</div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => toggleLayerVisibility(row.key)}
                    className={`p-1.5 border cursor-pointer ${
                      visible
                        ? 'bg-[#171C26] border-[#2E3748] text-[#EDF0F5] hover:border-[#E5A93C]'
                        : 'bg-[#0B0D11] border-[#1F2532] text-[#4F5A70]'
                    }`}
                    title={visible ? 'Ocultar capa' : 'Mostrar capa'}
                  >
                    {visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>
                  {row.lockKey && (
                    <button
                      onClick={() => toggleLayerLock(row.lockKey!)}
                      className={`p-1.5 border cursor-pointer ${
                        locked
                          ? 'bg-[#3D1520] border-[#F43F5E]/60 text-[#FDA4AF]'
                          : 'bg-[#171C26] border-[#2E3748] text-[#647088] hover:text-[#EDF0F5]'
                      }`}
                      title={locked ? 'Desbloquear capa' : 'Bloquear edición'}
                    >
                      {locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                    </button>
                  )}
                </div>
              </div>
            )
          })}

          {/* Subcapas individuales del Calco CAD (DXF) */}
          <div className="mt-3 pt-3 border-t border-[#232B3A] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#38BDF8]">
                Subcapas Calco CAD ({cadOverlay.layers.length})
              </div>
              <div className="flex items-center gap-1">
                {cadOverlay.layers.length > 0 && (
                  <>
                    <button
                      onClick={() => setAllCadOverlayLayersVisible(true)}
                      className="px-1.5 py-0.5 text-[10px] bg-[#161B24] border border-[#2A3242] text-[#94A0B8] hover:text-white cursor-pointer"
                    >
                      Todas
                    </button>
                    <button
                      onClick={() => setAllCadOverlayLayersVisible(false)}
                      className="px-1.5 py-0.5 text-[10px] bg-[#161B24] border border-[#2A3242] text-[#94A0B8] hover:text-white cursor-pointer"
                    >
                      Ninguna
                    </button>
                  </>
                )}
                <button
                  onClick={() => setCadImportModalOpen(true)}
                  className="px-1.5 py-0.5 text-[10px] bg-[#102230] border border-[#38BDF8]/60 text-[#38BDF8] hover:bg-[#173044] cursor-pointer"
                >
                  {cadOverlay.layers.length > 0 ? 'Re-importar' : 'Importar DXF'}
                </button>
              </div>
            </div>

            {cadOverlay.layers.length === 0 ? (
              <div className="text-[10px] text-[#647088] bg-[#0B0D11] border border-[#1E2532] px-2.5 py-2">
                Sin archivo DXF en <code>referencias_cad/</code>. Usa <b>Importar DXF</b> para auditar y cargar un calco.
              </div>
            ) : (
              <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
                {cadOverlay.layers.map((cl) => (
                  <div
                    key={cl.name}
                    className="flex items-center justify-between gap-2 bg-[#0B0D11] border border-[#1E2532] px-2 py-1 text-[10px]"
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <span
                        className="w-2 h-2 shrink-0"
                        style={{ backgroundColor: cl.color }}
                      />
                      <span className="font-mono-tech text-[#EDF0F5] truncate" title={cl.name}>
                        {cl.name}
                      </span>
                      <span className="text-[#647088] font-mono-tech shrink-0">
                        ({cl.items.length})
                      </span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      value={Math.round(cl.opacity * 100)}
                      onChange={(e) =>
                        setCadOverlayLayerOpacity(cl.name, Number(e.target.value) / 100)
                      }
                      className="w-14 accent-[#38BDF8]"
                      title={`Opacidad ${Math.round(cl.opacity * 100)}%`}
                    />
                    <button
                      onClick={() => toggleCadOverlayLayer(cl.name)}
                      className={`p-1 border cursor-pointer ${
                        cl.visible
                          ? 'bg-[#171C26] border-[#2E3748] text-[#38BDF8]'
                          : 'bg-[#080A0D] border-[#1B202C] text-[#4F5A70]'
                      }`}
                      title={cl.visible ? 'Apagar subcapa CAD' : 'Encender subcapa CAD'}
                    >
                      {cl.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'tree' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="p-2.5 border-b border-[#232B3A] bg-[#0E1117]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#647088] absolute left-2.5 top-2" />
              <NeoInput
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filtrar distrito, edificio, camino o POI..."
                className="pl-8"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {/* Distritos + Edificios anidados */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#647088]">
                Distritos y Bloques
              </div>
              {orderedDistricts.map((d) => {
                const depth = districtHierarchy.depthById[d.meta.id] ?? 0
                const matchingBuildings = d.geometry.edificios.filter(
                  (b) =>
                    !q ||
                    b.nombre.toLowerCase().includes(q) ||
                    b.id.toLowerCase().includes(q) ||
                    b.blueprint.toLowerCase().includes(q),
                )
                const districtMatches =
                  !q ||
                  d.meta.nombre.toLowerCase().includes(q) ||
                  d.meta.id.toLowerCase().includes(q)
                if (!districtMatches && matchingBuildings.length === 0) return null

                const isExpanded = Boolean(q) || (expandedDistricts[d.meta.id] ?? true)
                const isDistSelected =
                  selected?.kind === 'district' && selected.id === d.meta.id

                return (
                  <div
                    key={d.meta.id}
                    style={depth > 0 ? { marginLeft: `${Math.min(3, depth) * 12}px` } : undefined}
                    className={`border bg-[#0E1117] ${
                      depth > 0 ? 'border-[#2E3A4F] border-l-2 border-l-[#38BDF8]' : 'border-[#242C3B]'
                    }`}
                  >
                    <div
                      className={`flex items-center justify-between px-2 py-1.5 text-xs ${
                        isDistSelected ? 'bg-[#261E11] text-[#E5A93C]' : 'text-[#EDF0F5]'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <button
                          onClick={() =>
                            setExpandedDistricts((prev) => ({
                              ...prev,
                              [d.meta.id]: !isExpanded,
                            }))
                          }
                          className="p-0.5 text-[#94A0B8] hover:text-white cursor-pointer"
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          onClick={() => {
                            setSelected({ kind: 'district', id: d.meta.id })
                            if (d.meta.centroide?.length === 2) {
                              focusAt(d.meta.centroide[0], d.meta.centroide[1])
                            }
                          }}
                          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <span
                            className="w-2.5 h-2.5 shrink-0 border border-black/50"
                            style={{ backgroundColor: d.meta.color }}
                          />
                          <span className="truncate font-semibold">{d.meta.nombre}</span>
                          {depth > 0 && (
                            <span className="px-1 py-0 text-[8.5px] font-mono-tech bg-[#0D2230] text-[#38BDF8] border border-[#38BDF8]/50 shrink-0">
                              SUB
                            </span>
                          )}
                        </button>
                      </div>
                      <span className="text-[10px] font-mono-tech text-[#647088] shrink-0">
                        {d.geometry.edificios.length}ed
                      </span>
                    </div>

                    {isExpanded && matchingBuildings.length > 0 && (
                      <div className="border-t border-[#1D2432] pl-6 pr-2 py-1 space-y-1 bg-[#0B0D11]">
                        {matchingBuildings.map((b) => {
                          const isBSelected =
                            selected?.kind === 'building' && selected.id === b.id
                          return (
                            <button
                              key={b.id}
                              onClick={() => {
                                setSelected({
                                  kind: 'building',
                                  id: b.id,
                                  districtId: d.meta.id,
                                })
                                if (b.rect || (b.poligono && b.poligono.length > 0)) {
                                  const [bx, by] = buildingCentroid(b, projectIndex?.coordenadas)
                                  focusAt(bx, by)
                                }
                              }}
                              className={`w-full text-left px-2 py-1 text-[11px] flex items-center justify-between gap-2 border cursor-pointer ${
                                isBSelected
                                  ? 'bg-[#261E11] border-[#E5A93C] text-[#F0BA52]'
                                  : 'bg-[#12161E] border-[#1F2736] text-[#B4BED1] hover:border-[#394459]'
                              }`}
                            >
                              <span className="truncate">{b.nombre}</span>
                              <span className="text-[10px] font-mono-tech opacity-70 shrink-0">
                                {Math.round(b.altura_m)}m
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            {/* Entorno y Paisaje */}
            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#647088]">
                Entorno y Paisaje ({landscape.zonas.length})
              </div>
              {landscape.zonas
                .filter(
                  (z) =>
                    !q ||
                    z.nombre.toLowerCase().includes(q) ||
                    z.id.toLowerCase().includes(q),
                )
                .map((z) => {
                  const active = selected?.kind === 'landscape' && selected.id === z.id
                  return (
                    <button
                      key={z.id}
                      onClick={() => {
                        setSelected({ kind: 'landscape', id: z.id })
                        if (z.poligono[0]) focusAt(z.poligono[0][0], z.poligono[0][1])
                      }}
                      className={`w-full text-left px-2.5 py-1.5 text-xs border flex items-center justify-between gap-2 cursor-pointer ${
                        active
                          ? 'bg-[#0F261F] text-[#34D399] border-[#34D399]'
                          : 'bg-[#0E1117] text-[#CBD3E1] border-[#242C3B] hover:border-[#394459]'
                      }`}
                    >
                      <span className="truncate font-medium">{z.nombre}</span>
                      <span className="font-mono-tech text-[10px] text-[#647088]">
                        {z.tipo}
                      </span>
                    </button>
                  )
                })}
            </div>

            {/* Caminos */}
            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#647088]">
                Caminos ({roads.caminos.length})
              </div>
              {roads.caminos
                .filter(
                  (r) =>
                    !q ||
                    r.nombre.toLowerCase().includes(q) ||
                    r.id.toLowerCase().includes(q),
                )
                .map((r) => {
                  const active = selected?.kind === 'road' && selected.id === r.id
                  return (
                    <button
                      key={r.id}
                      onClick={() => {
                        setSelected({ kind: 'road', id: r.id })
                        if (r.puntos[0]) focusAt(r.puntos[0][0], r.puntos[0][1])
                      }}
                      className={`w-full text-left px-2.5 py-1.5 text-xs border flex items-center justify-between gap-2 cursor-pointer ${
                        active
                          ? 'bg-[#102230] text-[#38BDF8] border-[#38BDF8]'
                          : 'bg-[#0E1117] text-[#CBD3E1] border-[#242C3B] hover:border-[#394459]'
                      }`}
                    >
                      <span className="truncate font-medium">{r.nombre}</span>
                      <span className="font-mono-tech text-[10px] text-[#647088]">
                        {r.ancho_m}m
                      </span>
                    </button>
                  )
                })}
            </div>

            {/* POIs */}
            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#647088]">
                Hitos / POIs ({events.pois.length})
              </div>
              {events.pois
                .filter(
                  (p) =>
                    !q ||
                    p.nombre.toLowerCase().includes(q) ||
                    p.id.toLowerCase().includes(q),
                )
                .map((p) => {
                  const active = selected?.kind === 'poi' && selected.id === p.id
                  return (
                    <button
                      key={p.id}
                      onClick={() => {
                        setSelected({ kind: 'poi', id: p.id })
                        focusAt(p.x, p.y)
                      }}
                      className={`w-full text-left px-2.5 py-1.5 text-xs border flex items-center justify-between gap-2 cursor-pointer ${
                        active
                          ? 'bg-[#261E11] text-[#E5A93C] border-[#E5A93C]'
                          : 'bg-[#0E1117] text-[#CBD3E1] border-[#242C3B] hover:border-[#394459]'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{
                            backgroundColor: POI_TYPE_COLORS[p.tipo]?.color || '#E5A93C',
                          }}
                        />
                        <span className="truncate font-medium">{p.nombre}</span>
                      </span>
                      <span className="font-mono-tech text-[10px] uppercase text-[#647088]">
                        {p.tipo}
                      </span>
                    </button>
                  )
                })}
            </div>
          </div>
        </div>
      )}

      {tab === 'backdrop' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#EDF0F5]">
              Fondo atmosférico del plano
            </span>
            <NeoButton size="sm" variant="cyan" onClick={handleImportBackdrop}>
              Subir imagen...
            </NeoButton>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {BACKDROP_PRESETS.map((p) => {
              const active = ambientacion.fondo_preset === p.id
              const thumbUrl = getBackdropUrl(p.id)
              return (
                <button
                  key={p.id}
                  onClick={() => {
                    if (p.id === 'personalizado' && !ambientacion.fondo_ruta_personalizada) {
                      handleImportBackdrop()
                      return
                    }
                    updateProjectSettings({
                      ambientacion: { ...ambientacion, fondo_preset: p.id },
                    })
                  }}
                  className={`p-2 border text-left cursor-pointer space-y-1.5 ${
                    active
                      ? 'bg-[#261E11] border-[#E5A93C] text-[#F0BA52]'
                      : 'bg-[#0E1117] border-[#242C3B] text-[#CBD3E1] hover:border-[#394459]'
                  }`}
                >
                  {thumbUrl ? (
                    <img
                      src={thumbUrl}
                      alt={p.label}
                      className="w-full h-16 object-cover border border-black/50"
                    />
                  ) : (
                    <div className="w-full h-16 bg-[#0B0D11] border border-dashed border-[#313B4E] flex items-center justify-center text-[10px] font-mono-tech text-[#647088]">
                      {p.id === 'ninguno' ? 'SIN FONDO' : 'CUSTOM'}
                    </div>
                  )}
                  <div className="text-[11px] font-semibold truncate">{p.label}</div>
                </button>
              )
            })}
          </div>

          {ambientacion.fondo_preset !== 'ninguno' && (
            <div className="bg-[#0E1117] border border-[#242C3B] p-2.5 space-y-1.5">
              <div className="flex justify-between text-[11px] font-mono-tech text-[#94A0B8]">
                <span>Opacidad del fondo</span>
                <span className="text-[#E5A93C] font-bold">
                  {Math.round(ambientacion.fondo_opacidad * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={ambientacion.fondo_opacidad}
                onChange={(e) =>
                  updateProjectSettings({
                    ambientacion: {
                      ...ambientacion,
                      fondo_opacidad: Number(e.target.value),
                    },
                  })
                }
                className="w-full accent-[#E5A93C] cursor-pointer"
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
