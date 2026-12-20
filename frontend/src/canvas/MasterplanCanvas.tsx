import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import {
  Circle,
  Group,
  Image as KonvaImage,
  Layer,
  Line,
  Rect,
  Shape,
  Stage,
  Text,
  Transformer,
} from 'react-konva'
import Konva from 'konva'
import { useBackdropImage, useProjectIcons } from './assetLoader'
import { resolveCadPoints } from './cadOps'
import {
  buildingBBox,
  buildingCentroid,
  canvasToWorld,
  computeDistrictHierarchy,
  computeTravelTimes,
  createCourtyardRectPolygons,
  createEllipsePolygon,
  createRegularPolygon,
  createRingPolygons,
  getBuildingRectCorners,
  isYUp,
  measureAngleDeg,
  pointInPolygon,
  polygonAreaM2,
  polygonBBox,
  polygonCentroid,
  polygonPerimeterM,
  polylineLengthMeters,
  snapValue,
  translatePolygon,
  worldToCanvas,
} from './coords'
import { DynamicInputHud } from './DynamicInputHud'
import {
  drawProceduralBuildingRoof,
  drawProceduralLandscape,
  drawProceduralPolygonBuildingRoof,
  drawProceduralRoad,
} from './proceduralSkins'
import {
  collectSnapGeometry,
  computeCadSnap,
  findClosestSegment,
  type SnapExcludeTarget,
  type SnapSegment,
} from './snapEngine'
import { buildStampFootprint, useEditorStore } from '../store/useEditorStore'
import { getHatchPatternCanvas } from '../theme/hatches'
import {
  getBuildingVisualStyle,
  getDistrictVisualStyle,
  getRoadVisualStyle,
  resolveBuildingIconKey,
  resolvePoiIconKey,
} from '../modes/viewModes'
import { useLocale, useT } from '../i18n/useT'
import { getLandscapeLabel, LANDSCAPE_TYPE_STYLES, POI_TYPE_COLORS } from '../theme/palettes'
import type {
  AreaDrawMode,
  BuildingDrawMode,
  LandscapeType,
  RulerMode,
  SnapResult,
} from '../types/masterplan'

export interface MasterplanCanvasHandle {
  exportAiPng: () => Promise<string>
  fitAll: () => void
}

Konva.dragButtons = [0]

const GRID_STEPS = [
  0.1, 0.25, 0.5, 1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000,
]

function formatGridLabel(value: number, step: number): string {
  const clean = Math.abs(value) < 1e-6 ? 0 : value
  if (step < 0.25) return `${clean.toFixed(2)}m`
  if (step < 1) return `${clean.toFixed(1)}m`
  return `${Math.round(clean)}m`
}

function createRectPolygon(x1: number, y1: number, x2: number, y2: number): number[][] {
  const minX = Math.min(x1, x2)
  const maxX = Math.max(x1, x2)
  const minY = Math.min(y1, y2)
  const maxY = Math.max(y1, y2)
  return [
    [Math.round(minX * 100) / 100, Math.round(maxY * 100) / 100],
    [Math.round(maxX * 100) / 100, Math.round(maxY * 100) / 100],
    [Math.round(maxX * 100) / 100, Math.round(minY * 100) / 100],
    [Math.round(minX * 100) / 100, Math.round(minY * 100) / 100],
  ]
}

function shouldShowVertexGrips(pts: number[][], stageScale: number): boolean {
  if (pts.length <= 24) return true
  let perim = 0
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % pts.length]
    perim += Math.hypot(b[0] - a[0], b[1] - a[1])
  }
  const avgEdgePx = (perim / pts.length) * stageScale
  return avgEdgePx >= 10
}

function resolveBuildingSkinKey(
  explicitSkin: string | undefined,
  iconKey: string | null,
  tipo: string,
): string | null {
  if (explicitSkin === 'none') return null
  if (explicitSkin) return explicitSkin
  if (iconKey === 'torre') return 'techo_torre'
  if (iconKey === 'comercial') return 'techo_comercial'
  if (iconKey === 'residencial') return 'techo_residencial'
  if (iconKey === 'parque') return 'techo_plaza'
  if (iconKey === 'skate') return 'techo_skate'
  if ((tipo || '').toLowerCase().includes('servicio')) return 'techo_servicio'
  return null
}

function applyOrthoConstraint(
  anchor: [number, number],
  target: [number, number],
  ortho90: boolean,
  snap45: boolean,
): [number, number] {
  const dx = target[0] - anchor[0]
  const dy = target[1] - anchor[1]
  const len = Math.hypot(dx, dy)
  if (len < 0.001) return target
  if (ortho90 && !snap45) {
    return Math.abs(dx) >= Math.abs(dy)
      ? [anchor[0] + dx, anchor[1]]
      : [anchor[0], anchor[1] + dy]
  }
  if (snap45) {
    const angle = Math.atan2(dy, dx)
    const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4)
    return [
      Math.round((anchor[0] + len * Math.cos(snapped)) * 100) / 100,
      Math.round((anchor[1] + len * Math.sin(snapped)) * 100) / 100,
    ]
  }
  return target
}

export interface MasterplanCanvasProps {
  onOpenContextMenu?: (pos: { x: number; y: number }) => void
  onCloseContextMenu?: () => void
}

export const MasterplanCanvas = React.forwardRef<
  MasterplanCanvasHandle,
  MasterplanCanvasProps
