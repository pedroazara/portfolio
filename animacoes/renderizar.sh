#!/usr/bin/env bash
# Gera as quatro versões finais (claro/escuro × pt/en) em finais/, em 1080p.
#   ./renderizar.sh soma_de_sincs.py SomaDeSincs soma-de-sincs
set -u
cd "$(dirname "$0")"
export PATH="$(cygpath "$LOCALAPPDATA")/Programs/MiKTeX/miktex/bin/x64:$PATH" PYTHONUTF8=1 PYTHONWARNINGS=ignore
mkdir -p finais media
versao() {
  local dir="media/final-$4-$5"
  TEMA=$4 IDIOMA=$5 .venv/Scripts/python -m manim -qh --fps 30 --media_dir "$dir" --progress_bar none "$1" "$2" > "$dir.log" 2>&1 \
    && cp "$dir/videos/${1%.py}/1080p30/$2.mp4" "finais/$3-$4-$5.mp4" && echo "ok $4 $5" || echo "FALHOU $4 $5: ver $dir.log"
}
for tema in claro escuro; do for idioma in pt en; do versao "$1" "$2" "$3" $tema $idioma & done; done
wait
