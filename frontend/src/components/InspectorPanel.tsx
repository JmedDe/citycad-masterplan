import React, { useState } from 'react'
import { Copy, Image as ImageIcon, Plus, RotateCw, Stamp, Trash2 } from 'lucide-react'
import { desktopApi } from '../api/bridge'
import { getIconUrl } from '../canvas/assetLoader'
import { resolveCadPoints } from '../canvas/cadOps'
import {
  buildingAreaM2,
  buildingToCadPayload,
  computeTravelTimes,
  polygonAreaM2,
  polygonPerimeterM,
  polylineLengthMeters,
} from '../canvas/coords'
import { useEditorStore } from '../store/useEditorStore'
import { useLocale, useT } from '../i18n/useT'
import {
  ASSET_STATE_LABELS,
  BUILDING_SKINS,
  DISTRICT_SKINS,
  getBackdropPresets,
  getIconCatalog,
  LANDSCAPE_TYPE_STYLES,
  NARRATIVE_LABELS,
  NEO_DISTRICT_COLORS,
  PATTERN_LABELS,
  POI_TYPE_COLORS,
  ROAD_SKINS,
  ROAD_TYPE_STYLES,
} from '../theme/palettes'
import type {
  AssetState,
  BackdropPreset,
  BuildingEntity,
  BuildingSkinKey,
  CadPolygonPayload,
  DistrictSkinKey,
  IconKey,
  LandscapeType,
  NarrativeState,
  PatternType,
  PoiType,
  RoadSkinKey,
  RoadType,
} from '../types/masterplan'
import {
  NeoBadge,
  NeoButton,
  NeoInput,
  NeoSelect,
  NeoTextarea,
} from './ui/NeoPrimitives'

const IconPicker: React.FC<{
  value: IconKey
  onChange: (key: IconKey) => void
}> = ({ value, onChange }) => {
  const locale = useLocale()
  const t = useT()
  return (
  <div>
    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1.5">
      {t('Icono / Look arquitectónico', 'Icon / Architectural look')}
    </label>
    <div className="grid grid-cols-3 gap-1.5">
      {getIconCatalog(locale).map((item) => {
        const selected = value === item.key
        return (
          <button
            key={item.key || 'auto'}
            type="button"
            onClick={() => onChange(item.key)}
            title={item.label}
            className={`px-1.5 py-2 border flex flex-col items-center gap-1.5 cursor-pointer transition-colors ${
              selected
                ? 'bg-[#261E11] border-[#E5A93C] text-[#E5A93C]'
                : 'bg-[#0E1117] border-[#273041] text-[#94A0B8] hover:border-[#475569] hover:text-[#EDF0F5]'
            }`}
          >
            {item.key ? (
              <img
                src={getIconUrl(item.key)}
                alt={item.label}
                className="w-8 h-8 object-contain border border-[#253044] bg-[#0F141E]"
              />
            ) : (
              <div className="w-8 h-8 border border-dashed border-[#475569] flex items-center justify-center text-[10px] font-mono-tech">
                AUTO
              </div>
            )}
            <span className="text-[9.5px] leading-tight text-center font-medium">
              {item.label.split(' ')[0]}
            </span>
          </button>
        )
      })}
    </div>
  </div>
  )
}

