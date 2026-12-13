# DESIGN.md — MyL Deckbuilder (Carbón Neutro Minimalista)

Guía visual y contrato de calidad destilado de `anti-ui-slop`, `impeccable` y `web-design-guidelines` (Vercel). Sin relleno: solo reglas accionables para mantener una interfaz profesional y libre de clichés de IA.

## 1. Dirección Estética: Carbón Neutro Minimalista (estilo Linear / Moxfield)

- **Superficies (neutro carbón, sin tinte azulado `slate`):**
  - Canvas base: `#0B0B0D` (`--bg-canvas`)
  - Superficie 1 (paneles, sidebars, barras): `#121215` (`--bg-surface-1`)
  - Superficie 2 (tarjetas, inputs, hover): `#19191E` (`--bg-surface-2`)
  - Superficie 3 (elevación activa, botones secundarios): `#222228` (`--bg-surface-3`)
- **Bordes (crisp `1px`, nunca sombras difusas):**
  - Sutil: `#23232A` (`--border-subtle`)
  - Fuerte / foco neutro: `#34343E` (`--border-strong`)
- **Texto (alto contraste WCAG AA):**
  - Primario: `#F4F4F6` (`--text-primary`)
  - Secundario: `#A1A1AA` (`--text-secondary`)
  - Terciario / metadatos: `#71717A` (`--text-muted`)
- **Acento único y semántica:**
  - Acento primario (reservado estrictamente para CTA principal, tab activo y foco): Ámbar sobrio `#E5A93B` (`--accent`)
  - Estados semánticos: Éxito `#22C55E`, Advertencia `#F59E0B`, Peligro `#EF4444`, Info `#38BDF8` (solo en indicadores de estado reales, nunca decorativos).

## 2. Tipografía y Números

- **UI / Cuerpo:** `"Plus Jakarta Sans", system-ui, sans-serif` (limpia, moderna, distinta al default `Inter`).
- **Datos / Contadores / Probabilidades:** `"JetBrains Mono", ui-monospace, monospace` + **`tabular-nums`** obligatorio en todo número (`50/50`, costes, fuerza, porcentajes, fechas).
- **Display (opcional y muy dosificado):** `"Cinzel", Georgia, serif` solo para el título de marca principal, nunca en encabezados de tabla o tarjetas.

## 3. Reglas Anti-AI-Slop (Prohibiciones Estrictas)

1. **Cero gradientes decorativos** (`from-indigo-500 to-purple-600`, texto con gradiente, halos luminosos de fondo).
2. **Cero glassmorphism en paneles normales** (`backdrop-blur` permitido únicamente en el telón de fondo de un modal abierto).
3. **Cero sopa de cajas anidadas:** usar divisores `1px` (`border-b`, `border-r`) y diferencia tonal de superficies en lugar de encerrar cada subsección en un `rounded-2xl` dentro de otro `rounded-2xl`. Radios sobrios: `6px–10px` (`rounded-md` / `rounded-lg`).
4. **Cero confetti de pills/badges:** solo indicadores funcionales (legalidad, copia `3/3`, velocidad `respuesta`, severidad de diagnóstico). Nunca etiquetas decorativas ni micro-subtítulos obvios ("Crear, editar y analizar").
5. **Iconografía funcional únicamente:** los iconos acompañan botones, navegación o alertas de estado; no decorar cada título de sección con un icono.
6. **Micro-transiciones específicas:** usar `transition-colors duration-150` o `transition-transform duration-150`, nunca `transition-all duration-300`.

## 4. Contrato de Interacción, Accesibilidad y 6 Estados

- **Cobertura de 6 estados en toda vista de datos:**
  1. `Loading`: skeleton con la geometría real del contenido.
  2. `Empty`: explicación clara + acción primaria directa.
  3. `Error`: mensaje legible + botón de reintento.
  4. `Success`: jerarquía limpia y densa sin desperdicio de viewport.
  5. `Disabled / Límite alcanzado`: cartas en `3/3` o `1/1` atenuadas (`opacity-50`) sin romper el layout.
  6. `Overflow`: `truncate` / `min-w-0` y scroll independiente por panel (en split-view, cada panel scrollea sin arrastrar al otro).
- **Accesibilidad:** `:focus-visible` con anillo nítido (`ring-2 ring-[#E5A93B]/70`), `Escape` para cerrar modales, targets táctiles cómodos (`>= 32px` en desktop denso, `>= 40px` en móvil), y alternativa de clic/teclado para cada acción de Drag & Drop.
