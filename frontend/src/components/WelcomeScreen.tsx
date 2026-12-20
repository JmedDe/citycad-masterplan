import React, { useState } from 'react'
import {
  Compass,
  FolderOpen,
  Layers,
  Plus,
  Rocket,
  Trash2,
} from 'lucide-react'
import { desktopApi } from '../api/bridge'
import { useEditorStore } from '../store/useEditorStore'
import type { AppInfo } from '../types/masterplan'
import { NeoBadge, NeoButton, NeoCard, NeoInput } from './ui/NeoPrimitives'

interface WelcomeScreenProps {
  appInfo: AppInfo | null
  onRefreshInfo: () => Promise<void>
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  appInfo,
  onRefreshInfo,
}) => {
  const loadProjectData = useEditorStore((s) => s.loadProjectData)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showCreateModal, setShowCreateModal] = useState(false)

  const [newName, setNewName] = useState('Nuevo Masterplan')
  const [newDesc, setNewDesc] = useState('')
  const [newFolder, setNewFolder] = useState('')
  const [mapWidth, setMapWidth] = useState(1000)
  const [mapHeight, setMapHeight] = useState(1000)
  const [withDemo, setWithDemo] = useState(false)

  const handleOpenFolder = async () => {
    setError(null)
    setBusy(true)
    try {
      const picked = await desktopApi.pickFolder('Abrir carpeta de proyecto Masterplan')
      if (picked.path) {
        const data = await desktopApi.openProject(picked.path)
        loadProjectData(data)
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const handleOpenRecent = async (folderPath: string) => {
    setError(null)
    setBusy(true)
    try {
      const data = await desktopApi.openProject(folderPath)
      loadProjectData(data)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const handleQuickDemo = async () => {
    setError(null)
    setBusy(true)
    try {
      const data = await desktopApi.createDemoProject('Proyecto Demo Urbano')
      loadProjectData(data)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const handlePickNewFolder = async () => {
    try {
      const picked = await desktopApi.pickFolder('Elige carpeta destino para el proyecto')
      if (picked.path) setNewFolder(picked.path)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newFolder.trim()) {
      setError('Selecciona una carpeta destino para crear el proyecto.')
      return
    }
    setError(null)
    setBusy(true)
    try {
      const halfW = Math.round(mapWidth / 2)
      const halfH = Math.round(mapHeight / 2)
      const data = await desktopApi.createProject(
        newFolder.trim(),
        newName.trim() || 'Masterplan',
        newDesc.trim(),
        { min_x: -halfW, max_x: halfW, min_y: -halfH, max_y: halfH },
        withDemo,
      )
      loadProjectData(data)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="h-full w-full overflow-y-auto px-8 py-6"
      style={{
        backgroundImage:
          'linear-gradient(135deg, rgba(11,13,17,0.86) 0%, rgba(11,13,17,0.70) 50%, rgba(11,13,17,0.90) 100%), radial-gradient(circle at 20% 20%, rgba(229,169,60,0.08) 0%, rgba(11,13,17,0) 45%), radial-gradient(circle at 82% 78%, rgba(56,189,248,0.09) 0%, rgba(11,13,17,0) 48%), url("./welcome_bg.jpg")',
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundColor: '#0B0D11',
      }}
    >
      <div className="min-h-full flex flex-col justify-center">
        <div className="max-w-5xl w-full mx-auto space-y-5">
        {/* Cabecera Brutalista Industrial Oscura */}
        <div className="dark-card backdrop-blur-md bg-[#0E1117]/88 p-6 flex flex-wrap items-center justify-between gap-5 border border-[#2A3346] border-t-2 border-t-[#E5A93C] shadow-[0_20px_50px_rgba(0,0,0,0.65)]">
          <div className="flex items-start gap-4">
            <img
              src="./icon.png"
              alt="CityCad Masterplan"
              className="w-14 h-14 border border-[#2C3649] shadow-[0_8px_24px_rgba(0,0,0,0.65)] shrink-0 mt-0.5"
              draggable={false}
            />
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <NeoBadge color="#1E2430">WINDOWS DESKTOP</NeoBadge>
                <NeoBadge color="#E5A93C">v{(appInfo?.version || '1.0.0').replace(/^v/i, '')}</NeoBadge>
                <NeoBadge color="#38BDF8">CAD + LEVEL DESIGN</NeoBadge>
              </div>
              <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-[#EDF0F5]">
                CityCad Masterplan
              </h1>
              <p className="text-xs md:text-sm text-[#A5B1C7] mt-1.5 max-w-2xl leading-relaxed">
                Alternativa creativa a CAD para diseñar mapas, distritos y mundos de videojuegos en metros reales.
                Precisión de cursor, skins arquitectónicas y exportación modular lista para motores 3D e IA.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <NeoButton variant="primary" size="lg" disabled={busy} onClick={handleQuickDemo}>
              <Rocket className="w-4 h-4" />
              Proyecto demo de prueba
            </NeoButton>
            <NeoButton
              variant="secondary"
              size="lg"
              disabled={busy}
              onClick={() => setShowCreateModal(true)}
            >
              <Plus className="w-4 h-4" />
              Crear proyecto...
            </NeoButton>
            <NeoButton variant="cyan" size="lg" disabled={busy} onClick={handleOpenFolder}>
              <FolderOpen className="w-4 h-4" />
              Abrir carpeta
            </NeoButton>
          </div>
        </div>

        {error && (
          <div className="bg-gradient-to-r from-[#3D1520] to-[#261016] text-[#FDA4AF] border border-[#F43F5E]/60 shadow-[0_6px_18px_rgba(0,0,0,0.45)] p-3 text-xs font-semibold">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Proyectos recientes */}
          <NeoCard
            className="md:col-span-2 bg-[#0E1117]/88 backdrop-blur-md"
            title="Proyectos recientes"
            badge={<NeoBadge color="#232A38">{appInfo?.recent_projects.length || 0}</NeoBadge>}
          >
            {!appInfo || appInfo.recent_projects.length === 0 ? (
              <div className="py-10 text-center space-y-3">
                <Layers className="w-9 h-9 mx-auto text-[#647088]" />
                <p className="text-xs text-[#94A0B8] max-w-md mx-auto leading-relaxed">
                  Sin proyectos recientes todavía. Pulsa{' '}
                  <b className="text-[#E5A93C]">Proyecto demo de prueba</b> para explorar la
                  herramienta sin modificar ningún archivo externo.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                {appInfo.recent_projects.map((rp) => (
                  <div
                    key={rp.path}
                    className="flex items-center justify-between gap-3 bg-[#0B0F16]/85 border border-[#252D3D] p-3 hover:border-[#3E4C66] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-[#EDF0F5] truncate">
                          {rp.name}
                        </span>
                        {!rp.exists && <NeoBadge color="#F43F5E">NO ENCONTRADO</NeoBadge>}
                      </div>
                      <div className="text-[11px] font-mono-tech text-[#647088] truncate mt-0.5">
                        {rp.path}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <NeoButton
                        size="sm"
                        variant="primary"
                        disabled={!rp.exists || busy}
                        onClick={() => handleOpenRecent(rp.path)}
                      >
                        Abrir
                      </NeoButton>
                      <NeoButton
                        size="sm"
                        variant="ghost"
                        title="Quitar de recientes"
                        onClick={async () => {
                          await desktopApi.removeRecentProject(rp.path)
                          await onRefreshInfo()
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </NeoButton>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </NeoCard>

          {/* Principios del sistema */}
          <NeoCard
            className="bg-[#0E1117]/88 backdrop-blur-md"
            title="Arquitectura Programa ≠ Datos"
            badge={<Compass className="w-4 h-4 text-[#E5A93C]" />}
          >
            <ul className="space-y-2 text-xs leading-relaxed text-[#B4BED1]">
              <li className="p-2.5 bg-[#0B0F16]/85 border border-[#232B3A]">
                <b className="text-[#EDF0F5]">1. Datos modulares:</b> cada distrito guarda su propio{' '}
                <code className="text-[#E5A93C]">meta.json</code>,{' '}
                <code className="text-[#E5A93C]">geometria.json</code> y{' '}
                <code className="text-[#E5A93C]">notas.md</code>.
              </li>
              <li className="p-2.5 bg-[#0E1117] border border-[#232B3A]">
                <b className="text-[#EDF0F5]">2. Guardado incremental:</b> solo escribe los archivos editados y sincroniza{' '}
                <code className="text-[#38BDF8]">index.json</code>.
              </li>
              <li className="p-2.5 bg-[#0E1117] border border-[#232B3A]">
                <b className="text-[#EDF0F5]">3. Precisión CAD:</b> cotas dinámicas junto al cursor, Orto{' '}
                <code className="text-[#34D399]">F8</code> y barra de comandos{' '}
                <code className="text-[#34D399]">/</code>.
              </li>
              <li className="p-2.5 bg-[#0E1117] border border-[#232B3A]">
                <b className="text-[#EDF0F5]">4. Ambientación 2D:</b> fondos topográficos e íconos arquitectónicos exportables para IA.
              </li>
            </ul>
          </NeoCard>
        </div>
        </div>
      </div>

      {/* Modal Crear Proyecto */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4">
          <NeoCard
            className="max-w-lg w-full"
            title="Crear nuevo proyecto Masterplan"
            badge={
              <button
                className="text-xs font-bold px-2 py-0.5 border border-[#F43F5E]/60 bg-[#3D1520] text-[#FDA4AF] cursor-pointer"
                onClick={() => setShowCreateModal(false)}
              >
                X
              </button>
            }
          >
            <form className="space-y-3" onSubmit={handleCreateSubmit}>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
                  Nombre del proyecto
                </label>
                <NeoInput
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
                  Descripción corta
                </label>
                <NeoInput
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Ej. Masterplan Urbano 1×1 km"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
                  Carpeta destino (vacía o nueva)
                </label>
                <div className="flex gap-2">
                  <NeoInput
                    value={newFolder}
                    onChange={(e) => setNewFolder(e.target.value)}
                    placeholder="D:\Ruta\MiProyecto\Masterplan"
                  />
                  <NeoButton type="button" variant="cyan" onClick={handlePickNewFolder}>
                    Elegir...
                  </NeoButton>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
                    Ancho total (m)
                  </label>
                  <NeoInput
                    type="number"
                    min={100}
                    step={50}
                    value={mapWidth}
                    onChange={(e) => setMapWidth(Number(e.target.value) || 1000)}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#94A0B8] mb-1">
                    Alto total (m)
                  </label>
                  <NeoInput
                    type="number"
                    min={100}
                    step={50}
                    value={mapHeight}
                    onChange={(e) => setMapHeight(Number(e.target.value) || 1000)}
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-[#CBD3E1] pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={withDemo}
                  onChange={(e) => setWithDemo(e.target.checked)}
                />
                Precargar distritos, bloques y caminos de ejemplo
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#2A3242]">
                <NeoButton
                  type="button"
                  variant="ghost"
                  onClick={() => setShowCreateModal(false)}
                >
                  Cancelar
                </NeoButton>
                <NeoButton type="submit" variant="primary" disabled={busy}>
                  Crear y abrir
                </NeoButton>
              </div>
            </form>
          </NeoCard>
        </div>
      )}
    </div>
  )
}
