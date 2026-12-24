"""The cast lettering on the engine, as outlines from the site's own font (Archivo, SIL Open Font License).
python letters.py out.json 'DOHC 16-VALVE' 'mazda' ...      sizes are in font units: see 'cap' and 'x'"""
import sys, json
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.basePen import decomposeQuadraticSegment

FONT = Path(__file__).resolve().parents[3] / 'src/fonts/archivo.woff2'
font = instantiateVariableFont(TTFont(FONT), {'wght': 700, 'wdth': 125})   # bold and wide, like cast letters
glyphs, cmap = font.getGlyphSet(), font.getBestCmap()
out = {'em': font['head'].unitsPerEm, 'cap': font['OS/2'].sCapHeight, 'x': font['OS/2'].sxHeight, 'texts': {}}
for text in sys.argv[2:]:
    left, ops = 0, []
    for ch in text:
        glyph = glyphs[cmap[ord(ch)]]
        pen = DecomposingRecordingPen(glyphs)
        glyph.draw(pen)
        for op, args in pen.value:
            if op == 'qCurveTo' and args[-1] is None:      # a contour of only off-curve points: start it at the middle of its last two
                args = list(args[:-1])
                start = ((args[-1][0] + args[0][0]) / 2, (args[-1][1] + args[0][1]) / 2)
                ops.append(['M', start[0] + left, start[1]])
                args = args + [start]
            pts = [(x + left, y) for x, y in args]
            if op == 'moveTo': ops.append(['M', *pts[0]])
            elif op == 'lineTo': ops.append(['L', *pts[0]])
            elif op == 'qCurveTo': ops += [['Q', *c, *p] for c, p in decomposeQuadraticSegment(pts)]
            elif op == 'curveTo': ops.append(['C', *pts[0], *pts[1], *pts[2]])
            elif op in ('closePath', 'endPath'): ops.append(['Z'])
        left += glyph.width
    out['texts'][text] = {'ops': [[o[0], *[round(v, 2) for v in o[1:]]] for o in ops], 'width': left}
Path(sys.argv[1]).write_text(json.dumps(out, separators=(',', ':')))