export const InspectorPanel: React.FC = () => {
  const locale = useLocale()
  const t = useT()
  const projectPath = useEditorStore((s) => s.projectPath)
  const projectIndex = useEditorStore((s) => s.projectIndex)
  const districts = useEditorStore((s) => s.districts)
  const roads = useEditorStore((s) => s.roads)
  const landscape = useEditorStore((s) => s.landscape)
  const events = useEditorStore((s) => s.events)
  const narrativeArc = useEditorStore((s) => s.narrativeArc)
  const selected = useEditorStore((s) => s.selected)
  const selectedItems = useEditorStore((s) => s.selectedItems)
  const setSelected = useEditorStore((s) => s.setSelected)
  const setSelectedItems = useEditorStore((s) => s.setSelectedItems)
  const batchUpdateEntities = useEditorStore((s) => s.batchUpdateEntities)

  const [multiTypeFilter, setMultiTypeFilter] = useState<
    'all' | 'building' | 'road' | 'landscape' | 'district' | 'poi'
  >('all')

  const [cadRadius, setCadRadius] = useState(4)
  const [cadOffset, setCadOffset] = useState(6)
  const [arrayOpen, setArrayOpen] = useState(false)
  const [arrayMode, setArrayMode] = useState<'rect' | 'polar'>('rect')
  const [arrCols, setArrCols] = useState(3)
  const [arrRows, setArrRows] = useState(2)
  const [arrGapX, setArrGapX] = useState(8)
  const [arrGapY, setArrGapY] = useState(8)
  const [polarCount, setPolarCount] = useState(6)
  const [polarRadius, setPolarRadius] = useState(30)
  const [polarRotate, setPolarRotate] = useState(true)
  const [cadBusy, setCadBusy] = useState(false)

  const updateProjectSettings = useEditorStore((s) => s.updateProjectSettings)
  const setNarrativeArc = useEditorStore((s) => s.setNarrativeArc)
  const updateDistrictMeta = useEditorStore((s) => s.updateDistrictMeta)
  const updateDistrictNotes = useEditorStore((s) => s.updateDistrictNotes)
  const deleteDistrict = useEditorStore((s) => s.deleteDistrict)
  const applyDistrictCornerOp = useEditorStore((s) => s.applyDistrictCornerOp)
  const updateBuilding = useEditorStore((s) => s.updateBuilding)
  const deleteBuilding = useEditorStore((s) => s.deleteBuilding)
  const deleteSelected = useEditorStore((s) => s.deleteSelected)
  const convertBuildingRectToPolygon = useEditorStore(
    (s) => s.convertBuildingRectToPolygon,
  )
  const addBuildingCourtyard = useEditorStore((s) => s.addBuildingCourtyard)
  const removeBuildingCourtyard = useEditorStore((s) => s.removeBuildingCourtyard)
  const rotatePolygonBuilding = useEditorStore((s) => s.rotatePolygonBuilding)
  const applyBuildingFillet = useEditorStore((s) => s.applyBuildingFillet)
  const applyBuildingChamfer = useEditorStore((s) => s.applyBuildingChamfer)
  const applyBuildingSmooth = useEditorStore((s) => s.applyBuildingSmooth)
  const clearBuildingCadMod = useEditorStore((s) => s.clearBuildingCadMod)
  const bakeBuildingCadMod = useEditorStore((s) => s.bakeBuildingCadMod)
  const scaleBuilding = useEditorStore((s) => s.scaleBuilding)
  const mirrorBuildings = useEditorStore((s) => s.mirrorBuildings)
  const applyBuildingOffsetResult = useEditorStore((s) => s.applyBuildingOffsetResult)
  const applyBuildingCourtyardHoles = useEditorStore(
    (s) => s.applyBuildingCourtyardHoles,
  )
  const applyBooleanResultOnBuildings = useEditorStore(
    (s) => s.applyBooleanResultOnBuildings,
  )
  const createRectArrayBuildings = useEditorStore((s) => s.createRectArrayBuildings)
  const createPolarArrayBuildings = useEditorStore((s) => s.createPolarArrayBuildings)
  const alignSelectedBuildings = useEditorStore((s) => s.alignSelectedBuildings)
  const distributeSelectedBuildings = useEditorStore(
    (s) => s.distributeSelectedBuildings,
  )
  const duplicateSelected = useEditorStore((s) => s.duplicateSelected)
  const updateRoad = useEditorStore((s) => s.updateRoad)
  const applyRoadCurveOp = useEditorStore((s) => s.applyRoadCurveOp)
  const deleteRoad = useEditorStore((s) => s.deleteRoad)
  const updateLandscapeZone = useEditorStore((s) => s.updateLandscapeZone)
  const applyLandscapeCornerOp = useEditorStore((s) => s.applyLandscapeCornerOp)
  const deleteLandscapeZone = useEditorStore((s) => s.deleteLandscapeZone)
  const updatePoi = useEditorStore((s) => s.updatePoi)
  const deletePoi = useEditorStore((s) => s.deletePoi)
  const saveBuildingAsStamp = useEditorStore((s) => s.saveBuildingAsStamp)
  const setStampsWindowOpen = useEditorStore((s) => s.setStampsWindowOpen)
  const setCustomBackdropDataUrl = useEditorStore((s) => s.setCustomBackdropDataUrl)
  const showToast = useEditorStore((s) => s.showToast)

  if (!projectIndex) return null

  // 0. INSPECTOR MULTI-SELECCIÓN UNIFICADO ESTILO AUTOCAD (CTRL+1 PROPERTIES)
  if (selectedItems.length >= 2) {
    type EntityKind = 'building' | 'road' | 'landscape' | 'district' | 'poi'
    const KIND_LABELS: Record<EntityKind, string> = {
      building: 'Edificios',
      road: 'Caminos',
      landscape: 'Entorno / Paisaje',
      district: 'Distritos',
      poi: 'Hitos / POIs',
    }
    const countsByKind: Record<EntityKind, number> = {
      building: 0,
      road: 0,
      landscape: 0,
      district: 0,
      poi: 0,
    }
    for (const it of selectedItems) countsByKind[it.kind] += 1
    const presentKinds = (Object.keys(countsByKind) as EntityKind[]).filter(
      (k) => countsByKind[k] > 0,
    )
    const effectiveFilter: 'all' | EntityKind =
      presentKinds.length === 1
        ? presentKinds[0]
        : multiTypeFilter !== 'all' && countsByKind[multiTypeFilter] > 0
          ? multiTypeFilter
          : 'all'

    const filteredItems =
      effectiveFilter === 'all'
        ? selectedItems
        : selectedItems.filter((it) => it.kind === effectiveFilter)

    const VARIES = '__VARIES__'
    const commonVal = <T,>(vals: T[]): T | typeof VARIES => {
      if (vals.length === 0) return VARIES
      const first = vals[0]
      for (let i = 1; i < vals.length; i += 1) {
        if (vals[i] !== first) return VARIES
      }
      return first
    }

    const applyBatch = (patch: Record<string, unknown>) => {
      batchUpdateEntities(filteredItems, patch)
    }

    const resolvedBuildings = filteredItems
      .filter((it): it is { kind: 'building'; districtId: string; id: string } => it.kind === 'building')
      .map((ref) => {
        const d = districts.find((x) => x.meta.id === ref.districtId)
        const b = d?.geometry.edificios.find((x) => x.id === ref.id)
        return d && b ? { ref: { districtId: ref.districtId, id: ref.id }, b } : null
      })
      .filter((x): x is { ref: { districtId: string; id: string }; b: BuildingEntity } =>
        Boolean(x),
      )

    const resolvedRoads = filteredItems
      .filter((it) => it.kind === 'road')
      .map((it) => roads.caminos.find((r) => r.id === it.id))
      .filter((r): r is NonNullable<typeof r> => Boolean(r))

    const resolvedLandscape = filteredItems
      .filter((it) => it.kind === 'landscape')
      .map((it) => landscape.zonas.find((z) => z.id === it.id))
      .filter((z): z is NonNullable<typeof z> => Boolean(z))

    const resolvedDistricts = filteredItems
      .filter((it) => it.kind === 'district')
      .map((it) => districts.find((d) => d.meta.id === it.id))
      .filter((d): d is NonNullable<typeof d> => Boolean(d))

    const resolvedPois = filteredItems
      .filter((it) => it.kind === 'poi')
      .map((it) => events.pois.find((p) => p.id === it.id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p))

    const handleBoolean = async (op: 'union' | 'subtract' | 'intersect') => {
      if (resolvedBuildings.length < 2) return
      setCadBusy(true)
      try {
        const payloads = resolvedBuildings.map((it) =>
          buildingToCadPayload(it.b, projectIndex.coordenadas),
        )
        const res = await desktopApi.cadGeometryOp(
          op,
          op === 'subtract'
            ? { base: payloads[0], cutters: payloads.slice(1) }
            : { polygons: payloads },
        )
        const polys = (res.polygons as CadPolygonPayload[]) || []
        if (polys.length === 0) {
          showToast('La operación booleana resultó vacía (sin intersección/remanente).', 'info')
          return
        }
        applyBooleanResultOnBuildings(
          resolvedBuildings.map((it) => it.ref),
          polys,
          op === 'union' ? 'Unión' : op === 'subtract' ? 'Resta' : 'Intersección',
        )
      } catch (e) {
        showToast((e as Error).message, 'err')
      } finally {
        setCadBusy(false)
      }
    }

    // Valores comunes para propiedades compartidas en modo mixto
    const commonCotaAll = commonVal([
      ...resolvedBuildings.map((x) => x.b.cota_base_m),
      ...resolvedLandscape.map((z) => z.cota_m),
      ...resolvedRoads.map((r) => r.cota_m),
      ...resolvedPois.map((p) => p.cota_m),
    ])
    const commonNarrAll = commonVal([
      ...resolvedBuildings.map((x) => x.b.estado_narrativo),
      ...resolvedRoads.map((r) => r.estado_narrativo),
      ...resolvedDistricts.map((d) => d.meta.estado_narrativo),
      ...resolvedPois.map((p) => p.estado_narrativo),
    ])

    return (
      <aside className="w-80 shrink-0 dark-panel border-l border-[#2A3242] flex flex-col h-full overflow-y-auto p-3.5 space-y-3 z-10">
        {/* Cabecera estilo AutoCAD Properties */}
        <div className="space-y-2 border-b border-[#2A3242] pb-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <NeoBadge color="#E5A93C">{selectedItems.length} SELECCIONADOS</NeoBadge>
              <h2 className="font-bold text-xs uppercase tracking-wider text-[#EDF0F5] mt-1.5">
                Propiedades Múltiples
              </h2>
            </div>
            <div className="flex items-center gap-1.5">
              <NeoButton
                size="sm"
                variant="secondary"
                onClick={duplicateSelected}
                title="Duplicar selección (Ctrl+D)"
              >
                <Copy className="w-3.5 h-3.5" />
              </NeoButton>
              <NeoButton
                size="sm"
                variant="danger"
                onClick={deleteSelected}
                title="Eliminar selección (Supr)"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </NeoButton>
            </div>
          </div>

          {/* Selector de tipo de objeto estilo AutoCAD */}
          {presentKinds.length >= 2 && (
            <div className="flex items-center gap-1.5">
              <NeoSelect
                value={effectiveFilter}
                onChange={(e) =>
                  setMultiTypeFilter(
                    e.target.value as 'all' | 'building' | 'road' | 'landscape' | 'district' | 'poi',
                  )
                }
                className="flex-1 text-[11px]"
              >
                <option value="all">Todos ({selectedItems.length})</option>
                {presentKinds.map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABELS[k]} ({countsByKind[k]})
                  </option>
                ))}
              </NeoSelect>
              {effectiveFilter !== 'all' && (
                <NeoButton
                  size="sm"
                  variant="cyan"
                  onClick={() => setSelectedItems(filteredItems)}
                  title="Descartar los demás tipos y conservar solo este"
                >
                  Aislar
                </NeoButton>
              )}
            </div>
          )}
        </div>

        {/* Vista resumen mixta ("Todos") */}
        {effectiveFilter === 'all' && (
          <>
            <div className="flex flex-wrap gap-1.5 bg-[#0D1016] border border-[#232B3A] p-2.5">
              {presentKinds.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setMultiTypeFilter(k)}
                  className="px-2 py-1 text-[10.5px] font-mono-tech bg-[#141923] border border-[#2A3242] hover:border-[#38BDF8] text-[#EDF0F5] cursor-pointer"
                  title="Filtrar para editar en lote solo este tipo"
                >
                  {KIND_LABELS[k]}: <b className="text-[#E5A93C]">{countsByKind[k]}</b>
                </button>
              ))}
            </div>

            <div className="bg-[#0D1016] border border-[#232B3A] p-2.5 space-y-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#94A0B8]">
                Propiedades comunes en lote
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[9.5px] font-bold uppercase tracking-wider text-[#7D8BA3] mb-1">
                    Cota (m)
                  </label>
                  <NeoInput
                    type="number"
                    placeholder={commonCotaAll === VARIES ? '*VARÍA*' : ''}
                    value={commonCotaAll === VARIES ? '' : String(commonCotaAll)}
                    onChange={(e) => {
                      const val = Number(e.target.value)
                      if (Number.isFinite(val)) applyBatch({ cota_m: val })
                    }}
                  />
                </div>
                <div>
                  <label className="block text-[9.5px] font-bold uppercase tracking-wider text-[#7D8BA3] mb-1">
                    Estado narrativo
                  </label>
                  <NeoSelect
                    value={commonNarrAll === VARIES ? VARIES : String(commonNarrAll)}
                    onChange={(e) => {
                      if (e.target.value !== VARIES) {
                        applyBatch({ estado_narrativo: e.target.value as NarrativeState })
                      }
                    }}
                  >
                    {commonNarrAll === VARIES && <option value={VARIES}>*VARÍA*</option>}
                    {(Object.keys(NARRATIVE_LABELS) as NarrativeState[]).map((k) => (
                      <option key={k} value={k}>
                        {NARRATIVE_LABELS[k]}
                      </option>
                    ))}
                  </NeoSelect>
                </div>
              </div>
            </div>
          </>
        )}

        {/* Rama: ENTORNO / PAISAJE */}
        {effectiveFilter === 'landscape' && resolvedLandscape.length > 0 && (() => {
          const totalArea = resolvedLandscape.reduce(
            (acc, z) => acc + polygonAreaM2(resolveCadPoints(z.poligono, z.cad_mod, true)),
            0,
          )
          const totalPerim = resolvedLandscape.reduce(
            (acc, z) => acc + polygonPerimeterM(resolveCadPoints(z.poligono, z.cad_mod, true)),
            0,
          )
          const cTipo = commonVal(resolvedLandscape.map((z) => z.tipo))
          const cCota = commonVal(resolvedLandscape.map((z) => z.cota_m))
          return (
            <div className="space-y-3">
              <div className="bg-[#0D1016] border border-[#232B3A] p-2.5 text-[11px] font-mono-tech space-y-1">
                <div>
                  Área total:{' '}
                  <b className="text-[#34D399]">
                    {totalArea.toLocaleString('es-ES', { maximumFractionDigits: 1 })} m²
                  </b>{' '}
                  <span className="text-[#7D8BA3]">({(totalArea / 10000).toFixed(2)} ha)</span>
                </div>
                <div>
                  Perímetro suma: <b className="text-[#EDF0F5]">{totalPerim.toFixed(1)} m</b>
                </div>
              </div>
              <div className="bg-[#0D1016] border border-[#232B3A] p-2.5 space-y-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#34D399]">
                  Edición en lote ({resolvedLandscape.length} zonas)
                </div>
                <div>
                  <label className="block text-[9.5px] font-bold uppercase tracking-wider text-[#7D8BA3] mb-1">
                    Tipo de entorno
                  </label>
                  <NeoSelect
                    value={cTipo === VARIES ? VARIES : String(cTipo)}
                    onChange={(e) => {
                      if (e.target.value !== VARIES) {
                        applyBatch({ tipo: e.target.value as LandscapeType })
                      }
                    }}
                  >
                    {cTipo === VARIES && <option value={VARIES}>*VARÍA*</option>}
                    {(Object.keys(LANDSCAPE_TYPE_STYLES) as LandscapeType[]).map((k) => (
                      <option key={k} value={k}>
                        {LANDSCAPE_TYPE_STYLES[k].label}
                      </option>
                    ))}
                  </NeoSelect>
                </div>
                <div>
                  <label className="block text-[9.5px] font-bold uppercase tracking-wider text-[#7D8BA3] mb-1">
                    Cota (m)
                  </label>
                  <NeoInput
                    type="number"
                    placeholder={cCota === VARIES ? '*VARÍA*' : ''}
                    value={cCota === VARIES ? '' : String(cCota)}
                    onChange={(e) => {
                      const val = Number(e.target.value)
                      if (Number.isFinite(val)) applyBatch({ cota_m: val })
                    }}
                  />
                </div>
              </div>
            </div>
          )
        })()}

        {/* Rama: CAMINOS */}
        {effectiveFilter === 'road' && resolvedRoads.length > 0 && (() => {
          const totalLen = resolvedRoads.reduce((acc, r) => acc + polylineLengthMeters(r.puntos), 0)
          const t = computeTravelTimes(totalLen, projectIndex.movilidad)
          const cTipo = commonVal(resolvedRoads.map((r) => r.tipo))
          const cAncho = commonVal(resolvedRoads.map((r) => r.ancho_m))
          const cSkin = commonVal(resolvedRoads.map((r) => r.skin || ''))
          const cNarr = commonVal(resolvedRoads.map((r) => r.estado_narrativo))
          const cSkate = commonVal(resolvedRoads.map((r) => Boolean(r.skate_apto)))
          const cCerrado = commonVal(resolvedRoads.map((r) => Boolean(r.cerrado)))
          return (
            <div className="space-y-3">
              <div className="bg-[#0D1016] border border-[#232B3A] p-2.5 text-[11px] font-mono-tech space-y-1">
                <div>
                  Longitud total: <b className="text-[#38BDF8]">{totalLen.toFixed(1)} m</b>
                </div>
                <div className="text-[#94A0B8] text-[10px]">
                  Pie: {t.walk} · Rápido: {t.skate}
                </div>
              </div>
              <div className="bg-[#0D1016] border border-[#232B3A] p-2.5 space-y-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#38BDF8]">
                  Edición en lote ({resolvedRoads.length} caminos)
                </div>
                <div>
                  <label className="block text-[9.5px] font-bold uppercase tracking-wider text-[#7D8BA3] mb-1">
                    Tipología
                  </label>
                  <NeoSelect
                    value={cTipo === VARIES ? VARIES : String(cTipo)}
                    onChange={(e) => {
                      if (e.target.value !== VARIES) {
                        applyBatch({ tipo: e.target.value as RoadType })
                      }
                    }}
                  >
                    {cTipo === VARIES && <option value={VARIES}>*VARÍA*</option>}
                    {(Object.keys(ROAD_TYPE_STYLES) as RoadType[]).map((k) => (
                      <option key={k} value={k}>
                        {ROAD_TYPE_STYLES[k].label}
                      </option>
                    ))}
                  </NeoSelect>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[9.5px] font-bold uppercase tracking-wider text-[#7D8BA3] mb-1">
                      Ancho (m)
                    </label>
                    <NeoInput
                      type="number"
                      min={1}
                      placeholder={cAncho === VARIES ? '*VARÍA*' : ''}
                      value={cAncho === VARIES ? '' : String(cAncho)}
                      onChange={(e) => {
                        const val = Number(e.target.value)
                        if (Number.isFinite(val) && val > 0) applyBatch({ ancho_m: val })
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-[9.5px] font-bold uppercase tracking-wider text-[#7D8BA3] mb-1">
                      Estado
                    </label>
                    <NeoSelect
                      value={cNarr === VARIES ? VARIES : String(cNarr)}
                      onChange={(e) => {
                        if (e.target.value !== VARIES) {
                          applyBatch({ estado_narrativo: e.target.value as NarrativeState })
                        }
                      }}
                    >
                      {cNarr === VARIES && <option value={VARIES}>*VARÍA*</option>}
                      {(Object.keys(NARRATIVE_LABELS) as NarrativeState[]).map((k) => (
                        <option key={k} value={k}>
                          {NARRATIVE_LABELS[k]}
                        </option>
                      ))}
                    </NeoSelect>
                  </div>
                </div>
                <div>
                  <label className="block text-[9.5px] font-bold uppercase tracking-wider text-[#7D8BA3] mb-1">
                    Skin de pavimento
                  </label>
                  <NeoSelect
                    value={cSkin === VARIES ? VARIES : String(cSkin)}
                    onChange={(e) => {
                      if (e.target.value !== VARIES) {
                        applyBatch({ skin: e.target.value as RoadSkinKey })
                      }
                    }}
                  >
                    {cSkin === VARIES && <option value={VARIES}>*VARÍA*</option>}
                    {ROAD_SKINS.map((sk) => (
                      <option key={sk.key || 'auto'} value={sk.key}>
                        {sk.label}
                      </option>
                    ))}
                  </NeoSelect>
                </div>
                <div className="flex flex-col gap-1.5 text-[11px] text-[#CBD3E1]">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cSkate === true}
                      onChange={(e) => applyBatch({ skate_apto: e.target.checked })}
                      className="accent-[#38BDF8]"
                    />
                    Apto movilidad rápida {cSkate === VARIES && <span className="text-[#E5A93C] text-[9.5px]">(*VARÍA*)</span>}
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cCerrado === true}
                      onChange={(e) => applyBatch({ cerrado: e.target.checked })}
                      className="accent-[#E5A93C]"
                    />
                    Circuito cerrado {cCerrado === VARIES && <span className="text-[#E5A93C] text-[9.5px]">(*VARÍA*)</span>}
                  </label>
                </div>
              </div>
            </div>
          )
        })()}

        {/* Rama: EDIFICIOS (mantiene todas las herramientas CAD + edición en lote) */}
        {effectiveFilter === 'building' && resolvedBuildings.length > 0 && (() => {
          const totalArea = resolvedBuildings.reduce((acc, it) => acc + buildingAreaM2(it.b), 0)
          const cAlt = commonVal(resolvedBuildings.map((x) => x.b.altura_m))
          const cCota = commonVal(resolvedBuildings.map((x) => x.b.cota_base_m))
          const cNarr = commonVal(resolvedBuildings.map((x) => x.b.estado_narrativo))
          const cSkin = commonVal(resolvedBuildings.map((x) => x.b.skin || ''))
          return (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1 bg-[#0D1016] border border-[#232B3A] p-2">
                {resolvedBuildings.map(({ b }, idx) => (
                  <span
                    key={b.id}
                    className={`px-1.5 py-0.5 text-[10px] font-mono-tech border ${
                      idx === 0
                        ? 'bg-[#261E11] border-[#E5A93C] text-[#F0BA52]'
                        : 'bg-[#141923] border-[#2A3242] text-[#CBD3E1]'
                    }`}
                    title={idx === 0 ? 'Objeto base A (para Restar A−B)' : b.nombre}
                  >
                    {idx === 0 ? `A:${b.id}` : b.id}
                  </span>
                ))}
              </div>

              <div className="bg-[#0D1016] border border-[#232B3A] p-2.5 text-[10.5px] font-mono-tech text-[#94A0B8]">
                Huella suma: <b className="text-[#E5A93C]">{totalArea.toLocaleString('es-ES', { maximumFractionDigits: 1 })} m²</b>
              </div>

              <div className="bg-[#0D1016] border border-[#232B3A] p-2.5 space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#38BDF8]">
                  Propiedades en lote ({resolvedBuildings.length} bloques)
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[9.5px] font-bold uppercase tracking-wider text-[#7D8BA3] mb-1">
                      Altura (m)
                    </label>
                    <NeoInput
                      type="number"
                      min={1}
                      placeholder={cAlt === VARIES ? '*VARÍA*' : ''}
                      value={cAlt === VARIES ? '' : String(cAlt)}
                      onChange={(e) => {
                        const val = Number(e.target.value)
                        if (Number.isFinite(val) && val >= 1) applyBatch({ altura_m: val })
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-[9.5px] font-bold uppercase tracking-wider text-[#7D8BA3] mb-1">
                      Cota (m)
                    </label>
                    <NeoInput
                      type="number"
                      placeholder={cCota === VARIES ? '*VARÍA*' : ''}
                      value={cCota === VARIES ? '' : String(cCota)}
                      onChange={(e) => {
                        const val = Number(e.target.value)
                        if (Number.isFinite(val)) applyBatch({ cota_m: val })
                      }}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[9.5px] font-bold uppercase tracking-wider text-[#7D8BA3] mb-1">
                      Estado
                    </label>
                    <NeoSelect
                      value={cNarr === VARIES ? VARIES : String(cNarr)}
                      onChange={(e) => {
                        if (e.target.value !== VARIES) {
                          applyBatch({ estado_narrativo: e.target.value as NarrativeState })
                        }
                      }}
                    >
                      {cNarr === VARIES && <option value={VARIES}>*VARÍA*</option>}
                      {(Object.keys(NARRATIVE_LABELS) as NarrativeState[]).map((k) => (
                        <option key={k} value={k}>
                          {NARRATIVE_LABELS[k]}
                        </option>
                      ))}
                    </NeoSelect>
                  </div>
                  <div>
                    <label className="block text-[9.5px] font-bold uppercase tracking-wider text-[#7D8BA3] mb-1">
                      Skin techo
                    </label>
                    <NeoSelect
                      value={cSkin === VARIES ? VARIES : String(cSkin)}
                      onChange={(e) => {
                        if (e.target.value !== VARIES) {
                          applyBatch({ skin: e.target.value as BuildingSkinKey })
                        }
                      }}
                    >
                      {cSkin === VARIES && <option value={VARIES}>*VARÍA*</option>}
                      {BUILDING_SKINS.map((sk) => (
                        <option key={sk.key || 'auto'} value={sk.key}>
                          {sk.label}
                        </option>
                      ))}
                    </NeoSelect>
                  </div>
                </div>
              </div>

              {resolvedBuildings.length >= 2 && (
                <>
                  <div className="bg-[#0D1016] border border-[#232B3A] p-2.5 space-y-2">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#E5A93C]">
                      Operaciones Booleanas CAD (Shapely)
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <NeoButton
                        size="sm"
                        variant="primary"
                        disabled={cadBusy}
                        onClick={() => handleBoolean('union')}
                      >
                        Unir
                      </NeoButton>
                      <NeoButton
                        size="sm"
                        variant="cyan"
                        disabled={cadBusy}
                        onClick={() => handleBoolean('subtract')}
                      >
                        Restar A−B
                      </NeoButton>
                      <NeoButton
                        size="sm"
                        variant="secondary"
                        disabled={cadBusy}
                        onClick={() => handleBoolean('intersect')}
                      >
                        Intersecar
                      </NeoButton>
                    </div>
                  </div>

                  <div className="bg-[#0D1016] border border-[#232B3A] p-2.5 space-y-2">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#94A0B8]">
                      Alineación CAD
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          ['left', 'Izq'],
                          ['centerX', 'Cen H'],
                          ['right', 'Der'],
                          ['top', 'Arr'],
                          ['centerY', 'Cen V'],
                          ['bottom', 'Aba'],
                        ] as const
                      ).map(([mode, lbl]) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => alignSelectedBuildings(mode)}
                          className="py-1 text-[10px] font-mono-tech bg-[#161B24] border border-[#2A3242] text-[#EDF0F5] hover:border-[#38BDF8] cursor-pointer"
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                    {resolvedBuildings.length >= 3 && (
                      <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-[#1D2432]">
                        <button
                          type="button"
                          onClick={() => distributeSelectedBuildings('x')}
                          className="py-1 text-[10px] font-mono-tech bg-[#161B24] border border-[#2A3242] text-[#34D399] hover:border-[#34D399] cursor-pointer"
                        >
                          Distribuir H
                        </button>
                        <button
                          type="button"
                          onClick={() => distributeSelectedBuildings('y')}
                          className="py-1 text-[10px] font-mono-tech bg-[#161B24] border border-[#2A3242] text-[#34D399] hover:border-[#34D399] cursor-pointer"
                        >
                          Distribuir V
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="bg-[#0D1016] border border-[#232B3A] p-2.5 space-y-2">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#94A0B8]">
                      Simetría (Mirror) del grupo
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <NeoButton
                        size="sm"
                        variant="secondary"
                        onClick={() => mirrorBuildings(resolvedBuildings.map((it) => it.ref), 'x', false)}
                      >
                        Espejo H
                      </NeoButton>
                      <NeoButton
                        size="sm"
                        variant="secondary"
                        onClick={() => mirrorBuildings(resolvedBuildings.map((it) => it.ref), 'y', false)}
                      >
                        Espejo V
                      </NeoButton>
                      <NeoButton
                        size="sm"
                        variant="ghost"
                        onClick={() => mirrorBuildings(resolvedBuildings.map((it) => it.ref), 'x', true)}
                      >
                        +Copia Espejo H
                      </NeoButton>
                      <NeoButton
                        size="sm"
                        variant="ghost"
                        onClick={() => mirrorBuildings(resolvedBuildings.map((it) => it.ref), 'y', true)}
                      >
                        +Copia Espejo V
                      </NeoButton>
                    </div>
                  </div>
                </>
              )}
            </div>
          )
        })()}

        {/* Rama: POIS */}
        {effectiveFilter === 'poi' && resolvedPois.length > 0 && (() => {
          const cTipo = commonVal(resolvedPois.map((p) => p.tipo))
          const cTens = commonVal(resolvedPois.map((p) => p.mood_tension))
          const cNarr = commonVal(resolvedPois.map((p) => p.estado_narrativo))
          const cCota = commonVal(resolvedPois.map((p) => p.cota_m))
          return (
            <div className="bg-[#0D1016] border border-[#232B3A] p-2.5 space-y-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#F43F5E]">
                Edición en lote ({resolvedPois.length} hitos)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[9.5px] font-bold uppercase tracking-wider text-[#7D8BA3] mb-1">
                    Tipo POI
                  </label>
                  <NeoSelect
                    value={cTipo === VARIES ? VARIES : String(cTipo)}
                    onChange={(e) => {
                      if (e.target.value !== VARIES) applyBatch({ tipo: e.target.value as PoiType })
                    }}
                  >
                    {cTipo === VARIES && <option value={VARIES}>*VARÍA*</option>}
                    {(Object.keys(POI_TYPE_COLORS) as PoiType[]).map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </NeoSelect>
                </div>
                <div>
                  <label className="block text-[9.5px] font-bold uppercase tracking-wider text-[#7D8BA3] mb-1">
                    Tensión (1–5)
                  </label>
                  <NeoInput
                    type="number"
                    min={1}
                    max={5}
                    placeholder={cTens === VARIES ? '*VARÍA*' : ''}
                    value={cTens === VARIES ? '' : String(cTens)}
                    onChange={(e) => {
                      const val = Math.max(1, Math.min(5, Number(e.target.value)))
                      if (Number.isFinite(val)) applyBatch({ mood_tension: val })
                    }}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[9.5px] font-bold uppercase tracking-wider text-[#7D8BA3] mb-1">
                    Estado
                  </label>
                  <NeoSelect
                    value={cNarr === VARIES ? VARIES : String(cNarr)}
                    onChange={(e) => {
                      if (e.target.value !== VARIES) {
                        applyBatch({ estado_narrativo: e.target.value as NarrativeState })
                      }
                    }}
                  >
                    {cNarr === VARIES && <option value={VARIES}>*VARÍA*</option>}
                    {(Object.keys(NARRATIVE_LABELS) as NarrativeState[]).map((k) => (
                      <option key={k} value={k}>
                        {NARRATIVE_LABELS[k]}
                      </option>
                    ))}
                  </NeoSelect>
                </div>
                <div>
                  <label className="block text-[9.5px] font-bold uppercase tracking-wider text-[#7D8BA3] mb-1">
                    Cota (m)
                  </label>
                  <NeoInput
                    type="number"
                    placeholder={cCota === VARIES ? '*VARÍA*' : ''}
                    value={cCota === VARIES ? '' : String(cCota)}
                    onChange={(e) => {
                      const val = Number(e.target.value)
                      if (Number.isFinite(val)) applyBatch({ cota_m: val })
                    }}
                  />
                </div>
              </div>
            </div>
          )
        })()}

        {/* Rama: DISTRITOS */}
        {effectiveFilter === 'district' && resolvedDistricts.length > 0 && (() => {
          const cNarr = commonVal(resolvedDistricts.map((d) => d.meta.estado_narrativo))
          const cTens = commonVal(resolvedDistricts.map((d) => d.meta.mood_tension))
          return (
            <div className="bg-[#0D1016] border border-[#232B3A] p-2.5 space-y-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#E5A93C]">
                Edición en lote ({resolvedDistricts.length} distritos)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[9.5px] font-bold uppercase tracking-wider text-[#7D8BA3] mb-1">
                    Estado narrativo
                  </label>
                  <NeoSelect
                    value={cNarr === VARIES ? VARIES : String(cNarr)}
                    onChange={(e) => {
                      if (e.target.value !== VARIES) {
                        applyBatch({ estado_narrativo: e.target.value as NarrativeState })
                      }
                    }}
                  >
                    {cNarr === VARIES && <option value={VARIES}>*VARÍA*</option>}
                    {(Object.keys(NARRATIVE_LABELS) as NarrativeState[]).map((k) => (
                      <option key={k} value={k}>
                        {NARRATIVE_LABELS[k]}
                      </option>
                    ))}
                  </NeoSelect>
                </div>
                <div>
                  <label className="block text-[9.5px] font-bold uppercase tracking-wider text-[#7D8BA3] mb-1">
                    Tensión (1–5)
                  </label>
                  <NeoInput
                    type="number"
                    min={1}
                    max={5}
                    placeholder={cTens === VARIES ? '*VARÍA*' : ''}
                    value={cTens === VARIES ? '' : String(cTens)}
                    onChange={(e) => {
                      const val = Math.max(1, Math.min(5, Number(e.target.value)))
                      if (Number.isFinite(val)) applyBatch({ mood_tension: val })
                    }}
                  />
                </div>
              </div>
              <div>
                <label className="block text-[9.5px] font-bold uppercase tracking-wider text-[#7D8BA3] mb-1">
                  Aplicar color a todos
                </label>
                <div className="flex flex-wrap gap-1">
                  {NEO_DISTRICT_COLORS.map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => applyBatch({ color: col })}
                      style={{ backgroundColor: col }}
                      className="w-5 h-5 border border-black/60 hover:scale-110 transition-transform cursor-pointer"
                    />
                  ))}
                </div>
              </div>
            </div>
          )
        })()}

        {/* Pie común */}
        <div className="pt-2 border-t border-[#232B3A] space-y-2">
          <div className="grid grid-cols-2 gap-1.5">
            <NeoButton size="sm" variant="secondary" onClick={duplicateSelected}>
              <Copy className="w-3 h-3" />
              Duplicar
            </NeoButton>
            <NeoButton size="sm" variant="ghost" onClick={() => setSelected(null)}>
              Limpiar selección
            </NeoButton>
          </div>
          <p className="text-[10px] text-[#647088] leading-snug">
            Usa <b className="text-[#94A0B8]">Shift/Ctrl+Clic</b> para añadir o quitar cualquier objeto. Si los valores difieren verás <b className="text-[#E5A93C]">*VARÍA*</b>.
          </p>
        </div>
      </aside>
    )
  }

  // 1. INSPECTOR DE DISTRITO
  if (selected?.kind === 'district') {
    const d = districts.find((x) => x.meta.id === selected.id)
    if (!d) return null
    const m = d.meta
    return (
      <aside className="w-80 shrink-0 dark-panel border-l border-[#2A3242] flex flex-col h-full overflow-y-auto p-3.5 space-y-3 z-10">
        <div className="flex items-center justify-between border-b border-[#2A3242] pb-2.5">
          <div>
            <NeoBadge color={m.color}>{m.id}</NeoBadge>
            <h2 className="font-bold text-xs uppercase tracking-wider text-[#EDF0F5] mt-1.5">
              Distrito
            </h2>
          </div>
          <NeoButton
            size="sm"
            variant="danger"
            onClick={() => deleteDistrict(m.id)}
            title="Eliminar distrito (con respaldo en .backups)"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </NeoButton>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
            Nombre
          </label>
          <NeoInput
            value={m.nombre}
            onChange={(e) => updateDistrictMeta(m.id, { nombre: e.target.value })}
          />
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
            Color semántico
          </label>
          <div className="flex flex-wrap gap-1.5 items-center">
            {NEO_DISTRICT_COLORS.map((hex) => (
              <button
                key={hex}
                onClick={() => updateDistrictMeta(m.id, { color: hex })}
                style={{ backgroundColor: hex }}
                className={`w-6 h-6 border border-black/60 cursor-pointer ${
                  m.color === hex ? 'ring-2 ring-offset-1 ring-offset-[#12151C] ring-white' : ''
                }`}
              />
            ))}
            <input
              type="color"
              value={m.color}
              onChange={(e) => updateDistrictMeta(m.id, { color: e.target.value })}
              className="w-7 h-6 border border-[#2A3242] bg-[#0D1016] cursor-pointer"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
              Trama
            </label>
            <NeoSelect
              value={m.trama}
              onChange={(e) =>
                updateDistrictMeta(m.id, { trama: e.target.value as PatternType })
              }
            >
              {Object.entries(PATTERN_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </NeoSelect>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
              Cota base (m)
            </label>
            <NeoInput
              type="number"
              step={0.5}
              value={m.cota_base_m}
              onChange={(e) =>
                updateDistrictMeta(m.id, { cota_base_m: Number(e.target.value) || 0 })
              }
            />
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
            Skin de superficie (Vista Atmosférico)
          </label>
          <NeoSelect
            value={m.skin || ''}
            onChange={(e) =>
              updateDistrictMeta(m.id, { skin: e.target.value as DistrictSkinKey })
            }
          >
            {DISTRICT_SKINS.map((sk) => (
              <option key={sk.key || 'none'} value={sk.key}>
                {sk.label}
              </option>
            ))}
          </NeoSelect>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
              Tensión ({m.mood_tension}/5)
            </label>
            <NeoSelect
              value={m.mood_tension}
              onChange={(e) =>
                updateDistrictMeta(m.id, { mood_tension: Number(e.target.value) })
              }
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  T{n}
                </option>
              ))}
            </NeoSelect>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
              Estado narrativo
            </label>
            <NeoSelect
              value={m.estado_narrativo}
              onChange={(e) =>
                updateDistrictMeta(m.id, {
                  estado_narrativo: e.target.value as NarrativeState,
                })
              }
            >
              {Object.entries(NARRATIVE_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </NeoSelect>
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
            Resumen para index.json
          </label>
          <NeoInput
            value={m.resumen}
            onChange={(e) => updateDistrictMeta(m.id, { resumen: e.target.value })}
          />
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
            Tags (separados por coma)
          </label>
          <NeoInput
            value={m.tags.join(', ')}
            onChange={(e) =>
              updateDistrictMeta(m.id, {
                tags: e.target.value
                  .split(',')
                  .map((t) => t.trim())
                  .filter(Boolean),
              })
            }
          />
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
            Activos / Blueprints vinculados
          </label>
          <NeoInput
            value={m.activos_vinculados.join(', ')}
            onChange={(e) =>
              updateDistrictMeta(m.id, {
                activos_vinculados: e.target.value
                  .split(',')
                  .map((t) => t.trim())
                  .filter(Boolean),
              })
            }
          />
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
            Notas (notas.md)
          </label>
          <NeoTextarea
            rows={5}
            value={d.notes}
            onChange={(e) => updateDistrictNotes(m.id, e.target.value)}
          />
        </div>

        <div className="bg-[#0D1016] border border-[#232B3A] p-2.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#94A0B8]">
              CAD 2D — Esquinas de distrito
            </span>
            {d.geometry.cad_mod && d.geometry.cad_mod.tipo !== 'none' && (
              <button
                type="button"
                onClick={() => applyDistrictCornerOp(m.id, 'bake', cadRadius)}
                className="px-1.5 py-0.5 text-[9.5px] font-mono-tech bg-[#1B2330] border border-[#38BDF8] text-[#38BDF8] cursor-pointer"
                title="Convertir la curva actual en vértices permanentes"
              >
                Hornear
              </button>
            )}
          </div>
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                ['none', 'Recto'],
                ['fillet', 'Fillet'],
                ['chamfer', 'Chaflán'],
                ['smooth', 'Suave'],
              ] as const
            ).map(([modTipo, lbl]) => {
              const active = (d.geometry.cad_mod?.tipo ?? 'none') === modTipo
              return (
                <button
                  key={modTipo}
                  type="button"
                  onClick={() =>
                    applyDistrictCornerOp(
                      m.id,
                      modTipo,
                      modTipo === 'smooth' ? 2 : cadRadius,
                    )
                  }
                  className={`py-1 text-[10px] font-mono-tech border cursor-pointer ${
                    active
                      ? 'bg-[#E5A93C] text-[#0B0D11] border-[#F5CA72] font-bold'
                      : 'bg-[#161B24] text-[#EDF0F5] border-[#2A3242] hover:border-[#E5A93C]'
                  }`}
                >
                  {lbl}
                </button>
              )
            })}
          </div>
          {d.geometry.cad_mod && d.geometry.cad_mod.tipo !== 'none' && (
            <div className="flex items-center gap-2 text-[10px] text-[#94A0B8]">
              <span className="shrink-0">
                {d.geometry.cad_mod.tipo === 'smooth'
                  ? 'Nivel (1–3):'
                  : d.geometry.cad_mod.tipo === 'chamfer'
                    ? 'Dist (m):'
                    : 'Radio (m):'}
              </span>
              <NeoInput
                type="number"
                min={d.geometry.cad_mod.tipo === 'smooth' ? 1 : 0.5}
                max={d.geometry.cad_mod.tipo === 'smooth' ? 3 : undefined}
                step={d.geometry.cad_mod.tipo === 'smooth' ? 1 : 1}
                value={d.geometry.cad_mod.valor}
                onChange={(e) => {
                  const v = Number(e.target.value)
                  if (!Number.isFinite(v)) return
                  if (d.geometry.cad_mod!.tipo !== 'smooth') setCadRadius(Math.max(0.5, v))
                  applyDistrictCornerOp(m.id, d.geometry.cad_mod!.tipo, v)
                }}
                className="w-20"
              />
            </div>
          )}
        </div>

        <div className="bg-[#0D1016] border border-[#232B3A] p-2.5 text-[11px] font-mono-tech text-[#94A0B8] space-y-1">
          {(() => {
            const resolvedPoly = resolveCadPoints(d.geometry.poligono, d.geometry.cad_mod, true)
            const liveArea =
              resolvedPoly.length >= 3
                ? polygonAreaM2(resolvedPoly)
                : m.area_m2
            const livePerim = polygonPerimeterM(resolvedPoly)
            return (
              <>
                <div>
                  Área:{' '}
                  <b className="text-[#EDF0F5]">
                    {liveArea.toLocaleString()} m² ({(liveArea / 10000).toFixed(2)} ha)
                  </b>
                </div>
                <div>
                  Perímetro: <b className="text-[#EDF0F5]">{livePerim.toLocaleString()} m</b>
                </div>
              </>
            )
          })()}
          <div>
            Edificios: <b className="text-[#EDF0F5]">{d.geometry.edificios.length}</b>
          </div>
          <div>
            Centroide: <b className="text-[#E5A93C]">{m.centroide.join(', ')} m</b>
          </div>
        </div>
      </aside>
    )
  }

  // 2. INSPECTOR DE EDIFICIO
  if (selected?.kind === 'building') {
    const d = districts.find((x) => x.meta.id === selected.districtId)
    const b = d?.geometry.edificios.find((x) => x.id === selected.id)
    if (!d || !b) return null
    const shapeLabel =
      b.forma === 'circulo'
        ? 'CÍRCULO'
        : b.forma === 'elipse'
          ? 'ELIPSE'
          : b.forma === 'patio'
            ? 'PATIO'
            : b.forma === 'anillo'
              ? 'ANILLO'
              : b.rect
                ? 'RECT'
                : 'POLÍGONO'
    const builtArea = buildingAreaM2(b)

    const handleOffset = async (keepOriginal: boolean) => {
      setCadBusy(true)
      try {
        const res = await desktopApi.cadGeometryOp('offset', {
          polygon: buildingToCadPayload(b, projectIndex.coordenadas),
          distance_m: cadOffset,
          join_style: 'mitre',
        })
        const polys = (res.polygons as CadPolygonPayload[]) || []
        if (polys.length === 0) {
          showToast('El offset negativo excede el ancho del edificio.', 'info')
          return
        }
        applyBuildingOffsetResult(d.meta.id, b.id, polys, keepOriginal)
      } catch (e) {
        showToast((e as Error).message, 'err')
      } finally {
        setCadBusy(false)
      }
    }

    const handleExactCourtyard = async () => {
      setCadBusy(true)
      try {
        const wing = Math.max(2, Math.abs(cadOffset) || 8)
        const res = await desktopApi.cadGeometryOp('courtyard_offset', {
          polygon: buildingToCadPayload(b, projectIndex.coordenadas),
          wing_width_m: wing,
        })
        const holes = (res.holes as number[][][]) || []
        if (holes.length === 0) {
          showToast(`El grosor de ala (${wing}m) es demasiado ancho para este edificio.`, 'info')
          return
        }
        applyBuildingCourtyardHoles(d.meta.id, b.id, holes)
      } catch (e) {
        showToast((e as Error).message, 'err')
      } finally {
        setCadBusy(false)
      }
    }
    return (
      <aside className="w-80 shrink-0 dark-panel border-l border-[#2A3242] flex flex-col h-full overflow-y-auto p-3.5 space-y-3 z-10">
        <div className="flex items-center justify-between border-b border-[#2A3242] pb-2.5">
          <div>
            <div className="flex items-center gap-1.5">
              <NeoBadge color="#E5A93C">{b.id}</NeoBadge>
              <NeoBadge color="#38BDF8">{shapeLabel}</NeoBadge>
            </div>
            <h2 className="font-bold text-xs uppercase tracking-wider text-[#EDF0F5] mt-1.5">
              Edificio / Bloque
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <NeoButton
              size="sm"
              variant="secondary"
              onClick={() => {
                const sid = saveBuildingAsStamp(d.meta.id, b.id)
                if (sid) {
                  setStampsWindowOpen(true)
                  showToast('Edificio guardado en Catálogo de Sellos.', 'ok')
                }
              }}
              title="Guardar edificio como sello reutilizable 1:1"
            >
              <Stamp className="w-3.5 h-3.5 text-[#F0BA52]" />
            </NeoButton>
            <NeoButton
              size="sm"
              variant="secondary"
              onClick={duplicateSelected}
              title="Duplicar edificio (Ctrl+D)"
            >
              <Copy className="w-3.5 h-3.5" />
            </NeoButton>
            <NeoButton
              size="sm"
              variant="danger"
              onClick={() => deleteBuilding(d.meta.id, b.id)}
              title="Eliminar edificio"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </NeoButton>
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
            Nombre
          </label>
          <NeoInput
            value={b.nombre}
            onChange={(e) => updateBuilding(d.meta.id, b.id, { nombre: e.target.value })}
          />
        </div>

        <IconPicker
          value={b.icono || ''}
          onChange={(icono) => updateBuilding(d.meta.id, b.id, { icono })}
        />

        <div className="bg-[#0D1016] border border-[#232B3A] p-2.5 space-y-1.5">
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#E5A93C]">
            Skin procedural de techo 2D
          </label>
          <NeoSelect
            value={b.skin || ''}
            onChange={(e) =>
              updateBuilding(d.meta.id, b.id, {
                skin: e.target.value as BuildingSkinKey,
              })
            }
          >
            {BUILDING_SKINS.map((sk) => (
              <option key={sk.key || 'auto'} value={sk.key}>
                {sk.label}
              </option>
            ))}
          </NeoSelect>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
              Tipo
            </label>
            <NeoInput
              value={b.tipo}
              onChange={(e) => updateBuilding(d.meta.id, b.id, { tipo: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
              Altura (m)
            </label>
            <NeoInput
              type="number"
              min={0}
              step={1}
              value={b.altura_m}
              onChange={(e) =>
                updateBuilding(d.meta.id, b.id, {
                  altura_m: Math.max(0, Number(e.target.value) || 0),
                })
              }
            />
          </div>
        </div>

        {b.rect ? (
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#94A0B8] mb-1">
                  Ancho (m)
                </label>
                <NeoInput
                  type="number"
                  min={2}
                  step={0.5}
                  value={b.rect.width}
                  onChange={(e) =>
                    updateBuilding(d.meta.id, b.id, {
                      rect: { ...b.rect!, width: Math.max(2, Number(e.target.value) || 2) },
                    })
                  }
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#94A0B8] mb-1">
                  Largo (m)
                </label>
                <NeoInput
                  type="number"
                  min={2}
                  step={0.5}
                  value={b.rect.height}
                  onChange={(e) =>
                    updateBuilding(d.meta.id, b.id, {
                      rect: { ...b.rect!, height: Math.max(2, Number(e.target.value) || 2) },
                    })
                  }
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#94A0B8] mb-1">
                  Rot (°)
                </label>
                <NeoInput
                  type="number"
                  step={5}
                  value={b.rect.rotation}
                  onChange={(e) =>
                    updateBuilding(d.meta.id, b.id, {
                      rect: { ...b.rect!, rotation: Number(e.target.value) || 0 },
                    })
                  }
                />
              </div>
            </div>
            <NeoButton
              size="sm"
              variant="cyan"
              className="w-full"
              onClick={() => convertBuildingRectToPolygon(d.meta.id, b.id)}
              title="Convierte el rectángulo en polígono libre editable vértice por vértice y con soporte para patios"
            >
              Convertir a polígono libre
            </NeoButton>
          </div>
        ) : (
          b.poligono && (
            <div className="bg-[#0D1016] border border-[#232B3A] p-2.5 space-y-2">
              <div className="flex items-center justify-between text-[10px] font-mono-tech text-[#94A0B8]">
                <span>
                  Vértices: <b className="text-[#EDF0F5]">{b.poligono.length}</b>
                </span>
                <span>
                  Patios: <b className="text-[#38BDF8]">{b.huecos?.length ?? 0}</b>
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase text-[#94A0B8] flex items-center gap-1 mr-auto">
                  <RotateCw className="w-3 h-3" />
                  Girar:
                </span>
                {[-15, 15, 90].map((deg) => (
                  <button
                    key={deg}
                    type="button"
                    onClick={() => rotatePolygonBuilding(d.meta.id, b.id, deg)}
                    className="px-2 py-0.5 text-[10px] font-mono-tech bg-[#161B24] border border-[#2A3242] text-[#EDF0F5] hover:border-[#E5A93C] cursor-pointer"
                  >
                    {deg > 0 ? `+${deg}°` : `${deg}°`}
                  </button>
                ))}
              </div>

              <div className="flex gap-1.5">
                <NeoButton
                  size="sm"
                  variant="secondary"
                  className="flex-1"
                  onClick={() => addBuildingCourtyard(d.meta.id, b.id)}
                >
                  <Plus className="w-3 h-3" />
                  Añadir patio interior
                </NeoButton>
                {(b.huecos?.length ?? 0) > 0 && (
                  <NeoButton
                    size="sm"
                    variant="danger"
                    onClick={() => removeBuildingCourtyard(d.meta.id, b.id)}
                    title="Eliminar último patio interior"
                  >
                    Quitar patio
                  </NeoButton>
                )}
              </div>

              <p className="text-[10px] text-[#647088] leading-snug">
                Arrastra los grips huecos para ángulos libres, haz clic en puntos medios para añadir vértices o clic derecho para eliminarlos.
              </p>
            </div>
          )
        )}

        <div className="bg-[#0D1016] border border-[#232B3A] px-2.5 py-2 text-[11px] font-mono-tech text-[#94A0B8] flex items-center justify-between">
          <span>Área construida:</span>
          <b className="text-[#EDF0F5]">{builtArea.toLocaleString()} m²</b>
        </div>

        {/* SECCIÓN CAD 2D ESTILO AUTOCAD */}
        <div className="bg-[#0D1016] border border-[#232B3A] p-2.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#E5A93C]">
              CAD 2D (AutoCAD)
            </span>
            {b.cad_mod && b.cad_mod.tipo !== 'none' && (
              <button
                type="button"
                onClick={() => bakeBuildingCadMod(d.meta.id, b.id)}
                className="px-1.5 py-0.5 text-[9.5px] font-mono-tech bg-[#1B2330] border border-[#38BDF8] text-[#38BDF8] cursor-pointer"
                title="Congelar curva actual como vértices editables"
              >
                Hornear
              </button>
            )}
          </div>

          <div className="grid grid-cols-4 gap-1">
            {(
              [
                ['none', 'Recto'],
                ['fillet', 'Fillet'],
                ['chamfer', 'Chaflán'],
                ['smooth', 'Suave'],
              ] as const
            ).map(([modTipo, lbl]) => {
              const active = (b.cad_mod?.tipo ?? 'none') === modTipo
              return (
                <button
                  key={modTipo}
                  type="button"
                  onClick={() => {
                    if (modTipo === 'none') clearBuildingCadMod(d.meta.id, b.id)
                    else if (modTipo === 'fillet') applyBuildingFillet(d.meta.id, b.id, cadRadius)
                    else if (modTipo === 'chamfer') applyBuildingChamfer(d.meta.id, b.id, cadRadius)
                    else applyBuildingSmooth(d.meta.id, b.id, 2)
                  }}
                  className={`py-1 text-[10px] font-mono-tech border cursor-pointer ${
                    active
                      ? 'bg-[#E5A93C] text-[#0B0D11] border-[#F5CA72] font-bold'
                      : 'bg-[#161B24] text-[#EDF0F5] border-[#2A3242] hover:border-[#E5A93C]'
                  }`}
                >
                  {lbl}
                </button>
              )
            })}
          </div>

          {b.cad_mod && b.cad_mod.tipo !== 'none' && (
            <div className="flex items-center gap-2 text-[10px] text-[#94A0B8]">
              <span className="shrink-0">
                {b.cad_mod.tipo === 'smooth'
                  ? 'Nivel (1–3):'
                  : b.cad_mod.tipo === 'chamfer'
                    ? 'Dist D(m):'
                    : 'Radio R(m):'}
              </span>
              <NeoInput
                type="number"
                min={b.cad_mod.tipo === 'smooth' ? 1 : 0.5}
                max={b.cad_mod.tipo === 'smooth' ? 3 : undefined}
                step={b.cad_mod.tipo === 'smooth' ? 1 : 0.5}
                value={b.cad_mod.valor}
                onChange={(e) => {
                  const v = Number(e.target.value)
                  if (!Number.isFinite(v)) return
                  if (b.cad_mod!.tipo === 'smooth') {
                    applyBuildingSmooth(d.meta.id, b.id, v)
                  } else if (b.cad_mod!.tipo === 'chamfer') {
                    setCadRadius(Math.max(0.5, v))
                    applyBuildingChamfer(d.meta.id, b.id, v)
                  } else {
                    setCadRadius(Math.max(0.5, v))
                    applyBuildingFillet(d.meta.id, b.id, v)
                  }
                }}
                className="w-20"
              />
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-[#94A0B8] shrink-0">Off(m):</span>
            <NeoInput
              type="number"
              step={1}
              value={cadOffset}
              onChange={(e) => setCadOffset(Number(e.target.value) || 0)}
              className="w-14"
            />
            <button
              type="button"
              disabled={cadBusy}
              onClick={() => handleOffset(false)}
              className="px-2 py-1 text-[10px] font-mono-tech bg-[#161B24] border border-[#2A3242] text-[#EDF0F5] hover:border-[#34D399] cursor-pointer"
              title="Desfasar contorno ±m (Shapely exacto)"
            >
              Desfasar
            </button>
            <button
              type="button"
              disabled={cadBusy}
              onClick={() => handleOffset(true)}
              className="px-1.5 py-1 text-[10px] font-mono-tech bg-[#161B24] border border-[#2A3242] text-[#34D399] hover:border-[#34D399] cursor-pointer"
              title="Crear copia paralela por Offset"
            >
              +Copia
            </button>
            <button
              type="button"
              disabled={cadBusy}
              onClick={handleExactCourtyard}
              className="px-1.5 py-1 text-[10px] font-mono-tech bg-[#161B24] border border-[#2A3242] text-[#38BDF8] hover:border-[#38BDF8] cursor-pointer"
              title="Crear patio interior exacto dejando grosor de ala |Off| m (funciona en L, U y polígonos complejos)"
            >
              Patio -D
            </button>
          </div>

          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => mirrorBuildings([{ districtId: d.meta.id, id: b.id }], 'x', false)}
              className="px-1.5 py-0.5 text-[10px] font-mono-tech bg-[#161B24] border border-[#2A3242] text-[#CBD3E1] hover:border-[#E5A93C] cursor-pointer"
            >
              Esp H
            </button>
            <button
              type="button"
              onClick={() => mirrorBuildings([{ districtId: d.meta.id, id: b.id }], 'y', false)}
              className="px-1.5 py-0.5 text-[10px] font-mono-tech bg-[#161B24] border border-[#2A3242] text-[#CBD3E1] hover:border-[#E5A93C] cursor-pointer"
            >
              Esp V
            </button>
            <button
              type="button"
              onClick={() => mirrorBuildings([{ districtId: d.meta.id, id: b.id }], 'x', true)}
              className="px-1.5 py-0.5 text-[10px] font-mono-tech bg-[#161B24] border border-[#2A3242] text-[#38BDF8] hover:border-[#38BDF8] cursor-pointer"
            >
              +Esp H
            </button>
            <button
              type="button"
              onClick={() => mirrorBuildings([{ districtId: d.meta.id, id: b.id }], 'y', true)}
              className="px-1.5 py-0.5 text-[10px] font-mono-tech bg-[#161B24] border border-[#2A3242] text-[#38BDF8] hover:border-[#38BDF8] cursor-pointer"
            >
              +Esp V
            </button>
            {[0.8, 1.25, 1.5].map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => scaleBuilding(d.meta.id, b.id, f)}
                className="px-1.5 py-0.5 text-[10px] font-mono-tech bg-[#161B24] border border-[#2A3242] text-[#E5A93C] hover:border-[#E5A93C] cursor-pointer"
                title={`Escalar ×${f}`}
              >
                {f}×
              </button>
            ))}
          </div>

          <div className="pt-1 border-t border-[#1D2432]">
            <button
              type="button"
              onClick={() => setArrayOpen((v) => !v)}
              className="w-full text-left text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] hover:text-[#EDF0F5] flex items-center justify-between cursor-pointer"
            >
              <span>Matriz / Array (Repetición)</span>
              <span>{arrayOpen ? '▾' : '▸'}</span>
            </button>
            {arrayOpen && (
              <div className="mt-2 space-y-2">
                <div className="grid grid-cols-2 gap-1 bg-[#0B0D11] p-0.5 border border-[#2A3242]">
                  <button
                    type="button"
                    onClick={() => setArrayMode('rect')}
                    className={`py-0.5 text-[10px] cursor-pointer ${
                      arrayMode === 'rect'
                        ? 'bg-[#E5A93C] text-[#0B0D11] font-bold'
                        : 'text-[#94A0B8]'
                    }`}
                  >
                    Rectangular
                  </button>
                  <button
                    type="button"
                    onClick={() => setArrayMode('polar')}
                    className={`py-0.5 text-[10px] cursor-pointer ${
                      arrayMode === 'polar'
                        ? 'bg-[#38BDF8] text-[#0B0D11] font-bold'
                        : 'text-[#94A0B8]'
                    }`}
                  >
                    Polar
                  </button>
                </div>

                {arrayMode === 'rect' ? (
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-4 gap-1 text-[9px] text-[#94A0B8]">
                      <label>
                        Cols
                        <NeoInput
                          type="number"
                          min={1}
                          max={16}
                          value={arrCols}
                          onChange={(e) => setArrCols(Number(e.target.value) || 1)}
                        />
                      </label>
                      <label>
                        Filas
                        <NeoInput
                          type="number"
                          min={1}
                          max={16}
                          value={arrRows}
                          onChange={(e) => setArrRows(Number(e.target.value) || 1)}
                        />
                      </label>
                      <label>
                        Sep X
                        <NeoInput
                          type="number"
                          step={1}
                          value={arrGapX}
                          onChange={(e) => setArrGapX(Number(e.target.value) || 0)}
                        />
                      </label>
                      <label>
                        Sep Y
                        <NeoInput
                          type="number"
                          step={1}
                          value={arrGapY}
                          onChange={(e) => setArrGapY(Number(e.target.value) || 0)}
                        />
                      </label>
                    </div>
                    <NeoButton
                      size="sm"
                      variant="primary"
                      className="w-full"
                      onClick={() =>
                        createRectArrayBuildings(
                          d.meta.id,
                          b.id,
                          arrCols,
                          arrRows,
                          arrGapX,
                          arrGapY,
                        )
                      }
                    >
                      Generar matriz {arrCols}×{arrRows}
                    </NeoButton>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-2 gap-1.5 text-[9px] text-[#94A0B8]">
                      <label>
                        Copias
                        <NeoInput
                          type="number"
                          min={2}
                          max={32}
                          value={polarCount}
                          onChange={(e) => setPolarCount(Number(e.target.value) || 2)}
                        />
                      </label>
                      <label>
                        Radio (m)
                        <NeoInput
                          type="number"
                          min={4}
                          step={2}
                          value={polarRadius}
                          onChange={(e) => setPolarRadius(Number(e.target.value) || 10)}
                        />
                      </label>
                    </div>
                    <label className="flex items-center gap-1.5 text-[10px] text-[#CBD3E1] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={polarRotate}
                        onChange={(e) => setPolarRotate(e.target.checked)}
                      />
                      Rotar bloques hacia el centro
                    </label>
                    <NeoButton
                      size="sm"
                      variant="cyan"
                      className="w-full"
                      onClick={() =>
                        createPolarArrayBuildings(
                          d.meta.id,
                          b.id,
                          polarCount,
                          polarRadius,
                          polarRotate,
                        )
                      }
                    >
                      Generar polar ({polarCount})
                    </NeoButton>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
              Estado de activo
            </label>
            <NeoSelect
              value={b.estado_activo}
              onChange={(e) =>
                updateBuilding(d.meta.id, b.id, {
                  estado_activo: e.target.value as AssetState,
                })
              }
            >
              {Object.entries(ASSET_STATE_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </NeoSelect>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
              Cota (m)
            </label>
            <NeoInput
              type="number"
              step={0.5}
              value={b.cota_base_m}
              onChange={(e) =>
                updateBuilding(d.meta.id, b.id, {
                  cota_base_m: Number(e.target.value) || 0,
                })
              }
            />
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
            Blueprint Unreal
          </label>
          <NeoInput
            value={b.blueprint}
            placeholder="Ej. BP_TorreEON"
            onChange={(e) => updateBuilding(d.meta.id, b.id, { blueprint: e.target.value })}
          />
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
            Archivo fuente (.blend / asset)
          </label>
          <NeoInput
            value={b.asset_ref}
            onChange={(e) => updateBuilding(d.meta.id, b.id, { asset_ref: e.target.value })}
          />
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
            Notas
          </label>
          <NeoTextarea
            rows={4}
            value={b.notas}
            onChange={(e) => updateBuilding(d.meta.id, b.id, { notas: e.target.value })}
          />
        </div>
      </aside>
    )
  }

  // 3. INSPECTOR DE CAMINO
  if (selected?.kind === 'road') {
    const r = roads.caminos.find((x) => x.id === selected.id)
    if (!r) return null
    const resolvedRoadPts = resolveCadPoints(r.puntos, r.cad_mod, false)
    const lengthM = polylineLengthMeters(resolvedRoadPts)
    const times = computeTravelTimes(lengthM, projectIndex.movilidad)

    return (
      <aside className="w-80 shrink-0 dark-panel border-l border-[#2A3242] flex flex-col h-full overflow-y-auto p-3.5 space-y-3 z-10">
        <div className="flex items-center justify-between border-b border-[#2A3242] pb-2.5">
          <div>
            <NeoBadge color="#38BDF8">{r.id}</NeoBadge>
            <h2 className="font-bold text-xs uppercase tracking-wider text-[#EDF0F5] mt-1.5">
              Camino / Ruta
            </h2>
          </div>
          <NeoButton size="sm" variant="danger" onClick={() => deleteRoad(r.id)}>
            <Trash2 className="w-3.5 h-3.5" />
          </NeoButton>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
            Nombre
          </label>
          <NeoInput
            value={r.nombre}
            onChange={(e) => updateRoad(r.id, { nombre: e.target.value })}
          />
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
            Tipología
          </label>
          <NeoSelect
            value={r.tipo}
            onChange={(e) => updateRoad(r.id, { tipo: e.target.value as RoadType })}
          >
            {Object.entries(ROAD_TYPE_STYLES).map(([k, st]) => (
              <option key={k} value={k}>
                {st.label}
              </option>
            ))}
          </NeoSelect>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
            Skin de pavimento 2D
          </label>
          <NeoSelect
            value={r.skin || ''}
            onChange={(e) =>
              updateRoad(r.id, { skin: e.target.value as RoadSkinKey })
            }
          >
            {ROAD_SKINS.map((sk) => (
              <option key={sk.key || 'auto'} value={sk.key}>
                {sk.label}
              </option>
            ))}
          </NeoSelect>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
              Ancho (m)
            </label>
            <NeoInput
              type="number"
              min={1}
              step={0.5}
              value={r.ancho_m}
              onChange={(e) =>
                updateRoad(r.id, { ancho_m: Math.max(1, Number(e.target.value) || 4) })
              }
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
              Estado narrativo
            </label>
            <NeoSelect
              value={r.estado_narrativo}
              onChange={(e) =>
                updateRoad(r.id, { estado_narrativo: e.target.value as NarrativeState })
              }
            >
              {Object.entries(NARRATIVE_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </NeoSelect>
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs font-medium text-[#CBD3E1] cursor-pointer">
          <input
            type="checkbox"
            checked={r.skate_apto}
            onChange={(e) => updateRoad(r.id, { skate_apto: e.target.checked })}
          />
          Superficie apta para movilidad rápida
        </label>

        <div className="bg-[#0D1016] border border-[#232B3A] p-2.5 text-xs font-mono-tech text-[#94A0B8] space-y-1">
          <div>
            Longitud total: <b className="text-[#EDF0F5]">{lengthM} m</b>
          </div>
          <div>
            Pie: <b className="text-[#E5A93C]">{times.walk}</b> · Rápido:{' '}
            <b className="text-[#38BDF8]">{times.skate}</b>
          </div>
        </div>

        <div className="bg-[#0D1016] border border-[#232B3A] p-2.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#94A0B8]">
              CAD 2D — Trazado de camino
            </span>
            <div className="flex items-center gap-1">
              {r.cad_mod && r.cad_mod.tipo !== 'none' && (
                <button
                  type="button"
                  onClick={() => applyRoadCurveOp(r.id, 'bake')}
                  className="px-1.5 py-0.5 text-[9.5px] font-mono-tech bg-[#1B2330] border border-[#38BDF8] text-[#38BDF8] cursor-pointer"
                  title="Convertir curva en vértices fijos"
                >
                  Hornear
                </button>
              )}
              <button
                type="button"
                onClick={() => applyRoadCurveOp(r.id, 'reverse')}
                className="px-1.5 py-0.5 text-[9.5px] font-mono-tech bg-[#161B24] border border-[#2A3242] text-[#CBD3E1] hover:border-[#E5A93C] cursor-pointer"
                title="Invertir sentido del camino"
              >
                Invertir
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1">
            {(
              [
                ['none', 'Recto'],
                ['fillet', 'Fillet'],
                ['smooth', 'Suavizar'],
              ] as const
            ).map(([modTipo, lbl]) => {
              const active = (r.cad_mod?.tipo ?? 'none') === modTipo
              return (
                <button
                  key={modTipo}
                  type="button"
                  onClick={() =>
                    applyRoadCurveOp(
                      r.id,
                      modTipo,
                      modTipo === 'smooth' ? 2 : Math.max(2, cadRadius),
                    )
                  }
                  className={`py-1 text-[10px] font-mono-tech border cursor-pointer ${
                    active
                      ? 'bg-[#E5A93C] text-[#0B0D11] border-[#F5CA72] font-bold'
                      : 'bg-[#161B24] text-[#EDF0F5] border-[#2A3242] hover:border-[#E5A93C]'
                  }`}
                >
                  {lbl}
                </button>
              )
            })}
          </div>

          {r.cad_mod && r.cad_mod.tipo !== 'none' && (
            <div className="flex items-center gap-2 text-[10px] text-[#94A0B8]">
              <span className="shrink-0">
                {r.cad_mod.tipo === 'smooth' ? 'Nivel (1–3):' : 'Radio curva (m):'}
              </span>
              <NeoInput
                type="number"
                min={r.cad_mod.tipo === 'smooth' ? 1 : 0.5}
                max={r.cad_mod.tipo === 'smooth' ? 3 : undefined}
                step={r.cad_mod.tipo === 'smooth' ? 1 : 1}
                value={r.cad_mod.valor}
                onChange={(e) => {
                  const v = Number(e.target.value)
                  if (!Number.isFinite(v)) return
                  if (r.cad_mod!.tipo !== 'smooth') setCadRadius(Math.max(0.5, v))
                  applyRoadCurveOp(
                    r.id,
                    r.cad_mod!.tipo === 'smooth' ? 'smooth' : 'fillet',
                    v,
                  )
                }}
                className="w-20"
              />
            </div>
          )}
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
            Notas
          </label>
          <NeoTextarea
            rows={4}
            value={r.notas}
            onChange={(e) => updateRoad(r.id, { notas: e.target.value })}
          />
        </div>
      </aside>
    )
  }

  // 3b. INSPECTOR DE ENTORNO / PAISAJE
  if (selected?.kind === 'landscape') {
    const z = landscape.zonas.find((x) => x.id === selected.id)
    if (!z) return null
    const resolvedLandPoly = resolveCadPoints(z.poligono, z.cad_mod, true)
    const liveArea = resolvedLandPoly.length >= 3 ? polygonAreaM2(resolvedLandPoly) : z.area_m2
    const livePerim = polygonPerimeterM(resolvedLandPoly)

    return (
      <aside className="w-80 shrink-0 dark-panel border-l border-[#2A3242] flex flex-col h-full overflow-y-auto p-3.5 space-y-3 z-10">
        <div className="flex items-center justify-between border-b border-[#2A3242] pb-2.5">
          <div>
            <NeoBadge color={LANDSCAPE_TYPE_STYLES[z.tipo]?.stroke || '#34D399'}>
              {z.id}
            </NeoBadge>
            <h2 className="font-bold text-xs uppercase tracking-wider text-[#EDF0F5] mt-1.5">
              Entorno / Paisaje
            </h2>
          </div>
          <NeoButton size="sm" variant="danger" onClick={() => deleteLandscapeZone(z.id)}>
            <Trash2 className="w-3.5 h-3.5" />
          </NeoButton>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
            Nombre
          </label>
          <NeoInput
            value={z.nombre}
            onChange={(e) => updateLandscapeZone(z.id, { nombre: e.target.value })}
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
              Tipo de entorno
            </label>
            <NeoSelect
              value={z.tipo}
              onChange={(e) =>
                updateLandscapeZone(z.id, { tipo: e.target.value as LandscapeType })
              }
            >
              {Object.entries(LANDSCAPE_TYPE_STYLES).map(([k, st]) => (
                <option key={k} value={k}>
                  {st.label}
                </option>
              ))}
            </NeoSelect>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
              Cota (m)
            </label>
            <NeoInput
              type="number"
              step={0.5}
              value={z.cota_m}
              onChange={(e) =>
                updateLandscapeZone(z.id, { cota_m: Number(e.target.value) || 0 })
              }
            />
          </div>
        </div>

        {z.tipo === 'area_verde' && (
          <div className="bg-[#0D1016] border border-[#232B3A] p-2.5 space-y-1.5">
            <div className="flex justify-between text-[10px] font-mono-tech text-[#94A0B8]">
              <span>Densidad arboleda</span>
              <span className="text-[#34D399] font-bold">
                {Math.round(z.densidad_arboles * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={z.densidad_arboles}
              onChange={(e) =>
                updateLandscapeZone(z.id, { densidad_arboles: Number(e.target.value) })
              }
              className="w-full accent-[#34D399] cursor-pointer"
            />
          </div>
        )}

        <div className="bg-[#0D1016] border border-[#232B3A] p-2.5 text-[11px] font-mono-tech text-[#94A0B8] space-y-1">
          <div>
            Área:{' '}
            <b className="text-[#EDF0F5]">
              {liveArea.toLocaleString()} m² ({(liveArea / 10000).toFixed(2)} ha)
            </b>
          </div>
          <div>
            Perímetro: <b className="text-[#EDF0F5]">{livePerim.toLocaleString()} m</b>
          </div>
        </div>

        <div className="bg-[#0D1016] border border-[#232B3A] p-2.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#94A0B8]">
              CAD 2D — Esquinas de entorno
            </span>
            {z.cad_mod && z.cad_mod.tipo !== 'none' && (
              <button
                type="button"
                onClick={() => applyLandscapeCornerOp(z.id, 'bake', cadRadius)}
                className="px-1.5 py-0.5 text-[9.5px] font-mono-tech bg-[#1B2330] border border-[#38BDF8] text-[#38BDF8] cursor-pointer"
                title="Convertir curva en vértices permanentes"
              >
                Hornear
              </button>
            )}
          </div>
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                ['none', 'Recto'],
                ['fillet', 'Fillet'],
                ['chamfer', 'Chaflán'],
                ['smooth', 'Suave'],
              ] as const
            ).map(([modTipo, lbl]) => {
              const active = (z.cad_mod?.tipo ?? 'none') === modTipo
              return (
                <button
                  key={modTipo}
                  type="button"
                  onClick={() =>
                    applyLandscapeCornerOp(
                      z.id,
                      modTipo,
                      modTipo === 'smooth' ? 2 : cadRadius,
                    )
                  }
                  className={`py-1 text-[10px] font-mono-tech border cursor-pointer ${
                    active
                      ? 'bg-[#34D399] text-[#0B0D11] border-[#6EE7B7] font-bold'
                      : 'bg-[#161B24] text-[#EDF0F5] border-[#2A3242] hover:border-[#34D399]'
                  }`}
                >
                  {lbl}
                </button>
              )
            })}
          </div>
          {z.cad_mod && z.cad_mod.tipo !== 'none' && (
            <div className="flex items-center gap-2 text-[10px] text-[#94A0B8]">
              <span className="shrink-0">
                {z.cad_mod.tipo === 'smooth'
                  ? 'Nivel (1–3):'
                  : z.cad_mod.tipo === 'chamfer'
                    ? 'Dist (m):'
                    : 'Radio (m):'}
              </span>
              <NeoInput
                type="number"
                min={z.cad_mod.tipo === 'smooth' ? 1 : 0.5}
                max={z.cad_mod.tipo === 'smooth' ? 3 : undefined}
                step={1}
                value={z.cad_mod.valor}
                onChange={(e) => {
                  const v = Number(e.target.value)
                  if (!Number.isFinite(v)) return
                  if (z.cad_mod!.tipo !== 'smooth') setCadRadius(Math.max(0.5, v))
                  applyLandscapeCornerOp(z.id, z.cad_mod!.tipo, v)
                }}
                className="w-20"
              />
            </div>
          )}
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
            Notas
          </label>
          <NeoTextarea
            rows={4}
            value={z.notas}
            onChange={(e) => updateLandscapeZone(z.id, { notas: e.target.value })}
          />
        </div>
      </aside>
    )
  }

  // 4. INSPECTOR DE POI / HITO
  if (selected?.kind === 'poi') {
    const p = events.pois.find((x) => x.id === selected.id)
    if (!p) return null
    return (
      <aside className="w-80 shrink-0 dark-panel border-l border-[#2A3242] flex flex-col h-full overflow-y-auto p-3.5 space-y-3 z-10">
        <div className="flex items-center justify-between border-b border-[#2A3242] pb-2.5">
          <div>
            <NeoBadge color={POI_TYPE_COLORS[p.tipo]?.color || '#E5A93C'}>{p.id}</NeoBadge>
            <h2 className="font-bold text-xs uppercase tracking-wider text-[#EDF0F5] mt-1.5">
              Hito / Evento POI
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <NeoButton
              size="sm"
              variant="secondary"
              onClick={duplicateSelected}
              title="Duplicar POI (Ctrl+D)"
            >
              <Copy className="w-3.5 h-3.5" />
            </NeoButton>
            <NeoButton size="sm" variant="danger" onClick={() => deletePoi(p.id)}>
              <Trash2 className="w-3.5 h-3.5" />
            </NeoButton>
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
            Nombre
          </label>
          <NeoInput
            value={p.nombre}
            onChange={(e) => updatePoi(p.id, { nombre: e.target.value })}
          />
        </div>

        <IconPicker value={p.icono || ''} onChange={(icono) => updatePoi(p.id, { icono })} />

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
              Tipo
            </label>
            <NeoSelect
              value={p.tipo}
              onChange={(e) => updatePoi(p.id, { tipo: e.target.value as PoiType })}
            >
              {Object.entries(POI_TYPE_COLORS).map(([k, val]) => (
                <option key={k} value={k}>
                  {val.label}
                </option>
              ))}
            </NeoSelect>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
              Tensión
            </label>
            <NeoSelect
              value={p.mood_tension}
              onChange={(e) => updatePoi(p.id, { mood_tension: Number(e.target.value) })}
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  T{n}
                </option>
              ))}
            </NeoSelect>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-[10px] font-bold uppercase text-[#94A0B8] mb-1">
              X (m)
            </label>
            <NeoInput
              type="number"
              value={p.x}
              onChange={(e) => updatePoi(p.id, { x: Number(e.target.value) || 0 })}
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-[#94A0B8] mb-1">
              Y (m)
            </label>
            <NeoInput
              type="number"
              value={p.y}
              onChange={(e) => updatePoi(p.id, { y: Number(e.target.value) || 0 })}
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-[#94A0B8] mb-1">
              Cota (m)
            </label>
            <NeoInput
              type="number"
              value={p.cota_m}
              onChange={(e) => updatePoi(p.id, { cota_m: Number(e.target.value) || 0 })}
            />
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
            Descripción narrativa
          </label>
          <NeoTextarea
            rows={3}
            value={p.descripcion}
            onChange={(e) => updatePoi(p.id, { descripcion: e.target.value })}
          />
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
            Blueprint / Trigger asociado
          </label>
          <NeoInput
            value={p.asset_ref}
            onChange={(e) => updatePoi(p.id, { asset_ref: e.target.value })}
          />
        </div>
      </aside>
    )
  }

  // 5. SIN SELECCIÓN: AJUSTES GLOBALES, AMBIENTACIÓN Y ARCO NARRATIVO
  const ambientacion = projectIndex.ambientacion ?? {
    fondo_preset: 'estepa_fria' as BackdropPreset,
    fondo_opacidad: 0.45,
    fondo_ruta_personalizada: '',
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

  return (
    <aside className="w-80 shrink-0 dark-panel border-l border-[#2A3242] flex flex-col h-full overflow-y-auto p-3.5 space-y-3 z-10">
      <div className="border-b border-[#2A3242] pb-2.5">
        <NeoBadge color="#34D399">{t('PROYECTO GLOBAL', 'GLOBAL PROJECT')}</NeoBadge>
        <h2 className="font-bold text-xs uppercase tracking-wider text-[#EDF0F5] mt-1.5">
          {t('Configuración, Escena y Narrativa', 'Settings, Scene & Narrative')}
        </h2>
      </div>

      <div>
        <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
          {t('Nombre', 'Name')}
        </label>
        <NeoInput
          value={projectIndex.nombre}
          onChange={(e) => updateProjectSettings({ nombre: e.target.value })}
        />
      </div>

      <div>
        <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
          {t('Descripción', 'Description')}
        </label>
        <NeoTextarea
          rows={2}
          value={projectIndex.descripcion}
          onChange={(e) => updateProjectSettings({ descripcion: e.target.value })}
        />
      </div>

      <div className="bg-[#0D1016] border border-[#232B3A] p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#E5A93C] flex items-center gap-1.5">
            <ImageIcon className="w-3.5 h-3.5" />
            {t('Ambientación de fondo 2D', '2D Backdrop Atmosphere')}
          </span>
          <NeoButton size="sm" variant="ghost" onClick={handleImportBackdrop}>
            {t('Subir...', 'Upload...')}
          </NeoButton>
        </div>
        <NeoSelect
          value={ambientacion.fondo_preset}
          onChange={(e) => {
            const val = e.target.value as BackdropPreset
            if (val === 'personalizado' && !ambientacion.fondo_ruta_personalizada) {
              handleImportBackdrop()
              return
            }
            updateProjectSettings({
              ambientacion: { ...ambientacion, fondo_preset: val },
            })
          }}
        >
          {getBackdropPresets(locale).map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </NeoSelect>
      </div>

      <div className="bg-[#0D1016] border border-[#232B3A] p-2.5 space-y-2">
        <div className="text-[10px] font-bold uppercase tracking-wider text-[#94A0B8]">
          {t('Velocidades para regla (m/s)', 'Ruler travel speeds (m/s)')}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-[10px] font-mono-tech text-[#647088]">{t('Pie', 'Walk')}</label>
            <NeoInput
              type="number"
              step={0.1}
              min={0.5}
              value={projectIndex.movilidad.caminata_ms}
              onChange={(e) =>
                updateProjectSettings({
                  movilidad: {
                    ...projectIndex.movilidad,
                    caminata_ms: Math.max(0.5, Number(e.target.value) || 1.4),
                  },
                })
              }
            />
          </div>
          <div>
            <label className="block text-[10px] font-mono-tech text-[#647088]">{t('Trote', 'Jog')}</label>
            <NeoInput
              type="number"
              step={0.1}
              min={0.5}
              value={projectIndex.movilidad.trote_ms}
              onChange={(e) =>
                updateProjectSettings({
                  movilidad: {
                    ...projectIndex.movilidad,
                    trote_ms: Math.max(0.5, Number(e.target.value) || 3.0),
                  },
                })
              }
            />
          </div>
          <div>
            <label className="block text-[10px] font-mono-tech text-[#647088]">{t('Rápido', 'Fast')}</label>
            <NeoInput
              type="number"
              step={0.1}
              min={0.5}
              value={projectIndex.movilidad.skate_ms}
              onChange={(e) =>
                updateProjectSettings({
                  movilidad: {
                    ...projectIndex.movilidad,
                    skate_ms: Math.max(0.5, Number(e.target.value) || 5.5),
                  },
                })
              }
            />
          </div>
        </div>
      </div>

      <div>
        <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
          {t('Sistema de ejes', 'Axis system')}
        </label>
        <NeoSelect
          value={projectIndex.coordenadas.sistema}
          onChange={(e) =>
            updateProjectSettings({
              coordenadas: {
                ...projectIndex.coordenadas,
                sistema: e.target.value as 'blender_cad_y_up' | 'unreal_y_down',
              },
            })
          }
        >
          <option value="blender_cad_y_up">{t('+Y Norte (Blender / CAD estándar)', '+Y North (Blender / standard CAD)')}</option>
          <option value="unreal_y_down">{t('+Y Sur (Unreal Engine nativo)', '+Y South (Unreal Engine native)')}</option>
        </NeoSelect>
      </div>

      <div>
        <label className="block text-[10px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
          {t('Arco global (arco_global.md)', 'Global arc (arco_global.md)')}
        </label>
        <NeoTextarea
          rows={6}
          value={narrativeArc}
          onChange={(e) => setNarrativeArc(e.target.value)}
        />
      </div>
    </aside>
  )
}
