# CityCad Masterplan

English | [Español](README.es.md)

A Windows desktop tool for sketching, organizing, and editing 2D city masterplans and game maps in real meters.

I originally built this for my own workflow — I wanted basic CAD precision tailored for iterating districts, walkways, green areas, and visual references without fighting giant monolithic files or tying maps directly to a game engine. Sharing it in case someone else finds it useful.

This is not a commercial product and has no fixed maintenance schedule.

![CityCad Masterplan Welcome Screen](docs/screenshots/welcome.jpg)

![CityCad Masterplan 2D Editor](docs/screenshots/editor.jpg)

## Download Executable (Windows)

If you just want to try it without installing Python or Node.js, grab the `.zip` from [Releases](https://github.com/JmedDe/citycad-masterplan/releases/latest):

1. Download `CityCadMasterplan-v1.1.0-win64.zip`.
2. Extract the folder anywhere you like.
3. Run `CityCadMasterplan.exe` (only requires Microsoft Edge WebView2, preinstalled on Windows 11).

## What It Includes

- **2D drawing & editing in real meters:** districts (with nested hierarchy and automatic parent cutout), buildings (rectangle, polygon, circle/ellipse up to 96 sides, courtyard, and ring), paths/closed loops, landscape/water zones, and POIs.
- **CAD-style precision:** configurable OSNAP (endpoint, midpoint, center, perpendicular, intersection, extension, parallel, etc.), `F11` tracking, `F8` Ortho, cursor dynamic input (`DYNMODE`), custom CAD crosshair, boolean operations (`Shapely`), window/crossing selection, and pure base-point `MOVE`.
- **Program ≠ Data separation:** each project lives in its own folder with modular files (`index.json`, `distritos/<ID>/meta.json`, `geometria.json`, `notas.md`, `red_vial/caminos.json`, `entorno/`, `narrativa/`, `catalogo_sellos.json`). Incremental saving only writes modified files.
- **Visuals & inspection:** procedural skins for roofs, paths, parks, water, fountains, and plazas; crisp SVG architectural icons; quick view modes (`Atmospheric`, `Zoning`, `Heights`, `Mobility`, `Tension`, `Phases`, `Assets`).
- **Bilingual UI (`ES | EN`):** switch between Spanish and English live from the top title bar (persisted locally).
- **Interoperability:** selective `.dxf` layer auditing/import (`ezdxf`), A/B versions with autosave, and export to `DXF`, `SVG`, `GeoJSON`, and `PNG` (with synced `index.json`).
- **Custom desktop chrome:** frameless Windows app (`pywebview` + WebView2) with a custom brutalist title bar.

## Requirements (running from source)

- **Windows 10 / 11** with Microsoft Edge WebView2 Runtime (included in Windows 11).
- **Python 3.11+** (tested on 3.13).
- **Node.js 18+** and `npm` (to build the frontend).

## Run Locally

```powershell
# 1. Python environment
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt

# 2. Frontend (React + TypeScript + Vite + Konva)
cd frontend
npm install
npm run build
cd ..

# 3. Launch the app
.\.venv\Scripts\python backend\main.py
```

To run backend tests:

```powershell
.\.venv\Scripts\python -m pytest tests -v
```

## Build the Executable (.exe)

The build script compiles the frontend, runs `pytest`, and packages the app with PyInstaller into `dist/CityCadMasterplan/CityCadMasterplan.exe`:

```powershell
.\scripts\build_exe.ps1
```

## Project Layout

```text
backend/        pywebview API, modular persistence, CAD ops, DXF & exporters
frontend/       React, TypeScript, Konva, Zustand, SVG icons, i18n & styles
assets/         App icon (.ico / .png)
docs/           Screenshots
scripts/        Dev and EXE build scripts
tests/          Backend unit tests (pytest)
```

## License

[PolyForm Noncommercial License 1.0.0](LICENSE) — free for personal, educational, and noncommercial use with attribution to **JmedDe**. Maps and projects you create using this software are 100% yours; selling or commercially redistributing the software itself is not permitted without explicit permission.
