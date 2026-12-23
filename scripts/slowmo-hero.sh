#!/usr/bin/env bash
# Video del hero en cámara lenta (modo "video" de content/hero.ts).
#   bash scripts/slowmo-hero.sh
# Sin ffmpeg en el PATH:  FFMPEG=/ruta/ffmpeg bash scripts/slowmo-hero.sh
#
# Por qué no playbackRate: el video es de 24 fps; a 0.4x el navegador mostraría
# ~10 cuadros por segundo (a saltos). Aquí ffmpeg inventa los cuadros intermedios
# con interpolación de movimiento (minterpolate) y exporta a 30 fps fluidos.
#
# Salida (public/media/hero/):
#   pour-slow-desktop.mp4  1280×720, cuadro completo
#   pour-slow-mobile.mp4   960×720, recorte 4:3 centrado en botella y copa
#   poster-desktop.webp / poster-mobile.webp  primer cuadro (se pinta desde el HTML)
set -euo pipefail

FFMPEG="${FFMPEG:-ffmpeg}"

# --- Ajustables ---------------------------------------------------------
SRC="public/media/pour.mp4"
# = SLOWMO_SEGMENTS en content/hero.ts: destape ×2, servido ×2.6, final ×2 (10 s → ~23 s)
CUT_A=2.6; CUT_B=7.5
RATE_A=2; RATE_B=2.6; RATE_C=2
FPS=30
CRF_DESKTOP=25
CRF_MOBILE=26
MOBILE_CROP="960:720:122:0"   # ancho:alto:x:y  (centro en x = 0.47 del cuadro)
# ------------------------------------------------------------------------

command -v "$FFMPEG" >/dev/null || { echo "Falta ffmpeg (https://ffmpeg.org/download.html) o define FFMPEG=/ruta"; exit 1; }

OUT="public/media/hero"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$OUT"

# Negros del video → #0A0806 (fondo del sitio), igual que extract-frames.sh
LIFT_TO_INK="lutrgb=r='if(lt(val\,9)\,10\,val*245/255+10)':g='if(lt(val\,9)\,8\,val*247/255+8)':b='if(lt(val\,9)\,6\,val*249/255+6)'"

echo "→ Interpolando a cámara lenta ×$RATE_A / ×$RATE_B / ×$RATE_C (tarda unos minutos)…"
"$FFMPEG" -v error -y -i "$SRC" -an \
  -filter_complex "[0:v]trim=0:$CUT_A,setpts=$RATE_A*(PTS-STARTPTS)[a];[0:v]trim=$CUT_A:$CUT_B,setpts=$RATE_B*(PTS-STARTPTS)[b];[0:v]trim=start=$CUT_B,setpts=$RATE_C*(PTS-STARTPTS)[c];[a][b][c]concat=n=3:v=1:a=0,minterpolate=fps=$FPS:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1" \
  -c:v libx264 -preset slow -crf 12 "$TMP/master.mp4"

# H.264 (main, yuv420p) + faststart: reproduce en cualquier celular y arranca sin bajar todo
ENC=(-an -c:v libx264 -preset slow -profile:v main -pix_fmt yuv420p -movflags +faststart -g 60)

echo "→ Escritorio"
"$FFMPEG" -v error -y -i "$TMP/master.mp4" -vf "$LIFT_TO_INK" "${ENC[@]}" -crf "$CRF_DESKTOP" "$OUT/pour-slow-desktop.mp4"
echo "→ Celular"
"$FFMPEG" -v error -y -i "$TMP/master.mp4" -vf "crop=$MOBILE_CROP,$LIFT_TO_INK" "${ENC[@]}" -crf "$CRF_MOBILE" "$OUT/pour-slow-mobile.mp4"

echo "→ Pósters"
"$FFMPEG" -v error -y -i "$OUT/pour-slow-desktop.mp4" -frames:v 1 -c:v libwebp -quality 78 "$OUT/poster-desktop.webp"
"$FFMPEG" -v error -y -i "$OUT/pour-slow-mobile.mp4" -frames:v 1 -c:v libwebp -quality 78 "$OUT/poster-mobile.webp"

ls -lh "$OUT"
