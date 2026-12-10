#!/usr/bin/env bash
# join logo reveal (0-19.5 s) + flyer segment, 0.5 s dissolve at 19 s -> 25 s
# usage: tools/join_flyer.sh <logo_reveal.mp4> <flyer_segment.mp4> <out.mp4>
set -euo pipefail
ffmpeg -y -loglevel error -i "$1" -i "$2" -filter_complex \
 "[0:v]trim=0:19.5,setpts=PTS-STARTPTS,fps=25,format=yuv420p[a];\
  [1:v]fps=25,format=yuv420p[b];\
  [a][b]xfade=transition=fade:duration=0.5:offset=19[v]" \
 -map "[v]" -c:v libx264 -crf 19 -pix_fmt yuv420p -movflags +faststart "$3"
