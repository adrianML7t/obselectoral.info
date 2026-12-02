# DESIGN.md: Observatorio Electoral España 29N (Mesa de Redacción)

## Dirección Editorial y Carácter

**Design Read:** Especial interactivo de periodismo de datos electoral (referencia de lenguaje: prensa de datos europea, mesas electorales impresas llevadas a web), para lectores informados, periodistas y politólogos en España. Diales **ENERGY 2 / RHYTHM 3 / MOTION 1**.

- **ENERGY 2 (Editorial con presencia):** titulares grandes en serif (`Newsreader`), cifras protagonistas a escala de portada (`32px-40px`), banda proporcional de reparto de voto en tiempo real y un único acento deliberado rojo prensa (`#B91C1C`).
- **RHYTHM 3 (Composición variada por contenido, cero tarjetas clonadas):** cabecera de periódico con doble filete negro, bloque de portada editorial con cinta de partidos y cifras sin cajas clonadas, lámina asimétrica 7/5 (mapa protagonista + gráfico de dispersión estilo prensa impresa) y tabla analítica con filetes horizontales finos.
- **MOTION 1 (Solo transiciones funcionales):** feedback inmediato de hover/active, desplazamiento del mapa y apertura del dossier lateral; cero animaciones decorativas y soporte total para `prefers-reduced-motion: reduce`.

## Motivos de Identidad (anti-plantilla SaaS)

1. **Cabecera de periódico con doble filete (`double-rule`):** barra superior fina de edición y fase en tinta oscura, seguida de titular serif amplio y navegación por pestañas con filete inferior rojo prensa (`#B91C1C`), sin iconos de app inventados ni píldoras flotantes.
2. **Geometría arquitectónica de imprenta (`0px` a `2px` en paneles y tablas):** elimina la apariencia de dashboard genérico de tarjetas `rounded-xl` apiladas. Las secciones se articulan mediante espacio en blanco estructural y filetes negros/grises (`#0F172A`, `#CBD5E1`, `#E2E8F0`).
3. **Austeridad iconográfica (R-04):** sin spam de iconos Lucide junto a cada título o desplegable. Los iconos solo permanecen cuando cumplen una función operativa insustituible (cerrar panel, lupa de búsqueda, desplegar nota, candado de muestra bloqueada).
4. **Aviso de bloqueo estadístico tramado:** cuando `n < 50` en la Vista CIS, se presenta como una ficha estadística embargada con trama diagonal sutil y advertencia tipográfica clara.

## Tipografía (R-06)

- **Titulares y cifras de portada:** `Newsreader` (serif editorial con itálica para entradillas).
- **Cuerpo, tablas y controles:** `IBM Plex Sans` (legibilidad institucional en texto denso).
- **Códigos INE (`CUSEC`/`CUMUN`), porcentajes e IC 95%:** `IBM Plex Mono` con `font-variant-numeric: tabular-nums`.

## Paleta Verificada por `contrast-check.py` (R-25, R-29)

- **Lienzo y superficies:** `#F8FAFC` (fondo editorial de especificación), `#FFFFFF` (láminas de mapa/gráfico y cabecera), `#0F172A` (tinta principal, `17.06:1`), `#475569` (texto secundario, `7.58:1`).
- **Acento editorial único:** rojo prensa `#B91C1C` (`6.47:1` sobre blanco, `6.18:1` sobre `#F8FAFC`), reservado a la pestaña activa, la línea de edición y avisos clave.
- **Paleta oficial de partidos:** colores exactos de la especificación electoral con tinta verificada >= 4.5:1 (`#000000` sobre `#1D84CE` = `5.24:1`).
- **Semáforo muestral CIS:** `#065F46` (`7.68:1`), `#92400E` (`7.09:1`), `#9F1239` (`8.02:1`).
