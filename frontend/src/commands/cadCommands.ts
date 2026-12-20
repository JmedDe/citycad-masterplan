import { desktopApi } from '../api/bridge'
import { buildingToCadPayload } from '../canvas/coords'
import { useEditorStore } from '../store/useEditorStore'
import type { CadPolygonPayload, SelectedEntity, ViewMode } from '../types/masterplan'

export interface CommandSuggestion {
  cmd: string
  aliases: string[]
  syntax: string
  desc: string
  contexts: Array<'any' | 'building' | 'multi_building' | 'road' | 'district' | 'landscape' | 'poi'>
}

export const CAD_COMMANDS: CommandSuggestion[] = [
  {
    cmd: 'FILLET',
    aliases: ['EMPALME', 'CURVAR', 'F'],
    syntax: 'FILLET [radio_m]',
    desc: 'Redondea esquinas de forma no destructiva (ej. FILLET 8)',
    contexts: ['building', 'road', 'district', 'landscape'],
  },
  {
    cmd: 'CHAMFER',
    aliases: ['CHAFLAN', 'BISEL'],
    syntax: 'CHAMFER [dist_m]',
    desc: 'Aplica chaflán recto no destructivo en esquinas',
    contexts: ['building', 'district', 'landscape'],
  },
  {
    cmd: 'SMOOTH',
    aliases: ['SUAVIZAR', 'SPLINE'],
    syntax: 'SMOOTH [1-3]',
    desc: 'Suaviza trazos y contornos estilo spline (niveles 1–3)',
    contexts: ['building', 'road', 'district', 'landscape'],
  },
  {
    cmd: 'RECTO',
    aliases: ['RESET', 'LIMPIAR'],
    syntax: 'RECTO',
    desc: 'Restaura el trazado original recto quitando Fillet/Chaflán/Suave',
    contexts: ['building', 'road', 'district', 'landscape'],
  },
  {
    cmd: 'HORNEAR',
    aliases: ['BAKE', 'CONGELAR'],
    syntax: 'HORNEAR',
    desc: 'Convierte la curva paramétrica actual en vértices fijos',
    contexts: ['building', 'road', 'district', 'landscape'],
  },
  {
    cmd: 'INVERTIR',
    aliases: ['REVERSE', 'INV'],
    syntax: 'INVERTIR',
    desc: 'Invierte el sentido inicio ↔ fin del camino seleccionado',
    contexts: ['road'],
  },
  {
    cmd: 'OFFSET',
    aliases: ['DESFASAR', 'O'],
    syntax: 'OFFSET [dist_m]',
    desc: 'Expande o contrae la huella exacta (±m con Shapely)',
    contexts: ['building'],
  },
  {
    cmd: 'PATIO',
    aliases: ['CLAUSTRO', 'HUECO'],
    syntax: 'PATIO [grosor_ala_m]',
    desc: 'Perfora un patio interior o activa modo dibujo Patio',
    contexts: ['building', 'any'],
  },
  {
    cmd: 'MIRROR',
    aliases: ['ESPEJO', 'MI'],
    syntax: 'MIRROR [X|Y]',
    desc: 'Simetría horizontal (X) o vertical (Y) del bloque o grupo',
    contexts: ['building', 'multi_building'],
  },
  {
    cmd: 'SCALE',
    aliases: ['ESCALA', 'SC'],
    syntax: 'SCALE <factor>',
    desc: 'Escala el bloque seleccionado (ej. SCALE 1.5)',
    contexts: ['building'],
  },
  {
    cmd: 'ARRAY',
    aliases: ['MATRIZ', 'AR'],
    syntax: 'ARRAY <cols> <filas> [sepX] [sepY]',
    desc: 'Repetición en cuadrícula del edificio (ej. ARRAY 3 2 8 8)',
    contexts: ['building'],
  },
  {
    cmd: 'UNION',
    aliases: ['UNIR', 'UNI'],
    syntax: 'UNION',
    desc: 'Fusiona los bloques seleccionados en una sola silueta',
    contexts: ['multi_building'],
  },
  {
    cmd: 'SUBTRACT',
    aliases: ['RESTAR', 'SU'],
    syntax: 'SUBTRACT',
    desc: 'Recorta del bloque base A los demás bloques seleccionados',
    contexts: ['multi_building'],
  },
  {
    cmd: 'INTERSECT',
    aliases: ['INTERSECAR', 'IN'],
    syntax: 'INTERSECT',
    desc: 'Conserva únicamente la intersección común de los bloques',
    contexts: ['multi_building'],
  },
  {
    cmd: 'POLIGONO',
    aliases: ['POL'],
    syntax: 'POLIGONO',
    desc: 'Dibuja un edificio poligonal libre con ángulos arbitrarios',
    contexts: ['any'],
  },
  {
    cmd: 'CIRCULO',
    aliases: ['CIRC'],
    syntax: 'CIRCULO',
    desc: 'Dibuja un edificio circular o polígono regular',
    contexts: ['any'],
  },
  {
    cmd: 'ELIPSE',
    aliases: ['OVALO'],
    syntax: 'ELIPSE',
    desc: 'Dibuja un edificio elíptico',
    contexts: ['any'],
  },
  {
    cmd: 'ANILLO',
    aliases: ['ROTONDA'],
    syntax: 'ANILLO',
    desc: 'Dibuja un edificio en anillo hueco alrededor de una plaza',
    contexts: ['any'],
  },
  {
    cmd: 'ORTHO',
    aliases: ['ORTO', 'F8'],
    syntax: 'ORTHO',
    desc: 'Activa/desactiva el bloqueo ortogonal 90°',
    contexts: ['any'],
  },
  {
    cmd: 'SNAP',
    aliases: ['OSNAP'],
    syntax: 'SNAP [ON|OFF|metros]',
    desc: 'Configura snap y paso de grilla (ej. SNAP 5)',
    contexts: ['any'],
  },
  {
    cmd: 'MODO',
    aliases: ['VIEW'],
    syntax: 'MODO <vista>',
    desc: 'Cambia modo de vista (ATMOSFERICO, TENSION, ALTURAS...)',
    contexts: ['any'],
  },
  {
    cmd: 'FIT',
    aliases: ['ZOOM', 'F'],
    syntax: 'FIT',
    desc: 'Encuadra todo el mapa en pantalla',
    contexts: ['any'],
  },
  {
    cmd: 'UNDO',
    aliases: ['U'],
    syntax: 'UNDO',
    desc: 'Deshace la última acción',
    contexts: ['any'],
  },
  {
    cmd: 'REDO',
    aliases: [],
    syntax: 'REDO',
    desc: 'Rehace la acción deshecha',
    contexts: ['any'],
  },
  {
    cmd: 'SAVE',
    aliases: ['GUARDAR'],
    syntax: 'SAVE',
    desc: 'Guarda cambios incrementales en disco',
    contexts: ['any'],
  },
  {
    cmd: 'EXPORT',
    aliases: ['EXPORTAR'],
    syntax: 'EXPORT [DXF|SVG|GEOJSON]',
    desc: 'Exporta PNG para IA o abre exportación multi-formato (DXF / SVG / GeoJSON)',
    contexts: ['any'],
  },
  {
    cmd: 'VERSIONES',
    aliases: ['SNAPSHOT', 'BACKUP', 'VERSIONS'],
    syntax: 'VERSIONES',
    desc: 'Abre el gestor de Versiones A/B y respaldos del proyecto',
    contexts: ['any'],
  },
  {
    cmd: 'GUARDAR_COMO',
    aliases: ['SAVEAS', 'CLONAR'],
    syntax: 'GUARDAR_COMO',
    desc: 'Abre Guardar copia como... y opciones de auto-guardado (Ctrl+Shift+S)',
    contexts: ['any'],
  },
  {
    cmd: 'FRENTE',
    aliases: ['FRONT', 'TRAER', 'DF'],
    syntax: 'FRENTE',
    desc: 'Trae el objeto seleccionado al frente (DRAWORDER Front)',
    contexts: ['building', 'road', 'district', 'landscape', 'poi'],
  },
  {
    cmd: 'FONDO',
    aliases: ['BACK', 'DB'],
    syntax: 'FONDO',
    desc: 'Envía el objeto seleccionado al fondo (DRAWORDER Back)',
    contexts: ['building', 'road', 'district', 'landscape', 'poi'],
  },
  {
    cmd: 'ADELANTE',
    aliases: ['SUBIR', 'FORWARD'],
    syntax: 'ADELANTE',
    desc: 'Sube un nivel el objeto seleccionado en su capa',
    contexts: ['building', 'road', 'district', 'landscape', 'poi'],
  },
  {
    cmd: 'ATRAS',
    aliases: ['BAJAR', 'BACKWARD'],
    syntax: 'ATRAS',
    desc: 'Baja un nivel el objeto seleccionado en su capa',
    contexts: ['building', 'road', 'district', 'landscape', 'poi'],
  },
  {
    cmd: 'CONVERTIR',
    aliases: ['CONV', 'CAMBIAR'],
    syntax: 'CONVERTIR <EDIFICIO|PLAZA|VERDE|AGUA|FUENTE|TERRENO|DISTRITO>',
    desc: 'Convierte un área seleccionada en otro tipo de objeto compatible',
    contexts: ['building', 'landscape', 'district'],
  },
  {
    cmd: 'ROTATE',
    aliases: ['ROTAR', 'RO'],
    syntax: 'ROTATE <grados>',
    desc: 'Rota el edificio seleccionado (ej. ROTATE 45 o ROTATE -90)',
    contexts: ['building'],
  },
  {
    cmd: 'A_POLIGONO',
    aliases: ['POLIGONIZAR', 'EXPLODE'],
    syntax: 'A_POLIGONO',
    desc: 'Convierte un rectángulo en polígono de vértices libres',
    contexts: ['building'],
  },
  {
    cmd: 'DUPLICAR',
    aliases: ['DUPLICATE', 'COPIAR', 'CO'],
    syntax: 'DUPLICAR',
    desc: 'Duplica el objeto o grupo seleccionado',
    contexts: ['building', 'multi_building', 'road', 'district', 'landscape', 'poi'],
  },
  {
    cmd: 'BORRAR',
    aliases: ['DELETE', 'ELIMINAR', 'DEL'],
    syntax: 'BORRAR',
    desc: 'Elimina el objeto o selección actual',
    contexts: ['building', 'multi_building', 'road', 'district', 'landscape', 'poi'],
  },
  {
    cmd: 'SELLO',
    aliases: ['STAMP', 'SELLOS'],
    syntax: 'SELLO',
    desc: 'Guarda el edificio como sello 1:1 o abre el Catálogo de Sellos',
    contexts: ['building', 'any'],
  },
  {
    cmd: 'ETIQUETAS',
    aliases: ['LABELS'],
    syntax: 'ETIQUETAS',
    desc: 'Muestra u oculta las etiquetas e IDs del mapa (atajo T)',
    contexts: ['any'],
  },
  {
    cmd: 'XRAY',
    aliases: ['RAYOSX', 'RAYOS'],
    syntax: 'XRAY',
    desc: 'Activa/desactiva modo Rayos X semitransparente (Alt+X)',
    contexts: ['any'],
  },
  {
    cmd: 'TOPO',
    aliases: ['TOPOLOGIA', 'ANCLAR'],
    syntax: 'TOPO',
    desc: 'Activa/desactiva edición topológica (mueve nodos compartidos juntos)',
    contexts: ['any'],
  },
  {
    cmd: 'CERRAR',
    aliases: ['CIRCUITO', 'CLOSE'],
    syntax: 'CERRAR',
    desc: 'Cierra o abre el camino seleccionado como circuito continuo',
    contexts: ['road'],
  },
  {
    cmd: 'MOVE',
    aliases: ['M', 'MOVER', 'DESPLAZAR'],
    syntax: 'MOVE',
    desc: 'Mueve la selección desde un punto base exacto con OSNAP y distancia',
    contexts: ['district', 'building', 'road', 'landscape', 'poi', 'multi_building'],
  },
]

