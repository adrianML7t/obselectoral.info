# Observatorio Electoral España · obselectoral.info

Aplicación web interactiva de periodismo de datos para explorar los resultados oficiales de las elecciones generales en España (**29N 2026** y **23J 2023**) cruzados con indicadores socioeconómicos oficiales del **INE** (renta neta por hogar y persona, tasa de paro y porcentaje de autónomos).

**Web en producción:** [https://www.obselectoral.info](https://www.obselectoral.info)

![Mapa interactivo de España en obselectoral.info](docs/screenshots/01-mapa-espana.png)

---

## Capturas de la aplicación

### 01 · Mapa de España y comparativa 29N vs 23J
Mapa SVG propio de las 52 circunscripciones con ficha provincial, cálculo del último escaño D'Hondt en juego y modo comparativo de crecimiento de voto por partido.

![Comparativa de crecimiento de voto 29N vs 23J](docs/screenshots/02-comparativa-29n-23j.png)

### 02 · Voto por situación socioeconómica (INE 2024)
Nube de puntos, barras por deciles (100%) y curvas sobre los 8.132 municipios (y 36.460 secciones censales en 23J) cruzados con renta neta por hogar/persona, tasa de paro y porcentaje de autónomos del INE.

![Voto por situación socioeconómica en los 8.132 municipios](docs/screenshots/03-voto-situacion.png)

### 03 · Simulador de abstención y voto en blanco
Simulación contrafactual D'Hondt en las 52 provincias (Abstención + Blanco, Solo Abstención y Solo Voto en blanco), impacto por partido y sección sobre Escaños en Blanco (EB).

![Simulador D'Hondt de abstención y voto en blanco](docs/screenshots/04-abstencion-blanco.png)

---

## Qué incluye la aplicación

Toda la aplicación funciona sobre **datos 100% oficiales** (sin datos sintéticos) preprocesados mediante un pipeline reproducible en Python y servidos como JSON estáticos en Vercel Edge CDN:

1. **01 · Mapa de España (`ProvincesMapView` + `SpainProvinceMap`):**
   - Mapa SVG interactivo de las **52 circunscripciones** (50 provincias + Ceuta y Melilla, con Canarias integrada) sin librerías pesadas de mapas.
   - Reparto exacto de los **350 escaños del Congreso** (ley D'Hondt con barrera legal del 3%) y cálculo del último escaño en juego en cada provincia.
   - Modo comparativo **29N vs 23J** centrado en el crecimiento de voto por partido (`Todos` o por partido concreto), con bloqueo automático de las pestañas no comparativas.
2. **02 · Voto por situación (`TerritorialView`):**
   - Cruce de los **8.132 municipios** (29N 2026 y 23J 2023) y **36.460 secciones censales** (23J 2023) con el Atlas de Distribución de Renta de los Hogares (**ADRH 2024**) y los indicadores censales de paro y empleo autónomo del **INE**.
   - Tres vistas intercambiables sin depender de elegir un partido: **Nube de puntos**, **Barras 100%** por deciles y **Curvas** de tendencia, además de dispersión con regresión ponderada por censo al pulsar cualquier partido.
   - Tabla de brecha entre el 25% de unidades con mayor renta y el 25% con menor renta, buscador instantáneo por municipio o código `CUSEC` y ficha detallada inline (sin pop-ups invasivos en móvil).
3. **03 · Abstención y Blanco (`AbstentionView`):**
   - Contabilidad oficial de abstención, voto en blanco y voto nulo en las 52 circunscripciones.
   - Simulador contrafactual D'Hondt en 3 escenarios (**Abstención + Blanco**, **Solo Abstención** y **Solo Voto en blanco**) para ver cuántos escaños quedarían vacíos y a qué partidos restarían representación.
   - Bloque **«¿Sabías que?»** sobre **Escaños en Blanco (EB)** con sus resultados oficiales exactos en el 29N 2026 (`14.097` votos) y 23J 2023 (`8.448` votos).
4. **04 · Fuentes y Metodología (`MethodologyView`):**
   - Enlaces directos a todas las fuentes oficiales del Ministerio del Interior e INE, fórmulas aplicadas y separación metodológica estricta entre análisis territorial agregado y encuesta individual (CIS, desactivada en producción mientras no se carguen microdatos reales).

---

## Arquitectura y decisiones técnicas

- **Frontend:** React 18, TypeScript estricto, Tailwind CSS, Vite y Recharts.
- **Rendimiento y optimización en Vercel:**
  - *Code-splitting* con `React.lazy()` y `<Suspense>` para las vistas con gráficos pesados (`TerritorialView`, `AbstentionView`, `DemographicView`), reduciendo el JavaScript inicial de la portada en un 64% gzip.
  - Listeners pasivos (`{ passive: true }`), `sourcemap: false` en producción y caché diferenciada en `vercel.json` (`immutable` para `/assets/*`, `s-maxage=86400` para `/data/*` versionados con `?v=` y `s-maxage=60` para `/data/manifest.json`).
  - Cabeceras estrictas de seguridad HTTP: `Content-Security-Policy`, `Strict-Transport-Security`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `X-Frame-Options`, `X-Content-Type-Options` y `Referrer-Policy`.
- **Pipeline ETL en Python (`etl/`):**
  - Extracción del escrutinio provisional 29N 2026 directamente desde el informe PDF oficial del Ministerio del Interior (`1.898` páginas) mediante lectura vectorial por coordenadas con `pypdf` y procesamiento paralelo (cero OCR, `8.132/8.132` municipios conciliados y `350/350` escaños verificados).
  - Ingesta oficial de ficheros `.DAT` de Infoelectoral 23J 2023 (mesas, municipios y 36.460 secciones censales) y cruce exacto por código INE (`CUMUN` / `CUSEC`) con ADRH y Censo Anual del INE.

---

## Estructura del proyecto

```text
.
├── index.html              # Metadatos SEO / Open Graph y entrada Vite
├── vercel.json             # Rewrites SPA, cabeceras de seguridad y caché Edge CDN
├── vite.config.ts          # Configuración de build, manualChunks y Vitest
├── DESIGN.md               # Guía editorial, tipografía y paleta de contraste
├── TRABAJO_FUTURO.md       # Hoja de ruta (CIS 3420, nuevas tablas INE)
├── src/
│   ├── App.tsx             # Enrutado por pestañas, carga diferida y estado global
│   ├── components/         # Mapa SVG, gráficas, cabecera, portada, guías rápidas
│   ├── constants/          # Partidos, colores oficiales, variables INE y silueta SVG
│   ├── lib/                # dataLoader con caché estricta, D'Hondt, regresión y raking
│   ├── types/              # Tipos TypeScript del dominio electoral
│   └── views/              # Las 4 vistas principales + vista CIS preparada
├── public/data/            # Datasets oficiales procesados listos para servir
├── etl/                    # Scripts Python de ingesta oficial (Infoelectoral, PDF 29N, INE, CIS)
└── tests/                  # Suite pytest del pipeline ETL y validación de esquemas
```

---

## Desarrollo local y pruebas

### Requisitos
- Node.js 20+
- Python 3.11+ (solo si deseas re-ejecutar el pipeline ETL en local)

### Frontend
```bash
npm install
npm run dev              # Servidor local de desarrollo
npm run typecheck        # Comprobación estricta de TypeScript (tsc --noEmit)
npx vitest run           # Suite de pruebas unitarias e integración (21 tests)
npm run build            # Compilación de producción en dist/
```

### Pipeline ETL y validación de datos (local)
```bash
pip install -r etl/requirements.txt
pytest tests/test_etl.py
```

Los scripts principales en `etl/` son:
- `etl/ingest_2023.py`: procesa los ficheros oficiales `.DAT` de Infoelectoral 23J 2023 y cruza con INE.
- `etl/ingest_2026_provisional_pdf.py`: parsea por coordenadas el PDF oficial provisional del 29N 2026 (`provinces_2026.json` y `municipal_2026.json`).
- `etl/enrich_2026_ine_2024.py`: enriquece los datasets 2026 con las últimas series publicadas por el INE (ADRH 2024, paro y situación profesional 2024).
- `etl/ingest_cis.py`: preparado para ingestar microdatos `.sav` del CIS con calibración Raking (IPF) y guardrails muestrales (`n < 50`).

---

## Fuentes oficiales

- **Ministerio del Interior (Infoelectoral):** resultados definitivos de Elecciones Generales 23J 2023 e informe provisional oficial del 29N 2026.
- **Instituto Nacional de Estadística (INE):** Atlas de Distribución de Renta de los Hogares (ADRH, tabla `30824`), relación con la actividad / paro (`66595`) y situación profesional / autónomos (`70006`).
- **Instituto Geográfico Nacional (IGN):** cartografía provincial de España simplificada a SVG ligero.

---

## Autor

**Adrián Martínez López**