>(({ onOpenContextMenu, onCloseContextMenu }, ref) => {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const stageRef = useRef<Konva.Stage | null>(null)
  const cadCursorRef = useRef<HTMLDivElement | null>(null)
  const transformerRef = useRef<Konva.Transformer | null>(null)
  const buildingRefs = useRef<Record<string, Konva.Group | null>>({})
  const districtsLayerRef = useRef<Konva.Layer | null>(null)
  const landscapeLayerRef = useRef<Konva.Layer | null>(null)
  const roadsLayerRef = useRef<Konva.Layer | null>(null)
  const buildingsGroupRef = useRef<Konva.Group | null>(null)

  const [size, setSize] = useState({ width: 900, height: 650 })
  const [stagePos, setStagePos] = useState({ x: 450, y: 325 })
  const [stageScale, setStageScale] = useState(0.75)
  const [spacePressed, setSpacePressed] = useState(false)
  const [shiftPressed, setShiftPressed] = useState(false)
  const [ctrlPressed, setCtrlPressed] = useState(false)
  const [altPressed, setAltPressed] = useState(false)
  const [moveBasePt, setMoveBasePt] = useState<[number, number] | null>(null)
  const [moveTargetPt, setMoveTargetPt] = useState<[number, number] | null>(null)
  const [isPanning, setIsPanning] = useState(false)
  const isPanningRef = useRef(false)
  const panMovedRef = useRef(false)
  const cursorRafRef = useRef<number | null>(null)
  const pendingCursorWorldRef = useRef<[number, number] | null>(null)
  const panOriginRef = useRef<{ x: number; y: number; sx: number; sy: number } | null>(null)
  const rightClickRef = useRef<{ x: number; y: number; target: Konva.Node | null } | null>(null)
  const trackDwellRef = useRef<number | null>(null)
  const vertexHintTimerRef = useRef<number | null>(null)
  const [trackingPoints, setTrackingPoints] = useState<Array<[number, number]>>([])
  const [parallelRefSeg, setParallelRefSeg] = useState<SnapSegment | null>(null)
  const [vertexActionHint, setVertexActionHint] = useState<{
    message: string
    actionLabel: string
    onAction: () => void
  } | null>(null)

  const dismissVertexActionHint = useCallback(() => {
    if (vertexHintTimerRef.current !== null) {
      window.clearTimeout(vertexHintTimerRef.current)
      vertexHintTimerRef.current = null
    }
    setVertexActionHint(null)
  }, [])

  const showVertexActionHint = useCallback(
    (hint: { message: string; actionLabel: string; onAction: () => void }) => {
      if (vertexHintTimerRef.current !== null) {
        window.clearTimeout(vertexHintTimerRef.current)
      }
      setVertexActionHint(hint)
      vertexHintTimerRef.current = window.setTimeout(() => {
        vertexHintTimerRef.current = null
        setVertexActionHint(null)
      }, 6000)
    },
    [],
  )

  useEffect(() => {
    return () => {
      if (cursorRafRef.current !== null) {
        window.cancelAnimationFrame(cursorRafRef.current)
      }
      if (trackDwellRef.current !== null) {
        window.clearTimeout(trackDwellRef.current)
      }
      if (vertexHintTimerRef.current !== null) {
        window.clearTimeout(vertexHintTimerRef.current)
      }
    }
  }, [])

  // Estados de dibujo en curso
  const [draftPoly, setDraftPoly] = useState<number[][]>([])
  const [draftLandscape, setDraftLandscape] = useState<number[][]>([])
  const [draftRoad, setDraftRoad] = useState<number[][]>([])
  const [draftBuildingStart, setDraftBuildingStart] = useState<[number, number] | null>(null)
  const [draftBuildingPoly, setDraftBuildingPoly] = useState<number[][]>([])
  const [draftAreaStart, setDraftAreaStart] = useState<[number, number] | null>(null)
  const [marqueeBox, setMarqueeBox] = useState<{
    start: [number, number]
    end: [number, number]
    phase: 'pressing' | 'anchored'
  } | null>(null)
  const [marqueeScopeIndex, setMarqueeScopeIndex] = useState(0)
  const [marqueeScopeMenuOpen, setMarqueeScopeMenuOpen] = useState(false)
  const [marqueeArmed, setMarqueeArmed] = useState(false)
  const marqueeActiveRef = useRef(false)
  marqueeActiveRef.current = Boolean(marqueeBox)
  const pendingDistrictMarqueeRef = useRef<{
    startWorld: [number, number]
    startScreen: { x: number; y: number }
  } | null>(null)
  const marqueeSuppressUntilRef = useRef(0)
  const isMarqueeClickSuppressed = () =>
    marqueeActiveRef.current || performance.now() < marqueeSuppressUntilRef.current
  const [hoverWorld, setHoverWorld] = useState<[number, number]>([0, 0])
  const [activeSnap, setActiveSnap] = useState<SnapResult>({ point: [0, 0], kind: 'none' })
  const [draggingVertex, setDraggingVertex] = useState<{
    kind: 'district' | 'road' | 'landscape' | 'building_outer' | 'building_hole'
    id: string
    districtId?: string
    holeIndex?: number
    index: number
    origPt: [number, number]
    worldPt: [number, number]
    mode: 'drag' | 'click'
  } | null>(null)
  const draggingVertexNodeRef = useRef<Konva.Node | null>(null)
  const vertexCommittedByKeyRef = useRef(false)
  const vertexDraggedRef = useRef(false)
  const [isDraggingEntity, setIsDraggingEntity] = useState(false)
  const [isTransformingEntity, setIsTransformingEntity] = useState(false)
  const [pointerScreen, setPointerScreen] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const locale = useLocale()
  const t = useT()

  // Input dinámico junto al cursor (estilo AutoCAD DYNMODE)
  const [dynActiveField, setDynActiveField] = useState<'A' | 'B'>('A')
  const [dynBufferA, setDynBufferA] = useState('')
  const [dynBufferB, setDynBufferB] = useState('')

  const projectPath = useEditorStore((s) => s.projectPath)
  const projectIndex = useEditorStore((s) => s.projectIndex)
  const districts = useEditorStore((s) => s.districts)
  const roads = useEditorStore((s) => s.roads)
  const landscape = useEditorStore((s) => s.landscape)
  const events = useEditorStore((s) => s.events)
  const stamps = useEditorStore((s) => s.stamps)
  const cadOverlay = useEditorStore((s) => s.cadOverlay)
  const activeStampId = useEditorStore((s) => s.activeStampId)
  const stampRotationDeg = useEditorStore((s) => s.stampRotationDeg)
  const viewMode = useEditorStore((s) => s.viewMode)
  const activeTool = useEditorStore((s) => s.activeTool)
  const selected = useEditorStore((s) => s.selected)
  const selectedBuildings = useEditorStore((s) => s.selectedBuildings)
  const selectedItems = useEditorStore((s) => s.selectedItems)
  const moveCommandActive = useEditorStore((s) => s.moveCommandActive)
  const snapEnabled = useEditorStore((s) => s.snapEnabled)
  const snapStepM = useEditorStore((s) => s.snapStepM)
  const snapOptions = useEditorStore((s) => s.snapOptions)
  const snapTrackingEnabled = useEditorStore((s) => s.snapTrackingEnabled)
  const orthoEnabled = useEditorStore((s) => s.orthoEnabled)
  const customBackdropDataUrl = useEditorStore((s) => s.customBackdropDataUrl)
  const layerVisibility = useEditorStore((s) => s.layerVisibility)
  const layerLock = useEditorStore((s) => s.layerLock)
  const xrayMode = useEditorStore((s) => s.xrayMode)
  const topoEditEnabled = useEditorStore((s) => s.topoEditEnabled)
  const rulerPoints = useEditorStore((s) => s.rulerPoints)
  const rulerMode = useEditorStore((s) => s.rulerMode)
  const newLandscapeType = useEditorStore((s) => s.newLandscapeType)
  const buildingDrawMode = useEditorStore((s) => s.buildingDrawMode)
  const landscapeDrawMode = useEditorStore((s) => s.landscapeDrawMode)
  const districtDrawMode = useEditorStore((s) => s.districtDrawMode)
  const buildingCircleSides = useEditorStore((s) => s.buildingCircleSides)
  const buildingWingWidthM = useEditorStore((s) => s.buildingWingWidthM)
  const stageFitNonce = useEditorStore((s) => s.stageFitNonce)
  const focusTarget = useEditorStore((s) => s.focusTarget)

  const setSelected = useEditorStore((s) => s.setSelected)
  const toggleBuildingInSelection = useEditorStore((s) => s.toggleBuildingInSelection)
  const toggleEntityInSelection = useEditorStore((s) => s.toggleEntityInSelection)
  const setMultiSelectedBuildings = useEditorStore((s) => s.setMultiSelectedBuildings)
  const mergeMultiSelectedBuildings = useEditorStore((s) => s.mergeMultiSelectedBuildings)
  const cancelMoveCommand = useEditorStore((s) => s.cancelMoveCommand)
  const translateSelectedEntities = useEditorStore((s) => s.translateSelectedEntities)
  const setCursorWorld = useEditorStore((s) => s.setCursorWorld)
  const setZoomScale = useEditorStore((s) => s.setZoomScale)
  const setRulerPoints = useEditorStore((s) => s.setRulerPoints)
  const setRulerMode = useEditorStore((s) => s.setRulerMode)
  const setNewLandscapeType = useEditorStore((s) => s.setNewLandscapeType)
  const setBuildingDrawMode = useEditorStore((s) => s.setBuildingDrawMode)
  const setLandscapeDrawMode = useEditorStore((s) => s.setLandscapeDrawMode)
  const setDistrictDrawMode = useEditorStore((s) => s.setDistrictDrawMode)
  const setBuildingCircleSides = useEditorStore((s) => s.setBuildingCircleSides)
  const setBuildingWingWidthM = useEditorStore((s) => s.setBuildingWingWidthM)
  const setCustomBackdropDataUrl = useEditorStore((s) => s.setCustomBackdropDataUrl)
  const addDistrict = useEditorStore((s) => s.addDistrict)
  const updateDistrictPolygon = useEditorStore((s) => s.updateDistrictPolygon)
  const addLandscapeZone = useEditorStore((s) => s.addLandscapeZone)
  const updateLandscapeZone = useEditorStore((s) => s.updateLandscapeZone)
  const addBuildingRect = useEditorStore((s) => s.addBuildingRect)
  const addBuildingPolygon = useEditorStore((s) => s.addBuildingPolygon)
  const updateBuilding = useEditorStore((s) => s.updateBuilding)
  const addRoad = useEditorStore((s) => s.addRoad)
  const updateRoad = useEditorStore((s) => s.updateRoad)
  const toggleRoadClosed = useEditorStore((s) => s.toggleRoadClosed)
  const mergeRoads = useEditorStore((s) => s.mergeRoads)
  const removeVertexAt = useEditorStore((s) => s.removeVertexAt)
  const moveSharedVertex = useEditorStore((s) => s.moveSharedVertex)
  const addPoi = useEditorStore((s) => s.addPoi)
  const updatePoi = useEditorStore((s) => s.updatePoi)
  const setActiveTool = useEditorStore((s) => s.setActiveTool)
  const setActiveStampId = useEditorStore((s) => s.setActiveStampId)
  const setStampRotationDeg = useEditorStore((s) => s.setStampRotationDeg)
  const placeStampAt = useEditorStore((s) => s.placeStampAt)

  const iconsMap = useProjectIcons()

  const coords = projectIndex?.coordenadas ?? {
    unidades: 'm' as const,
    sistema: 'blender_cad_y_up' as const,
    unreal_escala_cm: 100,
    origen_m: [0, 0] as [number, number],
    limites_m: { min_x: -600, max_x: 600, min_y: -600, max_y: 600 },
  }

  const mobility = projectIndex?.movilidad ?? {
    caminata_ms: 1.4,
    trote_ms: 3.0,
    skate_ms: 5.5,
  }

  const ambientacion = projectIndex?.ambientacion ?? {
    fondo_preset: 'estepa_fria' as const,
    fondo_opacidad: 0.45,
    fondo_ruta_personalizada: '',
  }

  const backdropImage = useBackdropImage(
    ambientacion.fondo_preset,
    projectPath,
    ambientacion.fondo_ruta_personalizada,
    customBackdropDataUrl,
    setCustomBackdropDataUrl,
  )

  const clearDynInput = useCallback(() => {
    setDynBufferA('')
    setDynBufferB('')
    setDynActiveField('A')
  }, [])

  useEffect(() => {
    setDraftBuildingStart(null)
    setDraftBuildingPoly([])
    setDraftAreaStart(null)
    setMarqueeBox(null)
    setMarqueeScopeIndex(0)
    setMarqueeScopeMenuOpen(false)
    setMarqueeArmed(false)
    setDraggingVertex(null)
    clearDynInput()
  }, [activeTool, buildingDrawMode, landscapeDrawMode, districtDrawMode, clearDynInput])

  useEffect(() => {
    if (!marqueeBox) setMarqueeScopeMenuOpen(false)
  }, [marqueeBox])

  useEffect(() => {
    draggingVertexNodeRef.current = null
    setDraggingVertex(null)
    if (!moveCommandActive) {
      setMoveBasePt(null)
      setMoveTargetPt(null)
      clearDynInput()
    }
  }, [moveCommandActive, clearDynInput])

  const fitAll = useCallback(() => {
    const b = coords.limites_m
    const worldW = Math.max(100, b.max_x - b.min_x)
    const worldH = Math.max(100, b.max_y - b.min_y)
    const padding = 0.86
    const scale = Math.min((size.width * padding) / worldW, (size.height * padding) / worldH)
    const clampedScale = Math.max(0.08, Math.min(8, scale))
    const cxWorld = (b.min_x + b.max_x) / 2
    const cyWorld = (b.min_y + b.max_y) / 2
    const [cxCanvas, cyCanvas] = worldToCanvas(cxWorld, cyWorld, coords)
    setStageScale(clampedScale)
    setZoomScale(clampedScale)
    setStagePos({
      x: size.width / 2 - cxCanvas * clampedScale,
      y: size.height / 2 - cyCanvas * clampedScale,
    })
  }, [coords, setZoomScale, size.height, size.width])

  useEffect(() => {
    if (!containerRef.current) return
    const obs = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (rect && rect.width > 50 && rect.height > 50) {
        setSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) })
      }
    })
    obs.observe(containerRef.current)
    return () => obs.disconnect()
  }, [])

  useEffect(() => {
    if (stageFitNonce > 0) fitAll()
  }, [stageFitNonce, fitAll])

  useEffect(() => {
    if (!focusTarget) return
    const [cx, cy] = worldToCanvas(focusTarget.x, focusTarget.y, coords)
    const targetScale = Math.max(stageScale, 1.05)
    setStageScale(targetScale)
    setZoomScale(targetScale)
    setStagePos({
      x: size.width / 2 - cx * targetScale,
      y: size.height / 2 - cy * targetScale,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTarget])

  const activeAreaDrawMode: AreaDrawMode | null =
    activeTool === 'landscape'
      ? landscapeDrawMode
      : activeTool === 'district'
        ? districtDrawMode
        : null
  const isAreaRectMode =
    activeAreaDrawMode === 'rect' || activeAreaDrawMode === 'ellipse'
  const isAreaCircleMode = activeAreaDrawMode === 'circle'

  // Punto de anclaje activo cuando estamos dibujando polígono/camino/regla
  const activeAnchor: [number, number] | null = useMemo(() => {
    if (activeTool === 'district' && districtDrawMode === 'polygon' && draftPoly.length > 0) {
      const last = draftPoly[draftPoly.length - 1]
      return [last[0], last[1]]
    }
    if (activeTool === 'landscape' && landscapeDrawMode === 'polygon' && draftLandscape.length > 0) {
      const last = draftLandscape[draftLandscape.length - 1]
      return [last[0], last[1]]
    }
    if (activeTool === 'road' && draftRoad.length > 0) {
      const last = draftRoad[draftRoad.length - 1]
      return [last[0], last[1]]
    }
    if (
      activeTool === 'building' &&
      buildingDrawMode === 'polygon' &&
      draftBuildingPoly.length > 0
    ) {
      const last = draftBuildingPoly[draftBuildingPoly.length - 1]
      return [last[0], last[1]]
    }
    if (activeTool === 'ruler' && rulerPoints.length > 0) {
      const last = rulerPoints[rulerPoints.length - 1]
      return [last[0], last[1]]
    }
    return null
  }, [
    activeTool,
    buildingDrawMode,
    districtDrawMode,
    draftBuildingPoly,
    draftLandscape,
    draftPoly,
    draftRoad,
    landscapeDrawMode,
    rulerPoints,
  ])

  const snapAnchor: [number, number] | null = useMemo(
    () =>
      activeAnchor ??
      (moveCommandActive && moveBasePt
        ? moveBasePt
        : activeTool === 'building'
          ? draftBuildingStart
          : activeTool === 'landscape' || activeTool === 'district'
            ? draftAreaStart
            : null),
    [activeAnchor, activeTool, draftAreaStart, draftBuildingStart, moveBasePt, moveCommandActive],
  )

  useEffect(() => {
    setTrackingPoints([])
    setParallelRefSeg(null)
  }, [activeTool])

  const effectiveTargetWorld: [number, number] = useMemo(() => {
    if (activeAnchor && (orthoEnabled || shiftPressed)) {
      return applyOrthoConstraint(activeAnchor, hoverWorld, orthoEnabled, shiftPressed)
    }
    return hoverWorld
  }, [activeAnchor, hoverWorld, orthoEnabled, shiftPressed])

  const polarPreview = useMemo(() => {
    if (!activeAnchor) return { dist: 0, angleDeg: 0 }
    const dx = effectiveTargetWorld[0] - activeAnchor[0]
    const dy = effectiveTargetWorld[1] - activeAnchor[1]
    const dist = Math.hypot(dx, dy)
    let angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI
    if (angleDeg < 0) angleDeg += 360
    return {
      dist: Math.round(dist * 10) / 10,
      angleDeg: Math.round(angleDeg * 10) / 10,
    }
  }, [activeAnchor, effectiveTargetWorld])

  const rectPreview = useMemo(() => {
    const start =
      activeTool === 'building' &&
      (buildingDrawMode === 'rect' ||
        buildingDrawMode === 'courtyard' ||
        buildingDrawMode === 'ellipse')
        ? draftBuildingStart
        : isAreaRectMode
          ? draftAreaStart
          : null
    if (!start) return { w: 0, h: 0 }
    return {
      w: Math.round(Math.abs(hoverWorld[0] - start[0]) * 10) / 10,
      h: Math.round(Math.abs(hoverWorld[1] - start[1]) * 10) / 10,
    }
  }, [activeTool, buildingDrawMode, draftAreaStart, draftBuildingStart, hoverWorld, isAreaRectMode])

  const radiusPreview = useMemo(() => {
    const start =
      activeTool === 'building' &&
      (buildingDrawMode === 'circle' || buildingDrawMode === 'ring')
        ? draftBuildingStart
        : isAreaCircleMode
          ? draftAreaStart
          : null
    if (!start) return { r: 0, d: 0 }
    const r = Math.hypot(hoverWorld[0] - start[0], hoverWorld[1] - start[1])
    return {
      r: Math.round(r * 10) / 10,
      d: Math.round(r * 2 * 10) / 10,
    }
  }, [activeTool, buildingDrawMode, draftAreaStart, draftBuildingStart, hoverWorld, isAreaCircleMode])

  const vertexMovePreview = useMemo(() => {
    if (!draggingVertex) return { dist: 0, angleDeg: 0 }
    const dx = draggingVertex.worldPt[0] - draggingVertex.origPt[0]
    const dy = draggingVertex.worldPt[1] - draggingVertex.origPt[1]
    const dist = Math.hypot(dx, dy)
    let angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI
    if (angleDeg < 0) angleDeg += 360
    return {
      dist: Math.round(dist * 100) / 100,
      angleDeg: Math.round(angleDeg * 10) / 10,
    }
  }, [draggingVertex])

  const movePreview = useMemo(() => {
    if (!moveCommandActive || !moveBasePt || !moveTargetPt) {
      return { dx: 0, dy: 0, dist: 0, angleDeg: 0 }
    }
    const dx = moveTargetPt[0] - moveBasePt[0]
    const dy = moveTargetPt[1] - moveBasePt[1]
    const dist = Math.hypot(dx, dy)
    let angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI
    if (angleDeg < 0) angleDeg += 360
    return {
      dx,
      dy,
      dist: Math.round(dist * 100) / 100,
      angleDeg: Math.round(angleDeg * 10) / 10,
    }
  }, [moveBasePt, moveCommandActive, moveTargetPt])

  const districtHierarchy = useMemo(() => computeDistrictHierarchy(districts), [districts])

  const marqueeEvaluation = useMemo(() => {
    if (!marqueeBox) return null
    const minX = Math.min(marqueeBox.start[0], marqueeBox.end[0])
    const maxX = Math.max(marqueeBox.start[0], marqueeBox.end[0])
    const minY = Math.min(marqueeBox.start[1], marqueeBox.end[1])
    const maxY = Math.max(marqueeBox.start[1], marqueeBox.end[1])
    const isCrossing = marqueeBox.end[0] < marqueeBox.start[0]
    const chain = districtHierarchy.getOverlappingDistrictChain(minX, minY, maxX, maxY)
    const chainIds = new Set(chain.map((d) => d.meta.id))

    const matchesBox = (bx1: number, by1: number, bx2: number, by2: number) =>
      isCrossing
        ? bx2 >= minX && bx1 <= maxX && by2 >= minY && by1 <= maxY
        : bx1 >= minX && bx2 <= maxX && by1 >= minY && by2 <= maxY

    type ScopeHit = { districtId: string; id: string }
    type MarqueeScope = {
      key: string
      label: string
      kind: 'buildings' | 'district'
      districtId?: string
      hits: ScopeHit[]
    }

    const canSelectBuildings = layerVisibility.buildings && !layerLock.buildings
    const canSelectDistricts = layerVisibility.districts && !layerLock.districts

    const allBoxBuildings: Array<{
      districtId: string
      id: string
      deepestDistrictId: string
    }> = []

    if (canSelectBuildings) {
      for (const d of districts) {
        for (const b of d.geometry.edificios) {
          const [bx1, by1, bx2, by2] = buildingBBox(b, coords)
          if (!matchesBox(bx1, by1, bx2, by2)) continue
          const [cx, cy] = buildingCentroid(b, coords)
          let deepestId = d.meta.id
          for (let i = chain.length - 1; i >= 0; i -= 1) {
            const cd = chain[i]
            if (cd.geometry.poligono.length >= 3 && pointInPolygon(cx, cy, cd.geometry.poligono)) {
              deepestId = cd.meta.id
              break
            }
          }
          allBoxBuildings.push({
            districtId: d.meta.id,
            id: b.id,
            deepestDistrictId: deepestId,
          })
        }
      }
    }

    const scopes: MarqueeScope[] = []
    if (chain.length >= 2) {
      const bothHits = allBoxBuildings.filter(
        (h) => chainIds.has(h.deepestDistrictId) || chainIds.has(h.districtId),
      )
      scopes.push({
        key: 'all_chain',
        label:
          chain.length === 2
            ? 'Ambos (2 distritos)'
            : `Todos (${chain.length} distritos)`,
        kind: 'buildings',
        hits: (bothHits.length > 0 ? bothHits : allBoxBuildings).map((h) => ({
          districtId: h.districtId,
          id: h.id,
        })),
      })

      for (const d of chain) {
        const dDepth = districtHierarchy.depthById[d.meta.id] ?? 0
        const hasChildInChain = (districtHierarchy.childrenById[d.meta.id] ?? []).some((cid) =>
          chainIds.has(cid),
        )
        const prefix = dDepth > 0 ? '↳ '.repeat(Math.min(3, dDepth)) : ''
        const suffix = hasChildInChain
          ? ' (capa propia)'
          : dDepth > 0
            ? ' (subdistrito)'
            : ''
        const layerHits = allBoxBuildings.filter((h) => h.deepestDistrictId === d.meta.id)
        scopes.push({
          key: `dist:${d.meta.id}`,
          label: `${prefix}${d.meta.id}${suffix}`,
          kind: 'buildings',
          districtId: d.meta.id,
          hits: layerHits.map((h) => ({ districtId: h.districtId, id: h.id })),
        })
      }

      if (canSelectDistricts) {
        const innerMost = chain[chain.length - 1]
        scopes.push({
          key: `outline:${innerMost.meta.id}`,
          label: `Contorno: ${innerMost.meta.id}`,
          kind: 'district',
          districtId: innerMost.meta.id,
          hits: [],
        })
      }
    } else if (chain.length === 1) {
      const targetDist = chain[0]
      const insideHits = allBoxBuildings.filter(
        (h) => h.deepestDistrictId === targetDist.meta.id || h.districtId === targetDist.meta.id,
      )
      scopes.push({
        key: `inside:${targetDist.meta.id}`,
        label: `Interior de ${targetDist.meta.id}`,
        kind: 'buildings',
        districtId: targetDist.meta.id,
        hits: (insideHits.length > 0 ? insideHits : allBoxBuildings).map((h) => ({
          districtId: h.districtId,
          id: h.id,
        })),
      })
      if (canSelectDistricts) {
        scopes.push({
          key: `outline:${targetDist.meta.id}`,
          label: `Contorno: ${targetDist.meta.id}`,
          kind: 'district',
          districtId: targetDist.meta.id,
          hits: [],
        })
      }
    } else {
      scopes.push({
        key: 'all',
        label: 'Todos los bloques',
        kind: 'buildings',
        hits: allBoxBuildings.map((h) => ({ districtId: h.districtId, id: h.id })),
      })
    }

    const activeIdx = Math.max(0, Math.min(scopes.length - 1, marqueeScopeIndex))
    return {
      minX,
      maxX,
      minY,
      maxY,
      isCrossing,
      scopes,
      activeIdx,
      activeScope: scopes[activeIdx],
    }
  }, [
    coords,
    districtHierarchy,
    districts,
    layerLock.buildings,
    layerLock.districts,
    layerVisibility.buildings,
    layerVisibility.districts,
    marqueeBox,
    marqueeScopeIndex,
  ])

  const commitMarqueeSelection = useCallback(
    (mode: 'replace' | 'add' | 'toggle' = 'replace') => {
      if (!marqueeEvaluation) {
        setMarqueeBox(null)
        setMarqueeScopeIndex(0)
        setMarqueeArmed(false)
        return
      }
      const scope = marqueeEvaluation.activeScope
      if (scope.kind === 'district' && scope.districtId) {
        setSelected({ kind: 'district', id: scope.districtId })
      } else if (mode === 'add') {
        mergeMultiSelectedBuildings(scope.hits, 'add')
      } else if (mode === 'toggle') {
        mergeMultiSelectedBuildings(scope.hits, 'toggle')
      } else if (scope.hits.length > 0) {
        setMultiSelectedBuildings(scope.hits)
      } else {
        setSelected(null)
      }
      setMarqueeBox(null)
      setMarqueeScopeIndex(0)
      setMarqueeArmed(false)
      marqueeSuppressUntilRef.current = performance.now() + 350
    },
    [marqueeEvaluation, mergeMultiSelectedBuildings, setMultiSelectedBuildings, setSelected],
  )

  const getVertexExclude = useCallback(
    (v: {
      kind: 'district' | 'road' | 'landscape' | 'building_outer' | 'building_hole'
      id: string
      holeIndex?: number
      index: number
    }): SnapExcludeTarget => ({
      kind:
        v.kind === 'building_outer' || v.kind === 'building_hole'
          ? 'building'
          : v.kind,
      id: v.id,
      ...(v.holeIndex !== undefined ? { holeIndex: v.holeIndex } : {}),
      vertexIndex: v.index,
    }),
    [],
  )

  const commitVertexPosition = useCallback(
    (
      target: {
        kind: 'district' | 'road' | 'landscape' | 'building_outer' | 'building_hole'
        id: string
        districtId?: string
        holeIndex?: number
        index: number
        origPt?: [number, number]
      },
      finalPt: [number, number],
    ) => {
      const fx = Math.round(finalPt[0] * 100) / 100
      const fy = Math.round(finalPt[1] * 100) / 100
      const origPt = target.origPt ?? draggingVertex?.origPt ?? [fx, fy]

      if (topoEditEnabled) {
        moveSharedVertex(origPt, [fx, fy], target)
      } else if (target.kind === 'district') {
        const d = districts.find((x) => x.meta.id === target.id)
        if (d) {
          const nextPoly = d.geometry.poligono.map((pt, idx) =>
            idx === target.index ? [fx, fy] : pt,
          )
          updateDistrictPolygon(d.meta.id, nextPoly)
        }
      } else if (target.kind === 'landscape') {
        const z = landscape.zonas.find((x) => x.id === target.id)
        if (z) {
          const nextPoly = z.poligono.map((pt, idx) =>
            idx === target.index ? [fx, fy] : pt,
          )
          updateLandscapeZone(z.id, { poligono: nextPoly })
        }
      } else if (target.kind === 'road') {
        const road = roads.caminos.find((x) => x.id === target.id)
        if (road) {
          const nextPts = road.puntos.map((pt, idx) =>
            idx === target.index ? [fx, fy] : pt,
          )
          updateRoad(road.id, { puntos: nextPts })
        }
      } else if (target.kind === 'building_outer' && target.districtId) {
        const b = districts
          .find((x) => x.meta.id === target.districtId)
          ?.geometry.edificios.find((x) => x.id === target.id)
        if (b?.poligono) {
          const nextPoly = b.poligono.map((pt, idx) =>
            idx === target.index ? [fx, fy] : pt,
          )
          updateBuilding(target.districtId, target.id, { poligono: nextPoly })
        }
      } else if (
        target.kind === 'building_hole' &&
        target.districtId &&
        target.holeIndex !== undefined
      ) {
        const b = districts
          .find((x) => x.meta.id === target.districtId)
          ?.geometry.edificios.find((x) => x.id === target.id)
        if (b?.huecos) {
          const nextHoles = b.huecos.map((h, i) =>
            i === target.holeIndex
              ? h.map((pt, vi) => (vi === target.index ? [fx, fy] : pt))
              : h,
          )
          updateBuilding(target.districtId, target.id, { huecos: nextHoles })
        }
      }

      // Evaluar sugerencias no bloqueantes de 1 clic (nunca fusionar en silencio)
      let hint: { message: string; actionLabel: string; onAction: () => void } | null = null
      if (target.kind === 'road') {
        const road = roads.caminos.find((r) => r.id === target.id)
        if (road && !road.cerrado && road.puntos.length >= 2) {
          const lastIdx = road.puntos.length - 1
          const isEndpoint = target.index === 0 || target.index === lastIdx
          if (isEndpoint && road.puntos.length >= 3) {
            const opposite = target.index === 0 ? road.puntos[lastIdx] : road.puntos[0]
            if (Math.hypot(fx - opposite[0], fy - opposite[1]) <= 0.25) {
              const rId = road.id
              hint = {
                message: `Extremos de ${rId} coinciden`,
                actionLabel: 'Cerrar circuito',
                onAction: () => {
                  toggleRoadClosed(rId)
                  dismissVertexActionHint()
                },
              }
            }
          }
          if (!hint && isEndpoint) {
            const touchedOther = roads.caminos.find((other) => {
              if (other.id === road.id || other.cerrado || other.puntos.length < 2) return false
              const oStart = other.puntos[0]
              const oEnd = other.puntos[other.puntos.length - 1]
              return (
                Math.hypot(fx - oStart[0], fy - oStart[1]) <= 0.25 ||
                Math.hypot(fx - oEnd[0], fy - oEnd[1]) <= 0.25
              )
            })
            if (touchedOther) {
              const srcId = road.id
              const tgtId = touchedOther.id
              hint = {
                message: `Toca extremo de ${tgtId}`,
                actionLabel: 'Unir caminos',
                onAction: () => {
                  mergeRoads(srcId, tgtId)
                  dismissVertexActionHint()
                },
              }
            }
          }
        }
      }

      if (!hint) {
        let samePts: number[][] | undefined
        let minAllowed = 3
        if (target.kind === 'district') {
          samePts = districts.find((x) => x.meta.id === target.id)?.geometry.poligono
        } else if (target.kind === 'landscape') {
          samePts = landscape.zonas.find((x) => x.id === target.id)?.poligono
        } else if (target.kind === 'road') {
          const r = roads.caminos.find((x) => x.id === target.id)
          samePts = r?.puntos
          minAllowed = r?.cerrado ? 3 : 2
        } else if (target.kind === 'building_outer' && target.districtId) {
          samePts =
            districts
              .find((x) => x.meta.id === target.districtId)
              ?.geometry.edificios.find((b) => b.id === target.id)?.poligono || undefined
        } else if (
          target.kind === 'building_hole' &&
          target.districtId &&
          target.holeIndex !== undefined
        ) {
          samePts = districts
            .find((x) => x.meta.id === target.districtId)
            ?.geometry.edificios.find((b) => b.id === target.id)?.huecos?.[target.holeIndex]
        }
        if (samePts && samePts.length > minAllowed) {
          const dupIdx = samePts.findIndex(
            (pt, i) => i !== target.index && Math.hypot(fx - pt[0], fy - pt[1]) <= 0.2,
          )
          if (dupIdx !== -1) {
            const targetCopy = {
              kind: target.kind,
              id: target.id,
              districtId: target.districtId,
              holeIndex: target.holeIndex,
              index: target.index,
            }
            hint = {
              message: `Vértice sobre V${dupIdx + 1} del mismo objeto`,
              actionLabel: 'Fusionar vértice',
              onAction: () => {
                removeVertexAt(targetCopy)
                dismissVertexActionHint()
              },
            }
          }
        }
      }

      if (hint) {
        showVertexActionHint(hint)
      }

      draggingVertexNodeRef.current = null
      vertexDraggedRef.current = true
      window.setTimeout(() => {
        vertexDraggedRef.current = false
      }, 0)
      setDraggingVertex(null)
      setActiveSnap({ point: [0, 0], kind: 'none' })
      clearDynInput()
    },
    [
      clearDynInput,
      dismissVertexActionHint,
      districts,
      draggingVertex,
      landscape.zonas,
      mergeRoads,
      moveSharedVertex,
      removeVertexAt,
      roads.caminos,
      showVertexActionHint,
      toggleRoadClosed,
      topoEditEnabled,
      updateBuilding,
      updateDistrictPolygon,
      updateLandscapeZone,
      updateRoad,
    ],
  )

  // Manejo de teclado en Canvas: Espacio, Shift, Esc, Enter, Ctrl+Z de vértice, Input Dinámico
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (useEditorStore.getState().quickCmdOpen) return
      const tag = (e.target as HTMLElement | null)?.tagName
      const isTypingInDom = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
      if (isTypingInDom) return

      if (e.key === 'Shift') setShiftPressed(true)
      if (e.key === 'Control') setCtrlPressed(true)
      if (e.key === 'Alt') setAltPressed(true)
      if (e.code === 'Space') {
        e.preventDefault()
        setSpacePressed(true)
        return
      }

      // Ctrl+Z durante dibujo deshace el último vértice antes de pasar al historial global
      if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'z') {
        if (activeTool === 'district' && draftPoly.length > 0) {
          e.preventDefault()
          e.stopPropagation()
          setDraftPoly((prev) => prev.slice(0, -1))
          clearDynInput()
          return
        }
        if (activeTool === 'landscape' && draftLandscape.length > 0) {
          e.preventDefault()
          e.stopPropagation()
          setDraftLandscape((prev) => prev.slice(0, -1))
          clearDynInput()
          return
        }
        if (activeTool === 'road' && draftRoad.length > 0) {
          e.preventDefault()
          e.stopPropagation()
          setDraftRoad((prev) => prev.slice(0, -1))
          clearDynInput()
          return
        }
        if (
          activeTool === 'building' &&
          buildingDrawMode === 'polygon' &&
          draftBuildingPoly.length > 0
        ) {
          e.preventDefault()
          e.stopPropagation()
          setDraftBuildingPoly((prev) => prev.slice(0, -1))
          clearDynInput()
          return
        }
        if (activeTool === 'ruler' && rulerPoints.length > 0) {
          e.preventDefault()
          e.stopPropagation()
          setRulerPoints(rulerPoints.slice(0, -1))
          clearDynInput()
          return
        }
      }

      // Cambio rápido de modo en Regla (1..4) o Edificio (1..5) cuando no hay un borrador activo
      if (
        activeTool === 'ruler' &&
        rulerPoints.length === 0 &&
        ['1', '2', '3', '4'].includes(e.key)
      ) {
        const modes: RulerMode[] = ['distance', 'area', 'angle', 'radius']
        setRulerMode(modes[Number(e.key) - 1])
        return
      }

      if (
        activeTool === 'building' &&
        !draftBuildingStart &&
        draftBuildingPoly.length === 0 &&
        ['1', '2', '3', '4', '5', '6'].includes(e.key)
      ) {
        const modes: BuildingDrawMode[] = [
          'rect',
          'polygon',
          'circle',
          'ellipse',
          'courtyard',
          'ring',
        ]
        setBuildingDrawMode(modes[Number(e.key) - 1])
        return
      }

      if (
        activeTool === 'landscape' &&
        !draftAreaStart &&
        draftLandscape.length === 0 &&
        ['1', '2', '3', '4'].includes(e.key)
      ) {
        const modes: AreaDrawMode[] = ['polygon', 'rect', 'circle', 'ellipse']
        setLandscapeDrawMode(modes[Number(e.key) - 1])
        return
      }

      if (
        activeTool === 'district' &&
        !draftAreaStart &&
        draftPoly.length === 0 &&
        ['1', '2', '3', '4'].includes(e.key)
      ) {
        const modes: AreaDrawMode[] = ['polygon', 'rect', 'circle', 'ellipse']
        setDistrictDrawMode(modes[Number(e.key) - 1])
        return
      }

      if (activeTool === 'stamp' && activeStampId) {
        if (e.key === 'q' || e.key === 'Q' || e.key === '[') {
          e.preventDefault()
          setStampRotationDeg(stampRotationDeg - (e.shiftKey ? 45 : 15))
          return
        }
        if (e.key === 'e' || e.key === 'E' || e.key === ']') {
          e.preventDefault()
          setStampRotationDeg(stampRotationDeg + (e.shiftKey ? 45 : 15))
          return
        }
        if (e.key === 'r' || e.key === 'R') {
          e.preventDefault()
          setStampRotationDeg(stampRotationDeg + 90)
          return
        }
      }

      // Captura de Input Dinámico (estilo AutoCAD)
      const isMoveDisplacement = Boolean(moveCommandActive && moveBasePt)
      const isVertexStretch = Boolean(draggingVertex)
      const isPolarDrawing = Boolean(activeAnchor)
      const isRectDrawing =
        (activeTool === 'building' &&
          (buildingDrawMode === 'rect' ||
            buildingDrawMode === 'courtyard' ||
            buildingDrawMode === 'ellipse') &&
          Boolean(draftBuildingStart)) ||
        (isAreaRectMode && Boolean(draftAreaStart))
      const isRadiusDrawing =
        (activeTool === 'building' &&
          (buildingDrawMode === 'circle' || buildingDrawMode === 'ring') &&
          Boolean(draftBuildingStart)) ||
        (isAreaCircleMode && Boolean(draftAreaStart))

      if (
        isMoveDisplacement ||
        isVertexStretch ||
        isPolarDrawing ||
        isRectDrawing ||
        isRadiusDrawing
      ) {
        if (e.key === 'Tab') {
          e.preventDefault()
          if (!isRadiusDrawing) {
            setDynActiveField((f) => (f === 'A' ? 'B' : 'A'))
          }
          return
        }
        if (/^[0-9.\-]$/.test(e.key) && !e.ctrlKey && !e.altKey) {
          e.preventDefault()
          if (dynActiveField === 'A' || isRadiusDrawing) setDynBufferA((s) => s + e.key)
          else setDynBufferB((s) => s + e.key)
          return
        }
        if (e.key === 'Backspace') {
          e.preventDefault()
          if (dynActiveField === 'A' || isRadiusDrawing) setDynBufferA((s) => s.slice(0, -1))
          else setDynBufferB((s) => s.slice(0, -1))
          return
        }
        if (e.key === 'Enter' && isMoveDisplacement && moveBasePt) {
          e.preventDefault()
          if (dynBufferA !== '' || dynBufferB !== '') {
            const len = dynBufferA !== '' ? parseFloat(dynBufferA) : movePreview.dist
            const angDeg = dynBufferB !== '' ? parseFloat(dynBufferB) : movePreview.angleDeg
            if (Number.isFinite(len) && len >= 0 && Number.isFinite(angDeg)) {
              const rad = (angDeg * Math.PI) / 180
              translateSelectedEntities(len * Math.cos(rad), len * Math.sin(rad))
              clearDynInput()
            }
          } else if (moveTargetPt) {
            translateSelectedEntities(
              moveTargetPt[0] - moveBasePt[0],
              moveTargetPt[1] - moveBasePt[1],
            )
            clearDynInput()
          }
          return
        }
        if (e.key === 'Enter' && isVertexStretch && draggingVertex) {
          e.preventDefault()
          if (dynBufferA !== '' || dynBufferB !== '') {
            const len = dynBufferA !== '' ? parseFloat(dynBufferA) : vertexMovePreview.dist
            const angDeg =
              dynBufferB !== '' ? parseFloat(dynBufferB) : vertexMovePreview.angleDeg
            if (Number.isFinite(len) && len >= 0 && Number.isFinite(angDeg)) {
              const rad = (angDeg * Math.PI) / 180
              const nx = Math.round((draggingVertex.origPt[0] + len * Math.cos(rad)) * 100) / 100
              const ny = Math.round((draggingVertex.origPt[1] + len * Math.sin(rad)) * 100) / 100
              if (draggingVertex.mode === 'drag') {
                vertexCommittedByKeyRef.current = true
                draggingVertexNodeRef.current?.stopDrag()
              }
              commitVertexPosition(draggingVertex, [nx, ny])
            }
          } else if (draggingVertex.mode === 'click') {
            commitVertexPosition(draggingVertex, draggingVertex.worldPt)
          }
          return
        }
        if (e.key === 'Enter' && (dynBufferA !== '' || dynBufferB !== '')) {
          e.preventDefault()
          if (isPolarDrawing && activeAnchor) {
            const len = dynBufferA !== '' ? parseFloat(dynBufferA) : polarPreview.dist
            const angDeg = dynBufferB !== '' ? parseFloat(dynBufferB) : polarPreview.angleDeg
            if (Number.isFinite(len) && len > 0 && Number.isFinite(angDeg)) {
              const rad = (angDeg * Math.PI) / 180
              const nx = Math.round((activeAnchor[0] + len * Math.cos(rad)) * 100) / 100
              const ny = Math.round((activeAnchor[1] + len * Math.sin(rad)) * 100) / 100
              if (activeTool === 'district') setDraftPoly((p) => [...p, [nx, ny]])
              else if (activeTool === 'landscape') setDraftLandscape((p) => [...p, [nx, ny]])
              else if (activeTool === 'road') setDraftRoad((p) => [...p, [nx, ny]])
              else if (activeTool === 'building' && buildingDrawMode === 'polygon')
                setDraftBuildingPoly((p) => [...p, [nx, ny]])
              else if (activeTool === 'ruler') setRulerPoints([...rulerPoints, [nx, ny]])
              clearDynInput()
            }
          } else if (isRectDrawing && draftBuildingStart) {
            const w = dynBufferA !== '' ? Math.abs(parseFloat(dynBufferA)) : rectPreview.w
            const h = dynBufferB !== '' ? Math.abs(parseFloat(dynBufferB)) : rectPreview.h
            if (Number.isFinite(w) && w >= 2 && Number.isFinite(h) && h >= 2) {
              const dirX = hoverWorld[0] >= draftBuildingStart[0] ? 1 : -1
              const dirY = hoverWorld[1] >= draftBuildingStart[1] ? 1 : -1
              if (buildingDrawMode === 'courtyard') {
                const { outer, hole } = createCourtyardRectPolygons(
                  draftBuildingStart[0],
                  draftBuildingStart[1],
                  draftBuildingStart[0] + dirX * w,
                  draftBuildingStart[1] + dirY * h,
                  buildingWingWidthM,
                )
                addBuildingPolygon(outer, 'patio', hole ? [hole] : [])
              } else if (buildingDrawMode === 'ellipse') {
                addBuildingPolygon(
                  createEllipsePolygon(
                    draftBuildingStart[0],
                    draftBuildingStart[1],
                    draftBuildingStart[0] + dirX * w,
                    draftBuildingStart[1] + dirY * h,
                    buildingCircleSides,
                  ),
                  'elipse',
                )
              } else {
                const minX = dirX >= 0 ? draftBuildingStart[0] : draftBuildingStart[0] - w
                const maxY = dirY >= 0 ? draftBuildingStart[1] + h : draftBuildingStart[1]
                addBuildingRect(minX, maxY, w, h)
              }
              setDraftBuildingStart(null)
              clearDynInput()
            }
          } else if (isRectDrawing && draftAreaStart && (activeTool === 'landscape' || activeTool === 'district')) {
            const w = dynBufferA !== '' ? Math.abs(parseFloat(dynBufferA)) : rectPreview.w
            const h = dynBufferB !== '' ? Math.abs(parseFloat(dynBufferB)) : rectPreview.h
            if (Number.isFinite(w) && w >= 2 && Number.isFinite(h) && h >= 2) {
              const dirX = hoverWorld[0] >= draftAreaStart[0] ? 1 : -1
              const dirY = hoverWorld[1] >= draftAreaStart[1] ? 1 : -1
              const poly =
                activeAreaDrawMode === 'ellipse'
                  ? createEllipsePolygon(
                      draftAreaStart[0],
                      draftAreaStart[1],
                      draftAreaStart[0] + dirX * w,
                      draftAreaStart[1] + dirY * h,
                      buildingCircleSides,
                    )
                  : createRectPolygon(
                      draftAreaStart[0],
                      draftAreaStart[1],
                      draftAreaStart[0] + dirX * w,
                      draftAreaStart[1] + dirY * h,
                    )
              if (activeTool === 'landscape') addLandscapeZone(poly)
              else addDistrict(poly)
              setDraftAreaStart(null)
              clearDynInput()
            }
          } else if (isRadiusDrawing && draftBuildingStart) {
            const r = dynBufferA !== '' ? Math.abs(parseFloat(dynBufferA)) : radiusPreview.r
            if (Number.isFinite(r) && r >= 2) {
              const [cx, cy] = draftBuildingStart
              if (buildingDrawMode === 'ring') {
                const { outer, hole } = createRingPolygons(
                  cx,
                  cy,
                  r,
                  buildingWingWidthM,
                  buildingCircleSides,
                )
                addBuildingPolygon(outer, 'anillo', hole ? [hole] : [])
              } else {
                addBuildingPolygon(
                  createRegularPolygon(cx, cy, r, buildingCircleSides),
                  'circulo',
                )
              }
              setDraftBuildingStart(null)
              clearDynInput()
            }
          } else if (isRadiusDrawing && draftAreaStart && (activeTool === 'landscape' || activeTool === 'district')) {
            const r = dynBufferA !== '' ? Math.abs(parseFloat(dynBufferA)) : radiusPreview.r
            if (Number.isFinite(r) && r >= 2) {
              const [cx, cy] = draftAreaStart
              const poly = createRegularPolygon(cx, cy, r, buildingCircleSides)
              if (activeTool === 'landscape') addLandscapeZone(poly)
              else addDistrict(poly)
              setDraftAreaStart(null)
              clearDynInput()
            }
          }
          return
        }
      }

      if (marqueeBox && marqueeEvaluation) {
        const len = marqueeEvaluation.scopes.length
        if (e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey)) {
          if (len > 1) {
            e.preventDefault()
            setMarqueeScopeIndex((i) => (i + 1) % len)
          }
          return
        }
        if (e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey)) {
          if (len > 1) {
            e.preventDefault()
            setMarqueeScopeIndex((i) => (i - 1 + len) % len)
          }
          return
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          const selMode = e.shiftKey ? 'add' : e.ctrlKey ? 'toggle' : 'replace'
          commitMarqueeSelection(selMode)
          return
        }
        if (e.key === 'Escape') {
          e.preventDefault()
          setMarqueeBox(null)
          setMarqueeScopeIndex(0)
          setMarqueeArmed(false)
          return
        }
      }

      if (
        !marqueeBox &&
        !draggingVertex &&
        activeTool === 'select' &&
        !e.ctrlKey &&
        !e.metaKey &&
        e.key.toLowerCase() === 'w' &&
        (e.altKey || (!selected && selectedItems.length === 0 && selectedBuildings.length === 0))
      ) {
        e.preventDefault()
        setMarqueeArmed((v) => !v)
        return
      }

      if (e.key === 'Escape') {
        if (moveCommandActive) {
          e.preventDefault()
          cancelMoveCommand()
          setActiveSnap({ point: [0, 0], kind: 'none' })
          clearDynInput()
          return
        }
        if (draggingVertex) {
          e.preventDefault()
          if (draggingVertex.mode === 'drag') {
            vertexCommittedByKeyRef.current = true
            draggingVertexNodeRef.current?.stopDrag()
          }
          draggingVertexNodeRef.current = null
          setDraggingVertex(null)
          setActiveSnap({ point: [0, 0], kind: 'none' })
          clearDynInput()
          return
        }
        setDraftPoly([])
        setDraftLandscape([])
        setDraftRoad([])
        setDraftBuildingStart(null)
        setDraftBuildingPoly([])
        setDraftAreaStart(null)
        setMarqueeBox(null)
        setMarqueeScopeIndex(0)
        setMarqueeArmed(false)
        setTrackingPoints([])
        setParallelRefSeg(null)
        clearDynInput()
        if (activeTool === 'stamp' && activeStampId) setActiveStampId(null)
        else if (activeTool === 'ruler') setRulerPoints([])
        else setActiveTool('select')
      } else if (e.key === 'Enter') {
        if (activeTool === 'district' && districtDrawMode === 'polygon' && draftPoly.length >= 3) {
          addDistrict(draftPoly)
          setDraftPoly([])
          clearDynInput()
        } else if (activeTool === 'landscape' && landscapeDrawMode === 'polygon' && draftLandscape.length >= 3) {
          addLandscapeZone(draftLandscape)
          setDraftLandscape([])
          clearDynInput()
        } else if (activeTool === 'road' && draftRoad.length >= 2) {
          addRoad(draftRoad)
          setDraftRoad([])
          clearDynInput()
        } else if (
          activeTool === 'building' &&
          buildingDrawMode === 'polygon' &&
          draftBuildingPoly.length >= 3
        ) {
          addBuildingPolygon(draftBuildingPoly, 'poligono')
          setDraftBuildingPoly([])
          clearDynInput()
        }
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftPressed(false)
      if (e.key === 'Control') setCtrlPressed(false)
      if (e.key === 'Alt') setAltPressed(false)
      if (e.code === 'Space') setSpacePressed(false)
    }
    const onWindowBlur = () => {
      setShiftPressed(false)
      setCtrlPressed(false)
      setAltPressed(false)
      setSpacePressed(false)
    }
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onWindowBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onWindowBlur)
    }
  }, [
    activeAnchor,
    activeAreaDrawMode,
    activeTool,
    addBuildingPolygon,
    addBuildingRect,
    addDistrict,
    addLandscapeZone,
    addRoad,
    buildingCircleSides,
    buildingDrawMode,
    buildingWingWidthM,
    cancelMoveCommand,
    clearDynInput,
    commitMarqueeSelection,
    commitVertexPosition,
    districtDrawMode,
    draftAreaStart,
    draftBuildingPoly,
    draftBuildingStart,
    draftLandscape,
    draftPoly,
    draftRoad,
    draggingVertex,
    dynActiveField,
    dynBufferA,
    dynBufferB,
    hoverWorld,
    isAreaCircleMode,
    isAreaRectMode,
    landscapeDrawMode,
    marqueeBox,
    marqueeEvaluation,
    moveBasePt,
    moveCommandActive,
    movePreview.angleDeg,
    movePreview.dist,
    moveTargetPt,
    polarPreview.angleDeg,
    polarPreview.dist,
    radiusPreview.r,
    rectPreview.h,
    rectPreview.w,
    rulerPoints,
    selected,
    selectedBuildings.length,
    selectedItems.length,
    setActiveTool,
    setBuildingDrawMode,
    setDistrictDrawMode,
    setLandscapeDrawMode,
    setRulerMode,
    setRulerPoints,
    translateSelectedEntities,
    vertexMovePreview.angleDeg,
    vertexMovePreview.dist,
  ])

  // Sincronizar Konva.Transformer SOLO cuando hay 1 edificio rectangular seleccionado
  useEffect(() => {
    const tr = transformerRef.current
    if (!tr) return
    if (
      selectedItems.length <= 1 &&
      selectedBuildings.length <= 1 &&
      selected?.kind === 'building' &&
      activeTool === 'select' &&
      !layerLock.buildings &&
      !moveCommandActive
    ) {
      const dist = districts.find((x) => x.meta.id === selected.districtId)
      const bld = dist?.geometry.edificios.find((x) => x.id === selected.id)
      const node = buildingRefs.current[selected.id]
      if (bld?.rect && node) {
        tr.nodes([node])
        tr.getLayer()?.batchDraw()
        return
      }
    }
    tr.nodes([])
    tr.getLayer()?.batchDraw()
  }, [
    selected,
    selectedBuildings.length,
    selectedItems.length,
    activeTool,
    layerLock.buildings,
    districts,
    moveCommandActive,
  ])

  const snapGeomCache = useMemo(
    () => collectSnapGeometry(districts, landscape, roads, events, null),
    [districts, landscape, roads, events],
  )

  const snapWorldPoint = useCallback(
    (rawWx: number, rawWy: number, exclude?: SnapExcludeTarget | null): SnapResult => {
      const geom = exclude
        ? collectSnapGeometry(districts, landscape, roads, events, exclude)
        : snapGeomCache
      return computeCadSnap(
        [rawWx, rawWy],
        stageScale,
        snapEnabled,
        snapStepM,
        snapOptions,
        geom,
        {
          anchor: snapAnchor,
          trackingPoints,
          trackingEnabled: snapTrackingEnabled,
          parallelRefSeg,
        },
      )
    },
    [
      districts,
      events,
      landscape,
      parallelRefSeg,
      roads,
      snapAnchor,
      snapEnabled,
      snapGeomCache,
      snapOptions,
      snapStepM,
      snapTrackingEnabled,
      stageScale,
      trackingPoints,
    ],
  )

  const resolveVertexWorldTarget = useCallback(
    (
      origPt: [number, number],
      rawWorld: [number, number],
      exclude: SnapExcludeTarget,
    ): SnapResult => {
      const target =
        orthoEnabled || shiftPressed
          ? applyOrthoConstraint(origPt, rawWorld, orthoEnabled, shiftPressed)
          : rawWorld
      return snapWorldPoint(target[0], target[1], exclude)
    },
    [orthoEnabled, shiftPressed, snapWorldPoint],
  )

  const getPointerSnap = useCallback((): SnapResult => {
    const stage = stageRef.current
    if (!stage) return { point: [0, 0], kind: 'none' }
    const ptr = stage.getPointerPosition()
    if (!ptr) return { point: [0, 0], kind: 'none' }
    const cx = (ptr.x - stagePos.x) / stageScale
    const cy = (ptr.y - stagePos.y) / stageScale
    const [wx, wy] = canvasToWorld(cx, cy, coords)
    return snapWorldPoint(wx, wy, null)
  }, [coords, snapWorldPoint, stagePos.x, stagePos.y, stageScale])

  const handleWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault()
    if (marqueeBox && marqueeEvaluation && marqueeEvaluation.scopes.length > 1 && !e.evt.ctrlKey) {
      const len = marqueeEvaluation.scopes.length
      setMarqueeScopeIndex((i) =>
        e.evt.deltaY > 0 ? Math.min(len - 1, i + 1) : Math.max(0, i - 1),
      )
      return
    }
    const stage = stageRef.current
    if (!stage) return
    const pointer = stage.getPointerPosition()
    if (!pointer) return

    const scaleBy = 1.12
    const oldScale = stageScale
    const newScale =
      e.evt.deltaY < 0
        ? Math.min(80, oldScale * scaleBy)
        : Math.max(0.06, oldScale / scaleBy)

    const mousePointTo = {
      x: (pointer.x - stagePos.x) / oldScale,
      y: (pointer.y - stagePos.y) / oldScale,
    }

    setStageScale(newScale)
    setZoomScale(newScale)
    setStagePos({
      x: pointer.x - mousePointTo.x * newScale,
      y: pointer.y - mousePointTo.y * newScale,
    })
  }

  const handleMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const evt = e.evt
    if (moveCommandActive) {
      if (evt.button === 2) {
        evt.preventDefault()
        e.cancelBubble = true
        cancelMoveCommand()
        setActiveSnap({ point: [0, 0], kind: 'none' })
        clearDynInput()
        return
      }
      if (evt.button === 0) {
        e.cancelBubble = true
        const snapRes = getPointerSnap()
        const targetPt: [number, number] =
          moveBasePt && (orthoEnabled || shiftPressed)
            ? applyOrthoConstraint(moveBasePt, snapRes.point, orthoEnabled, shiftPressed)
            : snapRes.point
        if (!moveBasePt) {
          setMoveBasePt(targetPt)
          setMoveTargetPt(targetPt)
          clearDynInput()
          marqueeSuppressUntilRef.current = performance.now() + 250
        } else {
          translateSelectedEntities(
            targetPt[0] - moveBasePt[0],
            targetPt[1] - moveBasePt[1],
          )
          setActiveSnap({ point: [0, 0], kind: 'none' })
          clearDynInput()
          marqueeSuppressUntilRef.current = performance.now() + 250
        }
        return
      }
    }
    if (marqueeBox?.phase === 'anchored') {
      if (evt.button === 0) {
        e.cancelBubble = true
        const minX = Math.min(marqueeBox.start[0], marqueeBox.end[0])
        const maxX = Math.max(marqueeBox.start[0], marqueeBox.end[0])
        const minY = Math.min(marqueeBox.start[1], marqueeBox.end[1])
        const maxY = Math.max(marqueeBox.start[1], marqueeBox.end[1])
        const isTiny = maxX - minX < 3 / stageScale && maxY - minY < 3 / stageScale
        if (isTiny) {
          setMarqueeBox(null)
          setMarqueeScopeIndex(0)
          setSelected(null)
        } else {
          const selMode = evt.shiftKey ? 'add' : evt.ctrlKey ? 'toggle' : 'replace'
          commitMarqueeSelection(selMode)
        }
        return
      }
      if (evt.button === 2) {
        evt.preventDefault()
        e.cancelBubble = true
        setMarqueeBox(null)
        setMarqueeScopeIndex(0)
        setMarqueeArmed(false)
        return
      }
    }
    if (draggingVertex?.mode === 'click') {
      if (evt.button === 0) {
        e.cancelBubble = true
        commitVertexPosition(draggingVertex, draggingVertex.worldPt)
        return
      }
      if (evt.button === 2) {
        evt.preventDefault()
        e.cancelBubble = true
        draggingVertexNodeRef.current = null
        setDraggingVertex(null)
        setActiveSnap({ point: [0, 0], kind: 'none' })
        clearDynInput()
        return
      }
    }
    if (evt.button !== 2) {
      onCloseContextMenu?.()
    }
    if (activeTool === 'pan' || spacePressed || evt.button === 1 || evt.button === 2) {
      evt.preventDefault()
      e.cancelBubble = true
      isPanningRef.current = true
      panMovedRef.current = false
      rightClickRef.current =
        evt.button === 2 ? { x: evt.clientX, y: evt.clientY, target: e.target } : null
      setIsPanning(true)
      const stage = stageRef.current
      panOriginRef.current = {
        x: evt.clientX,
        y: evt.clientY,
        sx: stage ? stage.x() : stagePos.x,
        sy: stage ? stage.y() : stagePos.y,
      }
      return
    }

    if (evt.button !== 0) return

    const snapRes = getPointerSnap()
    const [rawWx, rawWy] = snapRes.point
    const [wx, wy] =
      activeAnchor && (orthoEnabled || shiftPressed)
        ? applyOrthoConstraint(activeAnchor, [rawWx, rawWy], orthoEnabled, shiftPressed)
        : [rawWx, rawWy]

    if (activeTool === 'select') {
      const ptr = stageRef.current?.getPointerPosition()
      if (!ptr) {
        if (e.target === e.target.getStage()) setSelected(null)
        return
      }
      const cx = (ptr.x - stagePos.x) / stageScale
      const cy = (ptr.y - stagePos.y) / stageScale
      const [rawX, rawY] = canvasToWorld(cx, cy, coords)

      if (marqueeArmed) {
        e.cancelBubble = true
        setMarqueeArmed(false)
        setMarqueeScopeIndex(0)
        setMarqueeBox({ start: [rawX, rawY], end: [rawX, rawY], phase: 'pressing' })
        return
      }

      if (e.target === e.target.getStage()) {
        setMarqueeScopeIndex(0)
        setMarqueeBox({ start: [rawX, rawY], end: [rawX, rawY], phase: 'pressing' })
        return
      }

      // Detectar clic dentro de un distrito para permitir iniciar ventana de selección
      let hitDistId: string | null = null
      let cur: Konva.Node | null = e.target
      while (cur) {
        const nm = cur.name() || ''
        if (nm.startsWith('entity:district:')) {
          hitDistId = nm.split(':')[2] || null
          break
        }
        if (nm.startsWith('entity:') || nm === 'vertex_grip') break
        cur = cur.getParent()
      }
      if (hitDistId) {
        const isAlreadySelected = selected?.kind === 'district' && selected.id === hitDistId
        if (evt.altKey || isAlreadySelected) {
          e.cancelBubble = true
          setMarqueeScopeIndex(0)
          setMarqueeBox({ start: [rawX, rawY], end: [rawX, rawY], phase: 'pressing' })
        } else {
          pendingDistrictMarqueeRef.current = {
            startWorld: [rawX, rawY],
            startScreen: { x: evt.clientX, y: evt.clientY },
          }
        }
      }
      return
    }

    if (activeTool === 'district') {
      if (districtDrawMode === 'polygon') {
        if (
          draftPoly.length >= 3 &&
          Math.hypot(wx - draftPoly[0][0], wy - draftPoly[0][1]) <=
            Math.max(1.5, 10 / stageScale)
        ) {
          addDistrict(draftPoly)
          setDraftPoly([])
          clearDynInput()
          return
        }
        setDraftPoly((prev) => [...prev, [wx, wy]])
        clearDynInput()
        return
      }
      if (!draftAreaStart) {
        setDraftAreaStart([wx, wy])
        clearDynInput()
      } else {
        const [sx, sy] = draftAreaStart
        setDraftAreaStart(null)
        clearDynInput()
        if (districtDrawMode === 'circle') {
          const r = Math.hypot(wx - sx, wy - sy)
          if (r >= 2) addDistrict(createRegularPolygon(sx, sy, r, buildingCircleSides))
        } else {
          const w = Math.abs(wx - sx)
          const h = Math.abs(wy - sy)
          if (w >= 2 && h >= 2) {
            const poly =
              districtDrawMode === 'ellipse'
                ? createEllipsePolygon(sx, sy, wx, wy, buildingCircleSides)
                : createRectPolygon(sx, sy, wx, wy)
            addDistrict(poly)
          }
        }
      }
      return
    }

    if (activeTool === 'landscape') {
      if (landscapeDrawMode === 'polygon') {
        if (
          draftLandscape.length >= 3 &&
          Math.hypot(wx - draftLandscape[0][0], wy - draftLandscape[0][1]) <=
            Math.max(1.5, 10 / stageScale)
        ) {
          addLandscapeZone(draftLandscape)
          setDraftLandscape([])
          clearDynInput()
          return
        }
        setDraftLandscape((prev) => [...prev, [wx, wy]])
        clearDynInput()
        return
      }
      if (!draftAreaStart) {
        setDraftAreaStart([wx, wy])
        clearDynInput()
      } else {
        const [sx, sy] = draftAreaStart
        setDraftAreaStart(null)
        clearDynInput()
        if (landscapeDrawMode === 'circle') {
          const r = Math.hypot(wx - sx, wy - sy)
          if (r >= 2) addLandscapeZone(createRegularPolygon(sx, sy, r, buildingCircleSides))
        } else {
          const w = Math.abs(wx - sx)
          const h = Math.abs(wy - sy)
          if (w >= 2 && h >= 2) {
            const poly =
              landscapeDrawMode === 'ellipse'
                ? createEllipsePolygon(sx, sy, wx, wy, buildingCircleSides)
                : createRectPolygon(sx, sy, wx, wy)
            addLandscapeZone(poly)
          }
        }
      }
      return
    }

    if (activeTool === 'road') {
      setDraftRoad((prev) => [...prev, [wx, wy]])
      clearDynInput()
      return
    }

    if (activeTool === 'building') {
      if (buildingDrawMode === 'polygon') {
        if (
          draftBuildingPoly.length >= 3 &&
          Math.hypot(wx - draftBuildingPoly[0][0], wy - draftBuildingPoly[0][1]) <=
            Math.max(1.5, 10 / stageScale)
        ) {
          addBuildingPolygon(draftBuildingPoly, 'poligono')
          setDraftBuildingPoly([])
          clearDynInput()
          return
        }
        setDraftBuildingPoly((prev) => [...prev, [wx, wy]])
        clearDynInput()
        return
      }

      if (!draftBuildingStart) {
        setDraftBuildingStart([wx, wy])
        clearDynInput()
      } else {
        const [sx, sy] = draftBuildingStart
        if (buildingDrawMode === 'circle' || buildingDrawMode === 'ring') {
          const r = Math.hypot(wx - sx, wy - sy)
          setDraftBuildingStart(null)
          clearDynInput()
          if (r >= 2) {
            if (buildingDrawMode === 'ring') {
              const { outer, hole } = createRingPolygons(
                sx,
                sy,
                r,
                buildingWingWidthM,
                buildingCircleSides,
              )
              addBuildingPolygon(outer, 'anillo', hole ? [hole] : [])
            } else {
              addBuildingPolygon(createRegularPolygon(sx, sy, r, buildingCircleSides), 'circulo')
            }
          }
          return
        }

        const w = Math.abs(wx - sx)
        const h = Math.abs(wy - sy)
        setDraftBuildingStart(null)
        clearDynInput()
        if (buildingDrawMode === 'courtyard') {
          if (w >= 6 && h >= 6) {
            const { outer, hole } = createCourtyardRectPolygons(
              sx,
              sy,
              wx,
              wy,
              buildingWingWidthM,
            )
            addBuildingPolygon(outer, 'patio', hole ? [hole] : [])
          }
        } else if (buildingDrawMode === 'ellipse') {
          if (w >= 2 && h >= 2) {
            addBuildingPolygon(
              createEllipsePolygon(sx, sy, wx, wy, buildingCircleSides),
              'elipse',
            )
          }
        } else if (w >= 2 && h >= 2) {
          const minX = Math.min(sx, wx)
          const maxY = Math.max(sy, wy)
          addBuildingRect(minX, maxY, w, h)
        }
      }
      return
    }

    if (activeTool === 'stamp' && activeStampId) {
      placeStampAt(activeStampId, wx, wy, stampRotationDeg)
      return
    }

    if (activeTool === 'poi') {
      addPoi(wx, wy)
      return
    }

    if (activeTool === 'ruler') {
      if (rulerMode === 'angle' && rulerPoints.length >= 3) {
        setRulerPoints([[wx, wy]])
      } else if (rulerMode === 'radius' && rulerPoints.length >= 2) {
        setRulerPoints([[wx, wy]])
      } else {
        setRulerPoints([...rulerPoints, [wx, wy]])
      }
      clearDynInput()
    }
  }

  const handleMouseMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const stage = stageRef.current

    if (isPanningRef.current && panOriginRef.current) {
      const dx = e.evt.clientX - panOriginRef.current.x
      const dy = e.evt.clientY - panOriginRef.current.y
      if (Math.hypot(dx, dy) > 3) {
        panMovedRef.current = true
      }
      const nx = panOriginRef.current.sx + dx
      const ny = panOriginRef.current.sy + dy
      if (stage) {
        stage.position({ x: nx, y: ny })
        stage.batchDraw()
      } else {
        setStagePos({ x: nx, y: ny })
      }
      return
    }

    const ptr = stage?.getPointerPosition()
    if (!ptr) return

    const curStageX = stage ? stage.x() : stagePos.x
    const curStageY = stage ? stage.y() : stagePos.y

    if (pendingDistrictMarqueeRef.current && !marqueeBox) {
      const movedPx = Math.hypot(
        e.evt.clientX - pendingDistrictMarqueeRef.current.startScreen.x,
        e.evt.clientY - pendingDistrictMarqueeRef.current.startScreen.y,
      )
      if (movedPx > 5) {
        const rcx = (ptr.x - curStageX) / stageScale
        const rcy = (ptr.y - curStageY) / stageScale
        const [rwx, rwy] = canvasToWorld(rcx, rcy, coords)
        const startWorld = pendingDistrictMarqueeRef.current.startWorld
        pendingDistrictMarqueeRef.current = null
        marqueeSuppressUntilRef.current = performance.now() + 350
        setMarqueeScopeIndex(0)
        setMarqueeBox({ start: startWorld, end: [rwx, rwy], phase: 'pressing' })
        return
      }
    }

    if (marqueeBox) {
      const rcx = (ptr.x - curStageX) / stageScale
      const rcy = (ptr.y - curStageY) / stageScale
      const [rwx, rwy] = canvasToWorld(rcx, rcy, coords)
      setPointerScreen({ x: ptr.x, y: ptr.y })
      setMarqueeBox((prev) => (prev ? { ...prev, end: [rwx, rwy] } : null))
      pendingCursorWorldRef.current = [
        Math.round(rwx * 100) / 100,
        Math.round(rwy * 100) / 100,
      ]
      if (cursorRafRef.current === null) {
        cursorRafRef.current = window.requestAnimationFrame(() => {
          cursorRafRef.current = null
          if (pendingCursorWorldRef.current) setCursorWorld(pendingCursorWorldRef.current)
        })
      }
      return
    }

    if (draggingVertex?.mode === 'click') {
      const rcx = (ptr.x - curStageX) / stageScale
      const rcy = (ptr.y - curStageY) / stageScale
      const [rwx, rwy] = canvasToWorld(rcx, rcy, coords)
      const snapRes = resolveVertexWorldTarget(
        draggingVertex.origPt,
        [rwx, rwy],
        getVertexExclude(draggingVertex),
      )
      setActiveSnap(snapRes)
      setPointerScreen({ x: ptr.x, y: ptr.y })
      setDraggingVertex((prev) =>
        prev && prev.mode === 'click' ? { ...prev, worldPt: snapRes.point } : prev,
      )
      pendingCursorWorldRef.current = snapRes.point
      if (cursorRafRef.current === null) {
        cursorRafRef.current = window.requestAnimationFrame(() => {
          cursorRafRef.current = null
          if (pendingCursorWorldRef.current) setCursorWorld(pendingCursorWorldRef.current)
        })
      }
      return
    }

    if (moveCommandActive && moveBasePt) {
      const rcx = (ptr.x - curStageX) / stageScale
      const rcy = (ptr.y - curStageY) / stageScale
      const [rwx, rwy] = canvasToWorld(rcx, rcy, coords)
      const rawTarget =
        orthoEnabled || shiftPressed
          ? applyOrthoConstraint(moveBasePt, [rwx, rwy], orthoEnabled, shiftPressed)
          : ([rwx, rwy] as [number, number])
      const snapRes = snapWorldPoint(rawTarget[0], rawTarget[1], null)
      setActiveSnap(snapRes)
      setPointerScreen({ x: ptr.x, y: ptr.y })
      setMoveTargetPt(snapRes.point)
      pendingCursorWorldRef.current = snapRes.point
      if (cursorRafRef.current === null) {
        cursorRafRef.current = window.requestAnimationFrame(() => {
          cursorRafRef.current = null
          if (pendingCursorWorldRef.current) setCursorWorld(pendingCursorWorldRef.current)
        })
      }
      return
    }

    const needsLiveSnap =
      (activeTool !== 'select' && activeTool !== 'pan') ||
      Boolean(draggingVertex) ||
      moveCommandActive

    if (!needsLiveSnap) {
      // Modo Selección en reposo: cero cálculos OSNAP ni re-renders de capas
      const rcx = (ptr.x - curStageX) / stageScale
      const rcy = (ptr.y - curStageY) / stageScale
      const [rwx, rwy] = canvasToWorld(rcx, rcy, coords)
      pendingCursorWorldRef.current = [
        Math.round(rwx * 100) / 100,
        Math.round(rwy * 100) / 100,
      ]
      if (cursorRafRef.current === null) {
        cursorRafRef.current = window.requestAnimationFrame(() => {
          cursorRafRef.current = null
          if (pendingCursorWorldRef.current) setCursorWorld(pendingCursorWorldRef.current)
        })
      }
      return
    }

    setPointerScreen({ x: ptr.x, y: ptr.y })
    const snapRes = getPointerSnap()
    setActiveSnap(snapRes)
    setHoverWorld(snapRes.point)
    pendingCursorWorldRef.current = snapRes.point
    if (cursorRafRef.current === null) {
      cursorRafRef.current = window.requestAnimationFrame(() => {
        cursorRafRef.current = null
        if (pendingCursorWorldRef.current) setCursorWorld(pendingCursorWorldRef.current)
      })
    }

    if (trackDwellRef.current !== null) {
      window.clearTimeout(trackDwellRef.current)
      trackDwellRef.current = null
    }
    if (
      snapEnabled &&
      (snapTrackingEnabled || snapOptions.parallel) &&
      ((activeTool !== 'select' && activeTool !== 'pan') || moveCommandActive) &&
      !draggingVertex
    ) {
      const discreteKinds = new Set([
        'vertex',
        'midpoint',
        'center',
        'geo_center',
        'node',
        'quadrant',
        'intersection',
      ])
      const snapPtCopy: [number, number] = [snapRes.point[0], snapRes.point[1]]
      const snapKindCopy = snapRes.kind
      const curRawCx = (ptr.x - curStageX) / stageScale
      const curRawCy = (ptr.y - curStageY) / stageScale
      const [rawWxNow, rawWyNow] = canvasToWorld(curRawCx, curRawCy, coords)

      trackDwellRef.current = window.setTimeout(() => {
        if (snapTrackingEnabled && discreteKinds.has(snapKindCopy)) {
          setTrackingPoints((prev) => {
            const exists = prev.some(
              (p) => Math.hypot(p[0] - snapPtCopy[0], p[1] - snapPtCopy[1]) < 0.25,
            )
            if (exists) {
              return prev.filter(
                (p) => Math.hypot(p[0] - snapPtCopy[0], p[1] - snapPtCopy[1]) >= 0.25,
              )
            }
            return [...prev.slice(-2), snapPtCopy]
          })
        } else if (snapOptions.parallel && snapAnchor) {
          const tolSeg = 12 / Math.max(0.05, stageScale)
          const seg = findClosestSegment([rawWxNow, rawWyNow], snapGeomCache, tolSeg)
          if (seg) setParallelRefSeg(seg)
        }
      }, 260)
    }
  }

  const handleMouseUp = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (isPanningRef.current) {
      const stage = stageRef.current
      if (stage) {
        setStagePos({ x: stage.x(), y: stage.y() })
      }
      const pendingRightClick = rightClickRef.current
      const didMovePan = panMovedRef.current
      rightClickRef.current = null
      isPanningRef.current = false
      setIsPanning(false)
      panOriginRef.current = null
      window.setTimeout(() => {
        panMovedRef.current = false
      }, 0)

      if (pendingRightClick && !didMovePan) {
        let cur: Konva.Node | null = pendingRightClick.target
        let hitName = ''
        while (cur) {
          const n = cur.name?.() || ''
          if (n === 'vertex_grip' || n.startsWith('entity:')) {
            hitName = n
            break
          }
          cur = cur.getParent()
        }
        if (hitName === 'vertex_grip') return
        if (hitName.startsWith('entity:')) {
          const parts = hitName.split(':')
          const kind = parts[1]
          if (kind === 'district' && !layerLock.districts) {
            setSelected({ kind: 'district', id: parts[2] })
          } else if (kind === 'landscape' && !layerLock.landscape) {
            setSelected({ kind: 'landscape', id: parts[2] })
          } else if (kind === 'road' && !layerLock.roads) {
            setSelected({ kind: 'road', id: parts[2] })
          } else if (kind === 'poi' && !layerLock.pois) {
            setSelected({ kind: 'poi', id: parts[2] })
          } else if (kind === 'building' && !layerLock.buildings) {
            const dId = parts[2]
            const bId = parts[3]
            const alreadyInMulti =
              selectedBuildings.length >= 2 &&
              selectedBuildings.some((r) => r.districtId === dId && r.id === bId)
            if (!alreadyInMulti) {
              setSelected({ kind: 'building', districtId: dId, id: bId })
            }
          }
        } else {
          setSelected(null)
        }
        onOpenContextMenu?.({ x: pendingRightClick.x, y: pendingRightClick.y })
      }
      return
    }

    pendingDistrictMarqueeRef.current = null

    if (marqueeBox?.phase === 'pressing') {
      const distPx =
        Math.hypot(
          marqueeBox.end[0] - marqueeBox.start[0],
          marqueeBox.end[1] - marqueeBox.start[1],
        ) * stageScale
      if (distPx <= 6) {
        // Clic seco: queda anclado al primer punto para el 2º clic estilo AutoCAD
        setMarqueeBox({ ...marqueeBox, phase: 'anchored' })
      } else {
        // Arrastre directo: confirma inmediatamente
        const selMode = e.evt.shiftKey ? 'add' : e.evt.ctrlKey ? 'toggle' : 'replace'
        commitMarqueeSelection(selMode)
      }
      return
    }

    if (performance.now() < marqueeSuppressUntilRef.current) {
      // Garantiza que el mouseup/click final de la ventana de selección no seleccione lo que hay debajo
      marqueeSuppressUntilRef.current = performance.now() + 80
      return
    }

    // Si el usuario arrastró una figura significativa al soltar, la crea directamente;
    // si fue un clic seco en una esquina/centro, queda abierto para el 2º clic o entrada numérica!
    if (activeTool === 'building' && draftBuildingStart) {
      const [sx, sy] = draftBuildingStart
      const [ex, ey] = hoverWorld
      if (buildingDrawMode === 'circle' || buildingDrawMode === 'ring') {
        const r = Math.hypot(ex - sx, ey - sy)
        if (r >= 4) {
          setDraftBuildingStart(null)
          clearDynInput()
          if (buildingDrawMode === 'ring') {
            const { outer, hole } = createRingPolygons(
              sx,
              sy,
              r,
              buildingWingWidthM,
              buildingCircleSides,
            )
            addBuildingPolygon(outer, 'anillo', hole ? [hole] : [])
          } else {
            addBuildingPolygon(createRegularPolygon(sx, sy, r, buildingCircleSides), 'circulo')
          }
        }
      } else {
        const w = Math.abs(ex - sx)
        const h = Math.abs(ey - sy)
        if (buildingDrawMode === 'courtyard') {
          if (w >= 8 && h >= 8) {
            const { outer, hole } = createCourtyardRectPolygons(
              sx,
              sy,
              ex,
              ey,
              buildingWingWidthM,
            )
            setDraftBuildingStart(null)
            clearDynInput()
            addBuildingPolygon(outer, 'patio', hole ? [hole] : [])
          }
        } else if (buildingDrawMode === 'ellipse') {
          if (w >= 4 && h >= 4) {
            setDraftBuildingStart(null)
            clearDynInput()
            addBuildingPolygon(
              createEllipsePolygon(sx, sy, ex, ey, buildingCircleSides),
              'elipse',
            )
          }
        } else if (w >= 6 && h >= 6) {
          const minX = Math.min(sx, ex)
          const maxY = Math.max(sy, ey)
          setDraftBuildingStart(null)
          clearDynInput()
          addBuildingRect(minX, maxY, w, h)
        }
      }
    }

    if ((activeTool === 'landscape' || activeTool === 'district') && draftAreaStart) {
      const mode = activeTool === 'landscape' ? landscapeDrawMode : districtDrawMode
      const [sx, sy] = draftAreaStart
      const [ex, ey] = hoverWorld
      if (mode === 'circle') {
        const r = Math.hypot(ex - sx, ey - sy)
        if (r >= 4) {
          const poly = createRegularPolygon(sx, sy, r, buildingCircleSides)
          setDraftAreaStart(null)
          clearDynInput()
          if (activeTool === 'landscape') addLandscapeZone(poly)
          else addDistrict(poly)
        }
      } else if (mode === 'ellipse' || mode === 'rect') {
        const w = Math.abs(ex - sx)
        const h = Math.abs(ey - sy)
        if (w >= 4 && h >= 4) {
          const poly =
            mode === 'ellipse'
              ? createEllipsePolygon(sx, sy, ex, ey, buildingCircleSides)
              : createRectPolygon(sx, sy, ex, ey)
          setDraftAreaStart(null)
          clearDynInput()
          if (activeTool === 'landscape') addLandscapeZone(poly)
          else addDistrict(poly)
        }
      }
    }
  }

  const handleDblClick = () => {
    if (activeTool === 'district' && districtDrawMode === 'polygon' && draftPoly.length >= 3) {
      const pts =
        draftPoly.length > 3 &&
        draftPoly[draftPoly.length - 1][0] === draftPoly[draftPoly.length - 2][0] &&
        draftPoly[draftPoly.length - 1][1] === draftPoly[draftPoly.length - 2][1]
          ? draftPoly.slice(0, -1)
          : draftPoly
      if (pts.length >= 3) {
        addDistrict(pts)
        setDraftPoly([])
        clearDynInput()
      }
    } else if (
      activeTool === 'building' &&
      buildingDrawMode === 'polygon' &&
      draftBuildingPoly.length >= 3
    ) {
      const pts =
        draftBuildingPoly.length > 3 &&
        draftBuildingPoly[draftBuildingPoly.length - 1][0] ===
          draftBuildingPoly[draftBuildingPoly.length - 2][0] &&
        draftBuildingPoly[draftBuildingPoly.length - 1][1] ===
          draftBuildingPoly[draftBuildingPoly.length - 2][1]
          ? draftBuildingPoly.slice(0, -1)
          : draftBuildingPoly
      if (pts.length >= 3) {
        addBuildingPolygon(pts, 'poligono')
        setDraftBuildingPoly([])
        clearDynInput()
      }
    } else if (activeTool === 'landscape' && landscapeDrawMode === 'polygon' && draftLandscape.length >= 3) {
      const pts =
        draftLandscape.length > 3 &&
        draftLandscape[draftLandscape.length - 1][0] === draftLandscape[draftLandscape.length - 2][0] &&
        draftLandscape[draftLandscape.length - 1][1] === draftLandscape[draftLandscape.length - 2][1]
          ? draftLandscape.slice(0, -1)
          : draftLandscape
      if (pts.length >= 3) {
        addLandscapeZone(pts)
        setDraftLandscape([])
        clearDynInput()
      }
    } else if (activeTool === 'road' && draftRoad.length >= 2) {
      const pts =
        draftRoad.length > 2 &&
        draftRoad[draftRoad.length - 1][0] === draftRoad[draftRoad.length - 2][0] &&
        draftRoad[draftRoad.length - 1][1] === draftRoad[draftRoad.length - 2][1]
          ? draftRoad.slice(0, -1)
          : draftRoad
      if (pts.length >= 2) {
        addRoad(pts)
        setDraftRoad([])
        clearDynInput()
      }
    } else if (activeTool === 'ruler' && rulerPoints.length > 0) {
      setRulerPoints([])
      clearDynInput()
    }
  }

  // Exportación PNG oscura arquitectónica de alto contraste para IA
  const exportAiPng = useCallback(async (): Promise<string> => {
    const stage = stageRef.current
    if (!stage) throw new Error('Canvas no disponible')

    const b = coords.limites_m
    const [x1, y1] = worldToCanvas(b.min_x, b.max_y, coords)
    const [x2, y2] = worldToCanvas(b.max_x, b.min_y, coords)
    const minCX = Math.min(x1, x2)
    const minCY = Math.min(y1, y2)
    const worldW = Math.max(200, Math.abs(x2 - x1))
    const worldH = Math.max(200, Math.abs(y2 - y1))

    const prevPos = { ...stagePos }
    const prevScale = stageScale

    const targetMapPx = 1920
    const captureScale = targetMapPx / worldW
    const marginWorld = 45
    const totalW = worldW + marginWorld * 2
    const totalH = worldH + marginWorld * 2

    const tr = transformerRef.current
    const prevNodes = tr ? tr.nodes() : []
    if (tr) tr.nodes([])

    stage.position({ x: 0, y: 0 })
    stage.scale({ x: 1, y: 1 })
    stage.batchDraw()

    const mapDataUrl = stage.toDataURL({
      x: minCX - marginWorld,
      y: minCY - marginWorld,
      width: totalW,
      height: totalH,
      pixelRatio: captureScale,
      mimeType: 'image/png',
    })

    stage.position(prevPos)
    stage.scale({ x: prevScale, y: prevScale })
    if (tr && prevNodes.length) tr.nodes(prevNodes)
    stage.batchDraw()

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = reject
      i.src = mapDataUrl
    })

    const headerH = 96
    const footerH = 54
    const outCanvas = document.createElement('canvas')
    outCanvas.width = img.width
    outCanvas.height = img.height + headerH + footerH
    const ctx = outCanvas.getContext('2d')!

    ctx.fillStyle = '#0B0D11'
    ctx.fillRect(0, 0, outCanvas.width, outCanvas.height)

    // Header oscuro arquitectónico
    const grad = ctx.createLinearGradient(0, 0, 0, headerH)
    grad.addColorStop(0, '#1B202B')
    grad.addColorStop(1, '#11151C')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, outCanvas.width, headerH)
    ctx.fillStyle = '#E5A93C'
    ctx.fillRect(0, headerH - 3, outCanvas.width, 3)

    ctx.fillStyle = '#EDF0F5'
    ctx.font = 'bold 32px "Space Grotesk", sans-serif'
    ctx.fillText(
      `CITYCAD MASTERPLAN // ${(projectIndex?.nombre || 'PROYECTO').toUpperCase()}`,
      32,
      44,
    )
    ctx.fillStyle = '#94A0B8'
    ctx.font = '600 19px "JetBrains Mono", monospace'
    ctx.fillText(
      `MODO: ${viewMode.toUpperCase()}  |  LIMITES: ${Math.round(worldW)}x${Math.round(worldH)}m  |  DISTRITOS: ${districts.length}  |  CAMINOS: ${roads.caminos.length}  |  POIs: ${events.pois.length}`,
      32,
      76,
    )

    // Flecha Norte
    const nx = outCanvas.width - 75
    const ny = 46
    ctx.fillStyle = '#E5A93C'
    ctx.beginPath()
    ctx.moveTo(nx, ny - 24)
    ctx.lineTo(nx + 14, ny + 12)
    ctx.lineTo(nx, ny + 3)
    ctx.lineTo(nx - 14, ny + 12)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#EDF0F5'
    ctx.font = 'bold 17px "JetBrains Mono", monospace'
    ctx.fillText('N (+Y)', nx - 30, ny + 32)

    ctx.drawImage(img, 0, headerH)

    // Footer + barra de escala 100m
    const fy = headerH + img.height
    ctx.fillStyle = '#11151C'
    ctx.fillRect(0, fy, outCanvas.width, footerH)
    ctx.fillStyle = '#2A3242'
    ctx.fillRect(0, fy, outCanvas.width, 2)

    const pxPerMeter = img.width / totalW
    const scale100Px = Math.round(100 * pxPerMeter)
    ctx.fillStyle = '#EDF0F5'
    ctx.fillRect(32, fy + 16, scale100Px, 8)
    ctx.fillStyle = '#E5A93C'
    ctx.fillRect(32 + scale100Px / 2, fy + 16, scale100Px / 2, 8)
    ctx.fillStyle = '#94A0B8'
    ctx.font = 'bold 17px "JetBrains Mono", monospace'
    ctx.fillText('0m', 32, fy + 42)
    ctx.fillText('100m', 32 + scale100Px - 20, fy + 42)
    ctx.fillText(
      `SISTEMA: ${coords.sistema} | FONDO: ${ambientacion.fondo_preset} | EXPORTADO PARA INSPECCION IA`,
      32 + scale100Px + 48,
      fy + 33,
    )

    return outCanvas.toDataURL('image/png')
  }, [
    ambientacion.fondo_preset,
    coords,
    districts.length,
    events.pois.length,
    projectIndex?.nombre,
    roads.caminos.length,
    stagePos,
    stageScale,
    viewMode,
  ])

  useImperativeHandle(ref, () => ({ exportAiPng, fitAll }), [exportAiPng, fitAll])

  const boundsCanvas = useMemo(() => {
    const b = coords.limites_m
    const [x1, y1] = worldToCanvas(b.min_x, b.max_y, coords)
    const [x2, y2] = worldToCanvas(b.max_x, b.min_y, coords)
    return {
      x: Math.min(x1, x2),
      y: Math.min(y1, y2),
      width: Math.abs(x2 - x1),
      height: Math.abs(y2 - y1),
    }
  }, [coords])

  // Grilla verdaderamente adaptativa anti-apilamiento (mínimo ~95px entre etiquetas principales)
  const gridLines = useMemo(() => {
    if (!layerVisibility.grid) {
      return {
        minor: [] as number[][],
        major: [] as number[][],
        labels: [] as Array<{ x: number; y: number; text: string }>,
      }
    }

    const topLeftCanvas = {
      x: -stagePos.x / stageScale,
      y: -stagePos.y / stageScale,
    }
    const botRightCanvas = {
      x: (size.width - stagePos.x) / stageScale,
      y: (size.height - stagePos.y) / stageScale,
    }

    const majorStep =
      GRID_STEPS.find((step) => step * stageScale >= 95) ?? GRID_STEPS[GRID_STEPS.length - 1]
    const minorStepCandidate = majorStep / 5
    const showMinor = minorStepCandidate * stageScale >= 18 && minorStepCandidate >= 0.05
    const step = showMinor ? minorStepCandidate : majorStep

    const minX = Math.floor(topLeftCanvas.x / step) * step
    const maxX = Math.ceil(botRightCanvas.x / step) * step
    const minY = Math.floor(topLeftCanvas.y / step) * step
    const maxY = Math.ceil(botRightCanvas.y / step) * step

    const minor: number[][] = []
    const major: number[][] = []
    const labels: Array<{ x: number; y: number; text: string }> = []

    const eps = step * 0.05
    for (let x = minX; x <= maxX + eps; x += step) {
      const rem = Math.abs(x % majorStep)
      const isMajor = rem < eps || Math.abs(rem - majorStep) < eps
      if (isMajor) {
        major.push([x, minY, x, maxY])
        labels.push({
          x: x + 4 / stageScale,
          y: topLeftCanvas.y + 6 / stageScale,
          text: formatGridLabel(x, majorStep),
        })
      } else {
        minor.push([x, minY, x, maxY])
      }
    }

    for (let y = minY; y <= maxY + eps; y += step) {
      const rem = Math.abs(y % majorStep)
      const isMajor = rem < eps || Math.abs(rem - majorStep) < eps
      if (isMajor) {
        major.push([minX, y, maxX, y])
        const [, wy] = canvasToWorld(0, y, coords)
        labels.push({
          x: topLeftCanvas.x + 6 / stageScale,
          y: y + 4 / stageScale,
          text: formatGridLabel(wy, majorStep),
        })
      } else {
        minor.push([minX, y, maxX, y])
      }
    }

    return { minor, major, labels }
  }, [coords, layerVisibility.grid, size.height, size.width, stagePos.x, stagePos.y, stageScale])

  const invScale = 1 / stageScale
  const effectiveXray =
    xrayMode ||
    Boolean(draggingVertex) ||
    isDraggingEntity ||
    isTransformingEntity ||
    Boolean(moveCommandActive && moveBasePt)

  // Actualización O(1) de opacidad Rayos X vía refs sin invalidar los useMemo pesados
  useEffect(() => {
    const targetOpacity = effectiveXray ? 0.48 : 1
    if (districtsLayerRef.current) {
      districtsLayerRef.current.opacity(targetOpacity)
      districtsLayerRef.current.batchDraw()
    }
    if (landscapeLayerRef.current) {
      landscapeLayerRef.current.opacity(targetOpacity)
      landscapeLayerRef.current.batchDraw()
    }
    if (roadsLayerRef.current) {
      roadsLayerRef.current.opacity(targetOpacity)
      roadsLayerRef.current.batchDraw()
    }
    if (buildingsGroupRef.current) {
      buildingsGroupRef.current.opacity(targetOpacity)
      buildingsGroupRef.current.getLayer()?.batchDraw()
    }
  }, [
    effectiveXray,
    layerVisibility.districts,
    layerVisibility.landscape,
    layerVisibility.roads,
    layerVisibility.buildings,
  ])
  const rulerWithHover = useMemo(() => {
    if (activeTool !== 'ruler' || rulerPoints.length === 0) return []
    return [...rulerPoints, effectiveTargetWorld]
  }, [activeTool, effectiveTargetWorld, rulerPoints])

  const rulerTotalMeters = useMemo(() => polylineLengthMeters(rulerWithHover), [rulerWithHover])
  const rulerTimes = useMemo(
    () => computeTravelTimes(rulerTotalMeters, mobility),
    [mobility, rulerTotalMeters],
  )

  const isPanCursor = isPanning || activeTool === 'pan' || spacePressed
  const stageCursorStyle = isPanning
    ? 'grabbing'
    : activeTool === 'pan' || spacePressed
      ? 'grab'
      : 'none'
  const showCadPickbox =
    activeTool === 'select' &&
    !moveCommandActive &&
    !draggingVertex &&
    !marqueeBox &&
    !marqueeArmed
  const cadCursorAccent = moveCommandActive
    ? '#38BDF8'
    : draggingVertex
      ? '#F43F5E'
      : activeTool === 'landscape'
        ? '#34D399'
        : activeTool === 'ruler' || activeTool === 'stamp'
          ? '#E5A93C'
          : '#EDF0F5'
  const cadSnapLit =
    snapEnabled &&
    activeSnap.kind !== 'none' &&
    (activeTool !== 'select' || Boolean(draggingVertex) || moveCommandActive)

  const showPolarDyn = Boolean(activeAnchor)
  const showRectDyn =
    (activeTool === 'building' &&
      (buildingDrawMode === 'rect' ||
        buildingDrawMode === 'courtyard' ||
        buildingDrawMode === 'ellipse') &&
      Boolean(draftBuildingStart)) ||
    (isAreaRectMode && Boolean(draftAreaStart))
  const showRadiusDyn =
    (activeTool === 'building' &&
      (buildingDrawMode === 'circle' || buildingDrawMode === 'ring') &&
      Boolean(draftBuildingStart)) ||
    (isAreaCircleMode && Boolean(draftAreaStart))

  const linkedVertexCount = useMemo(() => {
    if (!topoEditEnabled || !draggingVertex) return 0
    const [ox, oy] = draggingVertex.origPt
    const tol = 0.08
    let count = 0
    if (!layerLock.districts) {
      for (const d of districts) {
        for (const pt of d.geometry.poligono) {
          if (Math.hypot(pt[0] - ox, pt[1] - oy) <= tol) count += 1
        }
      }
    }
    if (!layerLock.buildings) {
      for (const d of districts) {
        for (const b of d.geometry.edificios) {
          if (b.rect || !b.poligono) continue
          for (const pt of b.poligono) {
            if (Math.hypot(pt[0] - ox, pt[1] - oy) <= tol) count += 1
          }
          if (b.huecos) {
            for (const h of b.huecos) {
              for (const pt of h) {
                if (Math.hypot(pt[0] - ox, pt[1] - oy) <= tol) count += 1
              }
            }
          }
        }
      }
    }
    if (!layerLock.landscape) {
      for (const z of landscape.zonas) {
        for (const pt of z.poligono) {
          if (Math.hypot(pt[0] - ox, pt[1] - oy) <= tol) count += 1
        }
      }
    }
    if (!layerLock.roads) {
      for (const r of roads.caminos) {
        for (const pt of r.puntos) {
          if (Math.hypot(pt[0] - ox, pt[1] - oy) <= tol) count += 1
        }
      }
    }
    return count
  }, [
    districts,
    draggingVertex,
    landscape.zonas,
    layerLock.buildings,
    layerLock.districts,
    layerLock.landscape,
    layerLock.roads,
    roads.caminos,
    topoEditEnabled,
  ])

  const getLivePoints = useCallback(
    (
      kind: 'district' | 'road' | 'landscape' | 'building_outer' | 'building_hole',
      id: string,
      basePts: number[][],
      holeIndex?: number,
    ): number[][] => {
      if (!draggingVertex) return basePts
      const isSameEntity =
        draggingVertex.kind === kind &&
        draggingVertex.id === id &&
        draggingVertex.holeIndex === holeIndex

      const isLayerUnlocked =
        kind === 'district'
          ? !layerLock.districts
          : kind === 'landscape'
            ? !layerLock.landscape
            : kind === 'road'
              ? !layerLock.roads
              : !layerLock.buildings

      if (!isSameEntity && !(topoEditEnabled && isLayerUnlocked)) {
        return basePts
      }

      const [ox, oy] = draggingVertex.origPt
      let changed = false
      const next = basePts.map((pt, idx) => {
        if (isSameEntity && idx === draggingVertex.index) {
          changed = true
          return draggingVertex.worldPt
        }
        if (topoEditEnabled && isLayerUnlocked && Math.hypot(pt[0] - ox, pt[1] - oy) <= 0.08) {
          changed = true
          return draggingVertex.worldPt
        }
        return pt
      })
      return changed ? next : basePts
    },
    [
      draggingVertex,
      layerLock.buildings,
      layerLock.districts,
      layerLock.landscape,
      layerLock.roads,
      topoEditEnabled,
    ],
  )

  const cadOverlayLayerNode = useMemo(() => {
    if (
      !layerVisibility.cadOverlay ||
      !cadOverlay.layers.some((l) => l.visible && l.items.length > 0)
    ) {
      return null
    }
    return (
      <Layer listening={false}>
        {cadOverlay.layers
          .filter((l) => l.visible && l.items.length > 0)
          .map((cadLayer) => (
            <Shape
              key={`cad_overlay_${cadLayer.name}`}
              listening={false}
              perfectDrawEnabled={false}
              shadowForStrokeEnabled={false}
              sceneFunc={(ctx) => {
                ctx.save()
                ctx.globalAlpha = cadLayer.opacity
                ctx.strokeStyle = cadLayer.color || '#38bdf8'
                ctx.lineWidth = 1.15 * invScale
                ctx.beginPath()
                for (const item of cadLayer.items) {
                  if (item.puntos.length < 2) continue
                  const [sx0, sy0] = worldToCanvas(
                    item.puntos[0][0],
                    item.puntos[0][1],
                    coords,
                  )
                  ctx.moveTo(sx0, sy0)
                  for (let i = 1; i < item.puntos.length; i += 1) {
                    const [sxi, syi] = worldToCanvas(
                      item.puntos[i][0],
                      item.puntos[i][1],
                      coords,
                    )
                    ctx.lineTo(sxi, syi)
                  }
                  if (item.closed) ctx.closePath()
                }
                ctx.stroke()
                ctx.restore()
              }}
            />
          ))}
      </Layer>
    )
  }, [cadOverlay.layers, coords, invScale, layerVisibility.cadOverlay])

  const districtsLayerNode = useMemo(() => {
    if (!layerVisibility.districts) return null
    const sortedDistricts = [...districts].sort((a, b) => {
      const da = districtHierarchy.depthById[a.meta.id] ?? 0
      const db = districtHierarchy.depthById[b.meta.id] ?? 0
      if (da !== db) return da - db
      return (
        (districtHierarchy.areaById[b.meta.id] ?? 0) -
        (districtHierarchy.areaById[a.meta.id] ?? 0)
      )
    })
    const districtById = new Map(districts.map((x) => [x.meta.id, x]))

    return (
      <Layer ref={districtsLayerRef}>
        {sortedDistricts.map((d) => {
          const isSelected =
            selectedItems.some((it) => it.kind === 'district' && it.id === d.meta.id) ||
            (selected?.kind === 'district' && selected.id === d.meta.id)
          const style = getDistrictVisualStyle(d.meta, viewMode)
          const livePoly = getLivePoints('district', d.meta.id, d.geometry.poligono)
          const renderPoly = resolveCadPoints(livePoly, d.geometry.cad_mod, true)
          const canvasPts = renderPoly.map(([wx, wy]) => worldToCanvas(wx, wy, coords))
          const flatPts = canvasPts.flatMap(([x, y]) => [x, y])

          const childIds = districtHierarchy.childrenById[d.meta.id] ?? []
          const childCanvasPolys: number[][][] = []
          for (const cid of childIds) {
            const child = districtById.get(cid)
            if (!child || child.geometry.poligono.length < 3) continue
            const childLive = getLivePoints('district', child.meta.id, child.geometry.poligono)
            const childRender = resolveCadPoints(childLive, child.geometry.cad_mod, true)
            if (childRender.length >= 3) {
              childCanvasPolys.push(childRender.map(([wx, wy]) => worldToCanvas(wx, wy, coords)))
            }
          }

          const patternCanvas =
            style.pattern === 'solid'
              ? undefined
              : getHatchPatternCanvas(style.color, style.pattern, style.alpha)

          const [cx, cy] = worldToCanvas(
            d.meta.centroide?.[0] ?? 0,
            d.meta.centroide?.[1] ?? 0,
            coords,
          )
          const bboxW =
            d.meta.bbox?.length === 4 ? (d.meta.bbox[2] - d.meta.bbox[0]) * stageScale : 200
          const showDistrictChip = (layerVisibility.labels && bboxW >= 100) || isSelected

          return (
            <Group key={d.meta.id} name={`entity:district:${d.meta.id}`}>
              <Shape
                listening={false}
                perfectDrawEnabled={false}
                shadowForStrokeEnabled={false}
                sceneFunc={(ctx) => {
                  if (canvasPts.length < 3) return
                  const rawCtx = ctx._context as CanvasRenderingContext2D

                  // 1. Relleno con recorte automático (evenodd) en las áreas de subdistritos hijos
                  rawCtx.save()
                  rawCtx.beginPath()
                  rawCtx.moveTo(canvasPts[0][0], canvasPts[0][1])
                  for (let i = 1; i < canvasPts.length; i += 1) {
                    rawCtx.lineTo(canvasPts[i][0], canvasPts[i][1])
                  }
                  rawCtx.closePath()
                  for (const holePts of childCanvasPolys) {
                    rawCtx.moveTo(holePts[0][0], holePts[0][1])
                    for (let i = 1; i < holePts.length; i += 1) {
                      rawCtx.lineTo(holePts[i][0], holePts[i][1])
                    }
                    rawCtx.closePath()
                  }
                  if (style.pattern === 'solid') {
                    rawCtx.globalAlpha = style.alpha
                    rawCtx.fillStyle = style.color
                  } else if (patternCanvas) {
                    const pat = rawCtx.createPattern(patternCanvas, 'repeat')
                    rawCtx.globalAlpha = 0.88
                    rawCtx.fillStyle = pat || style.color
                  }
                  rawCtx.fill('evenodd')
                  rawCtx.restore()

                  // 2. Borde perimetral exterior limpio
                  rawCtx.save()
                  rawCtx.beginPath()
                  rawCtx.moveTo(canvasPts[0][0], canvasPts[0][1])
                  for (let i = 1; i < canvasPts.length; i += 1) {
                    rawCtx.lineTo(canvasPts[i][0], canvasPts[i][1])
                  }
                  rawCtx.closePath()
                  if (isSelected) {
                    rawCtx.shadowColor = '#000000'
                    rawCtx.shadowBlur = 18 * invScale
                  }
                  rawCtx.strokeStyle = isSelected ? '#E5A93C' : style.stroke
                  rawCtx.lineWidth = (isSelected ? 3.5 : style.strokeWidth) * invScale
                  rawCtx.lineJoin = 'round'
                  rawCtx.stroke()
                  rawCtx.restore()
                }}
              />
              {/* Hitbox transparente SOLO en el perímetro del distrito */}
              <Line
                points={flatPts}
                closed
                fillEnabled={false}
                perfectDrawEnabled={false}
                shadowForStrokeEnabled={false}
                stroke="rgba(0,0,0,0.001)"
                strokeWidth={14 * invScale}
                lineJoin="round"
                onClick={(ev) => {
                  if (ev.evt.button !== 0 || isPanningRef.current || panMovedRef.current) return
                  if (isMarqueeClickSuppressed()) return
                  if (activeTool !== 'select' || layerLock.districts) return
                  ev.cancelBubble = true
                  if (ev.evt.shiftKey || ev.evt.ctrlKey) {
                    toggleEntityInSelection({ kind: 'district', id: d.meta.id })
                  } else {
                    setSelected({ kind: 'district', id: d.meta.id })
                  }
                }}
              />

              {showDistrictChip && (
                <Group x={cx} y={cy} listening={false}>
                  <Rect
                    x={-68 * invScale}
                    y={-17 * invScale}
                    width={136 * invScale}
                    height={32 * invScale}
                    perfectDrawEnabled={false}
                    fill="#11151C"
                    opacity={0.92}
                    stroke={isSelected ? '#E5A93C' : style.stroke}
                    strokeWidth={1.4 * invScale}
                  />
                  <Text
                    x={-64 * invScale}
                    y={-13 * invScale}
                    width={128 * invScale}
                    align="center"
                    text={d.meta.id}
                    fontSize={9.5 * invScale}
                    fontStyle="bold"
                    fontFamily="JetBrains Mono, monospace"
                    fill="#EDF0F5"
                  />
                  {bboxW >= 135 && (
                    <Text
                      x={-64 * invScale}
                      y={-1 * invScale}
                      width={128 * invScale}
                      align="center"
                      text={
                        viewMode === 'tension'
                          ? `Tensión T${d.meta.mood_tension}`
                          : viewMode === 'narrativo'
                            ? d.meta.estado_narrativo.toUpperCase()
                            : d.meta.nombre.slice(0, 22)
                      }
                      fontSize={8.5 * invScale}
                      fontFamily="Space Grotesk, sans-serif"
                      fill="#94A0B8"
                    />
                  )}
                </Group>
              )}
            </Group>
          )
        })}
      </Layer>
    )
  }, [
    activeTool,
    coords,
    districtHierarchy,
    districts,
    getLivePoints,
    invScale,
    layerLock.districts,
    layerVisibility.districts,
    layerVisibility.labels,
    selected,
    selectedItems,
    setSelected,
    stageScale,
    toggleEntityInSelection,
    viewMode,
  ])

  const landscapeLayerNode = useMemo(() => {
    if (!layerVisibility.landscape) return null
    return (
      <Layer ref={landscapeLayerRef}>
        {landscape.zonas.map((z) => {
          const isSelected =
            selectedItems.some((it) => it.kind === 'landscape' && it.id === z.id) ||
            (selected?.kind === 'landscape' && selected.id === z.id)
          const livePoly = getLivePoints('landscape', z.id, z.poligono)
          const renderPoly = resolveCadPoints(livePoly, z.cad_mod, true)
          const canvasPts = renderPoly.map(([wx, wy]) => worldToCanvas(wx, wy, coords))
          if (canvasPts.length < 3) return null
          const flatPts = canvasPts.flatMap(([x, y]) => [x, y])
          const [cxWorld, cyWorld] = polygonCentroid(renderPoly)
          const [cx, cy] = worldToCanvas(cxWorld, cyWorld, coords)

          return (
            <Group key={z.id} name={`entity:landscape:${z.id}`}>
              <Shape
                listening={false}
                perfectDrawEnabled={false}
                shadowForStrokeEnabled={false}
                sceneFunc={(ctx) => {
                  const rawCtx = ctx._context as CanvasRenderingContext2D
                  drawProceduralLandscape(
                    rawCtx,
                    canvasPts,
                    z.tipo,
                    z.id,
                    z.densidad_arboles,
                    z.color,
                    isSelected,
                    invScale,
                  )
                }}
              />
              {/* Hitbox nativa transparente SOLO en el perímetro del paisaje */}
              <Line
                points={flatPts}
                closed
                fillEnabled={false}
                perfectDrawEnabled={false}
                shadowForStrokeEnabled={false}
                stroke="rgba(0,0,0,0.001)"
                strokeWidth={12 * invScale}
                lineJoin="round"
                onClick={(ev) => {
                  if (ev.evt.button !== 0 || isPanningRef.current || panMovedRef.current) return
                  if (isMarqueeClickSuppressed()) return
                  if (activeTool !== 'select' || layerLock.landscape) return
                  ev.cancelBubble = true
                  if (ev.evt.shiftKey || ev.evt.ctrlKey) {
                    toggleEntityInSelection({ kind: 'landscape', id: z.id })
                  } else {
                    setSelected({ kind: 'landscape', id: z.id })
                  }
                }}
              />
              {((layerVisibility.labels && stageScale >= 0.45) || isSelected) && (
                <Group x={cx} y={cy} listening={false}>
                  <Rect
                    x={-54 * invScale}
                    y={-9 * invScale}
                    width={108 * invScale}
                    height={17 * invScale}
                    perfectDrawEnabled={false}
                    fill="#0B0D11"
                    opacity={0.84}
                    stroke={LANDSCAPE_TYPE_STYLES[z.tipo]?.stroke || '#34D399'}
                    strokeWidth={1 * invScale}
                  />
                  <Text
                    x={-52 * invScale}
                    y={-6 * invScale}
                    width={104 * invScale}
                    align="center"
                    text={z.nombre.slice(0, 18)}
                    fontSize={8.5 * invScale}
                    fontFamily="JetBrains Mono, monospace"
                    fill="#EDF0F5"
                  />
                </Group>
              )}
            </Group>
          )
        })}
      </Layer>
    )
  }, [
    activeTool,
    coords,
    getLivePoints,
    invScale,
    landscape.zonas,
    layerLock.landscape,
    layerVisibility.labels,
    layerVisibility.landscape,
    selected,
    selectedItems,
    setSelected,
    stageScale,
    toggleEntityInSelection,
  ])

  const roadsLayerNode = useMemo(() => {
    if (!layerVisibility.roads) return null
    return (
      <Layer ref={roadsLayerRef}>
        {roads.caminos.map((road) => {
          const isSelected =
            selectedItems.some((it) => it.kind === 'road' && it.id === road.id) ||
            (selected?.kind === 'road' && selected.id === road.id)
          const isClosed = Boolean(road.cerrado) && road.puntos.length >= 3
          const style = getRoadVisualStyle(road, viewMode)
          const liveRoadPts = getLivePoints('road', road.id, road.puntos)
          const renderPts = resolveCadPoints(liveRoadPts, road.cad_mod, isClosed)
          const flatPts = renderPts.flatMap(([wx, wy]) => worldToCanvas(wx, wy, coords))
          const midIdx = Math.floor(renderPts.length / 2)
          const midPt = renderPts[midIdx] || renderPts[0] || [0, 0]
          const [mx, my] = worldToCanvas(midPt[0], midPt[1], coords)
          const showRoadLabel =
            (layerVisibility.labels && (stageScale >= 0.45 || viewMode === 'movilidad')) ||
            isSelected

          const canvasPts = renderPts.map(([wx, wy]) => worldToCanvas(wx, wy, coords))

          return (
            <Group key={road.id} name={`entity:road:${road.id}`}>
              {viewMode === 'atmosferico' && canvasPts.length >= 2 ? (
                <>
                  <Shape
                    listening={false}
                    perfectDrawEnabled={false}
                    shadowForStrokeEnabled={false}
                    sceneFunc={(ctx) => {
                      const rawCtx = ctx._context as CanvasRenderingContext2D
                      drawProceduralRoad(
                        rawCtx,
                        canvasPts,
                        road.ancho_m * style.widthBoost,
                        road.tipo,
                        road.skin ?? null,
                        isSelected,
                        invScale,
                        isClosed,
                      )
                    }}
                  />
                  {/* Hitbox nativa transparente por encima del render procedural (solo trazo, sin relleno) */}
                  <Line
                    points={flatPts}
                    closed={isClosed}
                    fillEnabled={false}
                    perfectDrawEnabled={false}
                    shadowForStrokeEnabled={false}
                    stroke="rgba(0,0,0,0.001)"
                    strokeWidth={Math.max(road.ancho_m * style.widthBoost, 12 * invScale)}
                    lineCap="round"
                    lineJoin="round"
                    onClick={(ev) => {
                      if (ev.evt.button !== 0 || isPanningRef.current || panMovedRef.current) return
                      if (isMarqueeClickSuppressed()) return
                      if (activeTool !== 'select' || layerLock.roads) return
                      ev.cancelBubble = true
                      if (ev.evt.shiftKey || ev.evt.ctrlKey) {
                        toggleEntityInSelection({ kind: 'road', id: road.id })
                      } else {
                        setSelected({ kind: 'road', id: road.id })
                      }
                    }}
                  />
                </>
              ) : (
                <>
                  <Line
                    points={flatPts}
                    closed={isClosed}
                    fillEnabled={false}
                    perfectDrawEnabled={false}
                    shadowForStrokeEnabled={false}
                    stroke={isSelected ? '#E5A93C' : '#07090D'}
                    strokeWidth={road.ancho_m * style.widthBoost + 2.6 * invScale}
                    lineCap="round"
                    lineJoin="round"
                    opacity={style.opacity}
                    onClick={(ev) => {
                      if (ev.evt.button !== 0 || isPanningRef.current || panMovedRef.current) return
                      if (isMarqueeClickSuppressed()) return
                      if (activeTool !== 'select' || layerLock.roads) return
                      ev.cancelBubble = true
                      if (ev.evt.shiftKey || ev.evt.ctrlKey) {
                        toggleEntityInSelection({ kind: 'road', id: road.id })
                      } else {
                        setSelected({ kind: 'road', id: road.id })
                      }
                    }}
                  />
                  <Line
                    points={flatPts}
                    closed={isClosed}
                    fillEnabled={false}
                    perfectDrawEnabled={false}
                    shadowForStrokeEnabled={false}
                    stroke={isSelected ? '#E5A93C' : style.color}
                    strokeWidth={road.ancho_m * style.widthBoost}
                    lineCap="round"
                    lineJoin="round"
                    opacity={style.opacity}
                    dash={style.dash.map((v) => v * invScale)}
                    onClick={(ev) => {
                      if (ev.evt.button !== 0 || isPanningRef.current || panMovedRef.current) return
                      if (isMarqueeClickSuppressed()) return
                      if (activeTool !== 'select' || layerLock.roads) return
                      ev.cancelBubble = true
                      if (ev.evt.shiftKey || ev.evt.ctrlKey) {
                        toggleEntityInSelection({ kind: 'road', id: road.id })
                      } else {
                        setSelected({ kind: 'road', id: road.id })
                      }
                    }}
                  />
                </>
              )}

              {showRoadLabel && (
                <Group x={mx} y={my} listening={false}>
                  <Rect
                    x={-48 * invScale}
                    y={-9 * invScale}
                    width={96 * invScale}
                    height={17 * invScale}
                    perfectDrawEnabled={false}
                    fill="#0E1117"
                    stroke="#2A3242"
                    strokeWidth={1 * invScale}
                  />
                  <Text
                    x={-46 * invScale}
                    y={-6 * invScale}
                    width={92 * invScale}
                    align="center"
                    text={`${road.id} · ${road.ancho_m}m`}
                    fontSize={8.5 * invScale}
                    fontFamily="JetBrains Mono, monospace"
                    fill="#E5A93C"
                  />
                </Group>
              )}
            </Group>
          )
        })}
      </Layer>
    )
  }, [
    activeTool,
    coords,
    getLivePoints,
    invScale,
    layerLock.roads,
    layerVisibility.labels,
    layerVisibility.roads,
    roads.caminos,
    selected,
    selectedItems,
    setSelected,
    stageScale,
    toggleEntityInSelection,
    viewMode,
  ])

  const buildingsNodes = useMemo(() => {
    if (!layerVisibility.buildings) return null
    return districts.map((d) =>
      d.geometry.edificios.map((b) => {
        const isSelected =
          selectedItems.some(
            (it) => it.kind === 'building' && it.districtId === d.meta.id && it.id === b.id,
          ) ||
          selectedBuildings.some(
            (r) => r.districtId === d.meta.id && r.id === b.id,
          ) ||
          (selected?.kind === 'building' &&
            selected.id === b.id &&
            selected.districtId === d.meta.id)
        const style = getBuildingVisualStyle(b, d.meta, viewMode)
        const iconKey = resolveBuildingIconKey(b)
        const iconImg = iconKey ? iconsMap[iconKey] : undefined
        const skinKey = resolveBuildingSkinKey(b.skin, iconKey, b.tipo)
        const useProceduralRoof = viewMode === 'atmosferico' && b.skin !== 'none'
        const canDragBuilding =
          altPressed &&
          activeTool === 'select' &&
          !layerLock.buildings &&
          !isPanning &&
          !spacePressed &&
          !moveCommandActive

        if (b.rect) {
          const [cx, cy] = worldToCanvas(b.rect.x, b.rect.y, coords)
          const screenW = b.rect.width * stageScale
          const screenH = b.rect.height * stageScale

          const showBuildingLabel =
            (layerVisibility.labels && screenW >= 54 && screenH >= 24) || isSelected

          const minSide = Math.min(b.rect.width, b.rect.height)
          const badgePad = Math.min(3 * invScale, minSide * 0.08)
          const rawBadgeSize = Math.min(
            Math.min(14, minSide * 0.32),
            18 * invScale,
          )
          const badgeSize = Math.max(0.5, Math.min(rawBadgeSize, minSide - badgePad * 2))
          const showBuildingIcon =
            viewMode === 'atmosferico' &&
            Boolean(iconImg) &&
            screenW >= 34 &&
            screenH >= 34 &&
            minSide >= 4

          const labelPad = Math.min(4 * invScale, minSide * 0.1)
          const showRectRoof = useProceduralRoof && Math.max(screenW, screenH) >= 24

          return (
            <React.Fragment key={b.id}>
              {style.shadowOffset > 0 && Math.max(screenW, screenH) >= 14 && (
                <Rect
                  x={cx + style.shadowOffset}
                  y={cy + style.shadowOffset}
                  rotation={b.rect.rotation}
                  width={b.rect.width}
                  height={b.rect.height}
                  fill="#05070A"
                  opacity={style.opacity * 0.52}
                  listening={false}
                  perfectDrawEnabled={false}
                  shadowForStrokeEnabled={false}
                />
              )}

              <Group
                name={`entity:building:${d.meta.id}:${b.id}`}
                ref={(node) => {
                  buildingRefs.current[b.id] = node
                }}
                x={cx}
                y={cy}
                width={b.rect.width}
                height={b.rect.height}
                rotation={b.rect.rotation}
                draggable={canDragBuilding}
                onClick={(ev) => {
                  if (ev.evt.button !== 0 || isPanningRef.current || panMovedRef.current) return
                  if (isMarqueeClickSuppressed()) return
                  if (activeTool !== 'select' || layerLock.buildings) return
                  ev.cancelBubble = true
                  if (ev.evt.shiftKey || ev.evt.ctrlKey) toggleBuildingInSelection(d.meta.id, b.id)
                  else setSelected({ kind: 'building', id: b.id, districtId: d.meta.id })
                }}
                onDragStart={(ev) => {
                  if (
                    ev.evt.button !== 0 ||
                    isPanningRef.current ||
                    spacePressed ||
                    isMarqueeClickSuppressed()
                  ) {
                    ev.target.stopDrag()
                    return
                  }
                  setIsDraggingEntity(true)
                }}
                onDragMove={(ev) => {
                  const [wx, wy] = canvasToWorld(ev.target.x(), ev.target.y(), coords)
                  const snapRes = snapWorldPoint(wx, wy, { kind: 'building', id: b.id })
                  setActiveSnap(snapRes)
                  const [scx, scy] = worldToCanvas(snapRes.point[0], snapRes.point[1], coords)
                  ev.target.position({ x: scx, y: scy })
                }}
                onDragEnd={(ev) => {
                  setIsDraggingEntity(false)
                  const [wx, wy] = canvasToWorld(ev.target.x(), ev.target.y(), coords)
                  const snapRes = snapWorldPoint(wx, wy, { kind: 'building', id: b.id })
                  const [sx, sy] = snapRes.point
                  const [scx, scy] = worldToCanvas(sx, sy, coords)
                  ev.target.position({ x: scx, y: scy })
                  setActiveSnap({ point: [0, 0], kind: 'none' })
                  updateBuilding(d.meta.id, b.id, {
                    rect: { ...b.rect!, x: sx, y: sy },
                  })
                }}
                onTransformEnd={(ev) => {
                  const node = ev.target
                  const sx = node.scaleX()
                  const sy = node.scaleY()
                  const rot = Math.round(node.rotation() * 10) / 10
                  const origW = b.rect!.width
                  const origH = b.rect!.height
                  const rawW = origW * sx
                  const rawH = origH * sy

                  const shiftLX = rawW < 0 ? rawW : 0
                  const shiftLY = rawH < 0 ? rawH : 0
                  const rad = (node.rotation() * Math.PI) / 180
                  const cos = Math.cos(rad)
                  const sin = Math.sin(rad)
                  const trueCx = node.x() + shiftLX * cos - shiftLY * sin
                  const trueCy = node.y() + shiftLX * sin + shiftLY * cos

                  let finalW = Math.max(2, Math.round(Math.abs(rawW) * 100) / 100)
                  let finalH = Math.max(2, Math.round(Math.abs(rawH) * 100) / 100)
                  let [finalWx, finalWy] = canvasToWorld(trueCx, trueCy, coords)

                  if (
                    Math.abs(rot) < 0.01 &&
                    snapEnabled &&
                    snapOptions.grid &&
                    snapStepM > 0
                  ) {
                    const yUp = isYUp(coords)
                    const oldLeft = b.rect!.x
                    const oldRight = oldLeft + origW
                    const oldTop = b.rect!.y
                    const oldBot = yUp ? oldTop - origH : oldTop + origH

                    const newLeft = finalWx
                    const newRight = newLeft + finalW
                    const newTop = finalWy
                    const newBot = yUp ? newTop - finalH : newTop + finalH

                    const leftMoved = Math.abs(newLeft - oldLeft) > 0.15
                    const rightMoved = Math.abs(newRight - oldRight) > 0.15
                    const topMoved = Math.abs(newTop - oldTop) > 0.15
                    const botMoved = Math.abs(newBot - oldBot) > 0.15

                    const snappedLeft = leftMoved ? snapValue(newLeft, snapStepM) : oldLeft
                    const snappedRight = rightMoved ? snapValue(newRight, snapStepM) : oldRight
                    const snappedTop = topMoved ? snapValue(newTop, snapStepM) : oldTop
                    const snappedBot = botMoved ? snapValue(newBot, snapStepM) : oldBot

                    if (snappedRight - snappedLeft >= 2) {
                      finalWx = snappedLeft
                      finalW = Math.round((snappedRight - snappedLeft) * 100) / 100
                    } else {
                      finalWx = oldLeft
                      finalW = origW
                    }
                    const spanY = yUp ? snappedTop - snappedBot : snappedBot - snappedTop
                    if (spanY >= 2) {
                      finalWy = snappedTop
                      finalH = Math.round(spanY * 100) / 100
                    } else {
                      finalWy = oldTop
                      finalH = origH
                    }
                  }

                  finalWx = Math.round(finalWx * 100) / 100
                  finalWy = Math.round(finalWy * 100) / 100

                  const [finalCx, finalCy] = worldToCanvas(finalWx, finalWy, coords)
                  node.scaleX(1)
                  node.scaleY(1)
                  node.position({ x: finalCx, y: finalCy })
                  transformerRef.current?.forceUpdate()

                  updateBuilding(d.meta.id, b.id, {
                    rect: {
                      x: finalWx,
                      y: finalWy,
                      width: finalW,
                      height: finalH,
                      rotation: rot,
                    },
                  })
                }}
              >
                <Rect
                  width={b.rect.width}
                  height={b.rect.height}
                  perfectDrawEnabled={false}
                  shadowForStrokeEnabled={false}
                  fill={showRectRoof ? '#1B212C' : style.fill}
                  opacity={style.opacity}
                  stroke={isSelected ? '#F43F5E' : style.stroke}
                  strokeWidth={(isSelected ? 3 : 1.8) * invScale}
                  dash={style.dash.map((v) => v * invScale)}
                />

                {showRectRoof && (
                  <Shape
                    width={b.rect.width}
                    height={b.rect.height}
                    listening={false}
                    perfectDrawEnabled={false}
                    shadowForStrokeEnabled={false}
                    sceneFunc={(ctx) => {
                      const rawCtx = ctx._context as CanvasRenderingContext2D
                      drawProceduralBuildingRoof(
                        rawCtx,
                        b.rect!.width,
                        b.rect!.height,
                        skinKey,
                        style.stroke,
                        b.altura_m,
                        invScale,
                      )
                    }}
                  />
                )}

                {showRectRoof && (
                  <Rect
                    width={b.rect.width}
                    height={b.rect.height}
                    perfectDrawEnabled={false}
                    shadowForStrokeEnabled={false}
                    stroke={isSelected ? '#F43F5E' : style.stroke}
                    strokeWidth={(isSelected ? 3 : 1.8) * invScale}
                    listening={false}
                  />
                )}

                {showBuildingIcon && iconImg && (
                  <KonvaImage
                    image={iconImg}
                    x={b.rect.width - badgeSize - badgePad}
                    y={b.rect.height - badgeSize - badgePad}
                    width={badgeSize}
                    height={badgeSize}
                    stroke="#0B0D11"
                    strokeWidth={1 * invScale}
                    listening={false}
                  />
                )}

                {showBuildingLabel && (
                  <Text
                    x={labelPad}
                    y={labelPad}
                    width={Math.max(0.5, b.rect.width - labelPad * 2)}
                    height={Math.max(0.5, b.rect.height - labelPad * 2)}
                    text={`${b.id}${style.labelSuffix ? `\n${style.labelSuffix}` : ''}`}
                    fontSize={Math.max(4, Math.min(10.5 * invScale, b.rect.height * 0.3))}
                    fontStyle="bold"
                    fontFamily="JetBrains Mono, monospace"
                    wrap="none"
                    ellipsis
                    fill={viewMode === 'alturas' || viewMode === 'activos' ? '#0B0D11' : '#EDF0F5'}
                    listening={false}
                  />
                )}
              </Group>
            </React.Fragment>
          )
        }

        if (!b.poligono || b.poligono.length < 3) return null
        const liveOuter = getLivePoints('building_outer', b.id, b.poligono)
        const liveHoles = (b.huecos || []).map((hole, hIdx) =>
          getLivePoints('building_hole', b.id, hole, hIdx),
        )
        const renderOuter = resolveCadPoints(liveOuter, b.cad_mod, true)
        const renderHoles = liveHoles.map((hole) =>
          resolveCadPoints(hole, b.cad_mod, true),
        )
        const outerCanvasPts = renderOuter.map(([wx, wy]) => worldToCanvas(wx, wy, coords))
        const holeCanvasPtsList = renderHoles.map((hole) =>
          hole.map(([wx, wy]) => worldToCanvas(wx, wy, coords)),
        )

        const [bMinX, bMinY, bMaxX, bMaxY] = polygonBBox(renderOuter)
        const boxW = Math.max(1, bMaxX - bMinX)
        const boxH = Math.max(1, bMaxY - bMinY)
        const screenW = boxW * stageScale
        const screenH = boxH * stageScale

        let oMinX = Infinity
        let oMinY = Infinity
        let oMaxX = -Infinity
        let oMaxY = -Infinity
        for (const [cxp, cyp] of outerCanvasPts) {
          if (cxp < oMinX) oMinX = cxp
          if (cyp < oMinY) oMinY = cyp
          if (cxp > oMaxX) oMaxX = cxp
          if (cyp > oMaxY) oMaxY = cyp
        }

        const [centWx, centWy] = polygonCentroid(renderOuter)
        const [centCx, centCy] = worldToCanvas(centWx, centWy, coords)
        let labelCx = centCx
        let labelCy = centCy
        if (holeCanvasPtsList.length > 0 && holeCanvasPtsList[0].length >= 3) {
          const hMinY = Math.min(...holeCanvasPtsList[0].map((p) => p[1]))
          if (hMinY > oMinY + 2) {
            labelCy = (oMinY + hMinY) / 2
          }
        }

        const minSide = Math.min(boxW, boxH)
        const badgeSize = Math.max(
          0.5,
          Math.min(Math.min(14, minSide * 0.25), 18 * invScale),
        )
        const showBuildingIcon =
          viewMode === 'atmosferico' &&
          Boolean(iconImg) &&
          screenW >= 38 &&
          screenH >= 38 &&
          minSide >= 5
        const showBuildingLabel =
          (layerVisibility.labels && screenW >= 54 && screenH >= 24) || isSelected

        const labelW = Math.max(12, Math.min(oMaxX - oMinX, 90 * invScale))

        return (
          <Group
            key={b.id}
            name={`entity:building:${d.meta.id}:${b.id}`}
            x={0}
            y={0}
            draggable={canDragBuilding}
            onClick={(ev) => {
              if (ev.evt.button !== 0 || isPanningRef.current || panMovedRef.current) return
              if (isMarqueeClickSuppressed()) return
              if (activeTool !== 'select' || layerLock.buildings) return
              ev.cancelBubble = true
              if (ev.evt.shiftKey || ev.evt.ctrlKey) toggleBuildingInSelection(d.meta.id, b.id)
              else setSelected({ kind: 'building', id: b.id, districtId: d.meta.id })
            }}
            onDragStart={(ev) => {
              if (
                ev.evt.button !== 0 ||
                isPanningRef.current ||
                spacePressed ||
                isMarqueeClickSuppressed()
              ) {
                ev.target.stopDrag()
                return
              }
              setIsDraggingEntity(true)
            }}
            onDragMove={(ev) => {
              const dxC = ev.target.x()
              const dyC = ev.target.y()
              const dWx = dxC
              const dWy = isYUp(coords) ? -dyC : dyC
              const p0 = b.poligono![0]
              const snapRes = snapWorldPoint(p0[0] + dWx, p0[1] + dWy, {
                kind: 'building',
                id: b.id,
              })
              setActiveSnap(snapRes)
              const finalDx = snapRes.point[0] - p0[0]
              const finalDy = snapRes.point[1] - p0[1]
              ev.target.position({
                x: finalDx,
                y: isYUp(coords) ? -finalDy : finalDy,
              })
            }}
            onDragEnd={(ev) => {
              setIsDraggingEntity(false)
              const dxC = ev.target.x()
              const dyC = ev.target.y()
              ev.target.position({ x: 0, y: 0 })
              setActiveSnap({ point: [0, 0], kind: 'none' })
              if (Math.hypot(dxC, dyC) < 0.05) return
              const dWx = dxC
              const dWy = isYUp(coords) ? -dyC : dyC
              const p0 = b.poligono![0]
              const snapRes = snapWorldPoint(p0[0] + dWx, p0[1] + dWy, {
                kind: 'building',
                id: b.id,
              })
              const finalDx = snapRes.point[0] - p0[0]
              const finalDy = snapRes.point[1] - p0[1]
              updateBuilding(d.meta.id, b.id, {
                poligono: translatePolygon(b.poligono!, finalDx, finalDy),
                huecos: (b.huecos || []).map((h) =>
                  translatePolygon(h, finalDx, finalDy),
                ),
              })
            }}
          >
            <Shape
              perfectDrawEnabled={false}
              shadowForStrokeEnabled={false}
              sceneFunc={(ctx) => {
                const rawCtx = ctx._context as CanvasRenderingContext2D
                drawProceduralPolygonBuildingRoof(
                  rawCtx,
                  outerCanvasPts,
                  holeCanvasPtsList,
                  skinKey,
                  style.fill,
                  isSelected ? '#F43F5E' : style.stroke,
                  (isSelected ? 3 : 1.8) * invScale,
                  style.dash.map((v) => v * invScale),
                  style.shadowOffset,
                  style.opacity,
                  useProceduralRoof,
                  b.altura_m,
                  invScale,
                )
              }}
              hitFunc={(ctx, shape) => {
                const raw = ctx._context as CanvasRenderingContext2D
                raw.beginPath()
                if (outerCanvasPts.length >= 3) {
                  raw.moveTo(outerCanvasPts[0][0], outerCanvasPts[0][1])
                  for (let i = 1; i < outerCanvasPts.length; i++) {
                    raw.lineTo(outerCanvasPts[i][0], outerCanvasPts[i][1])
                  }
                  raw.closePath()
                }
                for (const hole of holeCanvasPtsList) {
                  if (hole.length >= 3) {
                    raw.moveTo(hole[0][0], hole[0][1])
                    for (let i = 1; i < hole.length; i++) {
                      raw.lineTo(hole[i][0], hole[i][1])
                    }
                    raw.closePath()
                  }
                }
                raw.fillStyle = (shape as unknown as { colorKey: string }).colorKey
                raw.fill('evenodd')
              }}
            />

            {showBuildingIcon && iconImg && (
              <KonvaImage
                image={iconImg}
                x={oMaxX - badgeSize - Math.min(4 * invScale, boxW * 0.1)}
                y={oMinY + Math.min(4 * invScale, boxH * 0.1)}
                width={badgeSize}
                height={badgeSize}
                stroke="#0B0D11"
                strokeWidth={1 * invScale}
                listening={false}
              />
            )}

            {showBuildingLabel && (
              <Text
                x={labelCx - labelW / 2}
                y={labelCy - 9 * invScale}
                width={labelW}
                align="center"
                text={`${b.id}${style.labelSuffix ? `\n${style.labelSuffix}` : ''}`}
                fontSize={Math.max(4, Math.min(10 * invScale, boxH * 0.22))}
                fontStyle="bold"
                fontFamily="JetBrains Mono, monospace"
                wrap="none"
                ellipsis
                fill={viewMode === 'alturas' || viewMode === 'activos' ? '#0B0D11' : '#EDF0F5'}
                listening={false}
              />
            )}
          </Group>
        )
      }),
    )
  }, [
    activeTool,
    coords,
    districtHierarchy,
    districts,
    getLivePoints,
    iconsMap,
    invScale,
    isPanning,
    layerLock.buildings,
    layerVisibility.buildings,
    layerVisibility.labels,
    moveCommandActive,
    selected,
    selectedBuildings,
    selectedItems,
    setSelected,
    snapEnabled,
    snapOptions.grid,
    snapStepM,
    snapWorldPoint,
    spacePressed,
    altPressed,
    stageScale,
    toggleBuildingInSelection,
    updateBuilding,
    viewMode,
  ])

  const poisLayerNode = useMemo(() => {
    if (!layerVisibility.pois) return null
    const canDragPoi =
      altPressed &&
      activeTool === 'select' &&
      !layerLock.pois &&
      !isPanning &&
      !spacePressed &&
      !moveCommandActive
    return (
      <Layer>
        {events.pois.map((poi) => {
          const isSelected =
            selectedItems.some((it) => it.kind === 'poi' && it.id === poi.id) ||
            (selected?.kind === 'poi' && selected.id === poi.id)
          const [cx, cy] = worldToCanvas(poi.x, poi.y, coords)
          const metaColor = POI_TYPE_COLORS[poi.tipo]?.color || '#E5A93C'
          const iconKey = resolvePoiIconKey(poi)
          const iconImg = iconsMap[iconKey]
          const showPoiLabel =
            (layerVisibility.labels && stageScale >= 0.48) || isSelected
          const poiWorldSize = Math.min(18, Math.max(0.35, 18 * invScale))
          const poiHalf = poiWorldSize / 2
          const poiLabelText = `${poi.id}: ${poi.nombre.slice(0, 18)}`
          const poiLabelBoxW = (poiLabelText.length * 6.2 + 12) * invScale

          return (
            <Group
              key={poi.id}
              name={`entity:poi:${poi.id}`}
              x={cx}
              y={cy}
              draggable={canDragPoi}
              onClick={(ev) => {
                if (ev.evt.button !== 0 || isPanningRef.current || panMovedRef.current) return
                if (isMarqueeClickSuppressed()) return
                if (activeTool !== 'select' || layerLock.pois) return
                ev.cancelBubble = true
                if (ev.evt.shiftKey || ev.evt.ctrlKey) {
                  toggleEntityInSelection({ kind: 'poi', id: poi.id })
                } else {
                  setSelected({ kind: 'poi', id: poi.id })
                }
              }}
              onDragStart={(ev) => {
                if (
                  ev.evt.button !== 0 ||
                  isPanningRef.current ||
                  spacePressed ||
                  isMarqueeClickSuppressed()
                ) {
                  ev.target.stopDrag()
                  return
                }
                setIsDraggingEntity(true)
              }}
              onDragMove={(ev) => {
                const [wx, wy] = canvasToWorld(ev.target.x(), ev.target.y(), coords)
                const snapRes = snapWorldPoint(wx, wy, { kind: 'poi', id: poi.id })
                setActiveSnap(snapRes)
                const [scx, scy] = worldToCanvas(snapRes.point[0], snapRes.point[1], coords)
                ev.target.position({ x: scx, y: scy })
              }}
              onDragEnd={(ev) => {
                setIsDraggingEntity(false)
                const [wx, wy] = canvasToWorld(ev.target.x(), ev.target.y(), coords)
                const snapRes = snapWorldPoint(wx, wy, { kind: 'poi', id: poi.id })
                const [sx, sy] = snapRes.point
                const [scx, scy] = worldToCanvas(sx, sy, coords)
                ev.target.position({ x: scx, y: scy })
                setActiveSnap({ point: [0, 0], kind: 'none' })
                updatePoi(poi.id, { x: sx, y: sy })
              }}
            >
              <Circle
                radius={isSelected ? poiWorldSize * 0.85 : poiWorldSize * 0.68}
                fill={metaColor}
                opacity={isSelected ? 0.26 : 0.14}
              />
              {iconImg && viewMode === 'atmosferico' ? (
                <Group>
                  <Rect
                    x={-poiHalf}
                    y={-poiHalf}
                    width={poiWorldSize}
                    height={poiWorldSize}
                    perfectDrawEnabled={false}
                    fill="#141820"
                    stroke={isSelected ? '#FFFFFF' : metaColor}
                    strokeWidth={Math.max(0.15, Math.min(2.2, 1.6 * invScale))}
                  />
                  <KonvaImage
                    image={iconImg}
                    x={-poiHalf * 0.84}
                    y={-poiHalf * 0.84}
                    width={poiWorldSize * 0.84}
                    height={poiWorldSize * 0.84}
                  />
                </Group>
              ) : (
                <>
                  <Circle
                    radius={poiHalf * (isSelected ? 0.92 : 0.72)}
                    fill={metaColor}
                    stroke="#0B0D11"
                    strokeWidth={Math.max(0.15, Math.min(2.2, 1.8 * invScale))}
                  />
                  <Circle radius={poiHalf * 0.25} fill="#0B0D11" />
                </>
              )}

              {showPoiLabel && (
                <Group x={poiHalf + 5 * invScale} y={-9 * invScale} listening={false}>
                  <Rect
                    width={poiLabelBoxW}
                    height={18 * invScale}
                    perfectDrawEnabled={false}
                    fill="#0E1117"
                    stroke={metaColor}
                    strokeWidth={1.1 * invScale}
                    opacity={0.94}
                  />
                  <Text
                    x={5 * invScale}
                    y={4 * invScale}
                    text={poiLabelText}
                    fontSize={9.5 * invScale}
                    fontFamily="JetBrains Mono, monospace"
                    fill="#EDF0F5"
                  />
                </Group>
              )}
            </Group>
          )
        })}
      </Layer>
    )
  }, [
    activeTool,
    coords,
    events.pois,
    iconsMap,
    invScale,
    isPanning,
    layerLock.pois,
    layerVisibility.labels,
    layerVisibility.pois,
    selected,
    setSelected,
    snapWorldPoint,
    spacePressed,
    altPressed,
    moveCommandActive,
    stageScale,
    selectedItems,
    toggleEntityInSelection,
    updatePoi,
    viewMode,
  ])

  return (
    <div
      ref={containerRef}
      className="relative flex-1 h-full overflow-hidden bg-[#0B0D11]"
      onMouseDown={(e) => {
        if (e.button === 1) e.preventDefault()
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        className="w-full h-full"
        style={{ cursor: stageCursorStyle }}
        onMouseMove={(e) => {
          const el = cadCursorRef.current
          if (el) {
            const rect = e.currentTarget.getBoundingClientRect()
            const x = e.clientX - rect.left
            const y = e.clientY - rect.top
            el.style.transform = `translate3d(${x}px, ${y}px, 0)`
            el.style.opacity = '1'
          }
        }}
        onMouseLeave={() => {
          if (cadCursorRef.current) {
            cadCursorRef.current.style.opacity = '0'
          }
        }}
      >
      <Stage
        ref={stageRef}
        width={size.width}
        height={size.height}
        x={stagePos.x}
        y={stagePos.y}
        scaleX={stageScale}
        scaleY={stageScale}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onDblClick={handleDblClick}
      >
        {/* CAPA 1: FONDO ATMOSFÉRICO 2D, GRILLA Y LÍMITES */}
        <Layer listening={false}>
          {layerVisibility.backdrop && backdropImage && (
            <KonvaImage
              image={backdropImage}
              x={boundsCanvas.x}
              y={boundsCanvas.y}
              width={boundsCanvas.width}
              height={boundsCanvas.height}
              opacity={ambientacion.fondo_opacidad}
            />
          )}

          {layerVisibility.grid && (
            <>
              {gridLines.minor.map((pts, idx) => (
                <Line
                  key={`mn-${idx}`}
                  points={pts}
                  stroke="#181D27"
                  strokeWidth={1 * invScale}
                />
              ))}
              {gridLines.major.map((pts, idx) => (
                <Line
                  key={`mj-${idx}`}
                  points={pts}
                  stroke="#242C3B"
                  strokeWidth={1.2 * invScale}
                />
              ))}
              {/* Ejes de origen (0,0) */}
              <Line
                points={[boundsCanvas.x - 100, 0, boundsCanvas.x + boundsCanvas.width + 100, 0]}
                stroke="#E5A93C"
                strokeWidth={1.3 * invScale}
                dash={[8 * invScale, 6 * invScale]}
                opacity={0.35}
              />
              <Line
                points={[0, boundsCanvas.y - 100, 0, boundsCanvas.y + boundsCanvas.height + 100]}
                stroke="#E5A93C"
                strokeWidth={1.3 * invScale}
                dash={[8 * invScale, 6 * invScale]}
                opacity={0.35}
              />
            </>
          )}

          {/* Límites oficiales del mapa */}
          <Rect
            x={boundsCanvas.x}
            y={boundsCanvas.y}
            width={boundsCanvas.width}
            height={boundsCanvas.height}
            stroke="#475569"
            strokeWidth={2.2 * invScale}
            dash={[14 * invScale, 8 * invScale]}
          />
        </Layer>

        {/* CAPA 1.5: CALCO CAD (DXF) APAGABLE (MEMOIZADO) */}
        {cadOverlayLayerNode}

        {/* CAPA 2: DISTRITOS (MEMOIZADO) */}
        {districtsLayerNode}

        {/* CAPA 2.5: ENTORNO / PAISAJE (MEMOIZADO) */}
        {landscapeLayerNode}

        {/* CAPA 3: RED VIAL / CAMINOS (MEMOIZADO) */}
        {roadsLayerNode}

        {/* CAPA 4: EDIFICIOS / BLOQUES CON LOOKS ATMOSFÉRICOS E ICONOS (MEMOIZADO) */}
        {layerVisibility.buildings && (
          <Layer>
            <Group ref={buildingsGroupRef}>{buildingsNodes}</Group>
            <Transformer
              ref={transformerRef}
              rotateEnabled
              flipEnabled={false}
              ignoreStroke
              keepRatio={false}
              borderStroke="#F43F5E"
              borderStrokeWidth={2}
              anchorFill="#0E1117"
              anchorStroke="#E5A93C"
              anchorStrokeWidth={1.6}
              anchorSize={7}
              anchorCornerRadius={2}
              onTransformStart={() => setIsTransformingEntity(true)}
              onTransformEnd={() => setIsTransformingEntity(false)}
              boundBoxFunc={(oldBox, newBox) => {
                const minPx = Math.max(4, 2 * stageScale)
                if (newBox.width < minPx || newBox.height < minPx) {
                  return oldBox
                }
                return newBox
              }}
            />
          </Layer>
        )}

        {/* CAPA 5: HITOS / POIs CON ICONOS GENERADOS (MEMOIZADO) */}
        {poisLayerNode}

        {/* CAPA 5.5: OVERLAY DE GRILLA MÉTRICA SUTIL Y ETIQUETAS SIEMPRE VISIBLES */}
        {layerVisibility.grid && (
          <Layer listening={false}>
            <Shape
              listening={false}
              perfectDrawEnabled={false}
              shadowForStrokeEnabled={false}
              sceneFunc={(ctx) => {
                ctx.save()
                if (gridLines.minor.length > 0) {
                  ctx.beginPath()
                  ctx.strokeStyle = effectiveXray
                    ? 'rgba(148, 175, 215, 0.14)'
                    : 'rgba(148, 175, 215, 0.065)'
                  ctx.lineWidth = 0.9 * invScale
                  for (const pts of gridLines.minor) {
                    ctx.moveTo(pts[0], pts[1])
                    ctx.lineTo(pts[2], pts[3])
                  }
                  ctx.stroke()
                }
                if (gridLines.major.length > 0) {
                  ctx.beginPath()
                  ctx.strokeStyle = effectiveXray
                    ? 'rgba(148, 175, 215, 0.28)'
                    : 'rgba(148, 175, 215, 0.13)'
                  ctx.lineWidth = 1.15 * invScale
                  for (const pts of gridLines.major) {
                    ctx.moveTo(pts[0], pts[1])
                    ctx.lineTo(pts[2], pts[3])
                  }
                  ctx.stroke()
                }
                ctx.beginPath()
                ctx.strokeStyle = effectiveXray
                  ? 'rgba(229, 169, 60, 0.42)'
                  : 'rgba(229, 169, 60, 0.22)'
                ctx.lineWidth = 1.2 * invScale
                ctx.setLineDash([8 * invScale, 6 * invScale])
                ctx.moveTo(boundsCanvas.x - 100, 0)
                ctx.lineTo(boundsCanvas.x + boundsCanvas.width + 100, 0)
                ctx.moveTo(0, boundsCanvas.y - 100)
                ctx.lineTo(0, boundsCanvas.y + boundsCanvas.height + 100)
                ctx.stroke()
                ctx.restore()
              }}
            />
            {gridLines.labels.map((lbl, idx) => (
              <Text
                key={`gl-ov-${idx}`}
                x={lbl.x}
                y={lbl.y}
                text={lbl.text}
                fontSize={10 * invScale}
                fontFamily="JetBrains Mono, monospace"
                fill={effectiveXray ? '#9FB1CC' : '#7A8AA6'}
              />
            ))}
          </Layer>
        )}

        {/* CAPA 6: GIZMOS SUPERIORES (GRIPS HUECOS CON ESTIRAMIENTO EN VIVO) */}
        <Layer>
          {activeTool === 'select' &&
            !moveCommandActive &&
            selectedItems.length <= 1 &&
            selectedBuildings.length <= 1 &&
            selected?.kind === 'building' &&
            !layerLock.buildings &&
            (() => {
              const d = districts.find((x) => x.meta.id === selected.districtId)
              const b = d?.geometry.edificios.find((x) => x.id === selected.id)
              if (!d || !b || b.rect || !b.poligono || b.poligono.length < 3) return null
              const liveOuter = getLivePoints('building_outer', b.id, b.poligono)
              const flatOuter = liveOuter.flatMap(([wx, wy]) => worldToCanvas(wx, wy, coords))
              const showOuterGrips = shouldShowVertexGrips(liveOuter, stageScale)
              const holes = b.huecos || []
              return (
                <Group>
                  {/* Contorno exterior poligonal */}
                  <Line
                    points={flatOuter}
                    closed
                    stroke="#F43F5E"
                    strokeWidth={1.7 * invScale}
                    dash={[6 * invScale, 4 * invScale]}
                    listening={false}
                  />
                  {/* Puntos medios del contorno exterior */}
                  {showOuterGrips &&
                    liveOuter.map((pt, idx) => {
                    const next = liveOuter[(idx + 1) % liveOuter.length]
                    const mx = (pt[0] + next[0]) / 2
                    const my = (pt[1] + next[1]) / 2
                    const [vx, vy] = worldToCanvas(mx, my, coords)
                    return (
                      <Circle
                        key={`bomid-${b.id}-${idx}`}
                        x={vx}
                        y={vy}
                        radius={3 * invScale}
                        fill="rgba(11,13,17,0.25)"
                        stroke="#E5A93C"
                        strokeWidth={1.2 * invScale}
                        opacity={0.78}
                        onClick={(ev) => {
                          ev.cancelBubble = true
                          const nextPoly = [...b.poligono!]
                          nextPoly.splice(idx + 1, 0, [
                            Math.round(mx * 100) / 100,
                            Math.round(my * 100) / 100,
                          ])
                          updateBuilding(d.meta.id, b.id, { poligono: nextPoly })
                        }}
                      />
                    )
                  })}
                  {/* Grips huecos de contorno exterior (clic activa Hot Grip / arrastra / clic derecho elimina) */}
                  {showOuterGrips &&
                    liveOuter.map(([wx, wy], vIdx) => {
                    const [vx, vy] = worldToCanvas(wx, wy, coords)
                    const isActiveGrip =
                      draggingVertex?.kind === 'building_outer' &&
                      draggingVertex.id === b.id &&
                      draggingVertex.districtId === d.meta.id &&
                      draggingVertex.index === vIdx
                    return (
                      <Circle
                        key={`gbov-${b.id}-${vIdx}`}
                        name="vertex_grip"
                        x={vx}
                        y={vy}
                        radius={(isActiveGrip ? 5 : 4) * invScale}
                        fill={isActiveGrip ? '#F43F5E' : 'rgba(11,13,17,0.12)'}
                        stroke={isActiveGrip ? '#FFFFFF' : '#E5A93C'}
                        strokeWidth={(isActiveGrip ? 1.8 : 1.6) * invScale}
                        hitStrokeWidth={10 * invScale}
                        draggable
                        onClick={(ev) => {
                          ev.cancelBubble = true
                          if (ev.evt.button === 2) {
                            if (!draggingVertex && b.poligono!.length > 3) {
                              updateBuilding(d.meta.id, b.id, {
                                poligono: b.poligono!.filter((_, i) => i !== vIdx),
                              })
                            }
                            return
                          }
                          if (ev.evt.button !== 0 || vertexDraggedRef.current) return
                          if (isActiveGrip && draggingVertex?.mode === 'click') {
                            commitVertexPosition(draggingVertex, draggingVertex.worldPt)
                            return
                          }
                          clearDynInput()
                          const ptr = stageRef.current?.getPointerPosition()
                          if (ptr) setPointerScreen({ x: ptr.x, y: ptr.y })
                          setDraggingVertex({
                            kind: 'building_outer',
                            id: b.id,
                            districtId: d.meta.id,
                            index: vIdx,
                            origPt: [wx, wy],
                            worldPt: [wx, wy],
                            mode: 'click',
                          })
                        }}
                        onDragStart={(ev) => {
                          vertexDraggedRef.current = true
                          vertexCommittedByKeyRef.current = false
                          draggingVertexNodeRef.current = ev.target
                          clearDynInput()
                          const ptr = stageRef.current?.getPointerPosition()
                          if (ptr) setPointerScreen({ x: ptr.x, y: ptr.y })
                          setDraggingVertex({
                            kind: 'building_outer',
                            id: b.id,
                            districtId: d.meta.id,
                            index: vIdx,
                            origPt: [wx, wy],
                            worldPt: [wx, wy],
                            mode: 'drag',
                          })
                        }}
                        onDragMove={(ev) => {
                          const [nwx, nwy] = canvasToWorld(ev.target.x(), ev.target.y(), coords)
                          const origPt: [number, number] =
                            draggingVertex?.kind === 'building_outer' &&
                            draggingVertex.id === b.id &&
                            draggingVertex.index === vIdx
                              ? draggingVertex.origPt
                              : [wx, wy]
                          const snapRes = resolveVertexWorldTarget(origPt, [nwx, nwy], {
                            kind: 'building',
                            id: b.id,
                            vertexIndex: vIdx,
                          })
                          setActiveSnap(snapRes)
                          const ptr = stageRef.current?.getPointerPosition()
                          if (ptr) setPointerScreen({ x: ptr.x, y: ptr.y })
                          const [sx, sy] = snapRes.point
                          const [scx, scy] = worldToCanvas(sx, sy, coords)
                          ev.target.position({ x: scx, y: scy })
                          setDraggingVertex({
                            kind: 'building_outer',
                            id: b.id,
                            districtId: d.meta.id,
                            index: vIdx,
                            origPt,
                            worldPt: [sx, sy],
                            mode: 'drag',
                          })
                        }}
                        onDragEnd={(ev) => {
                          if (vertexCommittedByKeyRef.current) {
                            vertexCommittedByKeyRef.current = false
                            window.setTimeout(() => {
                              vertexDraggedRef.current = false
                            }, 0)
                            return
                          }
                          const [nwx, nwy] = canvasToWorld(ev.target.x(), ev.target.y(), coords)
                          const origPt: [number, number] =
                            draggingVertex?.kind === 'building_outer' &&
                            draggingVertex.id === b.id &&
                            draggingVertex.index === vIdx
                              ? draggingVertex.origPt
                              : [wx, wy]
                          const snapRes = resolveVertexWorldTarget(origPt, [nwx, nwy], {
                            kind: 'building',
                            id: b.id,
                            vertexIndex: vIdx,
                          })
                          commitVertexPosition(
                            {
                              kind: 'building_outer',
                              id: b.id,
                              districtId: d.meta.id,
                              index: vIdx,
                            },
                            snapRes.point,
                          )
                        }}
                      />
                    )
                  })}

                  {/* Patios interiores editables */}
                  {holes.map((hole, hIdx) => {
                    if (hole.length < 3) return null
                    const liveHole = getLivePoints('building_hole', b.id, hole, hIdx)
                    const flatHole = liveHole.flatMap(([wx, wy]) => worldToCanvas(wx, wy, coords))
                    const showHoleGrips = shouldShowVertexGrips(liveHole, stageScale)
                    return (
                      <Group key={`hole-gizmo-${b.id}-${hIdx}`}>
                        <Line
                          points={flatHole}
                          closed
                          stroke="#38BDF8"
                          strokeWidth={1.6 * invScale}
                          dash={[5 * invScale, 4 * invScale]}
                          listening={false}
                        />
                        {showHoleGrips &&
                          liveHole.map((pt, idx) => {
                          const next = liveHole[(idx + 1) % liveHole.length]
                          const mx = (pt[0] + next[0]) / 2
                          const my = (pt[1] + next[1]) / 2
                          const [vx, vy] = worldToCanvas(mx, my, coords)
                          return (
                            <Circle
                              key={`bhmid-${b.id}-${hIdx}-${idx}`}
                              x={vx}
                              y={vy}
                              radius={2.8 * invScale}
                              fill="rgba(11,13,17,0.25)"
                              stroke="#38BDF8"
                              strokeWidth={1.2 * invScale}
                              opacity={0.78}
                              onClick={(ev) => {
                                ev.cancelBubble = true
                                const nextHoles = holes.map((h, i) => {
                                  if (i !== hIdx) return h
                                  const nh = [...h]
                                  nh.splice(idx + 1, 0, [
                                    Math.round(mx * 100) / 100,
                                    Math.round(my * 100) / 100,
                                  ])
                                  return nh
                                })
                                updateBuilding(d.meta.id, b.id, { huecos: nextHoles })
                              }}
                            />
                          )
                        })}
                        {showHoleGrips &&
                          liveHole.map(([wx, wy], vIdx) => {
                          const [vx, vy] = worldToCanvas(wx, wy, coords)
                          return (
                            <Circle
                              key={`gbhv-${b.id}-${hIdx}-${vIdx}`}
                              name="vertex_grip"
                              x={vx}
                              y={vy}
                              radius={(draggingVertex?.kind === 'building_hole' && draggingVertex.id === b.id && draggingVertex.districtId === d.meta.id && draggingVertex.holeIndex === hIdx && draggingVertex.index === vIdx ? 4.8 : 3.8) * invScale}
                              fill={draggingVertex?.kind === 'building_hole' && draggingVertex.id === b.id && draggingVertex.districtId === d.meta.id && draggingVertex.holeIndex === hIdx && draggingVertex.index === vIdx ? '#F43F5E' : 'rgba(11,13,17,0.12)'}
                              stroke={draggingVertex?.kind === 'building_hole' && draggingVertex.id === b.id && draggingVertex.districtId === d.meta.id && draggingVertex.holeIndex === hIdx && draggingVertex.index === vIdx ? '#FFFFFF' : '#38BDF8'}
                              strokeWidth={(draggingVertex?.kind === 'building_hole' && draggingVertex.id === b.id && draggingVertex.districtId === d.meta.id && draggingVertex.holeIndex === hIdx && draggingVertex.index === vIdx ? 1.8 : 1.5) * invScale}
                              hitStrokeWidth={10 * invScale}
                              draggable
                              onClick={(ev) => {
                                ev.cancelBubble = true
                                if (ev.evt.button === 2) {
                                  if (!draggingVertex && hole.length > 3) {
                                    const nextHoles = holes.map((h, i) =>
                                      i === hIdx ? h.filter((_, vi) => vi !== vIdx) : h,
                                    )
                                    updateBuilding(d.meta.id, b.id, { huecos: nextHoles })
                                  }
                                  return
                                }
                                if (ev.evt.button !== 0 || vertexDraggedRef.current) return
                                const isActiveGrip =
                                  draggingVertex?.kind === 'building_hole' &&
                                  draggingVertex.id === b.id &&
                                  draggingVertex.districtId === d.meta.id &&
                                  draggingVertex.holeIndex === hIdx &&
                                  draggingVertex.index === vIdx
                                if (isActiveGrip && draggingVertex?.mode === 'click') {
                                  commitVertexPosition(draggingVertex, draggingVertex.worldPt)
                                  return
                                }
                                clearDynInput()
                                const ptr = stageRef.current?.getPointerPosition()
                                if (ptr) setPointerScreen({ x: ptr.x, y: ptr.y })
                                setDraggingVertex({
                                  kind: 'building_hole',
                                  id: b.id,
                                  districtId: d.meta.id,
                                  holeIndex: hIdx,
                                  index: vIdx,
                                  origPt: [wx, wy],
                                  worldPt: [wx, wy],
                                  mode: 'click',
                                })
                              }}
                              onDragStart={(ev) => {
                                vertexDraggedRef.current = true
                                vertexCommittedByKeyRef.current = false
                                draggingVertexNodeRef.current = ev.target
                                clearDynInput()
                                const ptr = stageRef.current?.getPointerPosition()
                                if (ptr) setPointerScreen({ x: ptr.x, y: ptr.y })
                                setDraggingVertex({
                                  kind: 'building_hole',
                                  id: b.id,
                                  districtId: d.meta.id,
                                  holeIndex: hIdx,
                                  index: vIdx,
                                  origPt: [wx, wy],
                                  worldPt: [wx, wy],
                                  mode: 'drag',
                                })
                              }}
                              onDragMove={(ev) => {
                                const [nwx, nwy] = canvasToWorld(
                                  ev.target.x(),
                                  ev.target.y(),
                                  coords,
                                )
                                const origPt: [number, number] =
                                  draggingVertex?.kind === 'building_hole' &&
                                  draggingVertex.id === b.id &&
                                  draggingVertex.holeIndex === hIdx &&
                                  draggingVertex.index === vIdx
                                    ? draggingVertex.origPt
                                    : [wx, wy]
                                const snapRes = resolveVertexWorldTarget(origPt, [nwx, nwy], {
                                  kind: 'building',
                                  id: b.id,
                                  holeIndex: hIdx,
                                  vertexIndex: vIdx,
                                })
                                setActiveSnap(snapRes)
                                const ptr = stageRef.current?.getPointerPosition()
                                if (ptr) setPointerScreen({ x: ptr.x, y: ptr.y })
                                const [sx, sy] = snapRes.point
                                const [scx, scy] = worldToCanvas(sx, sy, coords)
                                ev.target.position({ x: scx, y: scy })
                                setDraggingVertex({
                                  kind: 'building_hole',
                                  id: b.id,
                                  districtId: d.meta.id,
                                  holeIndex: hIdx,
                                  index: vIdx,
                                  origPt,
                                  worldPt: [sx, sy],
                                  mode: 'drag',
                                })
                              }}
                              onDragEnd={(ev) => {
                                if (vertexCommittedByKeyRef.current) {
                                  vertexCommittedByKeyRef.current = false
                                  window.setTimeout(() => {
                                    vertexDraggedRef.current = false
                                  }, 0)
                                  return
                                }
                                const [nwx, nwy] = canvasToWorld(
                                  ev.target.x(),
                                  ev.target.y(),
                                  coords,
                                )
                                const origPt: [number, number] =
                                  draggingVertex?.kind === 'building_hole' &&
                                  draggingVertex.id === b.id &&
                                  draggingVertex.holeIndex === hIdx &&
                                  draggingVertex.index === vIdx
                                    ? draggingVertex.origPt
                                    : [wx, wy]
                                const snapRes = resolveVertexWorldTarget(origPt, [nwx, nwy], {
                                  kind: 'building',
                                  id: b.id,
                                  holeIndex: hIdx,
                                  vertexIndex: vIdx,
                                })
                                commitVertexPosition(
                                  {
                                    kind: 'building_hole',
                                    id: b.id,
                                    districtId: d.meta.id,
                                    holeIndex: hIdx,
                                    index: vIdx,
                                  },
                                  snapRes.point,
                                )
                              }}
                            />
                          )
                        })}
                      </Group>
                    )
                  })}
                </Group>
              )
            })()}

          {activeTool === 'select' &&
            !moveCommandActive &&
            selectedItems.length <= 1 &&
            selected?.kind === 'district' &&
            !layerLock.districts &&
            (() => {
              const d = districts.find((x) => x.meta.id === selected.id)
              if (!d) return null
              const livePoly = getLivePoints('district', d.meta.id, d.geometry.poligono)
              const flatPts = livePoly.flatMap(([wx, wy]) =>
                worldToCanvas(wx, wy, coords),
              )
              const showGrips = shouldShowVertexGrips(livePoly, stageScale)
              return (
                <Group>
                  <Line
                    points={flatPts}
                    closed
                    stroke="#E5A93C"
                    strokeWidth={1.8 * invScale}
                    dash={[6 * invScale, 4 * invScale]}
                    listening={false}
                  />
                  {/* Puntos medios discretos para insertar vértice */}
                  {showGrips &&
                    livePoly.map((pt, idx) => {
                    const next = livePoly[(idx + 1) % livePoly.length]
                    const mx = (pt[0] + next[0]) / 2
                    const my = (pt[1] + next[1]) / 2
                    const [vx, vy] = worldToCanvas(mx, my, coords)
                    return (
                      <Circle
                        key={`dmid-${d.meta.id}-${idx}`}
                        x={vx}
                        y={vy}
                        radius={3 * invScale}
                        fill="rgba(11,13,17,0.25)"
                        stroke="#E5A93C"
                        strokeWidth={1.2 * invScale}
                        opacity={0.75}
                        onClick={(ev) => {
                          ev.cancelBubble = true
                          const nextPoly = [...d.geometry.poligono]
                          nextPoly.splice(idx + 1, 0, [
                            Math.round(mx * 100) / 100,
                            Math.round(my * 100) / 100,
                          ])
                          updateDistrictPolygon(d.meta.id, nextPoly)
                        }}
                      />
                    )
                  })}
                  {/* Grips huecos de precisión (se ve la grilla en el centro) */}
                  {showGrips &&
                    livePoly.map(([wx, wy], vIdx) => {
                      const [vx, vy] = worldToCanvas(wx, wy, coords)
                      return (
                        <Circle
                          key={`gdv-${d.meta.id}-${vIdx}`}
                        name="vertex_grip"
                        x={vx}
                        y={vy}
                        radius={(draggingVertex?.kind === 'district' && draggingVertex.id === d.meta.id && draggingVertex.index === vIdx ? 5 : 4) * invScale}
                        fill={draggingVertex?.kind === 'district' && draggingVertex.id === d.meta.id && draggingVertex.index === vIdx ? '#F43F5E' : 'rgba(11,13,17,0.12)'}
                        stroke={draggingVertex?.kind === 'district' && draggingVertex.id === d.meta.id && draggingVertex.index === vIdx ? '#FFFFFF' : '#E5A93C'}
                        strokeWidth={(draggingVertex?.kind === 'district' && draggingVertex.id === d.meta.id && draggingVertex.index === vIdx ? 1.8 : 1.6) * invScale}
                        hitStrokeWidth={10 * invScale}
                        draggable
                        onClick={(ev) => {
                          ev.cancelBubble = true
                          if (ev.evt.button === 2) {
                            if (!draggingVertex && d.geometry.poligono.length > 3) {
                              updateDistrictPolygon(
                                d.meta.id,
                                d.geometry.poligono.filter((_, i) => i !== vIdx),
                              )
                            }
                            return
                          }
                          if (ev.evt.button !== 0 || vertexDraggedRef.current) return
                          const isActiveGrip =
                            draggingVertex?.kind === 'district' &&
                            draggingVertex.id === d.meta.id &&
                            draggingVertex.index === vIdx
                          if (isActiveGrip && draggingVertex?.mode === 'click') {
                            commitVertexPosition(draggingVertex, draggingVertex.worldPt)
                            return
                          }
                          clearDynInput()
                          const ptr = stageRef.current?.getPointerPosition()
                          if (ptr) setPointerScreen({ x: ptr.x, y: ptr.y })
                          setDraggingVertex({
                            kind: 'district',
                            id: d.meta.id,
                            index: vIdx,
                            origPt: [wx, wy],
                            worldPt: [wx, wy],
                            mode: 'click',
                          })
                        }}
                        onDragStart={(ev) => {
                          vertexDraggedRef.current = true
                          vertexCommittedByKeyRef.current = false
                          draggingVertexNodeRef.current = ev.target
                          clearDynInput()
                          const ptr = stageRef.current?.getPointerPosition()
                          if (ptr) setPointerScreen({ x: ptr.x, y: ptr.y })
                          setDraggingVertex({
                            kind: 'district',
                            id: d.meta.id,
                            index: vIdx,
                            origPt: [wx, wy],
                            worldPt: [wx, wy],
                            mode: 'drag',
                          })
                        }}
                        onDragMove={(ev) => {
                          const [nwx, nwy] = canvasToWorld(ev.target.x(), ev.target.y(), coords)
                          const origPt: [number, number] =
                            draggingVertex?.kind === 'district' &&
                            draggingVertex.id === d.meta.id &&
                            draggingVertex.index === vIdx
                              ? draggingVertex.origPt
                              : [wx, wy]
                          const snapRes = resolveVertexWorldTarget(origPt, [nwx, nwy], {
                            kind: 'district',
                            id: d.meta.id,
                            vertexIndex: vIdx,
                          })
                          setActiveSnap(snapRes)
                          const ptr = stageRef.current?.getPointerPosition()
                          if (ptr) setPointerScreen({ x: ptr.x, y: ptr.y })
                          const [sx, sy] = snapRes.point
                          const [scx, scy] = worldToCanvas(sx, sy, coords)
                          ev.target.position({ x: scx, y: scy })
                          setDraggingVertex({
                            kind: 'district',
                            id: d.meta.id,
                            index: vIdx,
                            origPt,
                            worldPt: [sx, sy],
                            mode: 'drag',
                          })
                        }}
                        onDragEnd={(ev) => {
                          if (vertexCommittedByKeyRef.current) {
                            vertexCommittedByKeyRef.current = false
                            window.setTimeout(() => {
                              vertexDraggedRef.current = false
                            }, 0)
                            return
                          }
                          const [nwx, nwy] = canvasToWorld(ev.target.x(), ev.target.y(), coords)
                          const origPt: [number, number] =
                            draggingVertex?.kind === 'district' &&
                            draggingVertex.id === d.meta.id &&
                            draggingVertex.index === vIdx
                              ? draggingVertex.origPt
                              : [wx, wy]
                          const snapRes = resolveVertexWorldTarget(origPt, [nwx, nwy], {
                            kind: 'district',
                            id: d.meta.id,
                            vertexIndex: vIdx,
                          })
                          commitVertexPosition(
                            { kind: 'district', id: d.meta.id, index: vIdx },
                            snapRes.point,
                          )
                        }}
                      />
                    )
                  })}
                </Group>
              )
            })()}

          {activeTool === 'select' &&
            !moveCommandActive &&
            selectedItems.length <= 1 &&
            selected?.kind === 'landscape' &&
            !layerLock.landscape &&
            (() => {
              const z = landscape.zonas.find((x) => x.id === selected.id)
              if (!z) return null
              const livePoly = getLivePoints('landscape', z.id, z.poligono)
              const flatPts = livePoly.flatMap(([wx, wy]) => worldToCanvas(wx, wy, coords))
              const showGrips = shouldShowVertexGrips(livePoly, stageScale)
              return (
                <Group>
                  <Line
                    points={flatPts}
                    closed
                    stroke="#34D399"
                    strokeWidth={1.8 * invScale}
                    dash={[6 * invScale, 4 * invScale]}
                    listening={false}
                  />
                  {showGrips &&
                    livePoly.map((pt, idx) => {
                    const next = livePoly[(idx + 1) % livePoly.length]
                    const mx = (pt[0] + next[0]) / 2
                    const my = (pt[1] + next[1]) / 2
                    const [vx, vy] = worldToCanvas(mx, my, coords)
                    return (
                      <Circle
                        key={`lmid-${z.id}-${idx}`}
                        x={vx}
                        y={vy}
                        radius={3 * invScale}
                        fill="rgba(11,13,17,0.25)"
                        stroke="#34D399"
                        strokeWidth={1.2 * invScale}
                        opacity={0.75}
                        onClick={(ev) => {
                          ev.cancelBubble = true
                          const nextPoly = [...z.poligono]
                          nextPoly.splice(idx + 1, 0, [
                            Math.round(mx * 100) / 100,
                            Math.round(my * 100) / 100,
                          ])
                          updateLandscapeZone(z.id, { poligono: nextPoly })
                        }}
                      />
                    )
                  })}
                  {showGrips &&
                    livePoly.map(([wx, wy], vIdx) => {
                      const [vx, vy] = worldToCanvas(wx, wy, coords)
                      return (
                        <Circle
                          key={`glv-${z.id}-${vIdx}`}
                        name="vertex_grip"
                        x={vx}
                        y={vy}
                        radius={(draggingVertex?.kind === 'landscape' && draggingVertex.id === z.id && draggingVertex.index === vIdx ? 5 : 4) * invScale}
                        fill={draggingVertex?.kind === 'landscape' && draggingVertex.id === z.id && draggingVertex.index === vIdx ? '#F43F5E' : 'rgba(11,13,17,0.12)'}
                        stroke={draggingVertex?.kind === 'landscape' && draggingVertex.id === z.id && draggingVertex.index === vIdx ? '#FFFFFF' : '#34D399'}
                        strokeWidth={(draggingVertex?.kind === 'landscape' && draggingVertex.id === z.id && draggingVertex.index === vIdx ? 1.8 : 1.6) * invScale}
                        hitStrokeWidth={10 * invScale}
                        draggable
                        onClick={(ev) => {
                          ev.cancelBubble = true
                          if (ev.evt.button === 2) {
                            if (!draggingVertex && z.poligono.length > 3) {
                              updateLandscapeZone(z.id, {
                                poligono: z.poligono.filter((_, i) => i !== vIdx),
                              })
                            }
                            return
                          }
                          if (ev.evt.button !== 0 || vertexDraggedRef.current) return
                          const isActiveGrip =
                            draggingVertex?.kind === 'landscape' &&
                            draggingVertex.id === z.id &&
                            draggingVertex.index === vIdx
                          if (isActiveGrip && draggingVertex?.mode === 'click') {
                            commitVertexPosition(draggingVertex, draggingVertex.worldPt)
                            return
                          }
                          clearDynInput()
                          const ptr = stageRef.current?.getPointerPosition()
                          if (ptr) setPointerScreen({ x: ptr.x, y: ptr.y })
                          setDraggingVertex({
                            kind: 'landscape',
                            id: z.id,
                            index: vIdx,
                            origPt: [wx, wy],
                            worldPt: [wx, wy],
                            mode: 'click',
                          })
                        }}
                        onDragStart={(ev) => {
                          vertexDraggedRef.current = true
                          vertexCommittedByKeyRef.current = false
                          draggingVertexNodeRef.current = ev.target
                          clearDynInput()
                          const ptr = stageRef.current?.getPointerPosition()
                          if (ptr) setPointerScreen({ x: ptr.x, y: ptr.y })
                          setDraggingVertex({
                            kind: 'landscape',
                            id: z.id,
                            index: vIdx,
                            origPt: [wx, wy],
                            worldPt: [wx, wy],
                            mode: 'drag',
                          })
                        }}
                        onDragMove={(ev) => {
                          const [nwx, nwy] = canvasToWorld(ev.target.x(), ev.target.y(), coords)
                          const origPt: [number, number] =
                            draggingVertex?.kind === 'landscape' &&
                            draggingVertex.id === z.id &&
                            draggingVertex.index === vIdx
                              ? draggingVertex.origPt
                              : [wx, wy]
                          const snapRes = resolveVertexWorldTarget(origPt, [nwx, nwy], {
                            kind: 'landscape',
                            id: z.id,
                            vertexIndex: vIdx,
                          })
                          setActiveSnap(snapRes)
                          const ptr = stageRef.current?.getPointerPosition()
                          if (ptr) setPointerScreen({ x: ptr.x, y: ptr.y })
                          const [sx, sy] = snapRes.point
                          const [scx, scy] = worldToCanvas(sx, sy, coords)
                          ev.target.position({ x: scx, y: scy })
                          setDraggingVertex({
                            kind: 'landscape',
                            id: z.id,
                            index: vIdx,
                            origPt,
                            worldPt: [sx, sy],
                            mode: 'drag',
                          })
                        }}
                        onDragEnd={(ev) => {
                          if (vertexCommittedByKeyRef.current) {
                            vertexCommittedByKeyRef.current = false
                            window.setTimeout(() => {
                              vertexDraggedRef.current = false
                            }, 0)
                            return
                          }
                          const [nwx, nwy] = canvasToWorld(ev.target.x(), ev.target.y(), coords)
                          const origPt: [number, number] =
                            draggingVertex?.kind === 'landscape' &&
                            draggingVertex.id === z.id &&
                            draggingVertex.index === vIdx
                              ? draggingVertex.origPt
                              : [wx, wy]
                          const snapRes = resolveVertexWorldTarget(origPt, [nwx, nwy], {
                            kind: 'landscape',
                            id: z.id,
                            vertexIndex: vIdx,
                          })
                          commitVertexPosition(
                            { kind: 'landscape', id: z.id, index: vIdx },
                            snapRes.point,
                          )
                        }}
                      />
                    )
                  })}
                </Group>
              )
            })()}

          {activeTool === 'select' &&
            !moveCommandActive &&
            selectedItems.length <= 1 &&
            selected?.kind === 'road' &&
            !layerLock.roads &&
            (() => {
              const road = roads.caminos.find((x) => x.id === selected.id)
              if (!road) return null
              const liveRoadPts = getLivePoints('road', road.id, road.puntos)
              const flatPts = liveRoadPts.flatMap(([wx, wy]) =>
                worldToCanvas(wx, wy, coords),
              )
              return (
                <Group>
                  {/* Eje guía visible por encima de edificios */}
                  <Line
                    points={flatPts}
                    closed={Boolean(road.cerrado) && road.puntos.length >= 3}
                    stroke="#38BDF8"
                    strokeWidth={1.8 * invScale}
                    dash={[6 * invScale, 4 * invScale]}
                    listening={false}
                  />
                  {/* Puntos medios discretos para añadir vértice */}
                  {(Boolean(road.cerrado) && road.puntos.length >= 3
                    ? liveRoadPts
                    : liveRoadPts.slice(0, -1)
                  ).map((pt, idx) => {
                    const next = liveRoadPts[(idx + 1) % liveRoadPts.length]
                    const mx = (pt[0] + next[0]) / 2
                    const my = (pt[1] + next[1]) / 2
                    const [vx, vy] = worldToCanvas(mx, my, coords)
                    return (
                      <Circle
                        key={`rmid-${road.id}-${idx}`}
                        x={vx}
                        y={vy}
                        radius={3 * invScale}
                        fill="rgba(11,13,17,0.25)"
                        stroke="#38BDF8"
                        strokeWidth={1.2 * invScale}
                        opacity={0.75}
                        onClick={(ev) => {
                          ev.cancelBubble = true
                          const nextPts = [...road.puntos]
                          nextPts.splice(idx + 1, 0, [
                            Math.round(mx * 100) / 100,
                            Math.round(my * 100) / 100,
                          ])
                          updateRoad(road.id, { puntos: nextPts })
                        }}
                      />
                    )
                  })}
                  {/* Grips huecos de precisión (clic derecho elimina) */}
                  {liveRoadPts.map(([wx, wy], vIdx) => {
                    const [vx, vy] = worldToCanvas(wx, wy, coords)
                    return (
                      <Circle
                        key={`grv-${road.id}-${vIdx}`}
                        name="vertex_grip"
                        x={vx}
                        y={vy}
                        radius={(draggingVertex?.kind === 'road' && draggingVertex.id === road.id && draggingVertex.index === vIdx ? 5 : 4) * invScale}
                        fill={draggingVertex?.kind === 'road' && draggingVertex.id === road.id && draggingVertex.index === vIdx ? '#F43F5E' : 'rgba(11,13,17,0.12)'}
                        stroke={draggingVertex?.kind === 'road' && draggingVertex.id === road.id && draggingVertex.index === vIdx ? '#FFFFFF' : '#38BDF8'}
                        strokeWidth={(draggingVertex?.kind === 'road' && draggingVertex.id === road.id && draggingVertex.index === vIdx ? 1.8 : 1.6) * invScale}
                        hitStrokeWidth={10 * invScale}
                        draggable
                        onClick={(ev) => {
                          ev.cancelBubble = true
                          if (ev.evt.button === 2) {
                            const minPts = road.cerrado ? 3 : 2
                            if (!draggingVertex && road.puntos.length > minPts) {
                              updateRoad(road.id, {
                                puntos: road.puntos.filter((_, i) => i !== vIdx),
                              })
                            }
                            return
                          }
                          if (ev.evt.button !== 0 || vertexDraggedRef.current) return
                          const isActiveGrip =
                            draggingVertex?.kind === 'road' &&
                            draggingVertex.id === road.id &&
                            draggingVertex.index === vIdx
                          if (isActiveGrip && draggingVertex?.mode === 'click') {
                            commitVertexPosition(draggingVertex, draggingVertex.worldPt)
                            return
                          }
                          clearDynInput()
                          const ptr = stageRef.current?.getPointerPosition()
                          if (ptr) setPointerScreen({ x: ptr.x, y: ptr.y })
                          setDraggingVertex({
                            kind: 'road',
                            id: road.id,
                            index: vIdx,
                            origPt: [wx, wy],
                            worldPt: [wx, wy],
                            mode: 'click',
                          })
                        }}
                        onDragStart={(ev) => {
                          vertexDraggedRef.current = true
                          vertexCommittedByKeyRef.current = false
                          draggingVertexNodeRef.current = ev.target
                          clearDynInput()
                          const ptr = stageRef.current?.getPointerPosition()
                          if (ptr) setPointerScreen({ x: ptr.x, y: ptr.y })
                          setDraggingVertex({
                            kind: 'road',
                            id: road.id,
                            index: vIdx,
                            origPt: [wx, wy],
                            worldPt: [wx, wy],
                            mode: 'drag',
                          })
                        }}
                        onDragMove={(ev) => {
                          const [nwx, nwy] = canvasToWorld(ev.target.x(), ev.target.y(), coords)
                          const origPt: [number, number] =
                            draggingVertex?.kind === 'road' &&
                            draggingVertex.id === road.id &&
                            draggingVertex.index === vIdx
                              ? draggingVertex.origPt
                              : [wx, wy]
                          const snapRes = resolveVertexWorldTarget(origPt, [nwx, nwy], {
                            kind: 'road',
                            id: road.id,
                            vertexIndex: vIdx,
                          })
                          setActiveSnap(snapRes)
                          const ptr = stageRef.current?.getPointerPosition()
                          if (ptr) setPointerScreen({ x: ptr.x, y: ptr.y })
                          const [sx, sy] = snapRes.point
                          const [scx, scy] = worldToCanvas(sx, sy, coords)
                          ev.target.position({ x: scx, y: scy })
                          setDraggingVertex({
                            kind: 'road',
                            id: road.id,
                            index: vIdx,
                            origPt,
                            worldPt: [sx, sy],
                            mode: 'drag',
                          })
                        }}
                        onDragEnd={(ev) => {
                          if (vertexCommittedByKeyRef.current) {
                            vertexCommittedByKeyRef.current = false
                            window.setTimeout(() => {
                              vertexDraggedRef.current = false
                            }, 0)
                            return
                          }
                          const [nwx, nwy] = canvasToWorld(
                            ev.target.x(),
                            ev.target.y(),
                            coords,
                          )
                          const origPt: [number, number] =
                            draggingVertex?.kind === 'road' &&
                            draggingVertex.id === road.id &&
                            draggingVertex.index === vIdx
                              ? draggingVertex.origPt
                              : [wx, wy]
                          const snapRes = resolveVertexWorldTarget(origPt, [nwx, nwy], {
                            kind: 'road',
                            id: road.id,
                            vertexIndex: vIdx,
                          })
                          commitVertexPosition(
                            { kind: 'road', id: road.id, index: vIdx },
                            snapRes.point,
                          )
                        }}
                      />
                    )
                  })}
                </Group>
              )
            })()}
        </Layer>

        {/* CAPA 7: PREVIEWS DE DIBUJO, GUÍA ORTO Y REGLA */}
        <Layer listening={false}>
          {activeAnchor && (
            <Line
              points={[
                ...worldToCanvas(activeAnchor[0], activeAnchor[1], coords),
                ...worldToCanvas(effectiveTargetWorld[0], effectiveTargetWorld[1], coords),
              ]}
              stroke={orthoEnabled || shiftPressed ? '#38BDF8' : '#E5A93C'}
              strokeWidth={1.5 * invScale}
              dash={[5 * invScale, 4 * invScale]}
              opacity={0.75}
            />
          )}

          {activeTool === 'district' && districtDrawMode === 'polygon' && draftPoly.length > 0 && (
            <Line
              points={[...draftPoly, effectiveTargetWorld].flatMap(([wx, wy]) =>
                worldToCanvas(wx, wy, coords),
              )}
              closed={draftPoly.length >= 2}
              fill="rgba(229,169,60,0.18)"
              stroke="#E5A93C"
              strokeWidth={2 * invScale}
              dash={[8 * invScale, 5 * invScale]}
            />
          )}

          {activeTool === 'landscape' && landscapeDrawMode === 'polygon' && draftLandscape.length > 0 && (
            <Line
              points={[...draftLandscape, effectiveTargetWorld].flatMap(([wx, wy]) =>
                worldToCanvas(wx, wy, coords),
              )}
              closed={draftLandscape.length >= 2}
              fill="rgba(52,211,153,0.22)"
              stroke="#34D399"
              strokeWidth={2 * invScale}
              dash={[8 * invScale, 5 * invScale]}
            />
          )}

          {(activeTool === 'landscape' || activeTool === 'district') &&
            draftAreaStart &&
            (() => {
              const mode = activeTool === 'landscape' ? landscapeDrawMode : districtDrawMode
              const strokeCol = activeTool === 'landscape' ? '#34D399' : '#38BDF8'
              const fillCol =
                activeTool === 'landscape'
                  ? 'rgba(52,211,153,0.20)'
                  : 'rgba(56,189,248,0.18)'
              const [sx, sy] = draftAreaStart
              if (mode === 'rect') {
                const minX = Math.min(sx, hoverWorld[0])
                const maxY = Math.max(sy, hoverWorld[1])
                const w = Math.abs(hoverWorld[0] - sx)
                const h = Math.abs(hoverWorld[1] - sy)
                const [rx, ry] = worldToCanvas(minX, maxY, coords)
                return (
                  <Rect
                    x={rx}
                    y={ry}
                    width={w}
                    height={h}
                    fill={fillCol}
                    stroke={strokeCol}
                    strokeWidth={2 * invScale}
                    dash={[8 * invScale, 5 * invScale]}
                  />
                )
              }
              if (mode === 'ellipse') {
                const pts = createEllipsePolygon(
                  sx,
                  sy,
                  hoverWorld[0],
                  hoverWorld[1],
                  buildingCircleSides,
                ).flatMap(([wx, wy]) => worldToCanvas(wx, wy, coords))
                return (
                  <Line
                    points={pts}
                    closed
                    fill={fillCol}
                    stroke={strokeCol}
                    strokeWidth={2 * invScale}
                    dash={[8 * invScale, 5 * invScale]}
                  />
                )
              }
              if (mode === 'circle') {
                const r = Math.max(1, Math.hypot(hoverWorld[0] - sx, hoverWorld[1] - sy))
                const pts = createRegularPolygon(
                  sx,
                  sy,
                  r,
                  buildingCircleSides,
                ).flatMap(([wx, wy]) => worldToCanvas(wx, wy, coords))
                const [cCx, cCy] = worldToCanvas(sx, sy, coords)
                const [eCx, eCy] = worldToCanvas(hoverWorld[0], hoverWorld[1], coords)
                return (
                  <>
                    <Line
                      points={pts}
                      closed
                      fill={fillCol}
                      stroke={strokeCol}
                      strokeWidth={2 * invScale}
                      dash={[8 * invScale, 5 * invScale]}
                    />
                    <Line
                      points={[cCx, cCy, eCx, eCy]}
                      stroke="#E5A93C"
                      strokeWidth={1.6 * invScale}
                      dash={[6 * invScale, 4 * invScale]}
                    />
                    <Circle x={cCx} y={cCy} radius={3.5 * invScale} fill="#E5A93C" />
                  </>
                )
              }
              return null
            })()}

          {activeTool === 'road' && draftRoad.length > 0 && (
            <Line
              points={[...draftRoad, effectiveTargetWorld].flatMap(([wx, wy]) =>
                worldToCanvas(wx, wy, coords),
              )}
              stroke="#38BDF8"
              strokeWidth={10}
              opacity={0.75}
            />
          )}

          {activeTool === 'building' &&
            buildingDrawMode === 'polygon' &&
            draftBuildingPoly.length > 0 && (
              <Line
                points={[...draftBuildingPoly, effectiveTargetWorld].flatMap(([wx, wy]) =>
                  worldToCanvas(wx, wy, coords),
                )}
                closed={draftBuildingPoly.length >= 2}
                fill="rgba(56,189,248,0.22)"
                stroke="#38BDF8"
                strokeWidth={2 * invScale}
                dash={[7 * invScale, 4 * invScale]}
              />
            )}

          {activeTool === 'building' &&
            buildingDrawMode === 'rect' &&
            draftBuildingStart &&
            (() => {
              const minX = Math.min(draftBuildingStart[0], hoverWorld[0])
              const maxY = Math.max(draftBuildingStart[1], hoverWorld[1])
              const w = Math.abs(hoverWorld[0] - draftBuildingStart[0])
              const h = Math.abs(hoverWorld[1] - draftBuildingStart[1])
              const [rx, ry] = worldToCanvas(minX, maxY, coords)
              return (
                <Rect
                  x={rx}
                  y={ry}
                  width={w}
                  height={h}
                  fill="rgba(56,189,248,0.22)"
                  stroke="#38BDF8"
                  strokeWidth={2 * invScale}
                />
              )
            })()}

          {activeTool === 'building' &&
            buildingDrawMode === 'ellipse' &&
            draftBuildingStart &&
            (() => {
              const pts = createEllipsePolygon(
                draftBuildingStart[0],
                draftBuildingStart[1],
                hoverWorld[0],
                hoverWorld[1],
                buildingCircleSides,
              ).flatMap(([wx, wy]) => worldToCanvas(wx, wy, coords))
              return (
                <Line
                  points={pts}
                  closed
                  fill="rgba(56,189,248,0.22)"
                  stroke="#38BDF8"
                  strokeWidth={2 * invScale}
                />
              )
            })()}

          {activeTool === 'building' &&
            buildingDrawMode === 'courtyard' &&
            draftBuildingStart &&
            (() => {
              const { outer, hole } = createCourtyardRectPolygons(
                draftBuildingStart[0],
                draftBuildingStart[1],
                hoverWorld[0],
                hoverWorld[1],
                buildingWingWidthM,
              )
              const oC = outer.map(([wx, wy]) => worldToCanvas(wx, wy, coords))
              const hC = hole ? hole.map(([wx, wy]) => worldToCanvas(wx, wy, coords)) : null
              return (
                <Shape
                  sceneFunc={(ctx) => {
                    const raw = ctx._context as CanvasRenderingContext2D
                    raw.save()
                    raw.beginPath()
                    raw.moveTo(oC[0][0], oC[0][1])
                    for (let i = 1; i < oC.length; i++) raw.lineTo(oC[i][0], oC[i][1])
                    raw.closePath()
                    if (hC) {
                      raw.moveTo(hC[0][0], hC[0][1])
                      for (let i = 1; i < hC.length; i++) raw.lineTo(hC[i][0], hC[i][1])
                      raw.closePath()
                    }
                    raw.fillStyle = 'rgba(56,189,248,0.22)'
                    raw.fill('evenodd')
                    raw.strokeStyle = '#38BDF8'
                    raw.lineWidth = 2 * invScale
                    raw.stroke()
                    raw.restore()
                  }}
                />
              )
            })()}

          {activeTool === 'building' &&
            (buildingDrawMode === 'circle' || buildingDrawMode === 'ring') &&
            draftBuildingStart &&
            (() => {
              const [sx, sy] = draftBuildingStart
              const r = Math.max(1, Math.hypot(hoverWorld[0] - sx, hoverWorld[1] - sy))
              const [cCx, cCy] = worldToCanvas(sx, sy, coords)
              const [eCx, eCy] = worldToCanvas(hoverWorld[0], hoverWorld[1], coords)
              const ringData =
                buildingDrawMode === 'ring'
                  ? createRingPolygons(sx, sy, r, buildingWingWidthM, buildingCircleSides)
                  : {
                      outer: createRegularPolygon(sx, sy, r, buildingCircleSides),
                      hole: null,
                    }
              const oC = ringData.outer.map(([wx, wy]) => worldToCanvas(wx, wy, coords))
              const hC = ringData.hole
                ? ringData.hole.map(([wx, wy]) => worldToCanvas(wx, wy, coords))
                : null
              return (
                <>
                  <Shape
                    sceneFunc={(ctx) => {
                      const raw = ctx._context as CanvasRenderingContext2D
                      raw.save()
                      raw.beginPath()
                      raw.moveTo(oC[0][0], oC[0][1])
                      for (let i = 1; i < oC.length; i++) raw.lineTo(oC[i][0], oC[i][1])
                      raw.closePath()
                      if (hC) {
                        raw.moveTo(hC[0][0], hC[0][1])
                        for (let i = 1; i < hC.length; i++) raw.lineTo(hC[i][0], hC[i][1])
                        raw.closePath()
                      }
                      raw.fillStyle = 'rgba(56,189,248,0.22)'
                      raw.fill('evenodd')
                      raw.strokeStyle = '#38BDF8'
                      raw.lineWidth = 2 * invScale
                      raw.stroke()
                      raw.restore()
                    }}
                  />
                  <Line
                    points={[cCx, cCy, eCx, eCy]}
                    stroke="#E5A93C"
                    strokeWidth={1.6 * invScale}
                    dash={[6 * invScale, 4 * invScale]}
                  />
                  <Circle x={cCx} y={cCy} radius={3.5 * invScale} fill="#E5A93C" />
                </>
              )
            })()}

          {activeTool === 'ruler' && rulerWithHover.length >= 2 && (
            <>
              {rulerMode === 'area' && (
                <Line
                  points={rulerWithHover.flatMap(([wx, wy]) => worldToCanvas(wx, wy, coords))}
                  closed={rulerWithHover.length >= 3}
                  fill="rgba(56,189,248,0.16)"
                  stroke="#38BDF8"
                  strokeWidth={2.2 * invScale}
                  dash={[8 * invScale, 5 * invScale]}
                />
              )}

              {rulerMode === 'radius' &&
                (() => {
                  const [cWx, cWy] = rulerWithHover[0]
                  const [eWx, eWy] = rulerWithHover[1]
                  const [cCx, cCy] = worldToCanvas(cWx, cWy, coords)
                  const radiusM = Math.hypot(eWx - cWx, eWy - cWy)
                  return (
                    <>
                      <Circle
                        x={cCx}
                        y={cCy}
                        radius={radiusM}
                        fill="rgba(56,189,248,0.12)"
                        stroke="#38BDF8"
                        strokeWidth={2 * invScale}
                        dash={[8 * invScale, 6 * invScale]}
                      />
                      <Line
                        points={[
                          cCx,
                          cCy,
                          ...worldToCanvas(eWx, eWy, coords),
                        ]}
                        stroke="#E5A93C"
                        strokeWidth={2 * invScale}
                      />
                    </>
                  )
                })()}

              {(rulerMode === 'distance' || rulerMode === 'angle') && (
                <>
                  <Line
                    points={rulerWithHover
                      .slice(0, rulerMode === 'angle' ? 3 : undefined)
                      .flatMap(([wx, wy]) => worldToCanvas(wx, wy, coords))}
                    stroke="#0B0D11"
                    strokeWidth={5 * invScale}
                  />
                  <Line
                    points={rulerWithHover
                      .slice(0, rulerMode === 'angle' ? 3 : undefined)
                      .flatMap(([wx, wy]) => worldToCanvas(wx, wy, coords))}
                    stroke={rulerMode === 'angle' ? '#A78BFA' : '#E5A93C'}
                    strokeWidth={2.2 * invScale}
                    dash={[8 * invScale, 6 * invScale]}
                  />
                </>
              )}

              {/* Cotas parciales por segmento en modo distancia */}
              {rulerMode === 'distance' &&
                rulerWithHover.slice(0, -1).map((pt, i) => {
                  const next = rulerWithHover[i + 1]
                  const segLen = Math.round(Math.hypot(next[0] - pt[0], next[1] - pt[1]) * 10) / 10
                  if (segLen < 1) return null
                  const [mx, my] = worldToCanvas((pt[0] + next[0]) / 2, (pt[1] + next[1]) / 2, coords)
                  return (
                    <Group key={`rseg-${i}`} x={mx} y={my}>
                      <Rect
                        x={-28 * invScale}
                        y={-9 * invScale}
                        width={56 * invScale}
                        height={16 * invScale}
                        fill="#0E1117"
                        stroke="#E5A93C"
                        strokeWidth={1 * invScale}
                      />
                      <Text
                        x={-26 * invScale}
                        y={-6 * invScale}
                        width={52 * invScale}
                        align="center"
                        text={`${segLen}m`}
                        fontSize={9 * invScale}
                        fontFamily="JetBrains Mono, monospace"
                        fill="#F0BA52"
                      />
                    </Group>
                  )
                })}

              {rulerWithHover.map(([wx, wy], i) => {
                const [cx, cy] = worldToCanvas(wx, wy, coords)
                return (
                  <Circle
                    key={`rp-${i}`}
                    x={cx}
                    y={cy}
                    radius={4.5 * invScale}
                    fill={i === 0 ? '#38BDF8' : '#F43F5E'}
                    stroke="#0B0D11"
                    strokeWidth={1.8 * invScale}
                  />
                )
              })}
            </>
          )}

          {/* CAJA DE SELECCIÓN MÚLTIPLE ESTILO AUTOCAD (VENTANA / CRUCE) */}
          {marqueeBox &&
            marqueeEvaluation &&
            (() => {
              const { minX, maxX, minY, maxY, isCrossing, activeScope } = marqueeEvaluation
              const [c1x, c1y] = worldToCanvas(minX, maxY, coords)
              const [c2x, c2y] = worldToCanvas(maxX, minY, coords)
              const hitSet = new Set(activeScope.hits.map((h) => `${h.districtId}:${h.id}`))
              return (
                <>
                  {/* Resaltado en vivo de entidades coincidentes con la capa activa */}
                  {activeScope.kind === 'buildings' &&
                    hitSet.size > 0 &&
                    districts.map((d) =>
                      d.geometry.edificios.map((b) => {
                        if (!hitSet.has(`${d.meta.id}:${b.id}`)) return null
                        const [bx1, by1, bx2, by2] = buildingBBox(b, coords)
                        const [sc1x, sc1y] = worldToCanvas(bx1, by2, coords)
                        const [sc2x, sc2y] = worldToCanvas(bx2, by1, coords)
                        return (
                          <Rect
                            key={`mhit-${b.id}`}
                            x={sc1x}
                            y={sc1y}
                            width={Math.max(1, sc2x - sc1x)}
                            height={Math.max(1, sc2y - sc1y)}
                            fill={isCrossing ? 'rgba(52,211,153,0.16)' : 'rgba(56,189,248,0.18)'}
                            stroke={isCrossing ? '#34D399' : '#38BDF8'}
                            strokeWidth={1.6 * invScale}
                            listening={false}
                          />
                        )
                      }),
                    )}
                  <Rect
                    x={c1x}
                    y={c1y}
                    width={Math.max(0.5, c2x - c1x)}
                    height={Math.max(0.5, c2y - c1y)}
                    fill={isCrossing ? 'rgba(52,211,153,0.13)' : 'rgba(56,189,248,0.13)'}
                    stroke={isCrossing ? '#34D399' : '#38BDF8'}
                    strokeWidth={1.6 * invScale}
                    dash={isCrossing ? [6 * invScale, 4 * invScale] : undefined}
                    listening={false}
                  />
                </>
              )
            })()}

          {/* COTAS DE ÁNGULO INTERNO Y LONGITUD DE ARISTAS AL ARRASTRAR VÉRTICE */}
          {draggingVertex &&
            (() => {
              let rawPts: number[][] | undefined
              if (draggingVertex.kind === 'district') {
                rawPts = districts.find((x) => x.meta.id === draggingVertex.id)?.geometry.poligono
              } else if (draggingVertex.kind === 'landscape') {
                rawPts = landscape.zonas.find((x) => x.id === draggingVertex.id)?.poligono
              } else if (draggingVertex.kind === 'road') {
                rawPts = roads.caminos.find((x) => x.id === draggingVertex.id)?.puntos
              } else if (draggingVertex.kind === 'building_outer') {
                rawPts = districts
                  .find((x) => x.meta.id === draggingVertex.districtId)
                  ?.geometry.edificios.find((b) => b.id === draggingVertex.id)?.poligono || undefined
              } else if (draggingVertex.kind === 'building_hole') {
                rawPts = districts
                  .find((x) => x.meta.id === draggingVertex.districtId)
                  ?.geometry.edificios.find((b) => b.id === draggingVertex.id)?.huecos?.[
                  draggingVertex.holeIndex ?? -1
                ]
              }
              if (!rawPts || rawPts.length < 2) return null
              const closed =
                draggingVertex.kind !== 'road' ||
                Boolean(roads.caminos.find((x) => x.id === draggingVertex.id)?.cerrado && rawPts.length >= 3)
              const idx = draggingVertex.index
              const curr = draggingVertex.worldPt
              const prev = closed
                ? rawPts[(idx - 1 + rawPts.length) % rawPts.length]
                : idx > 0
                  ? rawPts[idx - 1]
                  : null
              const next = closed
                ? rawPts[(idx + 1) % rawPts.length]
                : idx < rawPts.length - 1
                  ? rawPts[idx + 1]
                  : null

              const angleDeg =
                prev && next ? measureAngleDeg(curr, prev, next) : null
              const isSpecialAngle =
                angleDeg !== null &&
                [45, 90, 135].some((target) => Math.abs(angleDeg - target) <= 0.5)
              const [currCx, currCy] = worldToCanvas(curr[0], curr[1], coords)
              const [origCx, origCy] = worldToCanvas(
                draggingVertex.origPt[0],
                draggingVertex.origPt[1],
                coords,
              )

              const segmentsToShow = [prev, next].filter(
                (pt): pt is number[] => Boolean(pt),
              )

              return (
                <>
                  {/* Línea guía de desplazamiento desde el vértice original */}
                  <Line
                    points={[origCx, origCy, currCx, currCy]}
                    stroke="#E5A93C"
                    strokeWidth={1.3 * invScale}
                    dash={[5 * invScale, 4 * invScale]}
                    opacity={0.9}
                    listening={false}
                  />
                  <Circle
                    x={origCx}
                    y={origCy}
                    radius={3.2 * invScale}
                    fill="rgba(14,17,23,0.7)"
                    stroke="#E5A93C"
                    strokeWidth={1.3 * invScale}
                    listening={false}
                  />
                  {segmentsToShow.map((adj, sIdx) => {
                    const segLen =
                      Math.round(Math.hypot(adj[0] - curr[0], adj[1] - curr[1]) * 10) / 10
                    if (segLen < 0.2) return null
                    const [mx, my] = worldToCanvas(
                      (adj[0] + curr[0]) / 2,
                      (adj[1] + curr[1]) / 2,
                      coords,
                    )
                    return (
                      <Group key={`vlbl-${sIdx}`} x={mx} y={my}>
                        <Rect
                          x={-24 * invScale}
                          y={-8 * invScale}
                          width={48 * invScale}
                          height={15 * invScale}
                          fill="#0E1117"
                          stroke="#38BDF8"
                          strokeWidth={1 * invScale}
                        />
                        <Text
                          x={-23 * invScale}
                          y={-5 * invScale}
                          width={46 * invScale}
                          align="center"
                          text={`${segLen}m`}
                          fontSize={8.5 * invScale}
                          fontFamily="JetBrains Mono, monospace"
                          fill="#EDF0F5"
                        />
                      </Group>
                    )
                  })}

                  {angleDeg !== null && (
                    <Group x={currCx + 12 * invScale} y={currCy - 24 * invScale}>
                      <Rect
                        width={46 * invScale}
                        height={16 * invScale}
                        fill="#0E1117"
                        stroke={isSpecialAngle ? '#34D399' : '#E5A93C'}
                        strokeWidth={1.2 * invScale}
                      />
                      <Text
                        x={2 * invScale}
                        y={3.5 * invScale}
                        width={42 * invScale}
                        align="center"
                        text={`${angleDeg}°`}
                        fontSize={9 * invScale}
                        fontStyle="bold"
                        fontFamily="JetBrains Mono, monospace"
                        fill={isSpecialAngle ? '#34D399' : '#F0BA52'}
                      />
                    </Group>
                  )}

                  {topoEditEnabled && linkedVertexCount > 1 && (
                    <Group x={currCx + 12 * invScale} y={currCy - 44 * invScale}>
                      <Rect
                        width={118 * invScale}
                        height={16 * invScale}
                        fill="#0D2230"
                        stroke="#38BDF8"
                        strokeWidth={1.2 * invScale}
                      />
                      <Text
                        x={2 * invScale}
                        y={3.5 * invScale}
                        width={114 * invScale}
                        align="center"
                        text={`⚡ ${linkedVertexCount} nodos vinculados`}
                        fontSize={8.5 * invScale}
                        fontStyle="bold"
                        fontFamily="JetBrains Mono, monospace"
                        fill="#38BDF8"
                      />
                    </Group>
                  )}
                </>
              )
            })()}

          {/* VISTA PREVIA DE SELLO ACTIVO BAJO EL CURSOR */}
          {activeTool === 'stamp' &&
            activeStampId &&
            (() => {
              const stamp = stamps.sellos.find((s) => s.id === activeStampId)
              if (!stamp) return null
              const [wx, wy] = activeSnap.kind !== 'none' ? activeSnap.point : hoverWorld
              const fp = buildStampFootprint(stamp, wx, wy, stampRotationDeg)
              const [cx, cy] = worldToCanvas(wx, wy, coords)
              const flatOuter = fp.outer.flatMap(([px, py]) => worldToCanvas(px, py, coords))
              return (
                <Group listening={false}>
                  <Line
                    points={flatOuter}
                    closed
                    fill={stamp.color || '#E5A93C'}
                    opacity={0.32}
                    stroke="#F0BA52"
                    strokeWidth={1.8 * invScale}
                    dash={[6 * invScale, 4 * invScale]}
                  />
                  {fp.huecos.map((h, idx) => (
                    <Line
                      key={idx}
                      points={h.flatMap(([hx, hy]) => worldToCanvas(hx, hy, coords))}
                      closed
                      fill="#0B0D11"
                      opacity={0.75}
                      stroke="#F0BA52"
                      strokeWidth={1.2 * invScale}
                    />
                  ))}
                  <Circle
                    x={cx}
                    y={cy}
                    radius={3.5 * invScale}
                    fill="#F0BA52"
                  />
                  <Text
                    x={cx + 8 * invScale}
                    y={cy - 18 * invScale}
                    text={`${stamp.nombre} · ${stamp.ancho_m}×${stamp.largo_m}m (${stampRotationDeg}°)`}
                    fontSize={9.5 * invScale}
                    fontStyle="bold"
                    fontFamily="JetBrains Mono, monospace"
                    fill="#F0BA52"
                  />
                </Group>
              )
            })()}

          {/* PUNTOS Y RAYOS DE RASTREO OSNAP (F11) */}
          {snapEnabled &&
            snapTrackingEnabled &&
            trackingPoints.map((tp, idx) => {
              const [tx, ty] = worldToCanvas(tp[0], tp[1], coords)
              const arm = 5 * invScale
              return (
                <Group key={`trk-${idx}`} x={tx} y={ty} listening={false}>
                  <Line points={[-arm, 0, arm, 0]} stroke="#34D399" strokeWidth={1.3 * invScale} />
                  <Line points={[0, -arm, 0, arm]} stroke="#34D399" strokeWidth={1.3 * invScale} />
                </Group>
              )
            })}

          {snapEnabled &&
            activeSnap.guideLine &&
            (activeTool !== 'select' || Boolean(draggingVertex) || moveCommandActive) && (
              <Line
                listening={false}
                points={[
                  ...worldToCanvas(activeSnap.guideLine[0][0], activeSnap.guideLine[0][1], coords),
                  ...worldToCanvas(activeSnap.guideLine[1][0], activeSnap.guideLine[1][1], coords),
                ]}
                stroke="#34D399"
                strokeWidth={1.2 * invScale}
                dash={[5 * invScale, 4 * invScale]}
              />
            )}

          {snapEnabled &&
            activeSnap.guideLine2 &&
            (activeTool !== 'select' || Boolean(draggingVertex) || moveCommandActive) && (
              <Line
                listening={false}
                points={[
                  ...worldToCanvas(activeSnap.guideLine2[0][0], activeSnap.guideLine2[0][1], coords),
                  ...worldToCanvas(activeSnap.guideLine2[1][0], activeSnap.guideLine2[1][1], coords),
                ]}
                stroke="#34D399"
                strokeWidth={1.2 * invScale}
                dash={[5 * invScale, 4 * invScale]}
              />
            )}

          {/* MARCADOR OSNAP / GRID EN TIEMPO REAL */}
          {snapEnabled &&
            activeSnap.kind !== 'none' &&
            (activeTool !== 'select' || Boolean(draggingVertex) || moveCommandActive) &&
            (() => {
              const [sx, sy] = worldToCanvas(activeSnap.point[0], activeSnap.point[1], coords)
              const r = 6 * invScale
              const kindMeta: Record<string, { color: string; tag: string }> = {
                vertex: { color: '#34D399', tag: 'FIN' },
                midpoint: { color: '#38BDF8', tag: 'MED' },
                center: { color: '#34D399', tag: 'CEN' },
                geo_center: { color: '#34D399', tag: 'C.GEO' },
                node: { color: '#F0BA52', tag: 'NODO' },
                quadrant: { color: '#34D399', tag: 'CUAD' },
                intersection: { color: '#34D399', tag: 'INT' },
                apparent_intersection: { color: '#34D399', tag: 'INT.AP' },
                perpendicular: { color: '#34D399', tag: 'PERP' },
                tangent: { color: '#34D399', tag: 'TANG' },
                extension: { color: '#34D399', tag: 'EXT' },
                parallel: { color: '#34D399', tag: 'PARAL' },
                tracking: { color: '#34D399', tag: 'RAST' },
                edge: { color: '#A78BFA', tag: 'CERC' },
                grid: { color: '#E5A93C', tag: 'GRID' },
              }
              const meta = kindMeta[activeSnap.kind] ?? { color: '#34D399', tag: 'OSNAP' }
              const { color, tag } = meta
              const k = activeSnap.kind
              return (
                <Group x={sx} y={sy} listening={false}>
                  {k === 'grid' || k === 'tracking' ? (
                    <>
                      <Line points={[-r, 0, r, 0]} stroke={color} strokeWidth={1.4 * invScale} />
                      <Line points={[0, -r, 0, r]} stroke={color} strokeWidth={1.4 * invScale} />
                    </>
                  ) : k === 'midpoint' ? (
                    <Line
                      points={[0, -r, r, r, -r, r]}
                      closed
                      stroke={color}
                      strokeWidth={1.8 * invScale}
                    />
                  ) : k === 'center' ? (
                    <Circle radius={r} stroke={color} strokeWidth={1.8 * invScale} />
                  ) : k === 'geo_center' ? (
                    <>
                      <Circle radius={r} stroke={color} strokeWidth={1.8 * invScale} />
                      <Circle radius={r * 0.25} fill={color} />
                    </>
                  ) : k === 'node' ? (
                    <>
                      <Circle radius={r * 0.85} stroke={color} strokeWidth={1.6 * invScale} />
                      <Line points={[-r, -r, r, r]} stroke={color} strokeWidth={1.4 * invScale} />
                      <Line points={[-r, r, r, -r]} stroke={color} strokeWidth={1.4 * invScale} />
                    </>
                  ) : k === 'quadrant' ? (
                    <Line
                      points={[0, -r, r, 0, 0, r, -r, 0]}
                      closed
                      stroke={color}
                      strokeWidth={1.8 * invScale}
                    />
                  ) : k === 'intersection' ? (
                    <>
                      <Line points={[-r, -r, r, r]} stroke={color} strokeWidth={1.8 * invScale} />
                      <Line points={[-r, r, r, -r]} stroke={color} strokeWidth={1.8 * invScale} />
                    </>
                  ) : k === 'apparent_intersection' ? (
                    <>
                      <Rect x={-r} y={-r} width={r * 2} height={r * 2} stroke={color} strokeWidth={1.5 * invScale} />
                      <Line points={[-r, -r, r, r]} stroke={color} strokeWidth={1.4 * invScale} />
                      <Line points={[-r, r, r, -r]} stroke={color} strokeWidth={1.4 * invScale} />
                    </>
                  ) : k === 'perpendicular' ? (
                    <>
                      <Line points={[-r, -r, -r, r, r, r]} stroke={color} strokeWidth={1.8 * invScale} />
                      <Line points={[-r, 0, 0, 0, 0, r]} stroke={color} strokeWidth={1.4 * invScale} />
                    </>
                  ) : k === 'tangent' ? (
                    <>
                      <Circle radius={r * 0.8} stroke={color} strokeWidth={1.6 * invScale} />
                      <Line points={[-r, -r, r, -r]} stroke={color} strokeWidth={1.8 * invScale} />
                    </>
                  ) : k === 'parallel' ? (
                    <>
                      <Line points={[-r * 0.6, r, r * 0.2, -r]} stroke={color} strokeWidth={1.8 * invScale} />
                      <Line points={[0, r, r * 0.8, -r]} stroke={color} strokeWidth={1.8 * invScale} />
                    </>
                  ) : k === 'edge' ? (
                    <>
                      <Line points={[-r, -r, r, -r, -r, r, r, r]} closed stroke={color} strokeWidth={1.6 * invScale} />
                    </>
                  ) : (
                    <Rect
                      x={-r}
                      y={-r}
                      width={r * 2}
                      height={r * 2}
                      stroke={color}
                      strokeWidth={1.8 * invScale}
                    />
                  )}
                  <Text
                    x={r + 4 * invScale}
                    y={-r - 6 * invScale}
                    text={tag}
                    fontSize={8.5 * invScale}
                    fontStyle="bold"
                    fontFamily="JetBrains Mono, monospace"
                    fill={color}
                  />
                </Group>
              )
            })()}

          {/* VISTA PREVIA FANTASMA EN VIVO DEL COMANDO MOVE */}
          {moveCommandActive &&
            moveBasePt &&
            moveTargetPt &&
            (() => {
              const dx = moveTargetPt[0] - moveBasePt[0]
              const dy = moveTargetPt[1] - moveBasePt[1]
              const [bx, by] = worldToCanvas(moveBasePt[0], moveBasePt[1], coords)
              const [tx, ty] = worldToCanvas(moveTargetPt[0], moveTargetPt[1], coords)
              const targets =
                selectedItems.length > 0 ? selectedItems : selected ? [selected] : []
              return (
                <>
                  <Line
                    points={[bx, by, tx, ty]}
                    stroke="#E5A93C"
                    strokeWidth={1.4 * invScale}
                    dash={[6 * invScale, 4 * invScale]}
                    listening={false}
                  />
                  <Circle
                    x={bx}
                    y={by}
                    radius={3.8 * invScale}
                    fill="rgba(14,17,23,0.75)"
                    stroke="#E5A93C"
                    strokeWidth={1.5 * invScale}
                    listening={false}
                  />
                  {targets.map((it, idx) => {
                    if (it.kind === 'building') {
                      const b = districts
                        .find((x) => x.meta.id === it.districtId)
                        ?.geometry.edificios.find((x) => x.id === it.id)
                      if (!b) return null
                      const pts = b.rect
                        ? getBuildingRectCorners(b.rect, coords)
                        : b.poligono || []
                      if (pts.length < 3) return null
                      const flat = pts.flatMap(([px, py]) =>
                        worldToCanvas(px + dx, py + dy, coords),
                      )
                      return (
                        <Line
                          key={`mv-b-${idx}`}
                          points={flat}
                          closed
                          fill="rgba(56,189,248,0.14)"
                          stroke="#38BDF8"
                          strokeWidth={1.5 * invScale}
                          dash={[5 * invScale, 3 * invScale]}
                          listening={false}
                        />
                      )
                    }
                    if (it.kind === 'road') {
                      const r = roads.caminos.find((x) => x.id === it.id)
                      if (!r || r.puntos.length < 2) return null
                      const flat = r.puntos.flatMap(([px, py]) =>
                        worldToCanvas(px + dx, py + dy, coords),
                      )
                      return (
                        <Line
                          key={`mv-r-${idx}`}
                          points={flat}
                          closed={Boolean(r.cerrado) && r.puntos.length >= 3}
                          stroke="#38BDF8"
                          strokeWidth={Math.max(2 * invScale, r.ancho_m * 0.45)}
                          dash={[6 * invScale, 4 * invScale]}
                          opacity={0.75}
                          listening={false}
                        />
                      )
                    }
                    if (it.kind === 'landscape') {
                      const z = landscape.zonas.find((x) => x.id === it.id)
                      if (!z || z.poligono.length < 3) return null
                      const flat = z.poligono.flatMap(([px, py]) =>
                        worldToCanvas(px + dx, py + dy, coords),
                      )
                      return (
                        <Line
                          key={`mv-l-${idx}`}
                          points={flat}
                          closed
                          fill="rgba(52,211,153,0.14)"
                          stroke="#34D399"
                          strokeWidth={1.5 * invScale}
                          dash={[5 * invScale, 3 * invScale]}
                          listening={false}
                        />
                      )
                    }
                    if (it.kind === 'district') {
                      const d = districts.find((x) => x.meta.id === it.id)
                      if (!d || d.geometry.poligono.length < 3) return null
                      const flat = d.geometry.poligono.flatMap(([px, py]) =>
                        worldToCanvas(px + dx, py + dy, coords),
                      )
                      return (
                        <Line
                          key={`mv-d-${idx}`}
                          points={flat}
                          closed
                          stroke="#E5A93C"
                          strokeWidth={1.8 * invScale}
                          dash={[7 * invScale, 4 * invScale]}
                          listening={false}
                        />
                      )
                    }
                    if (it.kind === 'poi') {
                      const p = events.pois.find((x) => x.id === it.id)
                      if (!p) return null
                      const [px, py] = worldToCanvas(p.x + dx, p.y + dy, coords)
                      return (
                        <Circle
                          key={`mv-p-${idx}`}
                          x={px}
                          y={py}
                          radius={6 * invScale}
                          fill="rgba(244,63,94,0.28)"
                          stroke="#F43F5E"
                          strokeWidth={1.5 * invScale}
                          listening={false}
                        />
                      )
                    }
                    return null
                  })}
                </>
              )
            })()}
        </Layer>
      </Stage>
      </div>

      {/* Puntero CAD brutalista técnico (solo sobre el área de trabajo, nunca sobre menús) */}
      {!isPanCursor && (
        <div
          ref={cadCursorRef}
          className="pointer-events-none absolute top-0 left-0 z-20"
          style={{ opacity: 0, willChange: 'transform' }}
        >
          <svg
            width="60"
            height="60"
            viewBox="-30 -30 60 60"
            style={{ transform: 'translate(-50%, -50%)', overflow: 'visible' }}
          >
            {showCadPickbox ? (
              <>
                <g stroke="#0B0D11" strokeWidth="3.2" fill="none" strokeLinecap="square">
                  {/* Brazos de retícula */}
                  <line x1="-23" y1="0" x2="-8" y2="0" />
                  <line x1="8" y1="0" x2="23" y2="0" />
                  <line x1="0" y1="-23" x2="0" y2="-8" />
                  <line x1="0" y1="8" x2="0" y2="23" />
                  {/* Ticks técnicos perpendiculares */}
                  <line x1="-16" y1="-2.2" x2="-16" y2="2.2" />
                  <line x1="16" y1="-2.2" x2="16" y2="2.2" />
                  <line x1="-2.2" y1="-16" x2="2.2" y2="-16" />
                  <line x1="-2.2" y1="16" x2="2.2" y2="16" />
                  {/* Pickbox en brackets (4 esquinas en L) */}
                  <path d="M-5.5 -2.2 V-5.5 H-2.2" />
                  <path d="M2.2 -5.5 H5.5 V-2.2" />
                  <path d="M5.5 2.2 V5.5 H2.2" />
                  <path d="M-2.2 5.5 H-5.5 V2.2" />
                </g>
                <g stroke="#EDF0F5" strokeWidth="1.25" fill="none" strokeLinecap="square">
                  <line x1="-23" y1="0" x2="-8" y2="0" />
                  <line x1="8" y1="0" x2="23" y2="0" />
                  <line x1="0" y1="-23" x2="0" y2="-8" />
                  <line x1="0" y1="8" x2="0" y2="23" />
                </g>
                <g stroke="#E5A93C" strokeWidth="1.35" fill="none" strokeLinecap="square">
                  <line x1="-16" y1="-2.2" x2="-16" y2="2.2" />
                  <line x1="16" y1="-2.2" x2="16" y2="2.2" />
                  <line x1="-2.2" y1="-16" x2="2.2" y2="-16" />
                  <line x1="-2.2" y1="16" x2="2.2" y2="16" />
                </g>
                <g stroke="#E5A93C" strokeWidth="1.6" fill="none" strokeLinecap="square">
                  <path d="M-5.5 -2.2 V-5.5 H-2.2" />
                  <path d="M2.2 -5.5 H5.5 V-2.2" />
                  <path d="M5.5 2.2 V5.5 H2.2" />
                  <path d="M-2.2 5.5 H-5.5 V2.2" />
                </g>
              </>
            ) : (
              <>
                <g stroke="#0B0D11" strokeWidth="3.2" fill="none" strokeLinecap="square">
                  <line x1="-26" y1="0" x2="-4.5" y2="0" />
                  <line x1="4.5" y1="0" x2="26" y2="0" />
                  <line x1="0" y1="-26" x2="0" y2="-4.5" />
                  <line x1="0" y1="4.5" x2="0" y2="26" />
                  {/* Micro-ticks en ±15 */}
                  <line x1="-15" y1="-2" x2="-15" y2="2" />
                  <line x1="15" y1="-2" x2="15" y2="2" />
                  <line x1="-2" y1="-15" x2="2" y2="-15" />
                  <line x1="-2" y1="15" x2="2" y2="15" />
                  {/* 4 micro-esquinas en L */}
                  <path d="M-4.5 -2 V-4.5 H-2" />
                  <path d="M2 -4.5 H4.5 V-2" />
                  <path d="M4.5 2 V4.5 H2" />
                  <path d="M-2 4.5 H-4.5 V2" />
                </g>
                <g stroke={cadCursorAccent} strokeWidth="1.25" fill="none" strokeLinecap="square">
                  <line x1="-26" y1="0" x2="-4.5" y2="0" />
                  <line x1="4.5" y1="0" x2="26" y2="0" />
                  <line x1="0" y1="-26" x2="0" y2="-4.5" />
                  <line x1="0" y1="4.5" x2="0" y2="26" />
                </g>
                <g
                  stroke={cadCursorAccent === '#EDF0F5' ? '#E5A93C' : cadCursorAccent}
                  strokeWidth="1.25"
                  fill="none"
                  strokeLinecap="square"
                >
                  <line x1="-15" y1="-2" x2="-15" y2="2" />
                  <line x1="15" y1="-2" x2="15" y2="2" />
                  <line x1="-2" y1="-15" x2="2" y2="-15" />
                  <line x1="-2" y1="15" x2="2" y2="15" />
                </g>
                <g
                  stroke={cadSnapLit ? '#34D399' : cadCursorAccent}
                  strokeWidth={cadSnapLit ? '1.6' : '1.3'}
                  fill="none"
                  strokeLinecap="square"
                >
                  <path d="M-4.5 -2 V-4.5 H-2" />
                  <path d="M2 -4.5 H4.5 V-2" />
                  <path d="M4.5 2 V4.5 H2" />
                  <path d="M-2 4.5 H-4.5 V2" />
                </g>
              </>
            )}
          </svg>
        </div>
      )}

      {/* HUD de comando MOVE */}
      {moveCommandActive && (
        <div
          className="absolute top-3 left-1/2 -translate-x-1/2 z-40 dark-card px-3.5 py-1.5 flex items-center gap-2.5 text-[11px] font-mono-tech text-[#EDF0F5] border border-[#2F394D] border-t-2 border-t-[#38BDF8] shadow-[0_14px_34px_rgba(0,0,0,0.85)]"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <span className="text-[#38BDF8] font-bold">
            {t('MOVER', 'MOVE')} ({Math.max(selectedItems.length, selected ? 1 : 0)})
          </span>
          <span className="text-[#CBD3E1]">
            {!moveBasePt
              ? t('Clic en punto base con OSNAP', 'Click base point with OSNAP')
              : t(
                  'Clic en destino o teclea ΔL + Tab + ∠ + Enter',
                  'Click destination or type ΔL + Tab + ∠ + Enter',
                )}
          </span>
          <button
            onClick={() => cancelMoveCommand()}
            className="px-1.5 py-0.5 text-[10px] bg-[#161B24] border border-[#2A3242] text-[#94A0B8] hover:text-white cursor-pointer"
          >
            Esc
          </button>
        </div>
      )}

      {/* Input Dinámico junto al cursor (estilo AutoCAD DYNMODE) */}
      <DynamicInputHud
        visible={
          showPolarDyn ||
          showRectDyn ||
          showRadiusDyn ||
          Boolean(draggingVertex) ||
          Boolean(moveCommandActive && moveBasePt)
        }
        screenX={pointerScreen.x}
        screenY={pointerScreen.y}
        mode={
          draggingVertex || (moveCommandActive && moveBasePt)
            ? 'stretch'
            : showRadiusDyn
              ? 'radius'
              : showRectDyn
                ? 'rect'
                : 'polar'
        }
        fieldA={
          dynBufferA !== ''
            ? dynBufferA
            : draggingVertex
              ? vertexMovePreview.dist.toFixed(1)
              : moveCommandActive && moveBasePt
                ? movePreview.dist.toFixed(1)
                : showRadiusDyn
                  ? radiusPreview.r.toFixed(1)
                  : showRectDyn
                    ? rectPreview.w.toFixed(1)
                    : polarPreview.dist.toFixed(1)
        }
        fieldB={
          dynBufferB !== ''
            ? dynBufferB
            : draggingVertex
              ? vertexMovePreview.angleDeg.toFixed(1)
              : moveCommandActive && moveBasePt
                ? movePreview.angleDeg.toFixed(1)
                : showRadiusDyn
                  ? (dynBufferA !== '' && Number.isFinite(parseFloat(dynBufferA))
                      ? Math.abs(parseFloat(dynBufferA) * 2).toFixed(1)
                      : radiusPreview.d.toFixed(1))
                  : showRectDyn
                    ? rectPreview.h.toFixed(1)
                    : polarPreview.angleDeg.toFixed(1)
        }
        activeField={
          showRadiusDyn && !draggingVertex && !(moveCommandActive && moveBasePt)
            ? 'A'
            : dynActiveField
        }
        isTypingA={dynBufferA !== ''}
        isTypingB={dynBufferB !== ''}
        orthoActive={orthoEnabled || shiftPressed}
      />

      {/* HUD Flotante para colocación de Sello */}
      {activeTool === 'stamp' &&
        activeStampId &&
        (() => {
          const stamp = stamps.sellos.find((s) => s.id === activeStampId)
          if (!stamp) return null
          return (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 dark-card px-3 py-1.5 flex items-center gap-3 text-xs font-mono-tech border-t-2 border-t-[#E5A93C]">
              <span className="text-[#F0BA52] font-bold">SELLO: {stamp.nombre}</span>
              <span className="text-[#94A0B8]">
                {stamp.ancho_m}×{stamp.largo_m}m · H {stamp.altura_m}m
              </span>
              <div className="flex items-center gap-1 bg-[#0B0D11] px-1.5 py-0.5 border border-[#2A3242]">
                <button
                  onClick={() => setStampRotationDeg(stampRotationDeg - 15)}
                  className="px-1.5 hover:text-[#F0BA52] cursor-pointer"
                  title="Rotar -15° (Q)"
                >
                  Q -15°
                </button>
                <span className="text-white px-1">{stampRotationDeg}°</span>
                <button
                  onClick={() => setStampRotationDeg(stampRotationDeg + 15)}
                  className="px-1.5 hover:text-[#F0BA52] cursor-pointer"
                  title="Rotar +15° (E)"
                >
                  +15° E
                </button>
              </div>
              <button
                onClick={() => setActiveStampId(null)}
                className="px-2 py-0.5 bg-[#1B2230] hover:bg-[#2A3242] text-white cursor-pointer"
              >
                Salir (Esc)
              </button>
            </div>
          )
        })()}

      {/* HUD Flotante para herramienta Regla Multimodo */}
      {activeTool === 'ruler' && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 dark-card px-3 py-2 flex flex-wrap items-center gap-3 text-xs font-mono-tech border-t-2 border-t-[#E5A93C]">
          <div className="flex items-center gap-1 bg-[#0B0D11] p-0.5 border border-[#2A3242]">
            {(
              [
                ['distance', t('1 Distancia', '1 Distance')],
                ['area', t('2 Área', '2 Area')],
                ['angle', t('3 Ángulo', '3 Angle')],
                ['radius', t('4 Radio', '4 Radius')],
              ] as Array<[RulerMode, string]>
            ).map(([mId, lbl]) => (
              <button
                key={mId}
                onClick={() => setRulerMode(mId)}
                className={`px-2 py-0.5 text-[10px] cursor-pointer ${
                  rulerMode === mId
                    ? 'bg-[#E5A93C] text-[#0B0D11] font-bold'
                    : 'text-[#94A0B8] hover:text-white'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {rulerMode === 'distance' && (
            <div className="flex items-center gap-3">
              <span>
                {rulerPoints.length === 0
                  ? t('Clic inicio (L+Tab+∠ o Esc limpia)', 'Click start (L+Tab+∠ or Esc clears)')
                  : `TOTAL: ${rulerTotalMeters} m`}
              </span>
              {rulerPoints.length > 0 && (
                <>
                  <span className="border-l border-[#2A3242] pl-2.5">
                    {t('Pie', 'Walk')}: <b className="text-[#EDF0F5]">{rulerTimes.walk}</b>
                  </span>
                  <span>
                    {t('Rápido', 'Fast')}: <b className="text-[#38BDF8]">{rulerTimes.skate}</b>
                  </span>
                </>
              )}
            </div>
          )}

          {rulerMode === 'area' && (
            <div>
              {rulerWithHover.length < 3 ? (
                <span>Marca 3+ vértices para medir Área y Perímetro</span>
              ) : (
                <span>
                  ÁREA:{' '}
                  <b className="text-[#38BDF8]">
                    {polygonAreaM2(rulerWithHover).toLocaleString()} m²
                  </b>{' '}
                  ({(polygonAreaM2(rulerWithHover) / 10000).toFixed(2)} ha) · PERÍMETRO:{' '}
                  <b className="text-[#EDF0F5]">
                    {polygonPerimeterM(rulerWithHover).toLocaleString()} m
                  </b>
                </span>
              )}
            </div>
          )}

          {rulerMode === 'angle' && (
            <div>
              {rulerWithHover.length < 3 ? (
                <span>
                  {rulerPoints.length === 0
                    ? 'Clic 1: Vértice · Clic 2: Brazo A · Clic 3: Brazo B'
                    : `Faltan ${3 - rulerWithHover.length + 1} puntos`}
                </span>
              ) : (
                (() => {
                  const ang = measureAngleDeg(
                    rulerWithHover[0],
                    rulerWithHover[1],
                    rulerWithHover[2],
                  )
                  return (
                    <span>
                      ÁNGULO: <b className="text-[#A78BFA]">{ang}°</b> · COMPLEMENTO:{' '}
                      <b className="text-[#EDF0F5]">{Math.round((180 - ang) * 10) / 10}°</b>
                    </span>
                  )
                })()
              )}
            </div>
          )}

          {rulerMode === 'radius' && (
            <div>
              {rulerWithHover.length < 2 ? (
                <span>Clic centro → mueve/clic borde para medir radio de alcance</span>
              ) : (
                (() => {
                  const rM =
                    Math.round(
                      Math.hypot(
                        rulerWithHover[1][0] - rulerWithHover[0][0],
                        rulerWithHover[1][1] - rulerWithHover[0][1],
                      ) * 10,
                    ) / 10
                  const t = computeTravelTimes(rM, mobility)
                  return (
                    <span>
                      RADIO: <b className="text-[#38BDF8]">{rM} m</b> (Ø {Math.round(rM * 2 * 10) / 10} m) ·
                      Pie: <b>{t.walk}</b> · Rápido: <b className="text-[#38BDF8]">{t.skate}</b>
                    </span>
                  )
                })()
              )}
            </div>
          )}
        </div>
      )}

      {activeTool === 'landscape' && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 dark-card px-3 py-1.5 flex flex-wrap items-center gap-2 text-[11px] font-mono-tech text-[#EDF0F5] border-t-2 border-t-[#34D399]">
          <span className="text-[#34D399] font-bold">{t('ENTORNO:', 'LANDSCAPE:')}</span>
          <div className="flex items-center gap-1 bg-[#0B0D11] p-0.5 border border-[#2A3242]">
            {(Object.keys(LANDSCAPE_TYPE_STYLES) as LandscapeType[]).map((tKey) => (
              <button
                key={tKey}
                onClick={() => setNewLandscapeType(tKey)}
                className={`px-2 py-0.5 text-[10px] cursor-pointer ${
                  newLandscapeType === tKey
                    ? 'bg-[#34D399] text-[#0B0D11] font-bold'
                    : 'text-[#94A0B8] hover:text-white'
                }`}
              >
                {getLandscapeLabel(tKey, locale).split('/')[0].trim()}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1 bg-[#0B0D11] p-0.5 border border-[#2A3242]">
            {(
              [
                ['polygon', t('1 Polígono', '1 Polygon')],
                ['rect', '2 Rect'],
                ['circle', t('3 Círculo', '3 Circle')],
                ['ellipse', t('4 Elipse', '4 Ellipse')],
              ] as Array<[AreaDrawMode, string]>
            ).map(([mId, lbl]) => (
              <button
                key={mId}
                onClick={() => setLandscapeDrawMode(mId)}
                className={`px-2 py-0.5 text-[10px] cursor-pointer ${
                  landscapeDrawMode === mId
                    ? 'bg-[#34D399] text-[#0B0D11] font-bold'
                    : 'text-[#94A0B8] hover:text-white'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
          {(landscapeDrawMode === 'circle' || landscapeDrawMode === 'ellipse') && (
            <div className="flex items-center gap-1 border-l border-[#2A3242] pl-2">
              <span className="text-[#94A0B8] text-[10px]">{t('Lados:', 'Sides:')}</span>
              {[96, 64, 32, 12, 8, 6].map((sides) => (
                <button
                  key={sides}
                  onClick={() => setBuildingCircleSides(sides)}
                  className={`px-1.5 py-0.5 text-[10px] border cursor-pointer ${
                    buildingCircleSides === sides
                      ? 'bg-[#E5A93C] text-[#0B0D11] border-[#F5CA72] font-bold'
                      : 'bg-[#0B0D11] text-[#94A0B8] border-[#2A3242] hover:text-white'
                  }`}
                >
                  {sides}
                </button>
              ))}
            </div>
          )}
          <span className="text-[#94A0B8] text-[10px] hidden lg:inline">
            {landscapeDrawMode === 'polygon'
              ? `(${draftLandscape.length}v · L+Tab+∠ · ${t('Enter cierra', 'Enter closes')})`
              : landscapeDrawMode === 'circle'
                ? t('Clic centro → Radio (teclea R + Enter)', 'Click center → Radius (type R + Enter)')
                : t('Clic/arrastra esquina (teclea W+Tab+H+Enter)', 'Click/drag corner (type W+Tab+H+Enter)')}
          </span>
        </div>
      )}

      {activeTool === 'building' && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 dark-card px-3 py-1.5 flex flex-wrap items-center gap-2.5 text-[11px] font-mono-tech text-[#EDF0F5] border-t-2 border-t-[#38BDF8]">
          <span className="text-[#38BDF8] font-bold">{t('EDIFICIO:', 'BUILDING:')}</span>
          <div className="flex items-center gap-1 bg-[#0B0D11] p-0.5 border border-[#2A3242]">
            {(
              [
                ['rect', '1 Rect'],
                ['polygon', t('2 Polígono', '2 Polygon')],
                ['circle', t('3 Círculo', '3 Circle')],
                ['ellipse', t('4 Elipse', '4 Ellipse')],
                ['courtyard', t('5 Patio', '5 Courtyard')],
                ['ring', t('6 Anillo', '6 Ring')],
              ] as Array<[BuildingDrawMode, string]>
            ).map(([mId, lbl]) => (
              <button
                key={mId}
                onClick={() => setBuildingDrawMode(mId)}
                className={`px-2 py-0.5 text-[10px] cursor-pointer ${
                  buildingDrawMode === mId
                    ? 'bg-[#38BDF8] text-[#0B0D11] font-bold'
                    : 'text-[#94A0B8] hover:text-white'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {(buildingDrawMode === 'circle' ||
            buildingDrawMode === 'ellipse' ||
            buildingDrawMode === 'ring') && (
            <div className="flex items-center gap-1 border-l border-[#2A3242] pl-2">
              <span className="text-[#94A0B8] text-[10px]">{t('Lados:', 'Sides:')}</span>
              {[96, 64, 32, 12, 8, 6].map((sides) => (
                <button
                  key={sides}
                  onClick={() => setBuildingCircleSides(sides)}
                  className={`px-1.5 py-0.5 text-[10px] border cursor-pointer ${
                    buildingCircleSides === sides
                      ? 'bg-[#E5A93C] text-[#0B0D11] border-[#F5CA72] font-bold'
                      : 'bg-[#0B0D11] text-[#94A0B8] border-[#2A3242] hover:text-white'
                  }`}
                >
                  {sides}
                </button>
              ))}
            </div>
          )}

          {(buildingDrawMode === 'courtyard' || buildingDrawMode === 'ring') && (
            <div className="flex items-center gap-1 border-l border-[#2A3242] pl-2">
              <span className="text-[#94A0B8] text-[10px]">{t('Ala:', 'Wing:')}</span>
              {[6, 10, 14, 20].map((wing) => (
                <button
                  key={wing}
                  onClick={() => setBuildingWingWidthM(wing)}
                  className={`px-1.5 py-0.5 text-[10px] border cursor-pointer ${
                    buildingWingWidthM === wing
                      ? 'bg-[#34D399] text-[#0B0D11] border-[#6EE7B7] font-bold'
                      : 'bg-[#0B0D11] text-[#94A0B8] border-[#2A3242] hover:text-white'
                  }`}
                >
                  {wing}m
                </button>
              ))}
            </div>
          )}

          <span className="text-[#94A0B8] text-[10px] hidden lg:inline">
            {buildingDrawMode === 'polygon'
              ? `(${draftBuildingPoly.length}v · L+Tab+∠ · ${t('Enter cierra', 'Enter closes')})`
              : buildingDrawMode === 'circle' || buildingDrawMode === 'ring'
                ? t('Clic centro → Radio (teclea R + Enter)', 'Click center → Radius (type R + Enter)')
                : t('Clic/arrastra esquina (teclea W+Tab+H+Enter)', 'Click/drag corner (type W+Tab+H+Enter)')}
          </span>
        </div>
      )}

      {activeTool === 'district' && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 dark-card px-3 py-1.5 flex flex-wrap items-center gap-2.5 text-[11px] font-mono-tech text-[#EDF0F5] border-t-2 border-t-[#38BDF8]">
          <span className="text-[#38BDF8] font-bold">{t('DISTRITO:', 'DISTRICT:')}</span>
          <div className="flex items-center gap-1 bg-[#0B0D11] p-0.5 border border-[#2A3242]">
            {(
              [
                ['polygon', t('1 Polígono', '1 Polygon')],
                ['rect', '2 Rect'],
                ['circle', t('3 Círculo', '3 Circle')],
                ['ellipse', t('4 Elipse', '4 Ellipse')],
              ] as Array<[AreaDrawMode, string]>
            ).map(([mId, lbl]) => (
              <button
                key={mId}
                onClick={() => setDistrictDrawMode(mId)}
                className={`px-2 py-0.5 text-[10px] cursor-pointer ${
                  districtDrawMode === mId
                    ? 'bg-[#38BDF8] text-[#0B0D11] font-bold'
                    : 'text-[#94A0B8] hover:text-white'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
          {(districtDrawMode === 'circle' || districtDrawMode === 'ellipse') && (
            <div className="flex items-center gap-1 border-l border-[#2A3242] pl-2">
              <span className="text-[#94A0B8] text-[10px]">{t('Lados:', 'Sides:')}</span>
              {[96, 64, 32, 12, 8, 6].map((sides) => (
                <button
                  key={sides}
                  onClick={() => setBuildingCircleSides(sides)}
                  className={`px-1.5 py-0.5 text-[10px] border cursor-pointer ${
                    buildingCircleSides === sides
                      ? 'bg-[#E5A93C] text-[#0B0D11] border-[#F5CA72] font-bold'
                      : 'bg-[#0B0D11] text-[#94A0B8] border-[#2A3242] hover:text-white'
                  }`}
                >
                  {sides}
                </button>
              ))}
            </div>
          )}
          <span className="text-[#94A0B8] text-[10px] hidden lg:inline">
            {districtDrawMode === 'polygon'
              ? `(${draftPoly.length}v · L+Tab+∠ · ${t('Ctrl+Z deshace · Enter cierra', 'Ctrl+Z undo · Enter closes')})`
              : districtDrawMode === 'circle'
                ? t('Clic centro → Radio (teclea R + Enter)', 'Click center → Radius (type R + Enter)')
                : t('Clic/arrastra esquina (teclea W+Tab+H+Enter)', 'Click/drag corner (type W+Tab+H+Enter)')}
          </span>
        </div>
      )}

      {activeTool === 'road' && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 dark-card px-4 py-1.5 text-[11px] font-mono-tech text-[#EDF0F5] border-t-2 border-t-[#38BDF8]">
          {t(
            `CAMINO (${draftRoad.length} vértices) · Teclea L+Tab+∠ · Ctrl+Z deshace vértice · Enter finaliza`,
            `PATH (${draftRoad.length} vertices) · Type L+Tab+∠ · Ctrl+Z undoes vertex · Enter finishes`,
          )}
        </div>
      )}

      {activeTool === 'select' &&
        !marqueeArmed &&
        !marqueeEvaluation &&
        !moveCommandActive &&
        selectedItems.length <= 1 &&
        selectedBuildings.length <= 1 &&
        (() => {
          let denseCount = 0
          if (selected?.kind === 'building' && !layerLock.buildings) {
            const d = districts.find((x) => x.meta.id === selected.districtId)
            const b = d?.geometry.edificios.find((x) => x.id === selected.id)
            if (b && !b.rect && b.poligono && !shouldShowVertexGrips(b.poligono, stageScale)) {
              denseCount = Math.max(denseCount, b.poligono.length)
            }
            if (b?.huecos) {
              for (const hole of b.huecos) {
                if (hole.length >= 3 && !shouldShowVertexGrips(hole, stageScale)) {
                  denseCount = Math.max(denseCount, hole.length)
                }
              }
            }
          } else if (selected?.kind === 'district' && !layerLock.districts) {
            const d = districts.find((x) => x.meta.id === selected.id)
            if (d && !shouldShowVertexGrips(d.geometry.poligono, stageScale)) {
              denseCount = d.geometry.poligono.length
            }
          } else if (selected?.kind === 'landscape' && !layerLock.landscape) {
            const z = landscape.zonas.find((x) => x.id === selected.id)
            if (z && !shouldShowVertexGrips(z.poligono, stageScale)) {
              denseCount = z.poligono.length
            }
          }
          if (denseCount === 0) return null
          return (
            <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-30 dark-card px-3 py-1 text-[10px] font-mono-tech text-[#94A0B8] border-t-2 border-t-[#E5A93C]">
              {t(
                `Polígono denso (${denseCount} vértices) · Acerca el zoom para editar vértices`,
                `Dense polygon (${denseCount} vertices) · Zoom in to edit vertices`,
              )}
            </div>
          )
        })()}

      {/* HUD de Ventana de Selección (AutoCAD 2 clics + capas de distrito) */}
      {marqueeArmed && !marqueeBox && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-40 dark-card px-3.5 py-1.5 text-[11px] font-mono-tech text-[#EDF0F5] border-t-2 border-t-[#38BDF8]">
          {t(
            'VENTANA DE SELECCIÓN (W): clic en esquina 1 → clic en esquina 2 · Esc cancela',
            'SELECTION WINDOW (W): click corner 1 → click corner 2 · Esc cancels',
          )}
        </div>
      )}

      {marqueeEvaluation && (
        <div
          className="absolute top-3 left-1/2 -translate-x-1/2 z-40 flex flex-col items-center max-w-[94vw]"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div
            className="dark-card px-3 py-1.5 flex items-center gap-2 text-[10.5px] font-mono-tech text-[#EDF0F5] border border-[#2F394D] border-t-2 shadow-[0_14px_34px_rgba(0,0,0,0.85)] whitespace-nowrap"
            style={{ borderTopColor: marqueeEvaluation.isCrossing ? '#34D399' : '#38BDF8' }}
          >
            <span className={marqueeEvaluation.isCrossing ? 'text-[#34D399] font-bold' : 'text-[#38BDF8] font-bold'}>
              {marqueeEvaluation.isCrossing ? 'CRUCE' : 'VENTANA'}
            </span>
            <span className="text-[#E5A93C] font-bold">
              {marqueeEvaluation.activeScope.kind === 'district'
                ? '1 distrito'
                : `${marqueeEvaluation.activeScope.hits.length} bloques`}
            </span>
            {shiftPressed && (
              <span className="px-1.5 py-0.5 text-[9.5px] bg-[#0D2B22] border border-[#34D399]/70 text-[#6EE7B7] font-bold">
                + AÑADIR
              </span>
            )}
            {!shiftPressed && ctrlPressed && (
              <span className="px-1.5 py-0.5 text-[9.5px] bg-[#261E11] border border-[#E5A93C]/70 text-[#F0BA52] font-bold">
                ± ALTERNAR
              </span>
            )}

            {marqueeEvaluation.scopes.length > 1 && (
              <div className="flex items-center gap-1 border-l border-[#2A3242] pl-2">
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    const len = marqueeEvaluation.scopes.length
                    setMarqueeScopeIndex((i) => (i - 1 + len) % len)
                  }}
                  className="px-1.5 py-0.5 text-[9.5px] bg-[#0B0D11] border border-[#2A3242] text-[#94A0B8] hover:text-white cursor-pointer"
                  title="Subir capa (↑ / Rueda arriba)"
                >
                  ▲
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    setMarqueeScopeMenuOpen((o) => !o)
                  }}
                  className={`px-2 py-0.5 text-[10px] border cursor-pointer flex items-center gap-1.5 ${
                    marqueeEvaluation.isCrossing
                      ? 'bg-[#0D2B22] border-[#34D399] text-[#6EE7B7] font-bold'
                      : 'bg-[#0D2230] border-[#38BDF8] text-[#7DD3FC] font-bold'
                  }`}
                  title="Clic para abrir lista de capas"
                >
                  <span className="opacity-70">
                    {marqueeEvaluation.activeIdx + 1}/{marqueeEvaluation.scopes.length}
                  </span>
                  <span className="max-w-[220px] truncate">
                    {marqueeEvaluation.activeScope.label}
                  </span>
                  <span className="opacity-75 text-[8.5px]">▾</span>
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    const len = marqueeEvaluation.scopes.length
                    setMarqueeScopeIndex((i) => (i + 1) % len)
                  }}
                  className="px-1.5 py-0.5 text-[9.5px] bg-[#0B0D11] border border-[#2A3242] text-[#94A0B8] hover:text-white cursor-pointer"
                  title="Bajar capa (↓ / Rueda abajo)"
                >
                  ▼
                </button>
              </div>
            )}

            <span className="text-[#7D8BA3] text-[9.5px] hidden md:inline border-l border-[#2A3242] pl-2">
              Rueda / ↑↓ · Clic · Esc
            </span>
          </div>

          {marqueeScopeMenuOpen && marqueeEvaluation.scopes.length > 1 && (
            <div className="mt-1 w-72 max-h-56 overflow-y-auto dark-card border border-[#3B465C] shadow-[0_18px_42px_rgba(0,0,0,0.9)] py-1">
              {marqueeEvaluation.scopes.map((sc, idx) => {
                const isActive = idx === marqueeEvaluation.activeIdx
                return (
                  <button
                    key={sc.key}
                    onClick={(e) => {
                      e.stopPropagation()
                      setMarqueeScopeIndex(idx)
                      setMarqueeScopeMenuOpen(false)
                    }}
                    className={`w-full px-2.5 py-1.5 text-left text-[10.5px] font-mono-tech flex items-center justify-between gap-2 cursor-pointer ${
                      isActive
                        ? marqueeEvaluation.isCrossing
                          ? 'bg-[#0D2B22] text-[#6EE7B7] font-bold'
                          : 'bg-[#0D2230] text-[#7DD3FC] font-bold'
                        : 'text-[#EDF0F5] hover:bg-[#1D2535]'
                    }`}
                  >
                    <span className="truncate">{sc.label}</span>
                    <span className="text-[9.5px] text-[#E5A93C] shrink-0">
                      {sc.kind === 'district' ? '1 dist' : `${sc.hits.length}`}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* Micro-aviso no bloqueante de 1 clic para cerrar circuito / unir caminos / fusionar vértice */}
      {selectedItems.length >= 2 && !marqueeBox && !vertexActionHint && (
        <div className="absolute bottom-4 left-4 z-30 dark-card px-3 py-1.5 flex items-center gap-2 text-[10.5px] font-mono-tech text-[#EDF0F5] border border-[#2F394D] border-l-2 border-l-[#E5A93C] shadow-[0_10px_28px_rgba(0,0,0,0.8)]">
          <span className="text-[#F0BA52] font-bold">
            {selectedItems.length} seleccionados
          </span>
          <span className="text-[#94A0B8]">
            (
            {[
              ['building', 'ed'],
              ['road', 'cam'],
              ['landscape', 'pais'],
              ['district', 'dist'],
              ['poi', 'poi'],
            ]
              .map(([k, lbl]) => {
                const n = selectedItems.filter((it) => it.kind === k).length
                return n > 0 ? `${n} ${lbl}` : null
              })
              .filter(Boolean)
              .join(' · ')}
            )
          </span>
          <span className="text-[#647088] hidden sm:inline">
            · Shift/Ctrl+clic · Supr · Ctrl+D
          </span>
        </div>
      )}

      {vertexActionHint && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-40 dark-card px-3 py-1.5 flex items-center gap-3 text-[11px] font-mono-tech text-[#EDF0F5] border border-[#2F394D] border-t-2 border-t-[#38BDF8] shadow-[0_14px_34px_rgba(0,0,0,0.85)]">
          <span>{vertexActionHint.message}</span>
          <button
            onClick={vertexActionHint.onAction}
            className="px-2.5 py-0.5 bg-[#E5A93C] hover:bg-[#F0BA52] text-[#0B0D11] font-bold text-[10.5px] cursor-pointer"
          >
            {vertexActionHint.actionLabel}
          </button>
          <button
            onClick={dismissVertexActionHint}
            className="px-1 text-[#94A0B8] hover:text-white cursor-pointer"
            title="Descartar"
          >
            ×
          </button>
        </div>
      )}
    </div>
  )
})