export function getMatchingCommands(
  query: string,
  selected: SelectedEntity,
  selectedBuildingsCount: number,
): CommandSuggestion[] {
  const clean = query.trim().toUpperCase().split(/\s+/)[0] || ''
  const activeCtx =
    selectedBuildingsCount >= 2
      ? 'multi_building'
      : selected?.kind === 'building'
        ? 'building'
        : selected?.kind === 'road'
          ? 'road'
          : selected?.kind === 'district'
            ? 'district'
            : selected?.kind === 'landscape'
              ? 'landscape'
              : selected?.kind === 'poi'
                ? 'poi'
                : 'any'

  const scored = CAD_COMMANDS.map((item) => {
    const contextMatch = item.contexts.includes(activeCtx)
      ? 3
      : item.contexts.includes('any')
        ? 1
        : 0
    if (!clean) {
      return { item, score: contextMatch }
    }
    const exactCmd = item.cmd === clean || item.aliases.includes(clean)
    const prefixCmd =
      item.cmd.startsWith(clean) || item.aliases.some((a) => a.startsWith(clean))
    const contains =
      item.cmd.includes(clean) ||
      item.aliases.some((a) => a.includes(clean)) ||
      item.desc.toUpperCase().includes(clean)
    if (!exactCmd && !prefixCmd && !contains) {
      return { item, score: -1 }
    }
    const textScore = exactCmd ? 100 : prefixCmd ? 50 : 15
    return { item, score: textScore + contextMatch * 5 }
  })

  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((s) => s.item)
}

