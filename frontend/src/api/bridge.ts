import type {
  AppInfo,
  BoundsMeters,
  CadImportTarget,
  DxfAuditResult,
  ExportFormatResult,
  LoadedProject,
  ProjectIndex,
  ProjectVersionMeta,
  RecentProject,
} from '../types/masterplan'

interface ApiResponse<T> {
  ok: boolean
  data?: T
  error?: string
}

interface PyWebViewBridge {
  get_app_info: () => Promise<ApiResponse<AppInfo>>
  pick_folder: (title?: string) => Promise<ApiResponse<{ path: string | null }>>
  create_project: (
    folderPath: string,
    name: string,
    description: string,
    boundsM: BoundsMeters,
    includeDemo: boolean,
  ) => Promise<ApiResponse<LoadedProject>>
  create_demo_project: (customName?: string) => Promise<ApiResponse<LoadedProject>>
  open_project: (folderPath: string) => Promise<ApiResponse<LoadedProject>>
  save_changes: (
    folderPath: string,
    dirtyPayload: Record<string, unknown>,
  ) => Promise<ApiResponse<{ saved_files: string[]; index: ProjectIndex; timestamp: string }>>
  export_ai_package: (
    folderPath: string,
    pngBase64: string,
    dirtyPayload: Record<string, unknown> | null,
  ) => Promise<
    ApiResponse<{
      png_path: string
      index_path: string
      index_size_bytes: number
      saved_files: string[]
      index: ProjectIndex
      timestamp: string
    }>
  >
  remove_recent_project: (
    folderPath: string,
  ) => Promise<ApiResponse<{ recent_projects: RecentProject[] }>>
  open_in_explorer: (targetPath: string) => Promise<ApiResponse<{ opened: string }>>
  pick_image: (title?: string) => Promise<ApiResponse<{ path: string | null }>>
  import_custom_backdrop: (
    folderPath: string,
    sourceImagePath: string,
  ) => Promise<ApiResponse<{ rel_path: string; data_url: string; index: ProjectIndex; timestamp: string }>>
  get_project_image_data_url: (
    folderPath: string,
    relPath: string,
  ) => Promise<ApiResponse<{ data_url: string }>>
  cad_geometry_op: (
    op: string,
    payload: Record<string, unknown>,
  ) => Promise<ApiResponse<Record<string, unknown>>>
  pick_dxf: () => Promise<ApiResponse<{ path: string | null }>>
  audit_dxf: (file_path: string) => Promise<ApiResponse<DxfAuditResult>>
  import_dxf: (
    folder_path: string,
    file_path: string,
    layer_mappings?: Array<{
      layer_name: string
      target: CadImportTarget
      default_height_m?: number
      default_width_m?: number
    }>,
    scale_factor?: number,
    offset_x?: number,
    offset_y?: number,
    center_at_origin?: boolean,
  ) => Promise<
    ApiResponse<{
      project: LoadedProject
      summary: Record<string, unknown>
    }>
  >
  save_project_as: (
    source_folder: string,
    target_folder: string,
    new_name?: string | null,
    include_versions?: boolean,
  ) => Promise<ApiResponse<{ target_path: string; project: LoadedProject }>>
  list_versions: (folder_path: string) => Promise<ApiResponse<ProjectVersionMeta[]>>
  create_version: (
    folder_path: string,
    label: string,
    note?: string,
  ) => Promise<ApiResponse<{ version: ProjectVersionMeta; versions: ProjectVersionMeta[] }>>
  restore_version: (
    folder_path: string,
    version_id: string,
  ) => Promise<
    ApiResponse<{
      restored_version: string
      project: LoadedProject
      versions: ProjectVersionMeta[]
    }>
  >
  delete_version: (
    folder_path: string,
    version_id: string,
  ) => Promise<ApiResponse<ProjectVersionMeta[]>>
  export_format: (
    folder_path: string,
    fmt: 'dxf' | 'svg' | 'geojson',
  ) => Promise<ApiResponse<ExportFormatResult>>
  set_unsaved_state: (has_unsaved: boolean) => Promise<ApiResponse<{ has_unsaved: boolean }>>
  confirm_close_app: () => Promise<ApiResponse<{ closing: boolean }>>
  window_minimize: () => Promise<ApiResponse<{ minimized: boolean }>>
  window_toggle_maximize: () => Promise<ApiResponse<{ maximized: boolean }>>
  window_close: () => Promise<ApiResponse<{ closing: boolean; prompted?: boolean }>>
}

declare global {
  interface Window {
    pywebview?: {
      api?: PyWebViewBridge
    }
  }
}

