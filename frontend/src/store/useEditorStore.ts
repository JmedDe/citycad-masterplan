import { create } from 'zustand'
import { temporal } from 'zundo'
import {
  detectInitialLocale,
  LOCALE_STORAGE_KEY,
  type AppLocale,
} from '../i18n/i18n'
import type {
  AreaDrawMode,
  BuildingDrawMode,
  BuildingEntity,
  BuildingRef,
  BuildingShape,
  BuildingStamp,
  CadOverlayFile,
  CadPolygonPayload,
  DistrictBundle,
  DistrictMeta,
  EditorTool,
  EventsFile,
  LandscapeFile,
  LandscapeType,
  LandscapeZone,
  LayerLock,
  LayersTab,
  LayerVisibility,
  LoadedProject,
  PoiEntity,
  ProjectIndex,
  RoadEntity,
  RoadsFile,
  RulerMode,
  SaveModalTab,
  SelectedEntity,
  SnapOptions,
  StampsFile,
  ViewMode,
} from '../types/masterplan'
import {
  buildingBBox,
  buildingCentroid,
  getBuildingRectCorners,
  insetPolygonForCourtyard,
  isYUp,
  pointInPolygon,
  polygonAreaM2,
  polygonBBox,
  polygonCentroid,
  rotatePolygonAround,
  translatePolygon,
} from '../canvas/coords'
import {
  mirrorPolygon,
  resolveCadPoints,
  scalePolygonAround,
} from '../canvas/cadOps'

export interface DocumentSlice {
  projectIndex: ProjectIndex | null
  districts: DistrictBundle[]
  roads: RoadsFile
  landscape: LandscapeFile
  events: EventsFile
  narrativeArc: string
  stamps: StampsFile
}

export interface EditorState extends DocumentSlice {
  projectPath: string | null
  locale: AppLocale
  dirtyModules: string[]
  lastSavedAt: string | null
  viewMode: ViewMode
  activeTool: EditorTool
  selected: SelectedEntity
  selectedBuildings: BuildingRef[]
  selectedItems: Array<NonNullable<SelectedEntity>>
  snapEnabled: boolean
  snapStepM: number
  snapOptions: SnapOptions
  snapTrackingEnabled: boolean
  osnapModalOpen: boolean
  orthoEnabled: boolean
  customBackdropDataUrl: string | null
  layerVisibility: LayerVisibility
  layerLock: LayerLock
  xrayMode: boolean
  topoEditEnabled: boolean
  cursorWorld: [number, number]
  zoomScale: number
  rulerPoints: number[][]
  rulerMode: RulerMode
  newLandscapeType: LandscapeType
  buildingDrawMode: BuildingDrawMode
  landscapeDrawMode: AreaDrawMode
  districtDrawMode: AreaDrawMode
  buildingCircleSides: number
  buildingWingWidthM: number
  toastMessage: { text: string; kind: 'ok' | 'info' | 'err' } | null
  stageFitNonce: number
  focusTarget: { x: number; y: number; nonce: number } | null
  layersWindowOpen: boolean
  layersWindowTab: LayersTab
  quickCmdOpen: boolean
  quickCmdInitial: string
  cadOverlay: CadOverlayFile
  stampsWindowOpen: boolean
  cadImportModalOpen: boolean
  saveModalTab: SaveModalTab | null
  moveCommandActive: boolean
  activeStampId: string | null
  stampRotationDeg: number

  // Carga y guardado
  loadProjectData: (data: LoadedProject) => void
  closeProject: () => void
  markSaved: (savedIndex: ProjectIndex, timestamp: string) => void
  buildDirtyPayload: () => Record<string, unknown>

  // UI state
  setViewMode: (mode: ViewMode) => void
  setLocale: (locale: AppLocale) => void
  setActiveTool: (tool: EditorTool) => void
  setSelected: (sel: SelectedEntity) => void
  toggleBuildingInSelection: (districtId: string, id: string) => void
  toggleEntityInSelection: (entity: NonNullable<SelectedEntity>) => void
  setMultiSelectedBuildings: (refs: BuildingRef[]) => void
  mergeMultiSelectedBuildings: (refs: BuildingRef[], mode: 'add' | 'toggle') => void
  setSelectedItems: (items: Array<NonNullable<SelectedEntity>>) => void
  batchUpdateEntities: (
    items: Array<NonNullable<SelectedEntity>>,
    patch: Record<string, unknown>,
  ) => void
  setSnapEnabled: (enabled: boolean) => void
  setSnapStepM: (step: number) => void
  toggleSnapOption: (key: keyof SnapOptions) => void
  toggleSnapTracking: () => void
  setOsnapModalOpen: (open: boolean) => void
  setAllOsnapModes: (enabled: boolean) => void
  toggleOrtho: () => void
  setCustomBackdropDataUrl: (dataUrl: string | null) => void
  toggleLayerVisibility: (key: keyof LayerVisibility) => void
  toggleLayerLock: (key: keyof LayerLock) => void
  toggleXrayMode: () => void
  toggleTopoEdit: () => void
  setCursorWorld: (pt: [number, number]) => void
  setZoomScale: (scale: number) => void
  setRulerPoints: (pts: number[][]) => void
  setRulerMode: (mode: RulerMode) => void
  setNewLandscapeType: (tipo: LandscapeType) => void
  setBuildingDrawMode: (mode: BuildingDrawMode) => void
  setLandscapeDrawMode: (mode: AreaDrawMode) => void
  setDistrictDrawMode: (mode: AreaDrawMode) => void
  setBuildingCircleSides: (sides: number) => void
  setBuildingWingWidthM: (widthM: number) => void
  showToast: (text: string, kind?: 'ok' | 'info' | 'err') => void
  requestFitAll: () => void
  focusAt: (x: number, y: number) => void
  toggleLayersWindow: (tab?: LayersTab) => void
  setLayersWindowOpen: (open: boolean) => void
  setLayersWindowTab: (tab: LayersTab) => void
  openQuickCmd: (initial?: string) => void
  closeQuickCmd: () => void

  // Mutaciones del documento (trazadas por Zundo)
  updateProjectSettings: (patch: Partial<ProjectIndex>) => void
  setNarrativeArc: (text: string) => void

  addDistrict: (polygon: number[][]) => string
  updateDistrictMeta: (id: string, patch: Partial<DistrictMeta>) => void
  updateDistrictPolygon: (id: string, polygon: number[][]) => void
  updateDistrictNotes: (id: string, notes: string) => void
  deleteDistrict: (id: string) => void

  addBuildingRect: (
    x: number,
    y: number,
    width: number,
    height: number,
    preferredDistrictId?: string,
  ) => { districtId: string; id: string } | null
  addBuildingPolygon: (
    polygon: number[][],
    forma?: BuildingShape,
    huecos?: number[][][],
    preferredDistrictId?: string,
  ) => { districtId: string; id: string } | null
  convertBuildingRectToPolygon: (districtId: string, buildingId: string) => void
  addBuildingCourtyard: (districtId: string, buildingId: string) => void
  removeBuildingCourtyard: (districtId: string, buildingId: string, holeIndex?: number) => void
  rotatePolygonBuilding: (districtId: string, buildingId: string, deltaDeg: number) => void
  applyBuildingFillet: (districtId: string, buildingId: string, radiusM: number) => void
  applyBuildingChamfer: (districtId: string, buildingId: string, distM: number) => void
  applyBuildingSmooth: (districtId: string, buildingId: string, level?: number) => void
  clearBuildingCadMod: (districtId: string, buildingId: string) => void
  bakeBuildingCadMod: (districtId: string, buildingId: string) => void
  scaleBuilding: (districtId: string, buildingId: string, factor: number) => void
  mirrorBuildings: (refs: BuildingRef[], axis: 'x' | 'y', keepOriginal: boolean) => void
  applyBuildingOffsetResult: (
    districtId: string,
    buildingId: string,
    polygons: CadPolygonPayload[],
    keepOriginal: boolean,
  ) => void
  applyBuildingCourtyardHoles: (
    districtId: string,
    buildingId: string,
    holes: number[][][],
  ) => void
  applyBooleanResultOnBuildings: (
    refs: BuildingRef[],
    resultPolygons: CadPolygonPayload[],
    opLabel: string,
  ) => void
  createRectArrayBuildings: (
    districtId: string,
    buildingId: string,
    cols: number,
    rows: number,
    gapXM: number,
    gapYM: number,
  ) => void
  createPolarArrayBuildings: (
    districtId: string,
    buildingId: string,
    count: number,
    radiusM: number,
    rotateItems: boolean,
  ) => void
  alignSelectedBuildings: (
    mode: 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom',
  ) => void
  distributeSelectedBuildings: (axis: 'x' | 'y') => void
  applyDistrictCornerOp: (
    id: string,
    op: 'none' | 'fillet' | 'chamfer' | 'smooth' | 'bake',
    value: number,
  ) => void
  applyLandscapeCornerOp: (
    id: string,
    op: 'none' | 'fillet' | 'chamfer' | 'smooth' | 'bake',
    value: number,
  ) => void
  applyRoadCurveOp: (
    id: string,
    op: 'none' | 'fillet' | 'smooth' | 'reverse' | 'bake',
    value?: number,
  ) => void
  updateBuilding: (
    districtId: string,
    buildingId: string,
    patch: Partial<BuildingEntity>,
  ) => void
  deleteBuilding: (districtId: string, buildingId: string) => void

  addRoad: (points: number[][], tipo?: RoadEntity['tipo']) => string
  updateRoad: (id: string, patch: Partial<RoadEntity>) => void
  deleteRoad: (id: string) => void
  toggleRoadClosed: (roadId: string) => void
  mergeRoads: (sourceRoadId: string, targetRoadId: string) => boolean
  removeVertexAt: (target: {
    kind: 'district' | 'road' | 'landscape' | 'building_outer' | 'building_hole'
    id: string
    districtId?: string
    holeIndex?: number
    index: number
  }) => void
  moveSharedVertex: (
    origPt: [number, number],
    finalPt: [number, number],
    primaryTarget: {
      kind: 'district' | 'road' | 'landscape' | 'building_outer' | 'building_hole'
      id: string
      districtId?: string
      holeIndex?: number
      index: number
    },
    tolM?: number,
  ) => number

  addLandscapeZone: (polygon: number[][], tipo?: LandscapeType) => string
  updateLandscapeZone: (id: string, patch: Partial<LandscapeZone>) => void
  deleteLandscapeZone: (id: string) => void

  addPoi: (x: number, y: number) => string
  updatePoi: (id: string, patch: Partial<PoiEntity>) => void
  deletePoi: (id: string) => void

  setStampsWindowOpen: (open: boolean) => void
  toggleStampsWindow: () => void
  setCadImportModalOpen: (open: boolean) => void
  setSaveModalTab: (tab: SaveModalTab | null) => void
  startMoveCommand: () => void
  cancelMoveCommand: () => void
  translateSelectedEntities: (dx: number, dy: number) => void
  setActiveStampId: (id: string | null) => void
  setStampRotationDeg: (deg: number) => void
  toggleCadOverlayLayer: (layerName: string) => void
  setCadOverlayLayerOpacity: (layerName: string, opacity: number) => void
  setAllCadOverlayLayersVisible: (visible: boolean) => void
  addStamp: (stamp: Omit<BuildingStamp, 'id'> & { id?: string }) => string
  deleteStamp: (id: string) => void
  saveBuildingAsStamp: (districtId: string, buildingId: string) => string | null
  loadCityCadPresetStamps: () => number
  placeStampAt: (
    stampId: string,
    worldX: number,
    worldY: number,
    rotationDeg?: number,
  ) => { districtId: string; id: string } | null

  reorderSelected: (direction: 'front' | 'back' | 'forward' | 'backward') => void
  convertAreaEntity: (
    target: 'building' | 'district' | 'landscape',
    landscapeType?: LandscapeType,
  ) => boolean
  rotateSelectedBuilding: (deltaDeg: number) => void

  deleteSelected: () => void
  duplicateSelected: () => void
  undo: () => void
  redo: () => void
  syncDirtyAfterUndoRedo: (prev: DocumentSlice, next: DocumentSlice) => void
}

function addDirty(list: string[], ...items: string[]): string[] {
  const set = new Set(list)
  for (const it of items) set.add(it)
  return Array.from(set)
}

function sameEntity(
  a: NonNullable<SelectedEntity>,
  b: NonNullable<SelectedEntity>,
): boolean {
  if (a.kind !== b.kind || a.id !== b.id) return false
  if (a.kind === 'building' && b.kind === 'building') {
    return a.districtId === b.districtId
  }
  return true
}

function extractBuildingRefs(
  items: Array<NonNullable<SelectedEntity>>,
): BuildingRef[] {
  const out: BuildingRef[] = []
  for (const it of items) {
    if (it.kind === 'building') {
      out.push({ districtId: it.districtId, id: it.id })
    }
  }
  return out
}

function nextId(prefix: string, existingIds: string[]): string {
  const used = new Set(existingIds)
  let n = existingIds.length + 1
  while (used.has(`${prefix}_${String(n).padStart(2, '0')}`)) {
    n += 1
  }
  return `${prefix}_${String(n).padStart(2, '0')}`
}

export const CITYCAD_PRESET_STAMPS: BuildingStamp[] = [
  {
    id: 'SELLO_TORRE_EON',
    nombre: 'Torre EON',
    categoria: 'Torre Alta',
    ancho_m: 45,
    largo_m: 45,
    altura_m: 240,
    forma: 'rect',
    color: '#e11d48',
    asset_ref: 'BP_TorreEON',
    asset_state: 'real_en_motor',
    tags: ['torre', 'hito'],
    notas: 'Edificio hito de gran altura.',
  },
  {
    id: 'SELLO_HOTEL_TORRE',
    nombre: 'Tower Hotel 40x40',
    categoria: 'Torre Alta',
    ancho_m: 40,
    largo_m: 40,
    altura_m: 200,
    forma: 'rect',
    color: '#f43f5e',
    asset_ref: 'BP_TowerHotel_40x40x200',
    asset_state: 'real_en_motor',
    tags: ['torre', 'hotel'],
    notas: '',
  },
  {
    id: 'SELLO_HOTEL_ESPIRAL',
    nombre: 'Tower Hotel Spiral',
    categoria: 'Torre Alta',
    ancho_m: 40,
    largo_m: 40,
    altura_m: 200,
    forma: 'circulo',
    color: '#fb7185',
    asset_ref: 'BP_TowerHotel_40x40x200_Spiral',
    asset_state: 'real_en_motor',
    tags: ['torre', 'spiral'],
    notas: '',
  },
  {
    id: 'SELLO_PABELLON_B03',
    nombre: 'Pabellón B03/B04',
    categoria: 'Comercial / Pabellón',
    ancho_m: 30,
    largo_m: 16,
    altura_m: 9,
    forma: 'rect',
    color: '#3b82f6',
    asset_ref: 'BP_PabellonB03B04',
    asset_state: 'real_en_motor',
    tags: ['comercial', 'pabellon'],
    notas: '',
  },
  {
    id: 'SELLO_CB16',
    nombre: 'Bloque CB16 (45m)',
    categoria: 'Bloque Modular',
    ancho_m: 45,
    largo_m: 22,
    altura_m: 45,
    forma: 'rect',
    color: '#64748b',
    asset_ref: 'BP_CB16',
    asset_state: 'real_en_motor',
    tags: ['cb16', 'bloque'],
    notas: '',
  },
  {
    id: 'SELLO_CB14',
    nombre: 'Bloque CB14 (50m)',
    categoria: 'Bloque Modular',
    ancho_m: 50,
    largo_m: 22,
    altura_m: 50,
    forma: 'rect',
    color: '#475569',
    asset_ref: 'BP_CB14',
    asset_state: 'real_en_motor',
    tags: ['cb14', 'bloque'],
    notas: '',
  },
  {
    id: 'SELLO_VILLA_PAREADA',
    nombre: 'Villa Pareada A/B',
    categoria: 'Residencial',
    ancho_m: 15,
    largo_m: 25,
    altura_m: 8,
    forma: 'rect',
    color: '#f59e0b',
    asset_ref: 'BP_VillaPareada_A',
    asset_state: 'real_en_motor',
    tags: ['residencial', 'villa'],
    notas: '',
  },
  {
    id: 'SELLO_CASA_PATIO',
    nombre: 'Casa Patio 10x20',
    categoria: 'Residencial',
    ancho_m: 10,
    largo_m: 20,
    altura_m: 4.5,
    forma: 'patio',
    hueco_ratio: 0.42,
    color: '#fbbf24',
    asset_ref: 'Casa_Patio_10x20',
    asset_state: 'real_en_motor',
    tags: ['residencial', 'patio'],
    notas: '',
  },
  {
    id: 'SELLO_PLAZA_MODERNA',
    nombre: 'Plaza Moderna A',
    categoria: 'Plazas y Equipamiento',
    ancho_m: 50,
    largo_m: 50,
    altura_m: 1.5,
    forma: 'anillo',
    hueco_ratio: 0.58,
    color: '#14b8a6',
    asset_ref: 'Plaza_Moderna_A',
    asset_state: 'real_en_motor',
    tags: ['plaza', 'centro'],
    notas: '',
  },
  {
    id: 'SELLO_SKATEPARK',
    nombre: 'Skatepark A',
    categoria: 'Plazas y Equipamiento',
    ancho_m: 60,
    largo_m: 40,
    altura_m: 2.0,
    forma: 'rect',
    color: '#06b6d4',
    asset_ref: 'Skatepark_A',
    asset_state: 'real_en_motor',
    tags: ['skate', 'plaza'],
    notas: '',
  },
]

