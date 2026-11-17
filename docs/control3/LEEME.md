# Informe del Control 3

- `informe_control3.pdf`: informe listo para entregar (5 secciones del enunciado).
- `main.tex`: fuente LaTeX (se compila en Overleaf; usa `babel` en español). Incluye `tablas.tex` e `img/`.
- `tablas.tex` y `calculos.json`: **se generan** con `cd backend && npm run control3:calcular`; no se editan a mano.
- `img/arquitectura_tb.png`: diagrama de arquitectura (fuente Mermaid en `img/arquitectura_tb.mmd`; la versión horizontal está en `docs/diagramas/`).

Para cambiar un supuesto (por ejemplo, las sesiones por usuario o el tamaño de la miniatura), edita `SUPUESTOS` en `backend/scripts/control3-calcular.js`, vuelve a ejecutar el comando y recompila `main.tex`. Los textos del informe que citan cifras deben revisarse a mano después de cambiar un supuesto.