export async function executeCadCommand(
  raw: string,
  callbacks: { onSave: () => Promise<void>; onExportAi: () => Promise<void> },
): Promise<boolean> {
  const clean = raw.trim().toUpperCase()
  if (!clean) return false
  const parts = clean.split(/\s+/)
  const head = parts[0]

  const st = useEditorStore.getState()
  const {
    selected,
    selectedBuildings,
    districts,
    projectIndex,
    setActiveTool,
    setBuildingDrawMode,
    setViewMode,
    setSnapEnabled,
    setSnapStepM,
    toggleOrtho,
    requestFitAll,
    undo,
    redo,
    showToast,
    applyBuildingFillet,
    applyBuildingChamfer,
    applyBuildingSmooth,
    clearBuildingCadMod,
    bakeBuildingCadMod,
    applyDistrictCornerOp,
    applyLandscapeCornerOp,
    applyRoadCurveOp,
    mirrorBuildings,
    scaleBuilding,
    applyBuildingOffsetResult,
    applyBuildingCourtyardHoles,
    applyBooleanResultOnBuildings,
    createRectArrayBuildings,
    reorderSelected,
    convertAreaEntity,
    rotateSelectedBuilding,
    convertBuildingRectToPolygon,
    duplicateSelected,
    deleteSelected,
    saveBuildingAsStamp,
    toggleStampsWindow,
    toggleLayerVisibility,
    toggleXrayMode,
    toggleTopoEdit,
    toggleRoadClosed,
    startMoveCommand,
    setOsnapModalOpen,
    setSaveModalTab,
  } = st

  if (head === 'V' || head === 'SEL' || head === 'SELECT') setActiveTool('select')
  else if (head === 'H' || head === 'PAN') setActiveTool('pan')
  else if (head === 'D' || head === 'DIST' || head === 'DISTRITO') setActiveTool('district')
  else if (head === 'B' || head === 'REC' || head === 'EDIFICIO') setActiveTool('building')
  else if (head === 'POL' || head === 'POLIGONO') {
    setBuildingDrawMode('polygon')
    setActiveTool('building')
  } else if (head === 'CIRC' || head === 'CIRCULO') {
    setBuildingDrawMode('circle')
    setActiveTool('building')
  } else if (head === 'ELIPSE' || head === 'OVALO') {
    setBuildingDrawMode('ellipse')
    setActiveTool('building')
  } else if (head === 'ANILLO' || head === 'ROTONDA') {
    setBuildingDrawMode('ring')
    setActiveTool('building')
  } else if (head === 'PATIO' || head === 'CLAUSTRO' || head === 'HUECO') {
    if (selected?.kind === 'building') {
      const wing = parts[1] && Number(parts[1]) >= 2 ? Number(parts[1]) : 8
      const dObj = districts.find((x) => x.meta.id === selected.districtId)
      const bObj = dObj?.geometry.edificios.find((x) => x.id === selected.id)
      if (bObj && projectIndex) {
        try {
          const res = await desktopApi.cadGeometryOp('courtyard_offset', {
            polygon: buildingToCadPayload(bObj, projectIndex.coordenadas),
            wing_width_m: wing,
          })
          const holes = (res.holes as number[][][]) || []
          if (holes.length > 0) applyBuildingCourtyardHoles(selected.districtId, selected.id, holes)
          else showToast(`Ala de ${wing}m demasiado ancha para patio.`, 'info')
        } catch (e) {
          showToast((e as Error).message, 'err')
        }
      }
    } else {
      setBuildingDrawMode('courtyard')
      setActiveTool('building')
    }
  } else if (head === 'FILLET' || head === 'EMPALME' || head === 'CURVAR') {
    const fallbackR = selected?.kind === 'road' ? 10 : 4
    const r = parts[1] && Number(parts[1]) > 0 ? Number(parts[1]) : fallbackR
    if (selected?.kind === 'building') applyBuildingFillet(selected.districtId, selected.id, r)
    else if (selected?.kind === 'district') applyDistrictCornerOp(selected.id, 'fillet', r)
    else if (selected?.kind === 'landscape') applyLandscapeCornerOp(selected.id, 'fillet', r)
    else if (selected?.kind === 'road') applyRoadCurveOp(selected.id, 'fillet', r)
    else showToast('Selecciona primero un objeto para aplicar FILLET.', 'info')
  } else if (head === 'CHAMFER' || head === 'CHAFLAN' || head === 'BISEL') {
    const d = parts[1] && Number(parts[1]) > 0 ? Number(parts[1]) : 4
    if (selected?.kind === 'building') applyBuildingChamfer(selected.districtId, selected.id, d)
    else if (selected?.kind === 'district') applyDistrictCornerOp(selected.id, 'chamfer', d)
    else if (selected?.kind === 'landscape') applyLandscapeCornerOp(selected.id, 'chamfer', d)
    else showToast('Selecciona primero un objeto para aplicar CHAFLAN.', 'info')
  } else if (head === 'SMOOTH' || head === 'SUAVIZAR' || head === 'SPLINE') {
    const lvl = parts[1] && Number(parts[1]) >= 1 ? Number(parts[1]) : 2
    if (selected?.kind === 'building') applyBuildingSmooth(selected.districtId, selected.id, lvl)
    else if (selected?.kind === 'district') applyDistrictCornerOp(selected.id, 'smooth', lvl)
    else if (selected?.kind === 'landscape') applyLandscapeCornerOp(selected.id, 'smooth', lvl)
    else if (selected?.kind === 'road') applyRoadCurveOp(selected.id, 'smooth', lvl)
    else showToast('Selecciona primero un objeto para suavizar.', 'info')
  } else if (head === 'RECTO' || head === 'RESET' || head === 'LIMPIAR') {
    if (selected?.kind === 'building') clearBuildingCadMod(selected.districtId, selected.id)
    else if (selected?.kind === 'district') applyDistrictCornerOp(selected.id, 'none', 0)
    else if (selected?.kind === 'landscape') applyLandscapeCornerOp(selected.id, 'none', 0)
    else if (selected?.kind === 'road') applyRoadCurveOp(selected.id, 'none')
    else showToast('Selecciona primero un objeto para restaurar a recto.', 'info')
  } else if (head === 'HORNEAR' || head === 'BAKE' || head === 'CONGELAR') {
    if (selected?.kind === 'building') bakeBuildingCadMod(selected.districtId, selected.id)
    else if (selected?.kind === 'district') applyDistrictCornerOp(selected.id, 'bake', 0)
    else if (selected?.kind === 'landscape') applyLandscapeCornerOp(selected.id, 'bake', 0)
    else if (selected?.kind === 'road') applyRoadCurveOp(selected.id, 'bake')
    else showToast('Selecciona un objeto con curva activa para hornear.', 'info')
  } else if (head === 'INVERTIR' || head === 'REVERSE' || head === 'INV') {
    if (selected?.kind === 'road') applyRoadCurveOp(selected.id, 'reverse')
    else showToast('Selecciona un camino para invertir su sentido.', 'info')
  } else if (head === 'OFFSET' || head === 'DESFASAR' || head === 'O') {
    const dist = parts[1] !== undefined && Number.isFinite(Number(parts[1])) ? Number(parts[1]) : 6
    if (selected?.kind === 'building') {
      const dObj = districts.find((x) => x.meta.id === selected.districtId)
      const bObj = dObj?.geometry.edificios.find((x) => x.id === selected.id)
      if (bObj && projectIndex) {
        try {
          const res = await desktopApi.cadGeometryOp('offset', {
            polygon: buildingToCadPayload(bObj, projectIndex.coordenadas),
            distance_m: dist,
            join_style: 'mitre',
          })
          const polys = (res.polygons as CadPolygonPayload[]) || []
          if (polys.length > 0) {
            applyBuildingOffsetResult(selected.districtId, selected.id, polys, false)
          } else {
            showToast('Offset negativo excede el grosor del bloque.', 'info')
          }
        } catch (e) {
          showToast((e as Error).message, 'err')
        }
      }
    } else {
      showToast('Selecciona un edificio para aplicar OFFSET.', 'info')
    }
  } else if (head === 'MIRROR' || head === 'ESPEJO' || head === 'MI') {
    const axis = (parts[1] || 'X').toUpperCase() === 'Y' ? 'y' : 'x'
    const refs =
      selectedBuildings.length > 0
        ? selectedBuildings
        : selected?.kind === 'building'
          ? [{ districtId: selected.districtId, id: selected.id }]
          : []
    if (refs.length > 0) mirrorBuildings(refs, axis, false)
    else showToast('Selecciona al menos un edificio para MIRROR.', 'info')
  } else if (head === 'SCALE' || head === 'ESCALA' || head === 'SC') {
    const factor = parts[1] ? Number(parts[1]) : 1.25
    if (selected?.kind === 'building' && Number.isFinite(factor) && factor > 0) {
      scaleBuilding(selected.districtId, selected.id, factor)
    } else {
      showToast('Uso: SCALE 1.5 con un edificio seleccionado.', 'info')
    }
  } else if (
    head === 'UNION' ||
    head === 'UNIR' ||
    head === 'UNI' ||
    head === 'SUBTRACT' ||
    head === 'RESTAR' ||
    head === 'SU' ||
    head === 'INTERSECT' ||
    head === 'INTERSECAR' ||
    head === 'IN'
  ) {
    if (selectedBuildings.length < 2 || !projectIndex) {
      showToast('Selecciona 2 o más edificios (Shift+Clic o cuadro) para booleanos.', 'info')
    } else {
      const op =
        head === 'UNION' || head === 'UNIR' || head === 'UNI'
          ? 'union'
          : head === 'SUBTRACT' || head === 'RESTAR' || head === 'SU'
            ? 'subtract'
            : 'intersect'
      const payloads: CadPolygonPayload[] = []
      for (const ref of selectedBuildings) {
        const bObj = districts
          .find((x) => x.meta.id === ref.districtId)
          ?.geometry.edificios.find((x) => x.id === ref.id)
        if (bObj) payloads.push(buildingToCadPayload(bObj, projectIndex.coordenadas))
      }
      if (payloads.length >= 2) {
        try {
          const res = await desktopApi.cadGeometryOp(
            op,
            op === 'subtract'
              ? { base: payloads[0], cutters: payloads.slice(1) }
              : { polygons: payloads },
          )
          const polys = (res.polygons as CadPolygonPayload[]) || []
          if (polys.length > 0) applyBooleanResultOnBuildings(selectedBuildings, polys, op)
          else showToast('Resultado booleano vacío.', 'info')
        } catch (e) {
          showToast((e as Error).message, 'err')
        }
      }
    }
  } else if (head === 'ARRAY' || head === 'MATRIZ' || head === 'AR') {
    const cols = parts[1] ? Number(parts[1]) : 3
    const rows = parts[2] ? Number(parts[2]) : 2
    const gx = parts[3] ? Number(parts[3]) : 8
    const gy = parts[4] ? Number(parts[4]) : 8
    if (selected?.kind === 'building') {
      createRectArrayBuildings(selected.districtId, selected.id, cols, rows, gx, gy)
    } else {
      showToast('Selecciona un edificio para generar ARRAY.', 'info')
    }
  } else if (head === 'R' || head === 'PL' || head === 'CAMINO') setActiveTool('road')
  else if (head === 'G' || head === 'PAISAJE' || head === 'VERDE' || head === 'AGUA')
    setActiveTool('landscape')
  else if (head === 'P' || head === 'POI' || head === 'HITO') setActiveTool('poi')
  else if (
    head === 'MOVE' ||
    head === 'MOVER' ||
    head === 'DESPLAZAR' ||
    (head === 'M' && (selected !== null || selectedBuildings.length > 0))
  ) {
    startMoveCommand()
  } else if (head === 'M' || head === 'MEDIR' || head === 'REGLA') setActiveTool('ruler')
  else if (head === 'F' || head === 'FIT' || head === 'ZOOM') requestFitAll()
  else if (head === 'U' || head === 'UNDO') undo()
  else if (head === 'REDO') redo()
  else if (head === 'ORTHO' || head === 'ORTO') toggleOrtho()
  else if (head === 'SAVE' || head === 'GUARDAR') await callbacks.onSave()
  else if (head === 'EXPORT' || head === 'EXPORTAR') {
    const sub = parts[1]
    if (sub === 'DXF' || sub === 'SVG' || sub === 'GEOJSON' || sub === 'FORMATOS') {
      setSaveModalTab('export')
    } else {
      await callbacks.onExportAi()
    }
  } else if (head === 'DXF' || head === 'SVG' || head === 'GEOJSON') {
    setSaveModalTab('export')
  } else if (
    head === 'VERSIONES' ||
    head === 'SNAPSHOT' ||
    head === 'BACKUP' ||
    head === 'VERSIONS'
  ) {
    setSaveModalTab('versions')
  } else if (head === 'GUARDAR_COMO' || head === 'SAVEAS' || head === 'CLONAR') {
    setSaveModalTab('save')
  }
  else if (head === 'FRENTE' || head === 'FRONT' || head === 'TRAER' || head === 'DF') {
    reorderSelected('front')
  } else if (head === 'FONDO' || head === 'BACK' || head === 'DB') {
    reorderSelected('back')
  } else if (head === 'ADELANTE' || head === 'SUBIR' || head === 'FORWARD') {
    reorderSelected('forward')
  } else if (head === 'ATRAS' || head === 'BAJAR' || head === 'BACKWARD') {
    reorderSelected('backward')
  } else if (head === 'DRAWORDER') {
    const sub = parts[1] || 'FRONT'
    if (sub === 'BACK' || sub === 'FONDO') reorderSelected('back')
    else if (sub === 'FORWARD' || sub === 'ADELANTE') reorderSelected('forward')
    else if (sub === 'BACKWARD' || sub === 'ATRAS') reorderSelected('backward')
    else reorderSelected('front')
  } else if (head === 'CONVERTIR' || head === 'CONV' || head === 'CAMBIAR') {
    const arg = parts[1] || ''
    if (arg === 'EDIFICIO' || arg === 'BLOQUE') convertAreaEntity('building')
    else if (arg === 'DISTRITO') convertAreaEntity('district')
    else if (arg === 'PLAZA') convertAreaEntity('landscape', 'plaza')
    else if (arg === 'VERDE' || arg === 'PARQUE') convertAreaEntity('landscape', 'area_verde')
    else if (arg === 'AGUA') convertAreaEntity('landscape', 'agua')
    else if (arg === 'FUENTE') convertAreaEntity('landscape', 'fuente')
    else if (arg === 'TERRENO' || arg === 'ESTEPA') convertAreaEntity('landscape', 'terreno_estepa')
    else {
      showToast('Uso: CONVERTIR EDIFICIO | PLAZA | VERDE | AGUA | FUENTE | TERRENO | DISTRITO', 'info')
    }
  } else if (head === 'ROTATE' || head === 'ROTAR' || head === 'RO') {
    const deg = parts[1] && Number.isFinite(Number(parts[1])) ? Number(parts[1]) : 90
    if (selected?.kind === 'building') rotateSelectedBuilding(deg)
    else showToast('Selecciona un edificio para rotar.', 'info')
  } else if (head === 'A_POLIGONO' || head === 'POLIGONIZAR' || head === 'EXPLODE') {
    if (selected?.kind === 'building') convertBuildingRectToPolygon(selected.districtId, selected.id)
    else showToast('Selecciona un edificio rectangular para convertir a polígono.', 'info')
  } else if (head === 'DUPLICAR' || head === 'DUPLICATE' || head === 'COPIAR' || head === 'CO') {
    duplicateSelected()
  } else if (head === 'BORRAR' || head === 'DELETE' || head === 'ELIMINAR' || head === 'DEL') {
    deleteSelected()
  } else if (head === 'SELLO' || head === 'STAMP' || head === 'SELLOS') {
    if (selected?.kind === 'building' && parts[1] !== 'ABRIR') {
      const sid = saveBuildingAsStamp(selected.districtId, selected.id)
      if (sid) showToast(`Guardado en Catálogo de Sellos (${sid}).`, 'ok')
    } else {
      toggleStampsWindow()
    }
  } else if (head === 'ETIQUETAS' || head === 'LABELS' || head === 'T') {
    toggleLayerVisibility('labels')
  } else if (head === 'XRAY' || head === 'RAYOSX' || head === 'RAYOS') {
    toggleXrayMode()
  } else if (head === 'TOPO' || head === 'TOPOLOGIA' || head === 'ANCLAR') {
    toggleTopoEdit()
    const next = useEditorStore.getState().topoEditEnabled
    showToast(
      next
        ? 'Edición topológica ACTIVA: los nodos compartidos se moverán juntos.'
        : 'Edición topológica desactivada (nodos independientes).',
      'info',
    )
  } else if (head === 'CERRAR' || head === 'CIRCUITO' || head === 'CLOSE') {
    if (selected?.kind === 'road') {
      toggleRoadClosed(selected.id)
    } else {
      showToast('Selecciona un camino para cerrar o abrir el circuito.', 'info')
    }
  } else if (head === 'SNAP' || head === 'OSNAP') {
    const arg = parts[1]
    if (arg === 'OFF') setSnapEnabled(false)
    else if (arg === 'ON') setSnapEnabled(true)
    else if (arg && Number(arg) > 0) {
      setSnapEnabled(true)
      setSnapStepM(Number(arg))
    } else if (head === 'OSNAP') {
      setOsnapModalOpen(true)
    } else {
      setSnapEnabled(true)
    }
  } else if (head === 'MODO' || head === 'VIEW') {
    const m = (parts[1] || '').toLowerCase()
    const valid: ViewMode[] = [
      'atmosferico',
      'zonificacion',
      'tension',
      'narrativo',
      'alturas',
      'movilidad',
      'activos',
    ]
    const found = valid.find((v) => v.startsWith(m))
    if (found) setViewMode(found)
    else showToast(`Modo desconocido: ${m}`, 'err')
  } else {
    showToast(
      `Comando no reconocido: ${clean}. Prueba FILLET, CHAMFER, SMOOTH, RECTO, OFFSET, MIRROR, ARRAY, UNION`,
      'info',
    )
    return false
  }
  return true
}