export function buildStampFootprint(
  stamp: BuildingStamp,
  cx: number,
  cy: number,
  rotDeg: number,
): { outer: number[][]; huecos: number[][][]; forma: BuildingShape } {
  let baseOuter: number[][]
  let baseForma: BuildingShape = stamp.forma || 'rect'

  if (stamp.poligono_local && stamp.poligono_local.length >= 3) {
    baseOuter = stamp.poligono_local.map(([px, py]) => [cx + px, cy + py])
  } else if (baseForma === 'circulo' || baseForma === 'anillo') {
    const sides = 32
    const rx = stamp.ancho_m / 2
    const ry = stamp.largo_m / 2
    baseOuter = Array.from({ length: sides }, (_, i) => {
      const a = (i / sides) * Math.PI * 2
      return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]
    })
  } else {
    const hw = stamp.ancho_m / 2
    const hl = stamp.largo_m / 2
    baseOuter = [
      [cx - hw, cy - hl],
      [cx + hw, cy - hl],
      [cx + hw, cy + hl],
      [cx - hw, cy + hl],
    ]
    if (baseForma === 'rect' && Math.abs(rotDeg % 360) > 1e-4) {
      baseForma = 'poligono'
    }
  }

  const rotatedOuter =
    Math.abs(rotDeg % 360) > 1e-4
      ? rotatePolygonAround(baseOuter, cx, cy, rotDeg)
      : baseOuter

  const huecos: number[][][] = []
  if (baseForma === 'patio' || baseForma === 'anillo') {
    const ratio = Math.max(0.15, Math.min(0.82, stamp.hueco_ratio ?? 0.45))
    const inner = scalePolygonAround(rotatedOuter, cx, cy, ratio)
    if (inner.length >= 3) huecos.push(inner)
  }

  return {
    outer: rotatedOuter.map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]),
    huecos: huecos.map((h) =>
      h.map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]),
    ),
    forma: baseForma,
  }
}

