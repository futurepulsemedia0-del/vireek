/* Vireek hand-drawn mark. Colours follow the design tokens (fallbacks = the sketch design's dark-theme values). */
.vks{overflow:visible;display:block;flex:none;--vks-ink:rgb(var(--text-primary,250 247 242));--vks-clay:rgb(var(--accent-graphic,217 115 90));--vks-echo:#8a5242}
.vks[data-interactive]{cursor:pointer;touch-action:manipulation}
.vks[data-interactive]:focus-visible{outline:2px solid var(--vks-clay);outline-offset:6px;border-radius:8px}
.vks-echo,.vks-sketch,.vks-main{fill:none;stroke-linecap:round;stroke-linejoin:round}
.vks-main{stroke:var(--vks-ink)}
.vks-echo{stroke:var(--vks-echo);opacity:.7}
.vks-sketch{stroke:var(--vks-clay)}
.vks-ring{fill:none;stroke:var(--vks-clay);stroke-width:2}
.vks-link{fill:none;stroke:var(--vks-clay);stroke-width:2.2;stroke-linecap:round}
.vks-dot{fill:var(--vks-clay)}
