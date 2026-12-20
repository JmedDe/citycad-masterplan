import { useEffect, useState } from 'react'
import { desktopApi } from '../api/bridge'
import type { BackdropPreset, IconKey } from '../types/masterplan'

const imageCache = new Map<string, HTMLImageElement>()

function loadImageSrc(src: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(src)
  if (cached && cached.complete) return Promise.resolve(cached)
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      imageCache.set(src, img)
      resolve(img)
    }
    img.onerror = reject
    img.src = src
  })
}

export function getIconUrl(key: Exclude<IconKey, ''>): string {
  return `./assets/icons/${key}.svg`
}

export function getBackdropUrl(preset: BackdropPreset): string | null {
  if (preset === 'ninguno' || preset === 'personalizado') return null
  return `./assets/backdrops/${preset}.png`
}

export function getSkinUrl(key: string): string {
  if (key === 'estepa_fria' || key === 'hormigon_brutalista' || key === 'niebla_nocturna') {
    return `./assets/backdrops/${key}.png`
  }
  return `./assets/skins/${key}.png`
}

export function useProjectIcons(): Record<string, HTMLImageElement> {
  const [icons, setIcons] = useState<Record<string, HTMLImageElement>>({})

  useEffect(() => {
    let active = true
    const keys: Array<Exclude<IconKey, ''>> = [
      'torre',
      'comercial',
      'residencial',
      'parque',
      'skate',
      'narrativa',
    ]
    Promise.all(
      keys.map(async (k) => {
        try {
          const img = await loadImageSrc(getIconUrl(k))
          return [k, img] as const
        } catch {
          return null
        }
      }),
    ).then((entries) => {
      if (!active) return
      const next: Record<string, HTMLImageElement> = {}
      for (const e of entries) {
        if (e) next[e[0]] = e[1]
      }
      setIcons(next)
    })
    return () => {
      active = false
    }
  }, [])

  return icons
}

export function useProjectSkins(): Record<string, HTMLImageElement> {
  const [skins, setSkins] = useState<Record<string, HTMLImageElement>>({})

  useEffect(() => {
    let active = true
    const keys = [
      'techo_torre',
      'techo_comercial',
      'techo_residencial',
      'techo_plaza',
      'techo_skate',
      'techo_servicio',
      'via_adoquin',
      'via_skate',
      'via_servicio',
      'estepa_fria',
      'hormigon_brutalista',
    ]
    Promise.all(
      keys.map(async (k) => {
        try {
          const img = await loadImageSrc(getSkinUrl(k))
          return [k, img] as const
        } catch {
          return null
        }
      }),
    ).then((entries) => {
      if (!active) return
      const next: Record<string, HTMLImageElement> = {}
      for (const e of entries) {
        if (e) next[e[0]] = e[1]
      }
      setSkins(next)
    })
    return () => {
      active = false
    }
  }, [])

  return skins
}

export function useBackdropImage(
  preset: BackdropPreset,
  projectPath: string | null,
  customRelPath: string,
  customDataUrl: string | null,
  onResolvedCustomDataUrl: (dataUrl: string) => void,
): HTMLImageElement | null {
  const [img, setImg] = useState<HTMLImageElement | null>(null)

  useEffect(() => {
    let cancelled = false

    const run = async () => {
      if (preset === 'ninguno') {
        if (!cancelled) setImg(null)
        return
      }
      if (preset === 'personalizado') {
        let src = customDataUrl
        if (!src && projectPath && customRelPath) {
          try {
            const res = await desktopApi.getProjectImageDataUrl(projectPath, customRelPath)
            src = res.data_url
            if (!cancelled) onResolvedCustomDataUrl(src)
          } catch {
            if (!cancelled) setImg(null)
            return
          }
        }
        if (!src) {
          if (!cancelled) setImg(null)
          return
        }
        try {
          const loaded = await loadImageSrc(src)
          if (!cancelled) setImg(loaded)
        } catch {
          if (!cancelled) setImg(null)
        }
        return
      }

      const url = getBackdropUrl(preset)
      if (!url) {
        if (!cancelled) setImg(null)
        return
      }
      try {
        const loaded = await loadImageSrc(url)
        if (!cancelled) setImg(loaded)
      } catch {
        if (!cancelled) setImg(null)
      }
    }

    run()
    return () => {
      cancelled = true
    }
  }, [preset, projectPath, customRelPath, customDataUrl, onResolvedCustomDataUrl])

  return img
}