export const useEditorStore = create<EditorState>()(
  temporal(
    (set, get) => ({
      projectPath: null,
      locale: detectInitialLocale(),
      projectIndex: null,
      districts: [],
      roads: { schema_version: 1, caminos: [] },
      landscape: { schema_version: 1, zonas: [] },
      events: { schema_version: 1, pois: [], sightlines: [] },
      narrativeArc: '',
      stamps: { schema_version: 1, sellos: [] },

      dirtyModules: [],
      lastSavedAt: null,
      viewMode: 'atmosferico',
      activeTool: 'select',
      selected: null,
      selectedBuildings: [],
      selectedItems: [],
      snapEnabled: true,
      snapStepM: 5,
      snapOptions: {
        grid: true,
        vertex: true,
        midpoint: false,
        center: true,
        geoCenter: true,
        node: false,
        quadrant: false,
        intersection: true,
        extension: true,
        perpendicular: true,
        tangent: false,
        edge: false,
        apparentIntersection: true,
        parallel: true,
      },
      snapTrackingEnabled: true,
      osnapModalOpen: false,
      orthoEnabled: false,
      customBackdropDataUrl: null,
      layerVisibility: {
        backdrop: true,
        cadOverlay: true,
        grid: true,
        districts: true,
        landscape: true,
        buildings: true,
        roads: true,
        pois: true,
        labels: false,
      },
      layerLock: {
        districts: false,
        landscape: false,
        buildings: false,
        roads: false,
        pois: false,
      },
      xrayMode: false,
      topoEditEnabled: false,
      cursorWorld: [0, 0],
      zoomScale: 1,
      rulerPoints: [],
      rulerMode: 'distance',
      newLandscapeType: 'area_verde',
      buildingDrawMode: 'rect',
      landscapeDrawMode: 'polygon',
      districtDrawMode: 'polygon',
      buildingCircleSides: 64,
      buildingWingWidthM: 12,
      toastMessage: null,
      stageFitNonce: 0,
      focusTarget: null,
      layersWindowOpen: false,
      layersWindowTab: 'layers',
      quickCmdOpen: false,
      quickCmdInitial: '',
      cadOverlay: {
        schema_version: 1,
        source_file: '',
        dxf_version: '',
        bbox: [0, 0, 0, 0],
        layers: [],
      },
      stampsWindowOpen: false,
      cadImportModalOpen: false,
      saveModalTab: null,
      moveCommandActive: false,
      activeStampId: null,
      stampRotationDeg: 0,

      loadProjectData: (data) => {
        const normalizedDistricts = data.districts.map((d) =>
          d.meta.area_m2 === 0 && d.geometry.poligono.length >= 3
            ? {
                ...d,
                meta: {
                  ...d.meta,
                  area_m2: polygonAreaM2(d.geometry.poligono),
                  bbox: polygonBBox(d.geometry.poligono),
                  centroide: polygonCentroid(d.geometry.poligono),
                },
              }
            : d,
        )
        set({
          projectPath: data.project_path,
          projectIndex: data.index,
          districts: normalizedDistricts,
          roads: data.roads,
          landscape: data.landscape ?? { schema_version: 1, zonas: [] },
          events: data.events,
          narrativeArc: data.narrative_arc,
          stamps: data.stamps,
          cadOverlay: data.cad_overlay ?? {
            schema_version: 1,
            source_file: '',
            dxf_version: '',
            bbox: [0, 0, 0, 0],
            layers: [],
          },
          dirtyModules: [],
          lastSavedAt: data.index.actualizado_el || null,
          customBackdropDataUrl: null,
          selected: null,
          selectedBuildings: [],
          selectedItems: [],
          moveCommandActive: false,
          activeTool: 'select',
          activeStampId: null,
          stampRotationDeg: 0,
          rulerPoints: [],
          stageFitNonce: get().stageFitNonce + 1,
        })
        useEditorStore.temporal.getState().clear()
      },

      closeProject: () => {
        set({
          projectPath: null,
          projectIndex: null,
          districts: [],
          roads: { schema_version: 1, caminos: [] },
          landscape: { schema_version: 1, zonas: [] },
          events: { schema_version: 1, pois: [], sightlines: [] },
          narrativeArc: '',
          stamps: { schema_version: 1, sellos: [] },
          cadOverlay: {
            schema_version: 1,
            source_file: '',
            dxf_version: '',
            bbox: [0, 0, 0, 0],
            layers: [],
          },
          stampsWindowOpen: false,
          cadImportModalOpen: false,
          saveModalTab: null,
          moveCommandActive: false,
          activeStampId: null,
          stampRotationDeg: 0,
          dirtyModules: [],
          customBackdropDataUrl: null,
          selected: null,
          selectedBuildings: [],
          selectedItems: [],
          rulerPoints: [],
        })
        useEditorStore.temporal.getState().clear()
      },

      markSaved: (savedIndex, timestamp) =>
        set((s) => {
          const idxMap = new Map(savedIndex.distritos.map((d) => [d.id, d]))
          return {
            projectIndex: savedIndex,
            districts: s.districts.map((d) => {
              const info = idxMap.get(d.meta.id)
              return info
                ? {
                    ...d,
                    meta: {
                      ...d.meta,
                      area_m2: info.area_m2,
                      bbox: info.bbox,
                      centroide: info.centroide,
                    },
                  }
                : d
            }),
            dirtyModules: [],
            lastSavedAt: timestamp,
          }
        }),

      buildDirtyPayload: () => {
        const state = get()
        const payload: Record<string, unknown> = {}
        const districtsMeta: Record<string, unknown> = {}
        const districtsGeo: Record<string, unknown> = {}
        const districtsNotes: Record<string, string> = {}
        const deletedDistricts: string[] = []

        for (const token of state.dirtyModules) {
          if (token === 'project' && state.projectIndex) {
            payload.project_settings = {
              nombre: state.projectIndex.nombre,
              descripcion: state.projectIndex.descripcion,
              coordenadas: state.projectIndex.coordenadas,
              movilidad: state.projectIndex.movilidad,
              ambientacion: state.projectIndex.ambientacion,
            }
          } else if (token.startsWith('district_meta:')) {
            const id = token.slice('district_meta:'.length)
            const d = state.districts.find((x) => x.meta.id === id)
            if (d) districtsMeta[id] = d.meta
          } else if (token.startsWith('district_geo:')) {
            const id = token.slice('district_geo:'.length)
            const d = state.districts.find((x) => x.meta.id === id)
            if (d) districtsGeo[id] = d.geometry
          } else if (token.startsWith('district_notes:')) {
            const id = token.slice('district_notes:'.length)
            const d = state.districts.find((x) => x.meta.id === id)
            if (d) districtsNotes[id] = d.notes
          } else if (token.startsWith('deleted_district:')) {
            deletedDistricts.push(token.slice('deleted_district:'.length))
          } else if (token === 'roads') {
            payload.roads = state.roads
          } else if (token === 'landscape') {
            payload.landscape = state.landscape
          } else if (token === 'events') {
            payload.events = state.events
          } else if (token === 'narrative_arc') {
            payload.narrative_arc = state.narrativeArc
          } else if (token === 'stamps') {
            payload.stamps = state.stamps
          } else if (token === 'cad_overlay') {
            payload.cad_overlay = state.cadOverlay
          }
        }

        if (Object.keys(districtsMeta).length > 0) payload.districts_meta = districtsMeta
        if (Object.keys(districtsGeo).length > 0) payload.districts_geometry = districtsGeo
        if (Object.keys(districtsNotes).length > 0) payload.districts_notes = districtsNotes
        if (deletedDistricts.length > 0) payload.deleted_districts = deletedDistricts
        return payload
      },

      setViewMode: (viewMode) => set({ viewMode }),
      setLocale: (locale) => {
        try {
          window.localStorage.setItem(LOCALE_STORAGE_KEY, locale)
          document.documentElement.lang = locale
        } catch {
          // ignore storage/DOM errors
        }
        set({ locale })
      },
      setActiveTool: (activeTool) =>
        set((s) => ({
          activeTool,
          moveCommandActive: false,
          rulerPoints: activeTool === 'ruler' ? s.rulerPoints : [],
          activeStampId: activeTool === 'stamp' ? s.activeStampId : null,
        })),
      setSelected: (selected) =>
        set({
          selected,
          selectedItems: selected ? [selected] : [],
          selectedBuildings:
            selected?.kind === 'building'
              ? [{ districtId: selected.districtId, id: selected.id }]
              : [],
        }),
      toggleEntityInSelection: (entity) =>
        set((s) => {
          const base =
            s.selectedItems.length > 0
              ? s.selectedItems
              : s.selected
                ? [s.selected]
                : []
          const exists = base.some((it) => sameEntity(it, entity))
          const next = exists
            ? base.filter((it) => !sameEntity(it, entity))
            : [...base, entity]
          return {
            selectedItems: next,
            selected: next[0] ?? null,
            selectedBuildings: extractBuildingRefs(next),
          }
        }),
      toggleBuildingInSelection: (districtId, id) =>
        get().toggleEntityInSelection({ kind: 'building', districtId, id }),
      setMultiSelectedBuildings: (refs) => {
        const items: Array<NonNullable<SelectedEntity>> = refs.map((r) => ({
          kind: 'building',
          districtId: r.districtId,
          id: r.id,
        }))
        set({
          selectedBuildings: refs,
          selectedItems: items,
          selected: items[0] ?? null,
        })
      },
      mergeMultiSelectedBuildings: (refs, mode) =>
        set((s) => {
          const base =
            s.selectedBuildings.length > 0
              ? s.selectedBuildings
              : s.selected?.kind === 'building'
                ? [{ districtId: s.selected.districtId, id: s.selected.id }]
                : []
          const next = [...base]
          for (const ref of refs) {
            const idx = next.findIndex(
              (r) => r.districtId === ref.districtId && r.id === ref.id,
            )
            if (mode === 'add') {
              if (idx === -1) next.push(ref)
            } else {
              if (idx === -1) next.push(ref)
              else next.splice(idx, 1)
            }
          }
          const items: Array<NonNullable<SelectedEntity>> = next.map((r) => ({
            kind: 'building',
            districtId: r.districtId,
            id: r.id,
          }))
          return {
            selectedBuildings: next,
            selectedItems: items,
            selected: items[0] ?? null,
          }
        }),
      setSelectedItems: (items) =>
        set({
          selectedItems: items,
          selected: items[0] ?? null,
          selectedBuildings: extractBuildingRefs(items),
        }),
      batchUpdateEntities: (items, patch) =>
        set((s) => {
          const bldPatchKeys = ['altura_m', 'cota_base_m', 'estado_narrativo', 'skin', 'tipo']
          const landPatchKeys = ['tipo', 'cota_m', 'densidad_arboles']
          const roadPatchKeys = [
            'tipo',
            'ancho_m',
            'skin',
            'estado_narrativo',
            'skate_apto',
            'cerrado',
            'cota_m',
          ]
          const poiPatchKeys = ['tipo', 'mood_tension', 'estado_narrativo', 'cota_m']
          const distMetaPatchKeys = ['estado_narrativo', 'mood_tension', 'color']

          const pickKeys = (keys: string[]) => {
            const out: Record<string, unknown> = {}
            for (const k of keys) {
              if (patch[k] !== undefined) out[k] = patch[k]
            }
            return out
          }

          const bldTargets = new Set(
            items
              .filter((it): it is { kind: 'building'; districtId: string; id: string } => it.kind === 'building')
              .map((it) => `${it.districtId}:${it.id}`),
          )
          const distTargets = new Set(
            items.filter((it) => it.kind === 'district').map((it) => it.id),
          )
          const landTargets = new Set(
            items.filter((it) => it.kind === 'landscape').map((it) => it.id),
          )
          const roadTargets = new Set(
            items.filter((it) => it.kind === 'road').map((it) => it.id),
          )
          const poiTargets = new Set(
            items.filter((it) => it.kind === 'poi').map((it) => it.id),
          )

          const dirtyTokens: string[] = []
          const bp = pickKeys(bldPatchKeys)
          if (patch.cota_m !== undefined && bp.cota_base_m === undefined) {
            bp.cota_base_m = patch.cota_m
          }
          const dp = pickKeys(distMetaPatchKeys)
          const lp = pickKeys(landPatchKeys)
          const rp = pickKeys(roadPatchKeys)
          const pp = pickKeys(poiPatchKeys)

          let nextDistricts = s.districts
          if (
            (bldTargets.size > 0 && Object.keys(bp).length > 0) ||
            (distTargets.size > 0 && Object.keys(dp).length > 0)
          ) {
            nextDistricts = s.districts.map((d) => {
              let nextMeta = d.meta
              let nextGeo = d.geometry
              if (distTargets.has(d.meta.id) && Object.keys(dp).length > 0) {
                nextMeta = { ...d.meta, ...dp } as DistrictMeta
                dirtyTokens.push(`district_meta:${d.meta.id}`)
              }
              if (bldTargets.size > 0 && Object.keys(bp).length > 0) {
                let bChanged = false
                const nextBlds = d.geometry.edificios.map((b) => {
                  if (bldTargets.has(`${d.meta.id}:${b.id}`)) {
                    bChanged = true
                    return { ...b, ...bp } as BuildingEntity
                  }
                  return b
                })
                if (bChanged) {
                  nextGeo = { ...d.geometry, edificios: nextBlds }
                  dirtyTokens.push(`district_geo:${d.meta.id}`)
                }
              }
              return nextMeta !== d.meta || nextGeo !== d.geometry
                ? { ...d, meta: nextMeta, geometry: nextGeo }
                : d
            })
          }

          let nextLandscape = s.landscape
          if (landTargets.size > 0 && Object.keys(lp).length > 0) {
            nextLandscape = {
              ...s.landscape,
              zonas: s.landscape.zonas.map((z) =>
                landTargets.has(z.id) ? ({ ...z, ...lp } as LandscapeZone) : z,
              ),
            }
            dirtyTokens.push('landscape')
          }

          let nextRoads = s.roads
          if (roadTargets.size > 0 && Object.keys(rp).length > 0) {
            nextRoads = {
              ...s.roads,
              caminos: s.roads.caminos.map((r) =>
                roadTargets.has(r.id) ? ({ ...r, ...rp } as RoadEntity) : r,
              ),
            }
            dirtyTokens.push('roads')
          }

          let nextEvents = s.events
          if (poiTargets.size > 0 && Object.keys(pp).length > 0) {
            nextEvents = {
              ...s.events,
              pois: s.events.pois.map((p) =>
                poiTargets.has(p.id) ? ({ ...p, ...pp } as PoiEntity) : p,
              ),
            }
            dirtyTokens.push('events')
          }

          if (dirtyTokens.length === 0) return s
          return {
            districts: nextDistricts,
            landscape: nextLandscape,
            roads: nextRoads,
            events: nextEvents,
            dirtyModules: addDirty(s.dirtyModules, ...dirtyTokens),
          }
        }),
      setSnapEnabled: (snapEnabled) => set({ snapEnabled }),
      setSnapStepM: (snapStepM) => set({ snapStepM }),
      toggleSnapOption: (key) =>
        set((s) => ({
          snapOptions: { ...s.snapOptions, [key]: !s.snapOptions[key] },
        })),
      toggleSnapTracking: () =>
        set((s) => ({ snapTrackingEnabled: !s.snapTrackingEnabled })),
      setOsnapModalOpen: (osnapModalOpen) => set({ osnapModalOpen }),
      setAllOsnapModes: (enabled) =>
        set((s) => ({
          snapOptions: {
            ...s.snapOptions,
            vertex: enabled,
            midpoint: enabled,
            center: enabled,
            geoCenter: enabled,
            node: enabled,
            quadrant: enabled,
            intersection: enabled,
            extension: enabled,
            perpendicular: enabled,
            tangent: enabled,
            edge: enabled,
            apparentIntersection: enabled,
            parallel: enabled,
          },
        })),
      toggleOrtho: () => set((s) => ({ orthoEnabled: !s.orthoEnabled })),
      setCustomBackdropDataUrl: (customBackdropDataUrl) => set({ customBackdropDataUrl }),
      toggleLayerVisibility: (key) =>
        set((s) => ({
          layerVisibility: { ...s.layerVisibility, [key]: !s.layerVisibility[key] },
        })),
      toggleLayerLock: (key) =>
        set((s) => ({
          layerLock: { ...s.layerLock, [key]: !s.layerLock[key] },
        })),
      toggleXrayMode: () => set((s) => ({ xrayMode: !s.xrayMode })),
      toggleTopoEdit: () => set((s) => ({ topoEditEnabled: !s.topoEditEnabled })),
      setCursorWorld: (cursorWorld) => set({ cursorWorld }),
      setZoomScale: (zoomScale) => set({ zoomScale }),
      setRulerPoints: (rulerPoints) => set({ rulerPoints }),
      setRulerMode: (rulerMode) => set({ rulerMode, rulerPoints: [] }),
      setNewLandscapeType: (newLandscapeType) => set({ newLandscapeType }),
      setBuildingDrawMode: (buildingDrawMode) => set({ buildingDrawMode }),
      setLandscapeDrawMode: (landscapeDrawMode) => set({ landscapeDrawMode }),
      setDistrictDrawMode: (districtDrawMode) => set({ districtDrawMode }),
      setBuildingCircleSides: (buildingCircleSides) =>
        set({ buildingCircleSides: Math.max(3, Math.round(buildingCircleSides)) }),
      setBuildingWingWidthM: (buildingWingWidthM) =>
        set({ buildingWingWidthM: Math.max(2, buildingWingWidthM) }),
      showToast: (text, kind = 'info') => set({ toastMessage: { text, kind } }),
      requestFitAll: () => set((s) => ({ stageFitNonce: s.stageFitNonce + 1 })),
      focusAt: (x, y) => set({ focusTarget: { x, y, nonce: Date.now() } }),
      toggleLayersWindow: (tab) =>
        set((s) => {
          if (tab && (!s.layersWindowOpen || s.layersWindowTab !== tab)) {
            return { layersWindowOpen: true, layersWindowTab: tab }
          }
          return { layersWindowOpen: !s.layersWindowOpen }
        }),
      setLayersWindowOpen: (layersWindowOpen) => set({ layersWindowOpen }),
      setLayersWindowTab: (layersWindowTab) => set({ layersWindowTab }),
      openQuickCmd: (initial = '') => set({ quickCmdOpen: true, quickCmdInitial: initial }),
      closeQuickCmd: () => set({ quickCmdOpen: false, quickCmdInitial: '' }),

      updateProjectSettings: (patch) =>
        set((s) => {
          if (!s.projectIndex) return s
          return {
            projectIndex: { ...s.projectIndex, ...patch },
            dirtyModules: addDirty(s.dirtyModules, 'project'),
          }
        }),

      setNarrativeArc: (narrativeArc) =>
        set((s) => ({
          narrativeArc,
          dirtyModules: addDirty(s.dirtyModules, 'narrative_arc'),
        })),

      addDistrict: (polygon) => {
        const state = get()
        const id = nextId(
          'D',
          state.districts.map((d) => d.meta.id),
        )
        const palette = ['#FFD43B', '#FB923C', '#34D399', '#22D3EE', '#A78BFA', '#FF595E']
        const color = palette[state.districts.length % palette.length]
        const bbox = polygonBBox(polygon)
        const centroide = polygonCentroid(polygon)
        const area_m2 = polygonAreaM2(polygon)
        const newBundle: DistrictBundle = {
          meta: {
            id,
            nombre: `Distrito ${id}`,
            color,
            trama: 'solid',
            resumen: '',
            descripcion: '',
            mood_tension: 2,
            estado_narrativo: 'vacia',
            cota_base_m: 0,
            tags: [],
            activos_vinculados: [],
            bbox,
            centroide,
            area_m2,
          },
          geometry: {
            schema_version: 1,
            distrito_id: id,
            poligono: polygon,
            parcelas: [],
            edificios: [],
          },
          notes: `# ${id}\n\nNotas de diseño y ambientación.\n`,
        }
        set((s) => ({
          districts: [...s.districts, newBundle],
          selected: { kind: 'district', id },
          activeTool: 'select',
          dirtyModules: addDirty(
            s.dirtyModules,
            `district_meta:${id}`,
            `district_geo:${id}`,
            `district_notes:${id}`,
          ),
        }))
        return id
      },

      updateDistrictMeta: (id, patch) =>
        set((s) => ({
          districts: s.districts.map((d) =>
            d.meta.id === id ? { ...d, meta: { ...d.meta, ...patch } } : d,
          ),
          dirtyModules: addDirty(s.dirtyModules, `district_meta:${id}`),
        })),

      updateDistrictPolygon: (id, polygon) =>
        set((s) => ({
          districts: s.districts.map((d) => {
            if (d.meta.id !== id) return d
            const resolved = resolveCadPoints(polygon, d.geometry.cad_mod, true)
            return {
              ...d,
              meta: {
                ...d.meta,
                bbox: polygonBBox(resolved),
                centroide: polygonCentroid(resolved),
                area_m2: polygonAreaM2(resolved),
              },
              geometry: { ...d.geometry, poligono: polygon },
            }
          }),
          dirtyModules: addDirty(s.dirtyModules, `district_geo:${id}`),
        })),

      updateDistrictNotes: (id, notes) =>
        set((s) => ({
          districts: s.districts.map((d) => (d.meta.id === id ? { ...d, notes } : d)),
          dirtyModules: addDirty(s.dirtyModules, `district_notes:${id}`),
        })),

      deleteDistrict: (id) =>
        set((s) => ({
          districts: s.districts.filter((d) => d.meta.id !== id),
          selected: s.selected?.kind === 'district' && s.selected.id === id ? null : s.selected,
          dirtyModules: addDirty(s.dirtyModules, `deleted_district:${id}`),
        })),

      addBuildingRect: (x, y, width, height, preferredDistrictId) => {
        const state = get()
        if (state.districts.length === 0) {
          state.showToast('Crea primero un distrito antes de colocar edificios.', 'err')
          return null
        }
        const cx = x + width / 2
        const cy = y - height / 2
        let target =
          (preferredDistrictId &&
            state.districts.find((d) => d.meta.id === preferredDistrictId)) ||
          state.districts.find((d) => pointInPolygon(cx, cy, d.geometry.poligono)) ||
          state.districts[0]

        const allBuildingIds = state.districts.flatMap((d) =>
          d.geometry.edificios.map((b) => b.id),
        )
        const id = nextId('ED', allBuildingIds)
        const newBuilding: BuildingEntity = {
          id,
          nombre: `Bloque ${id}`,
          tipo: 'edificio',
          forma: 'rect',
          rect: {
            x: Math.round(x * 100) / 100,
            y: Math.round(y * 100) / 100,
            width: Math.max(2, Math.round(width * 100) / 100),
            height: Math.max(2, Math.round(height * 100) / 100),
            rotation: 0,
          },
          poligono: null,
          huecos: [],
          altura_m: 14,
          cota_base_m: target.meta.cota_base_m,
          color: null,
          estado_activo: 'placeholder',
          asset_ref: '',
          blueprint: '',
          stamp_id: null,
          mood_tension: null,
          estado_narrativo: null,
          icono: '',
          skin: '',
          skin_modo: 'auto',
          notas: '',
        }

        set((s) => ({
          districts: s.districts.map((d) =>
            d.meta.id === target.meta.id
              ? {
                  ...d,
                  geometry: {
                    ...d.geometry,
                    edificios: [...d.geometry.edificios, newBuilding],
                  },
                }
              : d,
          ),
          selected: { kind: 'building', id, districtId: target.meta.id },
          selectedBuildings: [{ districtId: target.meta.id, id }],
          activeTool: 'select',
          dirtyModules: addDirty(s.dirtyModules, `district_geo:${target.meta.id}`),
        }))
        return { districtId: target.meta.id, id }
      },

      addBuildingPolygon: (polygon, forma = 'poligono', huecos = [], preferredDistrictId) => {
        const state = get()
        if (state.districts.length === 0) {
          state.showToast('Crea primero un distrito antes de colocar edificios.', 'err')
          return null
        }
        if (polygon.length < 3) return null
        const [cx, cy] = polygonCentroid(polygon)
        const target =
          (preferredDistrictId &&
            state.districts.find((d) => d.meta.id === preferredDistrictId)) ||
          state.districts.find((d) => pointInPolygon(cx, cy, d.geometry.poligono)) ||
          state.districts[0]

        const allBuildingIds = state.districts.flatMap((d) =>
          d.geometry.edificios.map((b) => b.id),
        )
        const id = nextId('ED', allBuildingIds)
        const cleanOuter = polygon.map(([px, py]) => [
          Math.round(px * 100) / 100,
          Math.round(py * 100) / 100,
        ])
        const cleanHoles = (huecos || [])
          .filter((h) => h.length >= 3)
          .map((h) =>
            h.map(([hx, hy]) => [Math.round(hx * 100) / 100, Math.round(hy * 100) / 100]),
          )

        const newBuilding: BuildingEntity = {
          id,
          nombre: `Bloque ${id}`,
          tipo: 'edificio',
          forma,
          rect: null,
          poligono: cleanOuter,
          huecos: cleanHoles,
          altura_m: 14,
          cota_base_m: target.meta.cota_base_m,
          color: null,
          estado_activo: 'placeholder',
          asset_ref: '',
          blueprint: '',
          stamp_id: null,
          mood_tension: null,
          estado_narrativo: null,
          icono: '',
          skin: '',
          skin_modo: 'auto',
          notas: '',
        }

        set((s) => ({
          districts: s.districts.map((d) =>
            d.meta.id === target.meta.id
              ? {
                  ...d,
                  geometry: {
                    ...d.geometry,
                    edificios: [...d.geometry.edificios, newBuilding],
                  },
                }
              : d,
          ),
          selected: { kind: 'building', id, districtId: target.meta.id },
          selectedBuildings: [{ districtId: target.meta.id, id }],
          activeTool: 'select',
          dirtyModules: addDirty(s.dirtyModules, `district_geo:${target.meta.id}`),
        }))
        return { districtId: target.meta.id, id }
      },

      convertBuildingRectToPolygon: (districtId, buildingId) => {
        const state = get()
        const d = state.districts.find((x) => x.meta.id === districtId)
        const b = d?.geometry.edificios.find((x) => x.id === buildingId)
        if (!d || !b || !b.rect) return
        const corners = getBuildingRectCorners(b.rect, state.projectIndex?.coordenadas)
        state.updateBuilding(districtId, buildingId, {
          forma: 'poligono',
          rect: null,
          poligono: corners,
          huecos: [],
        })
      },

      addBuildingCourtyard: (districtId, buildingId) => {
        const state = get()
        const d = state.districts.find((x) => x.meta.id === districtId)
        const b = d?.geometry.edificios.find((x) => x.id === buildingId)
        if (!d || !b || !b.poligono || b.poligono.length < 3) return
        const hole = insetPolygonForCourtyard(b.poligono)
        if (!hole) {
          state.showToast(
            'El edificio es demasiado estrecho o irregular para generar un patio automático.',
            'err',
          )
          return
        }
        const nextForma: BuildingShape = b.forma === 'circulo' ? 'anillo' : 'patio'
        state.updateBuilding(districtId, buildingId, {
          forma: nextForma,
          huecos: [...(b.huecos || []), hole],
        })
      },

      removeBuildingCourtyard: (districtId, buildingId, holeIndex) => {
        const state = get()
        const d = state.districts.find((x) => x.meta.id === districtId)
        const b = d?.geometry.edificios.find((x) => x.id === buildingId)
        if (!d || !b || !b.huecos || b.huecos.length === 0) return
        const targetIdx = holeIndex !== undefined ? holeIndex : b.huecos.length - 1
        const nextHoles = b.huecos.filter((_, idx) => idx !== targetIdx)
        const nextForma: BuildingShape | undefined =
          nextHoles.length === 0
            ? b.forma === 'anillo'
              ? 'circulo'
              : b.forma === 'patio'
                ? 'poligono'
                : b.forma
            : b.forma
        state.updateBuilding(districtId, buildingId, {
          forma: nextForma,
          huecos: nextHoles,
        })
      },

      rotatePolygonBuilding: (districtId, buildingId, deltaDeg) => {
        const state = get()
        const d = state.districts.find((x) => x.meta.id === districtId)
        const b = d?.geometry.edificios.find((x) => x.id === buildingId)
        if (!d || !b || !b.poligono || b.poligono.length < 3) return
        const [cx, cy] = polygonCentroid(b.poligono)
        const yUp = state.projectIndex?.coordenadas
          ? isYUp(state.projectIndex.coordenadas)
          : true
        const worldDeg = yUp ? -deltaDeg : deltaDeg
        const rotatedOuter = rotatePolygonAround(b.poligono, cx, cy, worldDeg)
        const rotatedHoles = (b.huecos || []).map((h) =>
          rotatePolygonAround(h, cx, cy, worldDeg),
        )
        state.updateBuilding(districtId, buildingId, {
          poligono: rotatedOuter,
          huecos: rotatedHoles,
        })
      },

      applyBuildingFillet: (districtId, buildingId, radiusM) => {
        const state = get()
        const d = state.districts.find((x) => x.meta.id === districtId)
        const b = d?.geometry.edificios.find((x) => x.id === buildingId)
        if (!d || !b) return
        const baseOuter = b.rect
          ? getBuildingRectCorners(b.rect, state.projectIndex?.coordenadas)
          : b.poligono
        if (!baseOuter || baseOuter.length < 3) return
        const holes = b.huecos || []
        const nextForma: BuildingShape =
          holes.length > 0 ? (b.forma === 'anillo' ? 'anillo' : 'patio') : 'poligono'
        state.updateBuilding(districtId, buildingId, {
          forma: nextForma,
          rect: null,
          poligono: baseOuter,
          huecos: holes,
          cad_mod: { tipo: 'fillet', valor: Math.max(0.5, radiusM || 4) },
        })
      },

      applyBuildingChamfer: (districtId, buildingId, distM) => {
        const state = get()
        const d = state.districts.find((x) => x.meta.id === districtId)
        const b = d?.geometry.edificios.find((x) => x.id === buildingId)
        if (!d || !b) return
        const baseOuter = b.rect
          ? getBuildingRectCorners(b.rect, state.projectIndex?.coordenadas)
          : b.poligono
        if (!baseOuter || baseOuter.length < 3) return
        const holes = b.huecos || []
        const nextForma: BuildingShape =
          holes.length > 0 ? (b.forma === 'anillo' ? 'anillo' : 'patio') : 'poligono'
        state.updateBuilding(districtId, buildingId, {
          forma: nextForma,
          rect: null,
          poligono: baseOuter,
          huecos: holes,
          cad_mod: { tipo: 'chamfer', valor: Math.max(0.5, distM || 4) },
        })
      },

      applyBuildingSmooth: (districtId, buildingId, level = 2) => {
        const state = get()
        const d = state.districts.find((x) => x.meta.id === districtId)
        const b = d?.geometry.edificios.find((x) => x.id === buildingId)
        if (!d || !b) return
        const baseOuter = b.rect
          ? getBuildingRectCorners(b.rect, state.projectIndex?.coordenadas)
          : b.poligono
        if (!baseOuter || baseOuter.length < 3) return
        const holes = b.huecos || []
        const nextForma: BuildingShape =
          holes.length > 0 ? (b.forma === 'anillo' ? 'anillo' : 'patio') : 'poligono'
        state.updateBuilding(districtId, buildingId, {
          forma: nextForma,
          rect: null,
          poligono: baseOuter,
          huecos: holes,
          cad_mod: { tipo: 'smooth', valor: Math.max(1, Math.min(3, Math.round(level))) },
        })
      },

      clearBuildingCadMod: (districtId, buildingId) => {
        get().updateBuilding(districtId, buildingId, { cad_mod: null })
      },

      bakeBuildingCadMod: (districtId, buildingId) => {
        const state = get()
        const d = state.districts.find((x) => x.meta.id === districtId)
        const b = d?.geometry.edificios.find((x) => x.id === buildingId)
        if (!d || !b || !b.poligono || !b.cad_mod || b.cad_mod.tipo === 'none') return
        state.updateBuilding(districtId, buildingId, {
          poligono: resolveCadPoints(b.poligono, b.cad_mod, true),
          huecos: (b.huecos || []).map((h) => resolveCadPoints(h, b.cad_mod, true)),
          cad_mod: null,
        })
      },

      scaleBuilding: (districtId, buildingId, factor) => {
        const state = get()
        const f = Math.max(0.1, Math.min(10, factor))
        const d = state.districts.find((x) => x.meta.id === districtId)
        const b = d?.geometry.edificios.find((x) => x.id === buildingId)
        if (!d || !b) return
        if (b.rect) {
          const [cx, cy] = buildingCentroid(b, state.projectIndex?.coordenadas)
          const newW = Math.max(2, Math.round(b.rect.width * f * 100) / 100)
          const newH = Math.max(2, Math.round(b.rect.height * f * 100) / 100)
          const yUp = state.projectIndex?.coordenadas
            ? isYUp(state.projectIndex.coordenadas)
            : true
          const rad = (b.rect.rotation * Math.PI) / 180
          const halfW = newW / 2
          const halfH = newH / 2
          const dxC = halfW * Math.cos(rad) - halfH * Math.sin(rad)
          const dyC = halfW * Math.sin(rad) + halfH * Math.cos(rad)
          const nx = Math.round((cx - dxC) * 100) / 100
          const ny = Math.round((yUp ? cy + dyC : cy - dyC) * 100) / 100
          state.updateBuilding(districtId, buildingId, {
            rect: { ...b.rect, x: nx, y: ny, width: newW, height: newH },
          })
        } else if (b.poligono && b.poligono.length >= 3) {
          const [cx, cy] = polygonCentroid(b.poligono)
          state.updateBuilding(districtId, buildingId, {
            poligono: scalePolygonAround(b.poligono, cx, cy, f),
            huecos: (b.huecos || []).map((h) => scalePolygonAround(h, cx, cy, f)),
          })
        }
      },

      mirrorBuildings: (refs, axis, keepOriginal) => {
        const state = get()
        if (refs.length === 0) return
        const coords = state.projectIndex?.coordenadas
        let minX = Infinity
        let minY = Infinity
        let maxX = -Infinity
        let maxY = -Infinity
        const resolved: Array<{ districtId: string; b: BuildingEntity }> = []
        for (const ref of refs) {
          const d = state.districts.find((x) => x.meta.id === ref.districtId)
          const b = d?.geometry.edificios.find((x) => x.id === ref.id)
          if (!b) continue
          const [bx1, by1, bx2, by2] = buildingBBox(b, coords)
          if (bx1 < minX) minX = bx1
          if (by1 < minY) minY = by1
          if (bx2 > maxX) maxX = bx2
          if (by2 > maxY) maxY = by2
          resolved.push({ districtId: ref.districtId, b })
        }
        if (resolved.length === 0) return
        const pivotX = (minX + maxX) / 2
        const pivotY = (minY + maxY) / 2

        const allIds = state.districts.flatMap((d) => d.geometry.edificios.map((b) => b.id))
        const dirtyTokens: string[] = []
        const newClonesByDistrict = new Map<string, BuildingEntity[]>()
        const newRefs: BuildingRef[] = []
        const updatesByKey = new Map<string, BuildingEntity>()

        for (const { districtId, b } of resolved) {
          const outer = b.rect
            ? getBuildingRectCorners(b.rect, coords)
            : b.poligono || []
          if (outer.length < 3) continue
          const mOuter = mirrorPolygon(outer, axis, pivotX, pivotY)
          const mHoles = (b.huecos || []).map((h) =>
            mirrorPolygon(h, axis, pivotX, pivotY),
          )
          const nextForma: BuildingShape =
            mHoles.length > 0 ? (b.forma === 'anillo' ? 'anillo' : 'patio') : 'poligono'
          dirtyTokens.push(`district_geo:${districtId}`)

          if (keepOriginal) {
            const newId = nextId('ED', allIds)
            allIds.push(newId)
            const clone: BuildingEntity = {
              ...b,
              id: newId,
              nombre: `${b.nombre} (Espejo)`,
              forma: nextForma,
              rect: null,
              poligono: mOuter,
              huecos: mHoles,
              cad_mod: null,
            }
            const arr = newClonesByDistrict.get(districtId) || []
            arr.push(clone)
            newClonesByDistrict.set(districtId, arr)
            newRefs.push({ districtId, id: newId })
          } else {
            updatesByKey.set(`${districtId}:${b.id}`, {
              ...b,
              forma: nextForma,
              rect: null,
              poligono: mOuter,
              huecos: mHoles,
              cad_mod: null,
            })
            newRefs.push({ districtId, id: b.id })
          }
        }

        set((s) => ({
          districts: s.districts.map((d) => {
            const clones = newClonesByDistrict.get(d.meta.id) || []
            const hasUpdates = d.geometry.edificios.some((b) =>
              updatesByKey.has(`${d.meta.id}:${b.id}`),
            )
            if (!hasUpdates && clones.length === 0) return d
            return {
              ...d,
              geometry: {
                ...d.geometry,
                edificios: [
                  ...d.geometry.edificios.map(
                    (b) => updatesByKey.get(`${d.meta.id}:${b.id}`) || b,
                  ),
                  ...clones,
                ],
              },
            }
          }),
          selectedBuildings: newRefs,
          selected: newRefs[0]
            ? { kind: 'building', districtId: newRefs[0].districtId, id: newRefs[0].id }
            : s.selected,
          dirtyModules: addDirty(s.dirtyModules, ...dirtyTokens),
        }))
      },

      applyBuildingOffsetResult: (districtId, buildingId, polygons, keepOriginal) => {
        const state = get()
        const d = state.districts.find((x) => x.meta.id === districtId)
        const src = d?.geometry.edificios.find((x) => x.id === buildingId)
        if (!d || !src || polygons.length === 0) return
        const allIds = state.districts.flatMap((x) => x.geometry.edificios.map((b) => b.id))
        const newBuildings: BuildingEntity[] = []
        const startIdx = keepOriginal ? 0 : 1

        for (let i = startIdx; i < polygons.length; i++) {
          const p = polygons[i]
          const newId = nextId('ED', allIds)
          allIds.push(newId)
          const holes = p.holes || []
          newBuildings.push({
            ...src,
            id: newId,
            nombre: `${src.nombre} (Offset)`,
            forma: holes.length > 0 ? 'patio' : 'poligono',
            rect: null,
            poligono: p.outer,
            huecos: holes,
            cad_mod: null,
          })
        }

        const firstHoles = polygons[0].holes || []
        const nextRefs: BuildingRef[] = keepOriginal
          ? newBuildings.map((nb) => ({ districtId, id: nb.id }))
          : [{ districtId, id: buildingId }, ...newBuildings.map((nb) => ({ districtId, id: nb.id }))]

        set((s) => ({
          districts: s.districts.map((dx) => {
            if (dx.meta.id !== districtId) return dx
            const mapped = keepOriginal
              ? dx.geometry.edificios
              : dx.geometry.edificios.map((b) =>
                  b.id === buildingId
                    ? {
                        ...b,
                        forma: (firstHoles.length > 0 ? 'patio' : 'poligono') as BuildingShape,
                        rect: null,
                        poligono: polygons[0].outer,
                        huecos: firstHoles,
                        cad_mod: null,
                      }
                    : b,
                )
            return {
              ...dx,
              geometry: { ...dx.geometry, edificios: [...mapped, ...newBuildings] },
            }
          }),
          selectedBuildings: nextRefs,
          selected: nextRefs[0]
            ? { kind: 'building', districtId: nextRefs[0].districtId, id: nextRefs[0].id }
            : s.selected,
          dirtyModules: addDirty(s.dirtyModules, `district_geo:${districtId}`),
        }))
      },

      applyBuildingCourtyardHoles: (districtId, buildingId, holes) => {
        const state = get()
        const d = state.districts.find((x) => x.meta.id === districtId)
        const b = d?.geometry.edificios.find((x) => x.id === buildingId)
        if (!d || !b || holes.length === 0) return
        const baseOuter = b.rect
          ? getBuildingRectCorners(b.rect, state.projectIndex?.coordenadas)
          : b.poligono
        if (!baseOuter || baseOuter.length < 3) return
        const nextForma: BuildingShape = b.forma === 'circulo' ? 'anillo' : 'patio'
        state.updateBuilding(districtId, buildingId, {
          forma: nextForma,
          rect: null,
          poligono: baseOuter,
          huecos: [...(b.huecos || []), ...holes],
        })
      },

      applyBooleanResultOnBuildings: (refs, resultPolygons, opLabel) => {
        const state = get()
        if (refs.length < 2 || resultPolygons.length === 0) return
        const primaryRef = refs[0]
        const primaryDist = state.districts.find((x) => x.meta.id === primaryRef.districtId)
        const primaryB = primaryDist?.geometry.edificios.find((x) => x.id === primaryRef.id)
        if (!primaryDist || !primaryB) return

        const allIds = state.districts.flatMap((x) => x.geometry.edificios.map((b) => b.id))
        const extraBuildings: BuildingEntity[] = []
        for (let i = 1; i < resultPolygons.length; i++) {
          const rp = resultPolygons[i]
          const newId = nextId('ED', allIds)
          allIds.push(newId)
          const rHoles = rp.holes || []
          extraBuildings.push({
            ...primaryB,
            id: newId,
            nombre: `${primaryB.nombre} (${opLabel} ${i + 1})`,
            forma: rHoles.length > 0 ? 'patio' : 'poligono',
            rect: null,
            poligono: rp.outer,
            huecos: rHoles,
            cad_mod: null,
          })
        }

        const firstHoles = resultPolygons[0].holes || []
        const consumedKeys = new Set(refs.slice(1).map((r) => `${r.districtId}:${r.id}`))
        const dirtyTokens = Array.from(
          new Set(refs.map((r) => `district_geo:${r.districtId}`)),
        )
        const nextRefs: BuildingRef[] = [
          primaryRef,
          ...extraBuildings.map((eb) => ({ districtId: primaryRef.districtId, id: eb.id })),
        ]

        set((s) => ({
          districts: s.districts.map((dx) => {
            const isPrimaryDist = dx.meta.id === primaryRef.districtId
            const hasConsumed = dx.geometry.edificios.some((b) =>
              consumedKeys.has(`${dx.meta.id}:${b.id}`),
            )
            if (!isPrimaryDist && !hasConsumed) return dx
            const remaining = dx.geometry.edificios
              .filter((b) => !consumedKeys.has(`${dx.meta.id}:${b.id}`))
              .map((b) =>
                isPrimaryDist && b.id === primaryRef.id
                  ? {
                      ...b,
                      forma: (firstHoles.length > 0 ? 'patio' : 'poligono') as BuildingShape,
                      rect: null,
                      poligono: resultPolygons[0].outer,
                      huecos: firstHoles,
                      cad_mod: null,
                    }
                  : b,
              )
            return {
              ...dx,
              geometry: {
                ...dx.geometry,
                edificios: isPrimaryDist ? [...remaining, ...extraBuildings] : remaining,
              },
            }
          }),
          selectedBuildings: nextRefs,
          selected: {
            kind: 'building',
            districtId: primaryRef.districtId,
            id: primaryRef.id,
          },
          dirtyModules: addDirty(s.dirtyModules, ...dirtyTokens),
        }))
      },

      createRectArrayBuildings: (districtId, buildingId, cols, rows, gapXM, gapYM) => {
        const state = get()
        const d = state.districts.find((x) => x.meta.id === districtId)
        const src = d?.geometry.edificios.find((x) => x.id === buildingId)
        if (!d || !src) return
        const cCount = Math.max(1, Math.min(16, Math.round(cols)))
        const rCount = Math.max(1, Math.min(16, Math.round(rows)))
        if (cCount * rCount > 64) {
          state.showToast('La matriz está limitada a 64 elementos por operación.', 'err')
          return
        }
        const coords = state.projectIndex?.coordenadas
        const [minX, minY, maxX, maxY] = buildingBBox(src, coords)
        const stepX = Math.max(2, maxX - minX) + gapXM
        const stepY = Math.max(2, maxY - minY) + gapYM
        const yUp = coords ? isYUp(coords) : true

        const allIds = state.districts.flatMap((x) => x.geometry.edificios.map((b) => b.id))
        const clones: BuildingEntity[] = []
        for (let r = 0; r < rCount; r++) {
          for (let c = 0; c < cCount; c++) {
            if (r === 0 && c === 0) continue
            const dx = Math.round(c * stepX * 100) / 100
            const dy = Math.round((yUp ? -r * stepY : r * stepY) * 100) / 100
            const newId = nextId('ED', allIds)
            allIds.push(newId)
            clones.push(
              src.rect
                ? {
                    ...src,
                    id: newId,
                    nombre: `${src.nombre} [${c + 1},${r + 1}]`,
                    rect: {
                      ...src.rect,
                      x: Math.round((src.rect.x + dx) * 100) / 100,
                      y: Math.round((src.rect.y + dy) * 100) / 100,
                    },
                  }
                : {
                    ...src,
                    id: newId,
                    nombre: `${src.nombre} [${c + 1},${r + 1}]`,
                    poligono: translatePolygon(src.poligono!, dx, dy),
                    huecos: (src.huecos || []).map((h) => translatePolygon(h, dx, dy)),
                  },
            )
          }
        }
        if (clones.length === 0) return
        const nextRefs: BuildingRef[] = [
          { districtId, id: buildingId },
          ...clones.map((cl) => ({ districtId, id: cl.id })),
        ]

        set((s) => ({
          districts: s.districts.map((dx) =>
            dx.meta.id === districtId
              ? {
                  ...dx,
                  geometry: { ...dx.geometry, edificios: [...dx.geometry.edificios, ...clones] },
                }
              : dx,
          ),
          selectedBuildings: nextRefs,
          selected: { kind: 'building', districtId, id: buildingId },
          dirtyModules: addDirty(s.dirtyModules, `district_geo:${districtId}`),
        }))
        state.showToast(`Matriz ${cCount}×${rCount} creada (${clones.length + 1} bloques).`, 'ok')
      },

      createPolarArrayBuildings: (districtId, buildingId, count, radiusM, rotateItems) => {
        const state = get()
        const d = state.districts.find((x) => x.meta.id === districtId)
        const src = d?.geometry.edificios.find((x) => x.id === buildingId)
        if (!d || !src) return
        const n = Math.max(2, Math.min(32, Math.round(count)))
        const r = Math.max(4, radiusM)
        const coords = state.projectIndex?.coordenadas
        const [origCx, origCy] = buildingCentroid(src, coords)
        const yUp = coords ? isYUp(coords) : true
        const pivotX = origCx
        const pivotY = yUp ? origCy - r : origCy + r
        const baseOuter = src.rect
          ? getBuildingRectCorners(src.rect, coords)
          : src.poligono || []

        const allIds = state.districts.flatMap((x) => x.geometry.edificios.map((b) => b.id))
        const clones: BuildingEntity[] = []
        for (let i = 1; i < n; i++) {
          const degCw = (360 * i) / n
          const newId = nextId('ED', allIds)
          allIds.push(newId)
          if (rotateItems) {
            const worldDeg = yUp ? -degCw : degCw
            if (src.rect) {
              const rotatedPoly = rotatePolygonAround(baseOuter, pivotX, pivotY, worldDeg)
              clones.push({
                ...src,
                id: newId,
                nombre: `${src.nombre} (P${i + 1})`,
                forma: 'poligono',
                rect: null,
                poligono: rotatedPoly,
                huecos: [],
              })
            } else {
              clones.push({
                ...src,
                id: newId,
                nombre: `${src.nombre} (P${i + 1})`,
                poligono: rotatePolygonAround(baseOuter, pivotX, pivotY, worldDeg),
                huecos: (src.huecos || []).map((h) =>
                  rotatePolygonAround(h, pivotX, pivotY, worldDeg),
                ),
              })
            }
          } else {
            const worldRad = ((yUp ? -degCw : degCw) * Math.PI) / 180
            const v0x = origCx - pivotX
            const v0y = origCy - pivotY
            const targetCx = pivotX + v0x * Math.cos(worldRad) - v0y * Math.sin(worldRad)
            const targetCy = pivotY + v0x * Math.sin(worldRad) + v0y * Math.cos(worldRad)
            const dx = Math.round((targetCx - origCx) * 100) / 100
            const dy = Math.round((targetCy - origCy) * 100) / 100
            clones.push(
              src.rect
                ? {
                    ...src,
                    id: newId,
                    nombre: `${src.nombre} (P${i + 1})`,
                    rect: {
                      ...src.rect,
                      x: Math.round((src.rect.x + dx) * 100) / 100,
                      y: Math.round((src.rect.y + dy) * 100) / 100,
                    },
                  }
                : {
                    ...src,
                    id: newId,
                    nombre: `${src.nombre} (P${i + 1})`,
                    poligono: translatePolygon(baseOuter, dx, dy),
                    huecos: (src.huecos || []).map((h) => translatePolygon(h, dx, dy)),
                  },
            )
          }
        }
        if (clones.length === 0) return
        const nextRefs: BuildingRef[] = [
          { districtId, id: buildingId },
          ...clones.map((cl) => ({ districtId, id: cl.id })),
        ]

        set((s) => ({
          districts: s.districts.map((dx) =>
            dx.meta.id === districtId
              ? {
                  ...dx,
                  geometry: { ...dx.geometry, edificios: [...dx.geometry.edificios, ...clones] },
                }
              : dx,
          ),
          selectedBuildings: nextRefs,
          selected: { kind: 'building', districtId, id: buildingId },
          dirtyModules: addDirty(s.dirtyModules, `district_geo:${districtId}`),
        }))
        state.showToast(`Matriz polar de ${n} bloques creada (R=${r}m).`, 'ok')
      },

      alignSelectedBuildings: (mode) => {
        const state = get()
        if (state.selectedBuildings.length < 2) return
        const coords = state.projectIndex?.coordenadas
        const items: Array<{
          districtId: string
          b: BuildingEntity
          bbox: [number, number, number, number]
        }> = []
        let gMinX = Infinity
        let gMinY = Infinity
        let gMaxX = -Infinity
        let gMaxY = -Infinity

        for (const ref of state.selectedBuildings) {
          const d = state.districts.find((x) => x.meta.id === ref.districtId)
          const b = d?.geometry.edificios.find((x) => x.id === ref.id)
          if (!b) continue
          const bbox = buildingBBox(b, coords)
          if (bbox[0] < gMinX) gMinX = bbox[0]
          if (bbox[1] < gMinY) gMinY = bbox[1]
          if (bbox[2] > gMaxX) gMaxX = bbox[2]
          if (bbox[3] > gMaxY) gMaxY = bbox[3]
          items.push({ districtId: ref.districtId, b, bbox })
        }
        if (items.length < 2) return
        const gCx = (gMinX + gMaxX) / 2
        const gCy = (gMinY + gMaxY) / 2
        const updates = new Map<string, BuildingEntity>()
        const dirtyTokens: string[] = []

        for (const { districtId, b, bbox } of items) {
          const [minX, minY, maxX, maxY] = bbox
          let dx = 0
          let dy = 0
          if (mode === 'left') dx = gMinX - minX
          else if (mode === 'right') dx = gMaxX - maxX
          else if (mode === 'centerX') dx = gCx - (minX + maxX) / 2
          else if (mode === 'top') dy = gMaxY - maxY
          else if (mode === 'bottom') dy = gMinY - minY
          else if (mode === 'centerY') dy = gCy - (minY + maxY) / 2

          dx = Math.round(dx * 100) / 100
          dy = Math.round(dy * 100) / 100
          if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) continue
          dirtyTokens.push(`district_geo:${districtId}`)
          updates.set(
            `${districtId}:${b.id}`,
            b.rect
              ? {
                  ...b,
                  rect: {
                    ...b.rect,
                    x: Math.round((b.rect.x + dx) * 100) / 100,
                    y: Math.round((b.rect.y + dy) * 100) / 100,
                  },
                }
              : {
                  ...b,
                  poligono: translatePolygon(b.poligono!, dx, dy),
                  huecos: (b.huecos || []).map((h) => translatePolygon(h, dx, dy)),
                },
          )
        }
        if (updates.size === 0) return

        set((s) => ({
          districts: s.districts.map((dx) => ({
            ...dx,
            geometry: {
              ...dx.geometry,
              edificios: dx.geometry.edificios.map(
                (b) => updates.get(`${dx.meta.id}:${b.id}`) || b,
              ),
            },
          })),
          dirtyModules: addDirty(s.dirtyModules, ...dirtyTokens),
        }))
      },

      distributeSelectedBuildings: (axis) => {
        const state = get()
        if (state.selectedBuildings.length < 3) return
        const coords = state.projectIndex?.coordenadas
        const items: Array<{
          districtId: string
          b: BuildingEntity
          cx: number
          cy: number
        }> = []
        for (const ref of state.selectedBuildings) {
          const d = state.districts.find((x) => x.meta.id === ref.districtId)
          const b = d?.geometry.edificios.find((x) => x.id === ref.id)
          if (!b) continue
          const [bx1, by1, bx2, by2] = buildingBBox(b, coords)
          items.push({
            districtId: ref.districtId,
            b,
            cx: (bx1 + bx2) / 2,
            cy: (by1 + by2) / 2,
          })
        }
        if (items.length < 3) return
        items.sort((a, b) => (axis === 'x' ? a.cx - b.cx : a.cy - b.cy))
        const firstVal = axis === 'x' ? items[0].cx : items[0].cy
        const lastVal = axis === 'x' ? items[items.length - 1].cx : items[items.length - 1].cy
        const step = (lastVal - firstVal) / (items.length - 1)
        const updates = new Map<string, BuildingEntity>()
        const dirtyTokens: string[] = []

        for (let i = 1; i < items.length - 1; i++) {
          const item = items[i]
          const targetVal = firstVal + step * i
          const dx = axis === 'x' ? Math.round((targetVal - item.cx) * 100) / 100 : 0
          const dy = axis === 'y' ? Math.round((targetVal - item.cy) * 100) / 100 : 0
          if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) continue
          dirtyTokens.push(`district_geo:${item.districtId}`)
          updates.set(
            `${item.districtId}:${item.b.id}`,
            item.b.rect
              ? {
                  ...item.b,
                  rect: {
                    ...item.b.rect,
                    x: Math.round((item.b.rect.x + dx) * 100) / 100,
                    y: Math.round((item.b.rect.y + dy) * 100) / 100,
                  },
                }
              : {
                  ...item.b,
                  poligono: translatePolygon(item.b.poligono!, dx, dy),
                  huecos: (item.b.huecos || []).map((h) => translatePolygon(h, dx, dy)),
                },
          )
        }
        if (updates.size === 0) return

        set((s) => ({
          districts: s.districts.map((dx) => ({
            ...dx,
            geometry: {
              ...dx.geometry,
              edificios: dx.geometry.edificios.map(
                (b) => updates.get(`${dx.meta.id}:${b.id}`) || b,
              ),
            },
          })),
          dirtyModules: addDirty(s.dirtyModules, ...dirtyTokens),
        }))
      },

      applyDistrictCornerOp: (id, op, value) => {
        const state = get()
        const d = state.districts.find((x) => x.meta.id === id)
        if (!d || d.geometry.poligono.length < 3) return
        if (op === 'bake') {
          const baked = resolveCadPoints(d.geometry.poligono, d.geometry.cad_mod, true)
          set((s) => ({
            districts: s.districts.map((dx) =>
              dx.meta.id === id
                ? {
                    ...dx,
                    meta: {
                      ...dx.meta,
                      bbox: polygonBBox(baked),
                      centroide: polygonCentroid(baked),
                      area_m2: polygonAreaM2(baked),
                    },
                    geometry: { ...dx.geometry, poligono: baked, cad_mod: null },
                  }
                : dx,
            ),
            dirtyModules: addDirty(s.dirtyModules, `district_geo:${id}`),
          }))
          return
        }
        const nextMod =
          op === 'none'
            ? null
            : {
                tipo: op,
                valor:
                  op === 'smooth'
                    ? Math.max(1, Math.min(3, Math.round(value || 2)))
                    : Math.max(0.5, value || 4),
              }
        const resolved = resolveCadPoints(d.geometry.poligono, nextMod, true)
        set((s) => ({
          districts: s.districts.map((dx) =>
            dx.meta.id === id
              ? {
                  ...dx,
                  meta: {
                    ...dx.meta,
                    bbox: polygonBBox(resolved),
                    centroide: polygonCentroid(resolved),
                    area_m2: polygonAreaM2(resolved),
                  },
                  geometry: { ...dx.geometry, cad_mod: nextMod },
                }
              : dx,
          ),
          dirtyModules: addDirty(s.dirtyModules, `district_geo:${id}`),
        }))
      },

      applyLandscapeCornerOp: (id, op, value) => {
        const state = get()
        const z = state.landscape.zonas.find((x) => x.id === id)
        if (!z || z.poligono.length < 3) return
        if (op === 'bake') {
          const baked = resolveCadPoints(z.poligono, z.cad_mod, true)
          state.updateLandscapeZone(id, { poligono: baked, cad_mod: null })
          return
        }
        const nextMod =
          op === 'none'
            ? null
            : {
                tipo: op,
                valor:
                  op === 'smooth'
                    ? Math.max(1, Math.min(3, Math.round(value || 2)))
                    : Math.max(0.5, value || 4),
              }
        state.updateLandscapeZone(id, { cad_mod: nextMod })
      },

      applyRoadCurveOp: (id, op, value = 8) => {
        const state = get()
        const r = state.roads.caminos.find((x) => x.id === id)
        if (!r || r.puntos.length < 2) return
        if (op === 'reverse') {
          state.updateRoad(id, { puntos: [...r.puntos].reverse() })
          return
        }
        if (op === 'bake') {
          const baked = resolveCadPoints(r.puntos, r.cad_mod, false)
          state.updateRoad(id, { puntos: baked, cad_mod: null })
          return
        }
        if (op === 'none') {
          state.updateRoad(id, { cad_mod: null })
          return
        }
        if (r.puntos.length < 3) {
          state.showToast('El camino necesita al menos 3 vértices para curvar o suavizar.', 'info')
          return
        }
        const nextMod = {
          tipo: op,
          valor:
            op === 'smooth'
              ? Math.max(1, Math.min(3, Math.round(value || 2)))
              : Math.max(0.5, value || 8),
        } as const
        state.updateRoad(id, { cad_mod: nextMod })
      },

      updateBuilding: (districtId, buildingId, patch) =>
        set((s) => ({
          districts: s.districts.map((d) =>
            d.meta.id === districtId
              ? {
                  ...d,
                  geometry: {
                    ...d.geometry,
                    edificios: d.geometry.edificios.map((b) =>
                      b.id === buildingId ? { ...b, ...patch } : b,
                    ),
                  },
                }
              : d,
          ),
          dirtyModules: addDirty(s.dirtyModules, `district_geo:${districtId}`),
        })),

      deleteBuilding: (districtId, buildingId) =>
        set((s) => ({
          districts: s.districts.map((d) =>
            d.meta.id === districtId
              ? {
                  ...d,
                  geometry: {
                    ...d.geometry,
                    edificios: d.geometry.edificios.filter((b) => b.id !== buildingId),
                  },
                }
              : d,
          ),
          selected:
            s.selected?.kind === 'building' && s.selected.id === buildingId
              ? null
              : s.selected,
          selectedBuildings: s.selectedBuildings.filter(
            (r) => !(r.districtId === districtId && r.id === buildingId),
          ),
          dirtyModules: addDirty(s.dirtyModules, `district_geo:${districtId}`),
        })),

      addRoad: (points, tipo = 'bulevar_peatonal') => {
        const state = get()
        const id = nextId(
          'CAM',
          state.roads.caminos.map((r) => r.id),
        )
        const road: RoadEntity = {
          id,
          nombre: `Camino ${id}`,
          tipo,
          puntos: points,
          ancho_m: tipo === 'bulevar_peatonal' ? 16 : tipo === 'ruta_skate' ? 8 : 6,
          skate_apto: tipo !== 'acceso_servicio',
          cota_m: 0,
          estado_narrativo: 'vacia',
          skin: '',
          notas: '',
        }
        set((s) => ({
          roads: { ...s.roads, caminos: [...s.roads.caminos, road] },
          selected: { kind: 'road', id },
          activeTool: 'select',
          dirtyModules: addDirty(s.dirtyModules, 'roads'),
        }))
        return id
      },

      updateRoad: (id, patch) =>
        set((s) => ({
          roads: {
            ...s.roads,
            caminos: s.roads.caminos.map((r) => (r.id === id ? { ...r, ...patch } : r)),
          },
          dirtyModules: addDirty(s.dirtyModules, 'roads'),
        })),

      deleteRoad: (id) =>
        set((s) => ({
          roads: {
            ...s.roads,
            caminos: s.roads.caminos.filter((r) => r.id !== id),
          },
          selected: s.selected?.kind === 'road' && s.selected.id === id ? null : s.selected,
          dirtyModules: addDirty(s.dirtyModules, 'roads'),
        })),

      toggleRoadClosed: (roadId) =>
        set((s) => {
          const road = s.roads.caminos.find((r) => r.id === roadId)
          if (!road) return s
          if (!road.cerrado) {
            if (road.puntos.length < 3) return s
            let nextPts = road.puntos
            const first = road.puntos[0]
            const last = road.puntos[road.puntos.length - 1]
            if (
              road.puntos.length >= 4 &&
              Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.25
            ) {
              nextPts = road.puntos.slice(0, -1)
            }
            return {
              roads: {
                ...s.roads,
                caminos: s.roads.caminos.map((r) =>
                  r.id === roadId ? { ...r, puntos: nextPts, cerrado: true } : r,
                ),
              },
              dirtyModules: addDirty(s.dirtyModules, 'roads'),
            }
          }
          return {
            roads: {
              ...s.roads,
              caminos: s.roads.caminos.map((r) =>
                r.id === roadId ? { ...r, cerrado: false } : r,
              ),
            },
            dirtyModules: addDirty(s.dirtyModules, 'roads'),
          }
        }),

      mergeRoads: (sourceRoadId, targetRoadId) => {
        if (sourceRoadId === targetRoadId) return false
        const st = get()
        const src = st.roads.caminos.find((r) => r.id === sourceRoadId)
        const tgt = st.roads.caminos.find((r) => r.id === targetRoadId)
        if (!src || !tgt || src.cerrado || tgt.cerrado) return false
        if (src.puntos.length < 2 || tgt.puntos.length < 2) return false

        const srcStart = src.puntos[0]
        const srcEnd = src.puntos[src.puntos.length - 1]
        const tgtStart = tgt.puntos[0]
        const tgtEnd = tgt.puntos[tgt.puntos.length - 1]

        const combos = [
          {
            d: Math.hypot(srcEnd[0] - tgtStart[0], srcEnd[1] - tgtStart[1]),
            a: src.puntos,
            b: tgt.puntos,
          },
          {
            d: Math.hypot(srcEnd[0] - tgtEnd[0], srcEnd[1] - tgtEnd[1]),
            a: src.puntos,
            b: [...tgt.puntos].reverse(),
          },
          {
            d: Math.hypot(srcStart[0] - tgtStart[0], srcStart[1] - tgtStart[1]),
            a: [...src.puntos].reverse(),
            b: tgt.puntos,
          },
          {
            d: Math.hypot(srcStart[0] - tgtEnd[0], srcStart[1] - tgtEnd[1]),
            a: [...src.puntos].reverse(),
            b: [...tgt.puntos].reverse(),
          },
        ]
        combos.sort((c1, c2) => c1.d - c2.d)
        const best = combos[0]
        const mergedPts =
          best.d < 0.5 ? [...best.a, ...best.b.slice(1)] : [...best.a, ...best.b]

        set((s) => ({
          roads: {
            ...s.roads,
            caminos: s.roads.caminos
              .filter((r) => r.id !== targetRoadId)
              .map((r) =>
                r.id === sourceRoadId
                  ? { ...r, puntos: mergedPts, cad_mod: null }
                  : r,
              ),
          },
          selected: { kind: 'road', id: sourceRoadId },
          dirtyModules: addDirty(s.dirtyModules, 'roads'),
        }))
        return true
      },

      removeVertexAt: (target) =>
        set((s) => {
          if (target.kind === 'district') {
            const d = s.districts.find((x) => x.meta.id === target.id)
            if (!d || d.geometry.poligono.length <= 3) return s
            const nextPoly = d.geometry.poligono.filter((_, i) => i !== target.index)
            return {
              districts: s.districts.map((x) =>
                x.meta.id === target.id
                  ? { ...x, geometry: { ...x.geometry, poligono: nextPoly } }
                  : x,
              ),
              dirtyModules: addDirty(s.dirtyModules, `district_geo:${target.id}`),
            }
          }
          if (target.kind === 'landscape') {
            const z = s.landscape.zonas.find((x) => x.id === target.id)
            if (!z || z.poligono.length <= 3) return s
            const nextPoly = z.poligono.filter((_, i) => i !== target.index)
            return {
              landscape: {
                ...s.landscape,
                zonas: s.landscape.zonas.map((x) =>
                  x.id === target.id ? { ...x, poligono: nextPoly } : x,
                ),
              },
              dirtyModules: addDirty(s.dirtyModules, 'landscape'),
            }
          }
          if (target.kind === 'road') {
            const r = s.roads.caminos.find((x) => x.id === target.id)
            const minPts = r?.cerrado ? 3 : 2
            if (!r || r.puntos.length <= minPts) return s
            const nextPts = r.puntos.filter((_, i) => i !== target.index)
            return {
              roads: {
                ...s.roads,
                caminos: s.roads.caminos.map((x) =>
                  x.id === target.id ? { ...x, puntos: nextPts } : x,
                ),
              },
              dirtyModules: addDirty(s.dirtyModules, 'roads'),
            }
          }
          if (target.kind === 'building_outer' && target.districtId) {
            const d = s.districts.find((x) => x.meta.id === target.districtId)
            const b = d?.geometry.edificios.find((x) => x.id === target.id)
            if (!d || !b?.poligono || b.poligono.length <= 3) return s
            const nextPoly = b.poligono.filter((_, i) => i !== target.index)
            return {
              districts: s.districts.map((x) =>
                x.meta.id === target.districtId
                  ? {
                      ...x,
                      geometry: {
                        ...x.geometry,
                        edificios: x.geometry.edificios.map((eb) =>
                          eb.id === target.id ? { ...eb, poligono: nextPoly } : eb,
                        ),
                      },
                    }
                  : x,
              ),
              dirtyModules: addDirty(s.dirtyModules, `district_geo:${target.districtId}`),
            }
          }
          if (
            target.kind === 'building_hole' &&
            target.districtId &&
            target.holeIndex !== undefined
          ) {
            const d = s.districts.find((x) => x.meta.id === target.districtId)
            const b = d?.geometry.edificios.find((x) => x.id === target.id)
            const hole = b?.huecos?.[target.holeIndex]
            if (!d || !b?.huecos || !hole || hole.length <= 3) return s
            const nextHoles = b.huecos.map((h, hi) =>
              hi === target.holeIndex ? h.filter((_, vi) => vi !== target.index) : h,
            )
            return {
              districts: s.districts.map((x) =>
                x.meta.id === target.districtId
                  ? {
                      ...x,
                      geometry: {
                        ...x.geometry,
                        edificios: x.geometry.edificios.map((eb) =>
                          eb.id === target.id ? { ...eb, huecos: nextHoles } : eb,
                        ),
                      },
                    }
                  : x,
              ),
              dirtyModules: addDirty(s.dirtyModules, `district_geo:${target.districtId}`),
            }
          }
          return s
        }),

      moveSharedVertex: (origPt, finalPt, primaryTarget, tolM = 0.08) => {
        const fx = Math.round(finalPt[0] * 100) / 100
        const fy = Math.round(finalPt[1] * 100) / 100
        const matchesOrig = (pt: number[]) =>
          Math.hypot(pt[0] - origPt[0], pt[1] - origPt[1]) <= tolM

        let movedCount = 0
        const dirtyTokens: string[] = []
        const st = get()

        const nextDistricts = st.districts.map((d) => {
          let distDirty = false
          let nextPoly = d.geometry.poligono
          if (!st.layerLock.districts) {
            let polyChanged = false
            nextPoly = d.geometry.poligono.map((pt, idx) => {
              const isPrimary =
                primaryTarget.kind === 'district' &&
                primaryTarget.id === d.meta.id &&
                primaryTarget.index === idx
              if (isPrimary || matchesOrig(pt)) {
                polyChanged = true
                movedCount += 1
                return [fx, fy]
              }
              return pt
            })
            if (polyChanged) distDirty = true
          }

          let nextBuildings = d.geometry.edificios
          if (!st.layerLock.buildings) {
            let anyBldChanged = false
            nextBuildings = d.geometry.edificios.map((b) => {
              if (b.rect || !b.poligono) return b
              let bldChanged = false
              const newOuter = b.poligono.map((pt, idx) => {
                const isPrimary =
                  primaryTarget.kind === 'building_outer' &&
                  primaryTarget.districtId === d.meta.id &&
                  primaryTarget.id === b.id &&
                  primaryTarget.index === idx
                if (isPrimary || matchesOrig(pt)) {
                  bldChanged = true
                  movedCount += 1
                  return [fx, fy]
                }
                return pt
              })
              let newHoles = b.huecos
              if (b.huecos && b.huecos.length > 0) {
                newHoles = b.huecos.map((h, hIdx) =>
                  h.map((pt, vIdx) => {
                    const isPrimary =
                      primaryTarget.kind === 'building_hole' &&
                      primaryTarget.districtId === d.meta.id &&
                      primaryTarget.id === b.id &&
                      primaryTarget.holeIndex === hIdx &&
                      primaryTarget.index === vIdx
                    if (isPrimary || matchesOrig(pt)) {
                      bldChanged = true
                      movedCount += 1
                      return [fx, fy]
                    }
                    return pt
                  }),
                )
              }
              if (bldChanged) {
                anyBldChanged = true
                return { ...b, poligono: newOuter, ...(newHoles ? { huecos: newHoles } : {}) }
              }
              return b
            })
            if (anyBldChanged) distDirty = true
          }

          if (distDirty) {
            dirtyTokens.push(`district_geo:${d.meta.id}`)
            return {
              ...d,
              geometry: { ...d.geometry, poligono: nextPoly, edificios: nextBuildings },
            }
          }
          return d
        })

        let nextLandscape = st.landscape
        if (!st.layerLock.landscape) {
          let landChanged = false
          const nextZonas = st.landscape.zonas.map((z) => {
            let zChanged = false
            const newPoly = z.poligono.map((pt, idx) => {
              const isPrimary =
                primaryTarget.kind === 'landscape' &&
                primaryTarget.id === z.id &&
                primaryTarget.index === idx
              if (isPrimary || matchesOrig(pt)) {
                zChanged = true
                movedCount += 1
                return [fx, fy]
              }
              return pt
            })
            if (zChanged) {
              landChanged = true
              return { ...z, poligono: newPoly }
            }
            return z
          })
          if (landChanged) {
            dirtyTokens.push('landscape')
            nextLandscape = { ...st.landscape, zonas: nextZonas }
          }
        }

        let nextRoads = st.roads
        if (!st.layerLock.roads) {
          let roadsChanged = false
          const nextCaminos = st.roads.caminos.map((r) => {
            let rChanged = false
            const newPts = r.puntos.map((pt, idx) => {
              const isPrimary =
                primaryTarget.kind === 'road' &&
                primaryTarget.id === r.id &&
                primaryTarget.index === idx
              if (isPrimary || matchesOrig(pt)) {
                rChanged = true
                movedCount += 1
                return [fx, fy]
              }
              return pt
            })
            if (rChanged) {
              roadsChanged = true
              return { ...r, puntos: newPts }
            }
            return r
          })
          if (roadsChanged) {
            dirtyTokens.push('roads')
            nextRoads = { ...st.roads, caminos: nextCaminos }
          }
        }

        if (movedCount > 0) {
          set((s) => ({
            districts: nextDistricts,
            landscape: nextLandscape,
            roads: nextRoads,
            dirtyModules:
              dirtyTokens.length > 0 ? addDirty(s.dirtyModules, ...dirtyTokens) : s.dirtyModules,
          }))
        }
        return movedCount
      },

      addLandscapeZone: (polygon, tipo) => {
        const state = get()
        const kind = tipo ?? state.newLandscapeType
        const id = nextId(
          'PAIS',
          state.landscape.zonas.map((z) => z.id),
        )
        const labels: Record<LandscapeType, string> = {
          area_verde: 'Área Verde',
          agua: 'Espejo de Agua',
          fuente: 'Fuente',
          plaza: 'Plaza / Explanada',
          terreno_estepa: 'Terreno Estepa',
        }
        const zone: LandscapeZone = {
          id,
          nombre: `${labels[kind]} ${id}`,
          tipo: kind,
          poligono: polygon,
          cota_m: 0,
          color: null,
          densidad_arboles: kind === 'area_verde' ? 0.55 : 0,
          area_m2: polygonAreaM2(polygon),
          notas: '',
        }
        set((s) => ({
          landscape: { ...s.landscape, zonas: [...s.landscape.zonas, zone] },
          selected: { kind: 'landscape', id },
          activeTool: 'select',
          dirtyModules: addDirty(s.dirtyModules, 'landscape'),
        }))
        return id
      },

      updateLandscapeZone: (id, patch) =>
        set((s) => ({
          landscape: {
            ...s.landscape,
            zonas: s.landscape.zonas.map((z) => {
              if (z.id !== id) return z
              const updated = { ...z, ...patch }
              if (patch.poligono || patch.cad_mod !== undefined) {
                const resolved = resolveCadPoints(updated.poligono, updated.cad_mod, true)
                updated.area_m2 = polygonAreaM2(resolved)
              }
              return updated
            }),
          },
          dirtyModules: addDirty(s.dirtyModules, 'landscape'),
        })),

      deleteLandscapeZone: (id) =>
        set((s) => ({
          landscape: {
            ...s.landscape,
            zonas: s.landscape.zonas.filter((z) => z.id !== id),
          },
          selected:
            s.selected?.kind === 'landscape' && s.selected.id === id ? null : s.selected,
          dirtyModules: addDirty(s.dirtyModules, 'landscape'),
        })),

      addPoi: (x, y) => {
        const state = get()
        const id = nextId(
          'POI',
          state.events.pois.map((p) => p.id),
        )
        const container = state.districts.find((d) =>
          pointInPolygon(x, y, d.geometry.poligono),
        )
        const poi: PoiEntity = {
          id,
          nombre: `Hito ${id}`,
          tipo: 'hito',
          x: Math.round(x * 100) / 100,
          y: Math.round(y * 100) / 100,
          cota_m: container?.meta.cota_base_m ?? 0,
          distrito_id: container?.meta.id ?? null,
          mood_tension: 3,
          estado_narrativo: 'vacia',
          descripcion: '',
          notas: '',
          asset_ref: '',
          icono: '',
        }
        set((s) => ({
          events: { ...s.events, pois: [...s.events.pois, poi] },
          selected: { kind: 'poi', id },
          activeTool: 'select',
          dirtyModules: addDirty(s.dirtyModules, 'events'),
        }))
        return id
      },

      updatePoi: (id, patch) =>
        set((s) => ({
          events: {
            ...s.events,
            pois: s.events.pois.map((p) => (p.id === id ? { ...p, ...patch } : p)),
          },
          dirtyModules: addDirty(s.dirtyModules, 'events'),
        })),

      deletePoi: (id) =>
        set((s) => ({
          events: {
            ...s.events,
            pois: s.events.pois.filter((p) => p.id !== id),
          },
          selected: s.selected?.kind === 'poi' && s.selected.id === id ? null : s.selected,
          dirtyModules: addDirty(s.dirtyModules, 'events'),
        })),

      setStampsWindowOpen: (stampsWindowOpen) => set({ stampsWindowOpen }),
      toggleStampsWindow: () =>
        set((s) => ({ stampsWindowOpen: !s.stampsWindowOpen })),
      setCadImportModalOpen: (cadImportModalOpen) => set({ cadImportModalOpen }),
      setSaveModalTab: (saveModalTab) => set({ saveModalTab }),
      startMoveCommand: () =>
        set((s) => {
          if (!s.selected && s.selectedItems.length === 0) return s
          return { activeTool: 'select', moveCommandActive: true }
        }),
      cancelMoveCommand: () => set({ moveCommandActive: false }),
      translateSelectedEntities: (rawDx, rawDy) => {
        const dx = Math.round(rawDx * 100) / 100
        const dy = Math.round(rawDy * 100) / 100
        if (dx === 0 && dy === 0) {
          set({ moveCommandActive: false })
          return
        }
        set((s) => {
          const targets =
            s.selectedItems.length > 0
              ? s.selectedItems
              : s.selected
                ? [s.selected]
                : []
          if (targets.length === 0) return { moveCommandActive: false }

          const bldTargets = new Set(
            targets
              .filter(
                (it): it is { kind: 'building'; districtId: string; id: string } =>
                  it.kind === 'building',
              )
              .map((it) => `${it.districtId}:${it.id}`),
          )
          const distTargets = new Set(
            targets.filter((it) => it.kind === 'district').map((it) => it.id),
          )
          const landTargets = new Set(
            targets.filter((it) => it.kind === 'landscape').map((it) => it.id),
          )
          const roadTargets = new Set(
            targets.filter((it) => it.kind === 'road').map((it) => it.id),
          )
          const poiTargets = new Set(
            targets.filter((it) => it.kind === 'poi').map((it) => it.id),
          )

          const dirtyTokens: string[] = []

          const nextDistricts =
            bldTargets.size > 0 || distTargets.size > 0
              ? s.districts.map((d) => {
                  let nextMeta = d.meta
                  let nextGeo = d.geometry
                  if (distTargets.has(d.meta.id)) {
                    const nextPoly = translatePolygon(d.geometry.poligono, dx, dy)
                    nextGeo = { ...nextGeo, poligono: nextPoly }
                    if (nextPoly.length >= 3) {
                      nextMeta = {
                        ...d.meta,
                        bbox: polygonBBox(nextPoly),
                        centroide: polygonCentroid(nextPoly),
                      }
                    }
                    dirtyTokens.push(`district_geo:${d.meta.id}`)
                    dirtyTokens.push(`district_meta:${d.meta.id}`)
                  }
                  if (bldTargets.size > 0) {
                    let bChanged = false
                    const nextBlds = nextGeo.edificios.map((b) => {
                      if (!bldTargets.has(`${d.meta.id}:${b.id}`)) return b
                      bChanged = true
                      if (b.rect) {
                        return {
                          ...b,
                          rect: {
                            ...b.rect,
                            x: Math.round((b.rect.x + dx) * 100) / 100,
                            y: Math.round((b.rect.y + dy) * 100) / 100,
                          },
                        }
                      }
                      if (b.poligono) {
                        return {
                          ...b,
                          poligono: translatePolygon(b.poligono, dx, dy),
                          ...(b.huecos
                            ? { huecos: b.huecos.map((h) => translatePolygon(h, dx, dy)) }
                            : {}),
                        }
                      }
                      return b
                    })
                    if (bChanged) {
                      nextGeo = { ...nextGeo, edificios: nextBlds }
                      dirtyTokens.push(`district_geo:${d.meta.id}`)
                    }
                  }
                  return nextMeta !== d.meta || nextGeo !== d.geometry
                    ? { ...d, meta: nextMeta, geometry: nextGeo }
                    : d
                })
              : s.districts

          let nextRoads = s.roads
          if (roadTargets.size > 0) {
            nextRoads = {
              ...s.roads,
              caminos: s.roads.caminos.map((r) =>
                roadTargets.has(r.id)
                  ? { ...r, puntos: translatePolygon(r.puntos, dx, dy) }
                  : r,
              ),
            }
            dirtyTokens.push('roads')
          }

          let nextLandscape = s.landscape
          if (landTargets.size > 0) {
            nextLandscape = {
              ...s.landscape,
              zonas: s.landscape.zonas.map((z) =>
                landTargets.has(z.id)
                  ? { ...z, poligono: translatePolygon(z.poligono, dx, dy) }
                  : z,
              ),
            }
            dirtyTokens.push('landscape')
          }

          let nextEvents = s.events
          if (poiTargets.size > 0) {
            nextEvents = {
              ...s.events,
              pois: s.events.pois.map((p) =>
                poiTargets.has(p.id)
                  ? {
                      ...p,
                      x: Math.round((p.x + dx) * 100) / 100,
                      y: Math.round((p.y + dy) * 100) / 100,
                    }
                  : p,
              ),
            }
            dirtyTokens.push('events')
          }

          return {
            districts: nextDistricts,
            roads: nextRoads,
            landscape: nextLandscape,
            events: nextEvents,
            moveCommandActive: false,
            dirtyModules:
              dirtyTokens.length > 0 ? addDirty(s.dirtyModules, ...dirtyTokens) : s.dirtyModules,
          }
        })
      },
      setActiveStampId: (activeStampId) =>
        set((s) => ({
          activeStampId,
          activeTool: activeStampId
            ? 'stamp'
            : s.activeTool === 'stamp'
              ? 'select'
              : s.activeTool,
          rulerPoints: [],
        })),
      setStampRotationDeg: (deg) => {
        const norm = ((deg % 360) + 360) % 360
        set({ stampRotationDeg: Math.round(norm * 10) / 10 })
      },
      toggleCadOverlayLayer: (layerName) =>
        set((s) => ({
          cadOverlay: {
            ...s.cadOverlay,
            layers: s.cadOverlay.layers.map((l) =>
              l.name === layerName ? { ...l, visible: !l.visible } : l,
            ),
          },
          dirtyModules: addDirty(s.dirtyModules, 'cad_overlay'),
        })),
      setCadOverlayLayerOpacity: (layerName, opacity) =>
        set((s) => ({
          cadOverlay: {
            ...s.cadOverlay,
            layers: s.cadOverlay.layers.map((l) =>
              l.name === layerName
                ? { ...l, opacity: Math.max(0.05, Math.min(1, opacity)) }
                : l,
            ),
          },
          dirtyModules: addDirty(s.dirtyModules, 'cad_overlay'),
        })),
      setAllCadOverlayLayersVisible: (visible) =>
        set((s) => ({
          cadOverlay: {
            ...s.cadOverlay,
            layers: s.cadOverlay.layers.map((l) => ({ ...l, visible })),
          },
          dirtyModules: addDirty(s.dirtyModules, 'cad_overlay'),
        })),
      addStamp: (input) => {
        const state = get()
        const id =
          input.id?.trim() ||
          nextId(
            'SELLO',
            state.stamps.sellos.map((s) => s.id),
          )
        const stamp: BuildingStamp = {
          ...input,
          id,
        }
        set((s) => ({
          stamps: { ...s.stamps, sellos: [...s.stamps.sellos, stamp] },
          dirtyModules: addDirty(s.dirtyModules, 'stamps'),
        }))
        return id
      },
      deleteStamp: (id) =>
        set((s) => ({
          stamps: {
            ...s.stamps,
            sellos: s.stamps.sellos.filter((x) => x.id !== id),
          },
          activeStampId: s.activeStampId === id ? null : s.activeStampId,
          activeTool:
            s.activeStampId === id && s.activeTool === 'stamp'
              ? 'select'
              : s.activeTool,
          dirtyModules: addDirty(s.dirtyModules, 'stamps'),
        })),
      saveBuildingAsStamp: (districtId, buildingId) => {
        const state = get()
        const d = state.districts.find((x) => x.meta.id === districtId)
        const b = d?.geometry.edificios.find((x) => x.id === buildingId)
        if (!d || !b) return null
        const [bx1, by1, bx2, by2] = buildingBBox(b, state.projectIndex?.coordenadas)
        const [cx, cy] = buildingCentroid(b, state.projectIndex?.coordenadas)
        const width = Math.max(2, Math.round((bx2 - bx1) * 100) / 100)
        const length = Math.max(2, Math.round((by2 - by1) * 100) / 100)
        let polyLocal: number[][] | undefined
        if (!b.rect && b.poligono && b.poligono.length >= 3) {
          const resolved =
            b.cad_mod && b.cad_mod.tipo !== 'none'
              ? resolveCadPoints(b.poligono, b.cad_mod, true)
              : b.poligono
          polyLocal = resolved.map(([px, py]) => [
            Math.round((px - cx) * 100) / 100,
            Math.round((py - cy) * 100) / 100,
          ])
        }
        const id = state.addStamp({
          nombre: b.nombre || b.id,
          categoria: 'Del Proyecto',
          ancho_m: b.rect ? Math.round(b.rect.width * 100) / 100 : width,
          largo_m: b.rect ? Math.round(b.rect.height * 100) / 100 : length,
          altura_m: b.altura_m || 12,
          forma: b.forma || (b.rect ? 'rect' : 'poligono'),
          poligono_local: polyLocal,
          hueco_ratio: b.huecos && b.huecos.length > 0 ? 0.45 : undefined,
          color: b.color || d.meta.color,
          asset_ref: b.blueprint || b.asset_ref || '',
          asset_state: b.estado_activo || 'placeholder',
          tags: [d.meta.id.toLowerCase()],
          notas: b.notas || '',
        })
        return id
      },
      loadCityCadPresetStamps: () => {
        const state = get()
        const existing = new Set(state.stamps.sellos.map((s) => s.id))
        const missing = CITYCAD_PRESET_STAMPS.filter((s) => !existing.has(s.id))
        if (missing.length === 0) return 0
        set((s) => ({
          stamps: { ...s.stamps, sellos: [...s.stamps.sellos, ...missing] },
          dirtyModules: addDirty(s.dirtyModules, 'stamps'),
        }))
        return missing.length
      },
      placeStampAt: (stampId, worldX, worldY, rotationDeg) => {
        const state = get()
        const stamp = state.stamps.sellos.find((x) => x.id === stampId)
        if (!stamp) return null
        if (state.districts.length === 0) {
          state.showToast('Crea al menos un distrito antes de colocar un sello.', 'err')
          return null
        }
        const rot = rotationDeg !== undefined ? rotationDeg : state.stampRotationDeg
        const { outer, huecos, forma } = buildStampFootprint(stamp, worldX, worldY, rot)
        const target =
          state.districts.find((d) => pointInPolygon(worldX, worldY, d.geometry.poligono)) ||
          state.districts[0]

        const allIds = state.districts.flatMap((d) =>
          d.geometry.edificios.map((b) => b.id),
        )
        const id = nextId('ED', allIds)
        const yUp = state.projectIndex?.coordenadas
          ? isYUp(state.projectIndex.coordenadas)
          : true

        const canUseRect =
          forma === 'rect' &&
          (!stamp.poligono_local || stamp.poligono_local.length < 3) &&
          Math.abs(rot % 360) <= 1e-4

        const newBuilding: BuildingEntity = {
          id,
          nombre: `${stamp.nombre} (${id})`,
          tipo: 'edificio',
          forma: canUseRect ? 'rect' : forma,
          rect: canUseRect
            ? {
                x: Math.round((worldX - stamp.ancho_m / 2) * 100) / 100,
                y:
                  Math.round(
                    (yUp ? worldY + stamp.largo_m / 2 : worldY - stamp.largo_m / 2) * 100,
                  ) / 100,
                width: stamp.ancho_m,
                height: stamp.largo_m,
                rotation: 0,
              }
            : null,
          poligono: canUseRect ? null : outer,
          huecos: canUseRect ? [] : huecos,
          altura_m: stamp.altura_m,
          cota_base_m: target.meta.cota_base_m,
          color: stamp.color || null,
          estado_activo: stamp.asset_state || 'real_en_motor',
          asset_ref: stamp.asset_ref || '',
          blueprint: stamp.asset_ref || '',
          stamp_id: stamp.id,
          mood_tension: null,
          estado_narrativo: null,
          icono: '',
          skin: '',
          skin_modo: 'auto',
          notas: stamp.notas || `Colocado desde sello '${stamp.nombre}'.`,
        }

        set((s) => ({
          districts: s.districts.map((d) =>
            d.meta.id === target.meta.id
              ? {
                  ...d,
                  geometry: {
                    ...d.geometry,
                    edificios: [...d.geometry.edificios, newBuilding],
                  },
                }
              : d,
          ),
          selected: { kind: 'building', id, districtId: target.meta.id },
          selectedBuildings: [{ districtId: target.meta.id, id }],
          dirtyModules: addDirty(s.dirtyModules, `district_geo:${target.meta.id}`),
        }))
        return { districtId: target.meta.id, id }
      },

      reorderSelected: (direction) => {
        const s = get()
        if (!s.selected) {
          s.showToast('Selecciona un objeto para cambiar su orden.', 'info')
          return
        }
        const moveItem = <T,>(arr: T[], idx: number): T[] | null => {
          if (idx < 0 || arr.length <= 1) return null
          let targetIdx = idx
          if (direction === 'front') targetIdx = arr.length - 1
          else if (direction === 'back') targetIdx = 0
          else if (direction === 'forward') targetIdx = Math.min(arr.length - 1, idx + 1)
          else targetIdx = Math.max(0, idx - 1)
          if (targetIdx === idx) return null
          const copy = [...arr]
          const [item] = copy.splice(idx, 1)
          copy.splice(targetIdx, 0, item)
          return copy
        }

        const dirLabel =
          direction === 'front'
            ? 'al frente'
            : direction === 'back'
              ? 'al fondo'
              : direction === 'forward'
                ? 'adelante'
                : 'atrás'

        if (s.selected.kind === 'building') {
          const { districtId, id } = s.selected
          const d = s.districts.find((x) => x.meta.id === districtId)
          if (!d) return
          const idx = d.geometry.edificios.findIndex((b) => b.id === id)
          const reordered = moveItem(d.geometry.edificios, idx)
          if (!reordered) return
          set((curr) => ({
            districts: curr.districts.map((dx) =>
              dx.meta.id === districtId
                ? { ...dx, geometry: { ...dx.geometry, edificios: reordered } }
                : dx,
            ),
            dirtyModules: addDirty(curr.dirtyModules, `district_geo:${districtId}`),
          }))
          s.showToast(`Bloque movido ${dirLabel}.`, 'info')
        } else if (s.selected.kind === 'landscape') {
          const idx = s.landscape.zonas.findIndex((z) => z.id === s.selected!.id)
          const reordered = moveItem(s.landscape.zonas, idx)
          if (!reordered) return
          set((curr) => ({
            landscape: { ...curr.landscape, zonas: reordered },
            dirtyModules: addDirty(curr.dirtyModules, 'landscape'),
          }))
          s.showToast(`Zona movida ${dirLabel}.`, 'info')
        } else if (s.selected.kind === 'road') {
          const idx = s.roads.caminos.findIndex((r) => r.id === s.selected!.id)
          const reordered = moveItem(s.roads.caminos, idx)
          if (!reordered) return
          set((curr) => ({
            roads: { ...curr.roads, caminos: reordered },
            dirtyModules: addDirty(curr.dirtyModules, 'roads'),
          }))
          s.showToast(`Camino movido ${dirLabel}.`, 'info')
        } else if (s.selected.kind === 'district') {
          const idx = s.districts.findIndex((d) => d.meta.id === s.selected!.id)
          const reordered = moveItem(s.districts, idx)
          if (!reordered) return
          set((curr) => ({
            districts: reordered,
            dirtyModules: addDirty(curr.dirtyModules, 'project'),
          }))
          s.showToast(`Distrito movido ${dirLabel}.`, 'info')
        } else if (s.selected.kind === 'poi') {
          const idx = s.events.pois.findIndex((p) => p.id === s.selected!.id)
          const reordered = moveItem(s.events.pois, idx)
          if (!reordered) return
          set((curr) => ({
            events: { ...curr.events, pois: reordered },
            dirtyModules: addDirty(curr.dirtyModules, 'events'),
          }))
          s.showToast(`Hito movido ${dirLabel}.`, 'info')
        }
      },

      convertAreaEntity: (target, landscapeType = 'plaza') => {
        const s = get()
        if (!s.selected) {
          s.showToast('Selecciona primero un edificio, paisaje o distrito.', 'info')
          return false
        }
        if (s.selected.kind === 'road' || s.selected.kind === 'poi') {
          s.showToast('Solo los objetos con área (edificio, paisaje, distrito) se pueden convertir.', 'err')
          return false
        }

        let poly: number[][] = []
        let cadMod: BuildingEntity['cad_mod'] = null
        let holes: number[][][] = []
        let nombre = ''
        let color: string | null = null
        let notas = ''
        let cota = 0

        if (s.selected.kind === 'building') {
          const { districtId, id } = s.selected
          const d = s.districts.find((x) => x.meta.id === districtId)
          const b = d?.geometry.edificios.find((x) => x.id === id)
          if (!d || !b) return false
          poly = b.rect
            ? getBuildingRectCorners(b.rect, s.projectIndex?.coordenadas)
            : (b.poligono || []).map(([x, y]) => [x, y])
          cadMod = b.cad_mod ?? null
          holes = b.huecos || []
          nombre = b.nombre
          color = b.color ?? null
          notas = b.notas
          cota = b.cota_base_m
        } else if (s.selected.kind === 'landscape') {
          const z = s.landscape.zonas.find((x) => x.id === s.selected!.id)
          if (!z) return false
          poly = z.poligono.map(([x, y]) => [x, y])
          cadMod = z.cad_mod ?? null
          nombre = z.nombre
          color = z.color ?? null
          notas = z.notas
          cota = z.cota_m
        } else if (s.selected.kind === 'district') {
          const d = s.districts.find((x) => x.meta.id === s.selected!.id)
          if (!d) return false
          poly = d.geometry.poligono.map(([x, y]) => [x, y])
          cadMod = d.geometry.cad_mod ?? null
          nombre = d.meta.nombre
          color = d.meta.color
          notas = d.notes
          cota = d.meta.cota_base_m
        }

        if (poly.length < 3) {
          s.showToast('La figura seleccionada no tiene un polígono válido.', 'err')
          return false
        }
        const cleanPoly = poly.map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100])
        const [cx, cy] = polygonCentroid(cleanPoly)

        if (target === 'landscape') {
          if (s.selected.kind === 'landscape') {
            s.updateLandscapeZone(s.selected.id, {
              tipo: landscapeType,
              densidad_arboles: landscapeType === 'area_verde' ? 0.5 : 0,
            })
            s.showToast(`Zona cambiada a ${landscapeType}.`, 'ok')
            return true
          }
          const newId = nextId(
            'PAIS',
            s.landscape.zonas.map((z) => z.id),
          )
          const resolved = resolveCadPoints(cleanPoly, cadMod, true)
          const newZone: LandscapeZone = {
            id: newId,
            nombre: nombre || `Zona ${newId}`,
            tipo: landscapeType,
            poligono: cleanPoly,
            cad_mod: cadMod,
            cota_m: cota,
            color,
            densidad_arboles: landscapeType === 'area_verde' ? 0.5 : 0,
            area_m2: polygonAreaM2(resolved),
            notas,
          }

          if (s.selected.kind === 'building') {
            const { districtId, id } = s.selected
            set((curr) => ({
              districts: curr.districts.map((dx) =>
                dx.meta.id === districtId
                  ? {
                      ...dx,
                      geometry: {
                        ...dx.geometry,
                        edificios: dx.geometry.edificios.filter((b) => b.id !== id),
                      },
                    }
                  : dx,
              ),
              landscape: { ...curr.landscape, zonas: [...curr.landscape.zonas, newZone] },
              selected: { kind: 'landscape', id: newId },
              selectedBuildings: [],
              dirtyModules: addDirty(curr.dirtyModules, `district_geo:${districtId}`, 'landscape'),
            }))
            s.showToast(`Convertido a ${landscapeType} (${newId}).`, 'ok')
            return true
          }

          if (s.selected.kind === 'district') {
            const srcId = s.selected.id
            const remaining = s.districts.filter((d) => d.meta.id !== srcId)
            const srcD = s.districts.find((d) => d.meta.id === srcId)
            if (srcD && srcD.geometry.edificios.length > 0 && remaining.length === 0) {
              s.showToast('El único distrito tiene edificios adentro; crea otro distrito antes de convertirlo.', 'err')
              return false
            }
            const host = remaining.find((d) => pointInPolygon(cx, cy, d.geometry.poligono)) || remaining[0]
            const extraDirty = host && srcD && srcD.geometry.edificios.length > 0
              ? [`district_geo:${host.meta.id}`]
              : []
            set((curr) => ({
              districts: curr.districts
                .filter((d) => d.meta.id !== srcId)
                .map((d) =>
                  host && d.meta.id === host.meta.id && srcD && srcD.geometry.edificios.length > 0
                    ? {
                        ...d,
                        geometry: {
                          ...d.geometry,
                          edificios: [...d.geometry.edificios, ...srcD.geometry.edificios],
                        },
                      }
                    : d,
                ),
              landscape: { ...curr.landscape, zonas: [...curr.landscape.zonas, newZone] },
              selected: { kind: 'landscape', id: newId },
              selectedBuildings: [],
              dirtyModules: addDirty(curr.dirtyModules, `deleted_district:${srcId}`, 'landscape', ...extraDirty),
            }))
            s.showToast(`Distrito convertido a ${landscapeType} (${newId}).`, 'ok')
            return true
          }
        }

        if (target === 'building') {
          if (s.selected.kind === 'building') {
            s.showToast('El objeto ya es un edificio.', 'info')
            return false
          }
          const srcKind = s.selected.kind
          const srcId = s.selected.id
          const candidates = srcKind === 'district' ? s.districts.filter((d) => d.meta.id !== srcId) : s.districts
          if (candidates.length === 0) {
            s.showToast('Se requiere al menos un distrito contenedor para convertir a edificio.', 'err')
            return false
          }
          const host = candidates.find((d) => pointInPolygon(cx, cy, d.geometry.poligono)) || candidates[0]
          const allIds = s.districts.flatMap((d) => d.geometry.edificios.map((b) => b.id))
          const newId = nextId('ED', allIds)
          const newBuilding: BuildingEntity = {
            id: newId,
            nombre: nombre || `Bloque ${newId}`,
            tipo: 'edificio',
            forma: holes.length > 0 ? 'patio' : 'poligono',
            rect: null,
            poligono: cleanPoly,
            huecos: holes,
            cad_mod: cadMod,
            altura_m: 12,
            cota_base_m: cota,
            color,
            estado_activo: 'placeholder',
            asset_ref: '',
            blueprint: '',
            stamp_id: null,
            mood_tension: null,
            estado_narrativo: null,
            icono: '',
            skin: '',
            skin_modo: 'auto',
            notas,
          }

          if (srcKind === 'landscape') {
            set((curr) => ({
              districts: curr.districts.map((d) =>
                d.meta.id === host.meta.id
                  ? { ...d, geometry: { ...d.geometry, edificios: [...d.geometry.edificios, newBuilding] } }
                  : d,
              ),
              landscape: {
                ...curr.landscape,
                zonas: curr.landscape.zonas.filter((z) => z.id !== srcId),
              },
              selected: { kind: 'building', districtId: host.meta.id, id: newId },
              selectedBuildings: [{ districtId: host.meta.id, id: newId }],
              dirtyModules: addDirty(curr.dirtyModules, `district_geo:${host.meta.id}`, 'landscape'),
            }))
            s.showToast(`Convertido a edificio (${newId}).`, 'ok')
            return true
          }

          if (srcKind === 'district') {
            const srcD = s.districts.find((d) => d.meta.id === srcId)
            const carried = srcD ? srcD.geometry.edificios : []
            set((curr) => ({
              districts: curr.districts
                .filter((d) => d.meta.id !== srcId)
                .map((d) =>
                  d.meta.id === host.meta.id
                    ? {
                        ...d,
                        geometry: {
                          ...d.geometry,
                          edificios: [...d.geometry.edificios, ...carried, newBuilding],
                        },
                      }
                    : d,
                ),
              selected: { kind: 'building', districtId: host.meta.id, id: newId },
              selectedBuildings: [{ districtId: host.meta.id, id: newId }],
              dirtyModules: addDirty(curr.dirtyModules, `deleted_district:${srcId}`, `district_geo:${host.meta.id}`),
            }))
            s.showToast(`Distrito convertido a edificio (${newId}).`, 'ok')
            return true
          }
        }

        if (target === 'district') {
          if (s.selected.kind === 'district') {
            s.showToast('El objeto ya es un distrito.', 'info')
            return false
          }
          const srcKind = s.selected.kind
          const newId = nextId(
            'D',
            s.districts.map((d) => d.meta.id),
          )
          const resolved = resolveCadPoints(cleanPoly, cadMod, true)
          const newDistrict: DistrictBundle = {
            meta: {
              id: newId,
              nombre: nombre || `Distrito ${newId}`,
              color: color || '#E5A93C',
              trama: 'solid',
              resumen: '',
              descripcion: '',
              mood_tension: 2,
              estado_narrativo: 'vacia',
              cota_base_m: cota,
              tags: [],
              activos_vinculados: [],
              skin: '',
              bbox: polygonBBox(resolved),
              centroide: polygonCentroid(resolved),
              area_m2: polygonAreaM2(resolved),
            },
            geometry: {
              schema_version: 1,
              distrito_id: newId,
              poligono: cleanPoly,
              cad_mod: cadMod,
              parcelas: [],
              edificios: [],
            },
            notes: notas || `# ${newId}\n`,
          }

          if (srcKind === 'building') {
            const { districtId, id } = s.selected
            set((curr) => ({
              districts: [
                ...curr.districts.map((d) =>
                  d.meta.id === districtId
                    ? { ...d, geometry: { ...d.geometry, edificios: d.geometry.edificios.filter((b) => b.id !== id) } }
                    : d,
                ),
                newDistrict,
              ],
              selected: { kind: 'district', id: newId },
              selectedBuildings: [],
              dirtyModules: addDirty(
                curr.dirtyModules,
                `district_geo:${districtId}`,
                `district_meta:${newId}`,
                `district_geo:${newId}`,
                `district_notes:${newId}`,
              ),
            }))
            s.showToast(`Convertido a distrito (${newId}).`, 'ok')
            return true
          }

          if (srcKind === 'landscape') {
            const srcId = s.selected.id
            set((curr) => ({
              districts: [...curr.districts, newDistrict],
              landscape: {
                ...curr.landscape,
                zonas: curr.landscape.zonas.filter((z) => z.id !== srcId),
              },
              selected: { kind: 'district', id: newId },
              selectedBuildings: [],
              dirtyModules: addDirty(
                curr.dirtyModules,
                'landscape',
                `district_meta:${newId}`,
                `district_geo:${newId}`,
                `district_notes:${newId}`,
              ),
            }))
            s.showToast(`Convertido a distrito (${newId}).`, 'ok')
            return true
          }
        }

        return false
      },

      rotateSelectedBuilding: (deltaDeg) => {
        const s = get()
        if (s.selected?.kind !== 'building') return
        const { districtId, id } = s.selected
        const d = s.districts.find((x) => x.meta.id === districtId)
        const b = d?.geometry.edificios.find((x) => x.id === id)
        if (!b) return
        if (b.rect) {
          const nextRot = ((Math.round((b.rect.rotation + deltaDeg) * 10) / 10) % 360 + 360) % 360
          s.updateBuilding(districtId, id, { rect: { ...b.rect, rotation: nextRot } })
        } else {
          s.rotatePolygonBuilding(districtId, id, deltaDeg)
        }
      },

      deleteSelected: () => {
        const s = get()
        if (s.selectedItems.length >= 2) {
          const removeDistIds = new Set<string>()
          const removeBldKeys = new Set<string>()
          const removeRoadIds = new Set<string>()
          const removeLandIds = new Set<string>()
          const removePoiIds = new Set<string>()
          const dirtyTokens: string[] = []

          for (const it of s.selectedItems) {
            if (it.kind === 'district') {
              removeDistIds.add(it.id)
              dirtyTokens.push(`deleted_district:${it.id}`)
            } else if (it.kind === 'building') {
              removeBldKeys.add(`${it.districtId}:${it.id}`)
              dirtyTokens.push(`district_geo:${it.districtId}`)
            } else if (it.kind === 'road') {
              removeRoadIds.add(it.id)
              dirtyTokens.push('roads')
            } else if (it.kind === 'landscape') {
              removeLandIds.add(it.id)
              dirtyTokens.push('landscape')
            } else if (it.kind === 'poi') {
              removePoiIds.add(it.id)
              dirtyTokens.push('events')
            }
          }

          set((curr) => ({
            districts: curr.districts
              .filter((dx) => !removeDistIds.has(dx.meta.id))
              .map((dx) => ({
                ...dx,
                geometry: {
                  ...dx.geometry,
                  edificios: dx.geometry.edificios.filter(
                    (b) => !removeBldKeys.has(`${dx.meta.id}:${b.id}`),
                  ),
                },
              })),
            roads:
              removeRoadIds.size > 0
                ? {
                    ...curr.roads,
                    caminos: curr.roads.caminos.filter((r) => !removeRoadIds.has(r.id)),
                  }
                : curr.roads,
            landscape:
              removeLandIds.size > 0
                ? {
                    ...curr.landscape,
                    zonas: curr.landscape.zonas.filter((z) => !removeLandIds.has(z.id)),
                  }
                : curr.landscape,
            events:
              removePoiIds.size > 0
                ? {
                    ...curr.events,
                    pois: curr.events.pois.filter((p) => !removePoiIds.has(p.id)),
                  }
                : curr.events,
            selected: null,
            selectedBuildings: [],
            selectedItems: [],
            dirtyModules:
              dirtyTokens.length > 0 ? addDirty(curr.dirtyModules, ...dirtyTokens) : curr.dirtyModules,
          }))
          return
        }
        if (s.selectedBuildings.length >= 2) {
          const removeKeys = new Set(
            s.selectedBuildings.map((r) => `${r.districtId}:${r.id}`),
          )
          const dirtyTokens = Array.from(
            new Set(s.selectedBuildings.map((r) => `district_geo:${r.districtId}`)),
          )
          set((curr) => ({
            districts: curr.districts.map((dx) => ({
              ...dx,
              geometry: {
                ...dx.geometry,
                edificios: dx.geometry.edificios.filter(
                  (b) => !removeKeys.has(`${dx.meta.id}:${b.id}`),
                ),
              },
            })),
            selected: null,
            selectedBuildings: [],
            selectedItems: [],
            dirtyModules: addDirty(curr.dirtyModules, ...dirtyTokens),
          }))
          return
        }
        if (!s.selected) return
        if (s.selected.kind === 'district') s.deleteDistrict(s.selected.id)
        else if (s.selected.kind === 'building')
          s.deleteBuilding(s.selected.districtId, s.selected.id)
        else if (s.selected.kind === 'road') s.deleteRoad(s.selected.id)
        else if (s.selected.kind === 'landscape') s.deleteLandscapeZone(s.selected.id)
        else if (s.selected.kind === 'poi') s.deletePoi(s.selected.id)
      },

      duplicateSelected: () => {
        const s = get()
        if (s.selectedItems.length >= 2) {
          const allBldIds = s.districts.flatMap((x) => x.geometry.edificios.map((b) => b.id))
          const allRoadIds = s.roads.caminos.map((r) => r.id)
          const allLandIds = s.landscape.zonas.map((z) => z.id)
          const allPoiIds = s.events.pois.map((p) => p.id)

          const clonesByDistrict = new Map<string, BuildingEntity[]>()
          const newRoads: RoadEntity[] = []
          const newZones: LandscapeZone[] = []
          const newPois: PoiEntity[] = []
          const newItems: Array<NonNullable<SelectedEntity>> = []
          const dirtyTokens: string[] = []

          for (const it of s.selectedItems) {
            if (it.kind === 'building') {
              const d = s.districts.find((x) => x.meta.id === it.districtId)
              const src = d?.geometry.edificios.find((b) => b.id === it.id)
              if (!d || !src) continue
              const newId = nextId('ED', allBldIds)
              allBldIds.push(newId)
              const clone: BuildingEntity = src.rect
                ? {
                    ...src,
                    id: newId,
                    nombre: `${src.nombre} (Copia)`,
                    rect: { ...src.rect, x: src.rect.x + 12, y: src.rect.y - 12 },
                  }
                : {
                    ...src,
                    id: newId,
                    nombre: `${src.nombre} (Copia)`,
                    poligono: translatePolygon(src.poligono!, 12, -12),
                    huecos: (src.huecos || []).map((h) => translatePolygon(h, 12, -12)),
                  }
              const list = clonesByDistrict.get(it.districtId) || []
              list.push(clone)
              clonesByDistrict.set(it.districtId, list)
              newItems.push({ kind: 'building', districtId: it.districtId, id: newId })
              dirtyTokens.push(`district_geo:${it.districtId}`)
            } else if (it.kind === 'road') {
              const src = s.roads.caminos.find((r) => r.id === it.id)
              if (!src) continue
              const newId = nextId('CAM', allRoadIds)
              allRoadIds.push(newId)
              newRoads.push({
                ...src,
                id: newId,
                nombre: `${src.nombre} (Copia)`,
                puntos: translatePolygon(src.puntos, 12, -12),
              })
              newItems.push({ kind: 'road', id: newId })
              dirtyTokens.push('roads')
            } else if (it.kind === 'landscape') {
              const src = s.landscape.zonas.find((z) => z.id === it.id)
              if (!src) continue
              const newId = nextId('PAIS', allLandIds)
              allLandIds.push(newId)
              newZones.push({
                ...src,
                id: newId,
                nombre: `${src.nombre} (Copia)`,
                poligono: translatePolygon(src.poligono, 12, -12),
              })
              newItems.push({ kind: 'landscape', id: newId })
              dirtyTokens.push('landscape')
            } else if (it.kind === 'poi') {
              const src = s.events.pois.find((p) => p.id === it.id)
              if (!src) continue
              const newId = nextId('POI', allPoiIds)
              allPoiIds.push(newId)
              newPois.push({
                ...src,
                id: newId,
                nombre: `${src.nombre} (Copia)`,
                x: src.x + 12,
                y: src.y - 12,
              })
              newItems.push({ kind: 'poi', id: newId })
              dirtyTokens.push('events')
            }
          }

          if (newItems.length === 0) return
          set((curr) => ({
            districts: curr.districts.map((dx) => {
              const adds = clonesByDistrict.get(dx.meta.id) || []
              return adds.length > 0
                ? {
                    ...dx,
                    geometry: { ...dx.geometry, edificios: [...dx.geometry.edificios, ...adds] },
                  }
                : dx
            }),
            roads:
              newRoads.length > 0
                ? { ...curr.roads, caminos: [...curr.roads.caminos, ...newRoads] }
                : curr.roads,
            landscape:
              newZones.length > 0
                ? { ...curr.landscape, zonas: [...curr.landscape.zonas, ...newZones] }
                : curr.landscape,
            events:
              newPois.length > 0
                ? { ...curr.events, pois: [...curr.events.pois, ...newPois] }
                : curr.events,
            selectedItems: newItems,
            selectedBuildings: extractBuildingRefs(newItems),
            selected: newItems[0],
            dirtyModules: addDirty(curr.dirtyModules, ...dirtyTokens),
          }))
          return
        }
        if (s.selectedBuildings.length >= 2) {
          const allIds = s.districts.flatMap((x) => x.geometry.edificios.map((b) => b.id))
          const clonesByDistrict = new Map<string, BuildingEntity[]>()
          const newRefs: BuildingRef[] = []
          const dirtyTokens: string[] = []
          for (const ref of s.selectedBuildings) {
            const d = s.districts.find((x) => x.meta.id === ref.districtId)
            const src = d?.geometry.edificios.find((b) => b.id === ref.id)
            if (!d || !src) continue
            const newId = nextId('ED', allIds)
            allIds.push(newId)
            const clone: BuildingEntity = src.rect
              ? {
                  ...src,
                  id: newId,
                  nombre: `${src.nombre} (Copia)`,
                  rect: { ...src.rect, x: src.rect.x + 12, y: src.rect.y - 12 },
                }
              : {
                  ...src,
                  id: newId,
                  nombre: `${src.nombre} (Copia)`,
                  poligono: translatePolygon(src.poligono!, 12, -12),
                  huecos: (src.huecos || []).map((h) => translatePolygon(h, 12, -12)),
                }
            const list = clonesByDistrict.get(ref.districtId) || []
            list.push(clone)
            clonesByDistrict.set(ref.districtId, list)
            newRefs.push({ districtId: ref.districtId, id: newId })
            dirtyTokens.push(`district_geo:${ref.districtId}`)
          }
          if (newRefs.length === 0) return
          set((curr) => ({
            districts: curr.districts.map((dx) => {
              const adds = clonesByDistrict.get(dx.meta.id) || []
              return adds.length > 0
                ? {
                    ...dx,
                    geometry: { ...dx.geometry, edificios: [...dx.geometry.edificios, ...adds] },
                  }
                : dx
            }),
            selectedBuildings: newRefs,
            selected: { kind: 'building', districtId: newRefs[0].districtId, id: newRefs[0].id },
            dirtyModules: addDirty(curr.dirtyModules, ...dirtyTokens),
          }))
          return
        }
        if (!s.selected) return
        if (s.selected.kind === 'building') {
          const { districtId, id } = s.selected
          const d = s.districts.find((x) => x.meta.id === districtId)
          const src = d?.geometry.edificios.find((b) => b.id === id)
          if (!d || !src || (!src.rect && (!src.poligono || src.poligono.length < 3))) return
          const allBuildingIds = s.districts.flatMap((x) =>
            x.geometry.edificios.map((b) => b.id),
          )
          const newId = nextId('ED', allBuildingIds)
          const clone: BuildingEntity = src.rect
            ? {
                ...src,
                id: newId,
                nombre: `${src.nombre} (Copia)`,
                rect: { ...src.rect, x: src.rect.x + 12, y: src.rect.y - 12 },
              }
            : {
                ...src,
                id: newId,
                nombre: `${src.nombre} (Copia)`,
                poligono: translatePolygon(src.poligono!, 12, -12),
                huecos: (src.huecos || []).map((h) => translatePolygon(h, 12, -12)),
              }
          set((curr) => ({
            districts: curr.districts.map((dx) =>
              dx.meta.id === districtId
                ? {
                    ...dx,
                    geometry: {
                      ...dx.geometry,
                      edificios: [...dx.geometry.edificios, clone],
                    },
                  }
                : dx,
            ),
            selected: { kind: 'building', id: newId, districtId },
            selectedBuildings: [{ districtId, id: newId }],
            dirtyModules: addDirty(curr.dirtyModules, `district_geo:${districtId}`),
          }))
        } else if (s.selected.kind === 'poi') {
          const src = s.events.pois.find((p) => p.id === s.selected!.id)
          if (!src) return
          const newId = nextId(
            'POI',
            s.events.pois.map((p) => p.id),
          )
          const clone: PoiEntity = {
            ...src,
            id: newId,
            nombre: `${src.nombre} (Copia)`,
            x: src.x + 12,
            y: src.y - 12,
          }
          set((curr) => ({
            events: { ...curr.events, pois: [...curr.events.pois, clone] },
            selected: { kind: 'poi', id: newId },
            dirtyModules: addDirty(curr.dirtyModules, 'events'),
          }))
        }
      },

      undo: () => {
        const temporalApi = useEditorStore.temporal.getState()
        if (temporalApi.pastStates.length === 0) return
        const s = get()
        const prev: DocumentSlice = {
          projectIndex: s.projectIndex,
          districts: s.districts,
          roads: s.roads,
          landscape: s.landscape,
          events: s.events,
          narrativeArc: s.narrativeArc,
          stamps: s.stamps,
        }
        temporalApi.undo()
        const after = get()
        const next: DocumentSlice = {
          projectIndex: after.projectIndex,
          districts: after.districts,
          roads: after.roads,
          landscape: after.landscape,
          events: after.events,
          narrativeArc: after.narrativeArc,
          stamps: after.stamps,
        }
        s.syncDirtyAfterUndoRedo(prev, next)
      },

      redo: () => {
        const temporalApi = useEditorStore.temporal.getState()
        if (temporalApi.futureStates.length === 0) return
        const s = get()
        const prev: DocumentSlice = {
          projectIndex: s.projectIndex,
          districts: s.districts,
          roads: s.roads,
          landscape: s.landscape,
          events: s.events,
          narrativeArc: s.narrativeArc,
          stamps: s.stamps,
        }
        temporalApi.redo()
        const after = get()
        const next: DocumentSlice = {
          projectIndex: after.projectIndex,
          districts: after.districts,
          roads: after.roads,
          landscape: after.landscape,
          events: after.events,
          narrativeArc: after.narrativeArc,
          stamps: after.stamps,
        }
        s.syncDirtyAfterUndoRedo(prev, next)
      },

      syncDirtyAfterUndoRedo: (prev, next) => {
        const tokens: string[] = []
        if (prev.projectIndex !== next.projectIndex) tokens.push('project')
        if (prev.roads !== next.roads) tokens.push('roads')
        if (prev.landscape !== next.landscape) tokens.push('landscape')
        if (prev.events !== next.events) tokens.push('events')
        if (prev.narrativeArc !== next.narrativeArc) tokens.push('narrative_arc')
        if (prev.stamps !== next.stamps) tokens.push('stamps')

        const prevMap = new Map(prev.districts.map((d) => [d.meta.id, d]))
        const nextMap = new Map(next.districts.map((d) => [d.meta.id, d]))
        for (const [id, d] of nextMap) {
          const old = prevMap.get(id)
          if (!old) {
            tokens.push(`district_meta:${id}`, `district_geo:${id}`, `district_notes:${id}`)
          } else {
            if (old.meta !== d.meta) tokens.push(`district_meta:${id}`)
            if (old.geometry !== d.geometry) tokens.push(`district_geo:${id}`)
            if (old.notes !== d.notes) tokens.push(`district_notes:${id}`)
          }
        }
        for (const id of prevMap.keys()) {
          if (!nextMap.has(id)) tokens.push(`deleted_district:${id}`)
        }
        if (tokens.length > 0) {
          set((s) => ({ dirtyModules: addDirty(s.dirtyModules, ...tokens) }))
        }
      },
    }),
    {
      partialize: (state): DocumentSlice => ({
        projectIndex: state.projectIndex,
        districts: state.districts,
        roads: state.roads,
        landscape: state.landscape,
        events: state.events,
        narrativeArc: state.narrativeArc,
        stamps: state.stamps,
      }),
      equality: (past, curr) =>
        past.projectIndex === curr.projectIndex &&
        past.districts === curr.districts &&
        past.roads === curr.roads &&
        past.landscape === curr.landscape &&
        past.events === curr.events &&
        past.narrativeArc === curr.narrativeArc &&
        past.stamps === curr.stamps,
      limit: 80,
    },
  ),
)
