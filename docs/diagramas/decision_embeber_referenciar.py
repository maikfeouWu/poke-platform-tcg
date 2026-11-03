#!/usr/bin/env python3
"""Dibuja el árbol de decisión «embeber, referenciar o copiar» de docs/MODELO_NOSQL.md.

    python3 decision_embeber_referenciar.py        ->  decision_embeber_referenciar.png

Requiere matplotlib. El tamaño (16 cm de ancho) es el del texto del informe, así que las
letras salen a unos 8 pt cuando la figura se incluye a ancho completo.
"""
import os
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch

W, H = 6.4, 4.35                      # pulgadas (= unidades de los ejes)
TINTA = '#1E1030'
LINEA = '#3B2358'
PALETA = {
    'pregunta': ('#FFFFFF', LINEA),
    'embeber': ('#D6F0EC', '#177568'),
    'referenciar': ('#EFE6F8', '#733C9E'),
    'extendida': ('#FFF3CD', '#B38A00'),
}

fig = plt.figure(figsize=(W, H), dpi=300)
ax = fig.add_axes([0, 0, 1, 1])
ax.set_xlim(0, W)
ax.set_ylim(0, H)
ax.axis('off')
plt.rcParams['font.family'] = ['Liberation Sans', 'DejaVu Sans']


def caja(x, y, w, h, tipo, titulo=None, texto='', tam=7.4, tam_titulo=7.9):
    fc, ec = PALETA[tipo]
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle='round,pad=0,rounding_size=0.06',
                                fc=fc, ec=ec, lw=1.3, zorder=3))
    if titulo:
        n = texto.count('\n') + 1 if texto else 0
        ax.text(x + w / 2, y + h - 0.12, titulo, ha='center', va='top', fontsize=tam_titulo,
                fontweight='bold', color=TINTA, zorder=4)
        if texto:
            ax.text(x + w / 2, y + h - 0.30, texto, ha='center', va='top', fontsize=tam, color=TINTA,
                    zorder=4, linespacing=1.25)
    else:
        ax.text(x + w / 2, y + h / 2, texto, ha='center', va='center', fontsize=tam, color=TINTA,
                zorder=4, linespacing=1.25)
    return (x, y, w, h)


def flecha(puntos, etiqueta=None, pos_etiqueta=None):
    """Línea con codos: lista de puntos; la última tramo lleva punta de flecha."""
    for a, b in zip(puntos[:-2], puntos[1:-1]):
        ax.plot([a[0], b[0]], [a[1], b[1]], color=LINEA, lw=1.2, zorder=2, solid_capstyle='round')
    ax.add_patch(FancyArrowPatch(puntos[-2], puntos[-1], arrowstyle='-|>', mutation_scale=9,
                                 color=LINEA, lw=1.2, zorder=2, shrinkA=0, shrinkB=0))
    if etiqueta:
        x, y = pos_etiqueta
        ax.text(x, y, etiqueta, ha='center', va='center', fontsize=7.2, fontweight='bold', color=LINEA, zorder=5,
                bbox=dict(boxstyle='round,pad=0.12', fc='white', ec='none'))


# --- fila 1: las tres preguntas -------------------------------------------------------------
Y1, H1 = 3.60, 0.62
q1 = caja(0.10, Y1, 1.80, H1, 'pregunta', texto='1. ¿Se leen juntos en las\nconsultas principales?')
q2 = caja(2.30, Y1, 1.80, H1, 'pregunta', texto='2. ¿El lado «muchos» crece\nsin tope o es muy grande?')
q3 = caja(4.50, Y1, 1.80, H1, 'pregunta', texto='3. ¿Cambia seguido?\n(precio, stock, nombre...)')
ym = Y1 + H1 / 2
flecha([(1.90, ym), (2.30, ym)], 'Sí', (2.10, ym + 0.17))
flecha([(4.10, ym), (4.50, ym)], 'No', (4.30, ym + 0.17))

# --- fila 2: resultados REFERENCIAR / EMBEBER -----------------------------------------------
Y2, H2 = 2.38, 0.70
ref = caja(0.10, Y2, 4.00, H2, 'referenciar', 'REFERENCIAR',
           'Colección propia y se guarda el id del otro lado.\nEjemplos: usuarios, productos, expansiones.')
emb = caja(4.50, Y2, 1.80, H2, 'embeber', 'EMBEBER',
           'Subdocumento o arreglo con tope.\nEj.: líneas de la orden (máx. 50).', tam=7.0)
YM = (Y1 + Y2 + H2) / 2
flecha([(1.00, Y1), (1.00, Y2 + H2)], 'No', (1.00, YM))
flecha([(3.20, Y1), (3.20, Y2 + H2)], 'Sí', (3.20, YM))
flecha([(5.40, Y1), (5.40, Y2 + H2)], 'No', (5.40, YM))
# Q3 «Sí»: baja por el borde izquierdo de Q3 y entra a REFERENCIAR por arriba
flecha([(4.62, Y1), (4.62, YM + 0.06), (3.78, YM + 0.06), (3.78, Y2 + H2)], 'Sí', (4.20, YM + 0.06))

# --- fila 3: pregunta 4 ----------------------------------------------------------------------
Y3, H3 = 1.38, 0.62
q4 = caja(0.40, Y3, 3.40, H3, 'pregunta',
          texto='4. ¿Una pantalla muestra siempre 1 a 3 campos del otro\nlado, y casi no cambian o deben quedar congelados?')
flecha([(2.10, Y2), (2.10, Y3 + H3)])

# --- fila 4: referencia extendida / solo el id -----------------------------------------------
Y4, H4 = 0.08, 0.98
ext = caja(0.10, Y4, 2.00, H4, 'extendida', 'REFERENCIA EXTENDIDA',
           'id + copia de esos pocos campos.\nEj.: expansion.nombre_set,\ncliente, nombre y precio\nde cada línea.', tam=7.0, tam_titulo=7.3)
sid = caja(2.30, Y4, 1.80, H4, 'referenciar', 'SOLO EL ID',
           'Se lee siempre desde\nla colección de origen.\nEj.: precio_actual\ny stock.', tam=7.0)
flecha([(1.10, Y3), (1.10, Y4 + H4)], 'Sí', (1.10, (Y3 + Y4 + H4) / 2))
flecha([(3.20, Y3), (3.20, Y4 + H4)], 'No', (3.20, (Y3 + Y4 + H4) / 2))

# --- leyenda (esquina inferior derecha) -------------------------------------------------------
ax.text(4.50, 1.58, 'Cómo leerlo', ha='left', va='top', fontsize=7.6, fontweight='bold', color=TINTA)
y = 1.30
for tipo, rotulo in [('embeber', 'se guarda dentro del documento'),
                     ('referenciar', 'documento aparte, unido por id'),
                     ('extendida', 'id + copia de pocos campos')]:
    fc, ec = PALETA[tipo]
    ax.add_patch(FancyBboxPatch((4.50, y - 0.13), 0.22, 0.17, boxstyle='round,pad=0,rounding_size=0.03',
                                fc=fc, ec=ec, lw=1.1, zorder=3))
    ax.text(4.80, y - 0.045, rotulo, ha='left', va='center', fontsize=6.9, color=TINTA)
    y -= 0.27
ax.text(4.50, y - 0.02, 'Se responde para cada relación\ndel modelo relacional.', ha='left', va='top',
        fontsize=6.9, color=LINEA, style='italic', linespacing=1.25)

salida = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'decision_embeber_referenciar.png')
fig.savefig(salida, dpi=300, facecolor='white')
print(salida)
