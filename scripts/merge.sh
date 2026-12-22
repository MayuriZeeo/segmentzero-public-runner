#!/usr/bin/env bash
# Gabung frame semua shard -> MP4 final AAC 48 kHz stereo faststart.
# Env: FPS (30), TOTAL_FRAMES, AUDIO (path audio; kosong = tanpa audio asli,
#      dibuatkan bed senyap agar container tetap AAC 48k stereo), OUT (final.mp4)
set -euo pipefail
FPS="${FPS:-30}"; OUT="${OUT:-final.mp4}"; AUDIO="${AUDIO:-}"
mkdir -p frames-all final
# artifact download: shards/shard-XX/frame_NNNNN.jpg
find shards -name 'frame_*.jpg' -exec cp -n {} frames-all/ \;
COUNT=$(ls frames-all/frame_*.jpg | wc -l)
echo "frames terkumpul: $COUNT (target ${TOTAL_FRAMES:-?})"
if [ -n "${TOTAL_FRAMES:-}" ] && [ "$COUNT" -ne "$TOTAL_FRAMES" ]; then
  echo "ERROR: frame kurang/lebih, berhenti sebelum mux"; exit 1
fi
DUR=$(python3 -c "print($COUNT/$FPS)")
if [ -f "$AUDIO" ]; then
  # bed di-loop/dipotong mengikuti durasi film, fade-out 0.6s
  ffmpeg -y -v error -framerate "$FPS" -i frames-all/frame_%05d.jpg -stream_loop -1 -i "$AUDIO" \
    -filter_complex "[1:a]atrim=0:$DUR,afade=t=out:st=$(python3 -c "print(max(0,$DUR-0.6))"):d=0.6,aresample=48000[a]" \
    -map 0:v -map '[a]' -c:v libx264 -pix_fmt yuv420p -crf 18 -preset medium \
    -c:a aac -b:a 192k -ar 48000 -ac 2 -movflags +faststart -t "$DUR" "final/$OUT"
else
  ffmpeg -y -v error -framerate "$FPS" -i frames-all/frame_%05d.jpg \
    -f lavfi -i anullsrc=channel_layout=stereo:sample_rate=48000 \
    -map 0:v -map 1:a -c:v libx264 -pix_fmt yuv420p -crf 18 -preset medium \
    -c:a aac -b:a 192k -ar 48000 -ac 2 -movflags +faststart -t "$DUR" "final/$OUT"
fi
ffprobe -v error -show_entries format=duration,size:stream=codec_name,width,height,r_frame_rate,sample_rate,channels \
  -of default=noprint_wrappers=1 "final/$OUT"
sha256sum "final/$OUT"
