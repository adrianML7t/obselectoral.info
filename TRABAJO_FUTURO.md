# Trabajo futuro · Observatorio Electoral España

Este documento recoge las ampliaciones de datos reales y mejoras previstas sobre la base actual, que ya opera al 100% con datos oficiales del **23J 2023** (Infoelectoral + INE ADRH 2023 + INE Censo 2023).

## Base real ya integrada en producción

- **Escrutinio oficial 23J 2023 (Ministerio del Interior · Infoelectoral):**
  - 52 circunscripciones provinciales con reparto exacto de los 350 escaños del Congreso y voto CERA.
  - 8.131 municipios (`public/data/municipal_2023.json`).
  - 36.460 secciones censales particionadas por provincia (`public/data/sections/2023/{01..52}.json`).
- **Indicadores socioeconómicos reales 2023 (INE):**
  - Renta neta media por persona y por hogar (`Med-Mediana30824.csv`, ADRH 2023): 8.055 municipios y 36.345 secciones.
  - Tasa de paro (`66595.csv`, Censo Anual 2023): 52 provincias, 7.563 municipios y 35.841 secciones.
  - Porcentaje de trabajadores autónomos (`sit_profesional_70006.csv`, Censo Anual 2023): 52 provincias, 7.563 municipios y 35.841 secciones.

---

## 1. Activar la pestaña `Demografía del Votante (CIS)` con microdatos reales

La interfaz y el motor estadístico (ponderación `w`, calibración Raking IPF `rw`, intervalos al 95% con tamaño efectivo de Kish `n_eff`, matriz de transferencias y bloqueo automático con `n < 50`) ya están implementados. Actualmente la pestaña se oculta al visitante mientras `cis_ready` sea `false` en `public/data/manifest.json`.

- **Archivo necesario:** fichero de microdatos SPSS del **Estudio 3420 del CIS** (*Postelectoral Elecciones Generales 2023*), descargable con registro gratuito desde el catálogo del CIS en la pestaña *Microdatos / Datos* (`MD3420.zip` o `3420.sav`).
- **Nota:** el PDF `post2023-3420mar.pdf` solo incluye distribuciones marginales agregadas y no permite calcular cruces individuales ni transferencias sin fabricar datos.
- **Integración:** colocar `3420.sav` en `raw_data/cis/` y ejecutar `etl/ingest_cis.py` generando `public/data/cis_2023.json`, `public/data/cis_meta.json` y activando `cis_ready: true` en `manifest.json`. La pestaña aparecerá automáticamente en la barra superior.

---

## 2. Completar los 5 indicadores demográficos restantes del INE (Censo Anual 2023)

Los componentes de `Territorio y Barrios` y la ficha lateral detectan automáticamente las variables disponibles y las muestran en cuanto tienen datos reales. Para activar las 5 restantes se necesitan las tablas completas del INE exportadas con el botón **Descargar tabla completa -> CSV separado por ;** (evitando exportar solo las filas `Total` por defecto):

| Variables que desbloquea | Tabla del INE (Censo Anual 2023) | Motivo por el que los CSV actuales no se pudieron usar |
| :--- | :--- | :--- |
| `% jóvenes (18-29)`, `% mayores 65+`, `% mujeres` | Población por sexo y grupos de edad por sección censal (2023) | `censo68535.csv` solo contenía `Sexo = Total`, `Edad = Todas las edades` y nivel municipal. |
| `% estudios superiores` | Tabla `66753` (Nivel de formación alcanzado por sección censal, 2023) | `estudio_sexos_66753.csv` solo contenía la provincia `28 Madrid` y `Nivel de formación = Total`. |

- **Integración:** guardar los CSV completos en `raw_data/INE/`, añadir los parsers correspondientes en `etl/build_official_2023.py` (siguiendo el mismo patrón que `parse_ine_self_employed_2023`) y ejecutar `python etl/build_official_2023.py --skip-geo`.

---

## 3. Comparativa real entre dos elecciones (vuelcos y variación en puntos)

Actualmente solo está cargada una convocatoria real (`23J 2023`), por lo que el selector de convocatoria y los modos comparativos (`Δ pp` y vuelcos) permanecen ocultos para evitar ruido visual.

- **Opción a corto plazo (histórico real):** descargar los ZIP oficiales de Infoelectoral de **Noviembre 2019 (10N)** (`02201911_MESA.zip`) para activar comparativas reales `23J 2023 vs 10N 2019`.
- **Opción a futuro:** incorporar el escrutinio de las próximas elecciones generales cuando las publique el Ministerio del Interior.

---

## 4. Limpieza técnica opcional

- Retirar del repositorio el componente ya sin uso `src/components/TerritorialMap.tsx`, los archivos `public/data/geo/{01..52}.geojson` (si se mantiene definitivamente `Territorio y Barrios` sin mapa Leaflet) y las dependencias `leaflet` / `react-leaflet` de `package.json`.
