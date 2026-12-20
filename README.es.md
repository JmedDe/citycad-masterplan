# CityCad Masterplan

[English](README.md) | Español

Herramienta de escritorio (Windows) para bocetar, organizar y editar masterplans 2D de ciudades y mapas de videojuegos en metros reales.

La hice originalmente para mi propio flujo de trabajo —necesitaba algo con la precisión básica de un CAD, pero pensado para iterar distritos, caminos, zonas verdes y referencias visuales sin pelearme con archivos gigantes ni depender del motor de juego—. La comparto por si a alguien más le resulta útil.

No es un producto comercial ni tiene un calendario de mantenimiento activo.

![Pantalla de inicio de CityCad Masterplan](docs/screenshots/welcome.jpg)

![Editor 2D de CityCad Masterplan](docs/screenshots/editor.jpg)

## Descargar ejecutable (Windows)

Si solo quieres probarla sin instalar Python ni Node.js, descarga el `.zip` desde [Releases](https://github.com/JmedDe/citycad-masterplan/releases/latest):

1. Descarga `CityCadMasterplan-v1.1.0-win64.zip`.
2. Descomprime la carpeta donde prefieras.
3. Abre `CityCadMasterplan.exe` (solo requiere Microsoft Edge WebView2, incluido en Windows 11).

## Qué incluye

- **Dibujo y edición 2D en metros reales:** distritos (con jerarquía anidada y recorte automático), edificios (rectángulo, polígono, círculo/elipse de hasta 96 lados, patio y anillo), caminos/circuitos cerrados, zonas de entorno/agua y POIs.
- **Precisión estilo CAD:** OSNAP configurable (extremo, punto medio, centro, perpendicular, intersección, extensión, paralela, etc.), tracking `F11`, Orto `F8`, entrada dinámica junto al cursor (`DYNMODE`), puntero CAD propio, operaciones booleanas (`Shapely`), selección por ventana/cruce y comando `MOVER` por punto base.
- **Separación Programa ≠ Datos:** cada proyecto vive en su propia carpeta con archivos modulares (`index.json`, `distritos/<ID>/meta.json`, `geometria.json`, `notas.md`, `red_vial/caminos.json`, `entorno/`, `narrativa/`, `catalogo_sellos.json`). Guardado incremental que solo toca los archivos modificados.
- **Visuales e inspección:** skins procedurales para techos, caminos, parques, agua, fuentes y plazas; iconos vectoriales SVG; modos de vista rápidos (`Atmosférico`, `Zonificación`, `Alturas`, `Movilidad`, `Tensión`, `Fases`, `Activos`).
- **Interfaz bilingüe (`ES | EN`):** cambia entre español e inglés en vivo desde la barra superior (se recuerda localmente).
- **Interoperabilidad:** importación/auditoría selectiva de `.dxf` por capas (`ezdxf`), versiones A/B con autoguardado y exportación a `DXF`, `SVG`, `GeoJSON` y `PNG` (con `index.json` sincronizado).
- **Interfaz de escritorio:** ventana sin marco nativo de Windows (`pywebview` + WebView2) con barra de título propia.

## Requisitos (si ejecutas desde el código)

- **Windows 10 / 11** con Microsoft Edge WebView2 Runtime (incluido por defecto en Windows 11).
- **Python 3.11+** (probado en 3.13).
- **Node.js 18+** y `npm` (para compilar el frontend).

## Ejecutar en local

```powershell
# 1. Entorno Python
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt

# 2. Frontend (React + TypeScript + Vite + Konva)
cd frontend
npm install
npm run build
cd ..

# 3. Abrir la aplicación
.\.venv\Scripts\python backend\main.py
```

Para correr las pruebas del backend:

```powershell
.\.venv\Scripts\python -m pytest tests -v
```

## Compilar el ejecutable (.exe)

El script compila el frontend, ejecuta `pytest` y empaqueta la aplicación con PyInstaller en `dist/CityCadMasterplan/CityCadMasterplan.exe`:

```powershell
.\scripts\build_exe.ps1
```

## Estructura principal

```text
backend/        API pywebview, persistencia modular, ops CAD, DXF y exportadores
frontend/       React, TypeScript, Konva, Zustand, iconos SVG, i18n y estilos
assets/         Icono de la aplicación (.ico / .png)
docs/           Capturas de pantalla
scripts/        Scripts de desarrollo y build del ejecutable
tests/          Pruebas unitarias de backend (pytest)
```

## Licencia

[PolyForm Noncommercial License 1.0.0](LICENSE) — uso personal, educativo y no comercial permitido conservando la atribución a **JmedDe**. Los mapas y proyectos que diseñes usando el programa son 100% tuyos; no se permite vender ni redistribuir comercialmente el software sin permiso expreso.
