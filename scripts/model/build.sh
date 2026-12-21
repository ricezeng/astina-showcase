#!/bin/zsh
# Builds the 3D car from the shapes in parts/ and data/ into public/models/astina.glb.
# See README.md for what to install first.
#   ./build.sh            everything
#   ./build.sh rear       only the parts that changed, then put the car together again
set -e
cd "${0:a:h}"
python=${PYTHON:-.venv/bin/python}
all=(shell trim front rear misc under wheel cabin)
mkdir -p work

# The body surface is worked out once and kept. The parts then run four at a time.
$python -c 'import sys; sys.path.insert(0, "parts"); import geo; geo.corner_chart()' > /dev/null
print -l ${@:-$all} | xargs -P 4 -I{} sh -c "$python parts/{}.py > work/{}.log 2>&1 || { echo 'parts/{}.py failed:'; tail -5 work/{}.log; exit 1; }"
# Details that follow other parts (the heater lines follow the rear glass) come after them.
$python parts/detail.py > work/detail.log 2>&1 || { echo 'parts/detail.py failed:'; tail -5 work/detail.log; exit 1; }

# Put together, shade, name and place the parts, then compress.
$python parts/glb.py work/car.glb shell.pkl trim.pkl front.pkl frontc.pkl:whole rear.pkl rearc.pkl:whole \
  misc.pkl miscc.pkl:whole under.pkl underc.pkl:whole detail.pkl cabin.pkl cabinc.pkl:whole \
  wheel.pkl:at=.002,.814,.287:name=wheelF:turn wheel.pkl:at=2.604,.808,.288:name=wheelR:turn \
  brake.pkl:at=.002,.814,.287:name=brakeF brake.pkl:at=2.604,.808,.288:name=brakeR \
  swheel.pkl:whole:at=1.0,.36,.79:tilt=24:name=steering > /dev/null
node shade.mjs work/car.glb work/ao.json
$python parts/final.py work/final.glb > /dev/null
node pack.mjs work/final.glb ../../public/models/astina.glb
# The lighter copy, for phones and for Drive.
node pack.mjs work/final.glb ../../public/models/astina-light.glb light