async function waitForApi(timeoutMs = 8000): Promise<PyWebViewBridge> {
  if (window.pywebview?.api) {
    return window.pywebview.api
  }
  return new Promise<PyWebViewBridge>((resolve, reject) => {
    const start = Date.now()
    const onReady = () => {
      if (window.pywebview?.api) {
        cleanup()
        resolve(window.pywebview.api)
      }
    }
    const timer = window.setInterval(() => {
      if (window.pywebview?.api) {
        cleanup()
        resolve(window.pywebview.api)
      } else if (Date.now() - start > timeoutMs) {
        cleanup()
        reject(
          new Error(
            'No se detectó el puente nativo pywebview. Ejecuta la aplicación desde CityCad Masterplan (backend/main.py).',
          ),
        )
      }
    }, 50)

    const cleanup = () => {
      window.clearInterval(timer)
      window.removeEventListener('pywebviewready', onReady)
    }

    window.addEventListener('pywebviewready', onReady)
  })
}

async function unwrap<T>(call: (api: PyWebViewBridge) => Promise<ApiResponse<T>>): Promise<T> {
  const api = await waitForApi()
  const res = await call(api)
  if (!res.ok || res.data === undefined) {
    throw new Error(res.error || 'Error desconocido en el backend Python')
  }
  return res.data
}

export const desktopApi = {
  getAppInfo: () => unwrap((api) => api.get_app_info()),
  pickFolder: (title?: string) => unwrap((api) => api.pick_folder(title)),
  createProject: (
    folderPath: string,
    name: string,
    description: string,
    boundsM: BoundsMeters,
    includeDemo: boolean,
  ) => unwrap((api) => api.create_project(folderPath, name, description, boundsM, includeDemo)),
  createDemoProject: (customName?: string) =>
    unwrap((api) => api.create_demo_project(customName)),
  openProject: (folderPath: string) => unwrap((api) => api.open_project(folderPath)),
  saveChanges: (folderPath: string, dirtyPayload: Record<string, unknown>) =>
    unwrap((api) => api.save_changes(folderPath, dirtyPayload)),
  exportAiPackage: (
    folderPath: string,
    pngBase64: string,
    dirtyPayload: Record<string, unknown> | null,
  ) => unwrap((api) => api.export_ai_package(folderPath, pngBase64, dirtyPayload)),
  removeRecentProject: (folderPath: string) =>
    unwrap((api) => api.remove_recent_project(folderPath)),
  openInExplorer: (targetPath: string) =>
    unwrap((api) => api.open_in_explorer(targetPath)),
  pickImage: (title?: string) => unwrap((api) => api.pick_image(title)),
  importCustomBackdrop: (folderPath: string, sourceImagePath: string) =>
    unwrap((api) => api.import_custom_backdrop(folderPath, sourceImagePath)),
  getProjectImageDataUrl: (folderPath: string, relPath: string) =>
    unwrap((api) => api.get_project_image_data_url(folderPath, relPath)),
  cadGeometryOp: (op: string, payload: Record<string, unknown>) =>
    unwrap((api) => api.cad_geometry_op(op, payload)),
  pickDxf: () => unwrap((api) => api.pick_dxf()),
  auditDxf: (filePath: string) => unwrap((api) => api.audit_dxf(filePath)),
  importDxf: (
    folderPath: string,
    filePath: string,
    layerMappings?: Array<{
      layer_name: string
      target: CadImportTarget
      default_height_m?: number
      default_width_m?: number
    }>,
    scaleFactor = 1.0,
    offsetX = 0.0,
    offsetY = 0.0,
    centerAtOrigin = false,
  ) =>
    unwrap((api) =>
      api.import_dxf(
        folderPath,
        filePath,
        layerMappings,
        scaleFactor,
        offsetX,
        offsetY,
        centerAtOrigin,
      ),
    ),
  saveProjectAs: (
    sourceFolder: string,
    targetFolder: string,
    newName?: string | null,
    includeVersions = false,
  ) =>
    unwrap((api) =>
      api.save_project_as(sourceFolder, targetFolder, newName ?? null, includeVersions),
    ),
  listVersions: (folderPath: string) => unwrap((api) => api.list_versions(folderPath)),
  createVersion: (folderPath: string, label: string, note = '') =>
    unwrap((api) => api.create_version(folderPath, label, note)),
  restoreVersion: (folderPath: string, versionId: string) =>
    unwrap((api) => api.restore_version(folderPath, versionId)),
  deleteVersion: (folderPath: string, versionId: string) =>
    unwrap((api) => api.delete_version(folderPath, versionId)),
  exportFormat: (folderPath: string, fmt: 'dxf' | 'svg' | 'geojson') =>
    unwrap((api) => api.export_format(folderPath, fmt)),
  setUnsavedState: (hasUnsaved: boolean) => unwrap((api) => api.set_unsaved_state(hasUnsaved)),
  confirmCloseApp: () => unwrap((api) => api.confirm_close_app()),
  windowMinimize: async () => {
    const api = window.pywebview?.api
    if (!api) return { minimized: false }
    const res = await api.window_minimize()
    return res.data ?? { minimized: true }
  },
  windowToggleMaximize: async () => {
    const api = window.pywebview?.api
    if (!api) return { maximized: false }
    const res = await api.window_toggle_maximize()
    return res.data ?? { maximized: false }
  },
  windowClose: async () => {
    const api = window.pywebview?.api
    if (!api) return { closing: false }
    const res = await api.window_close()
    return res.data ?? { closing: true }
  },
}
