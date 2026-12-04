package handlers

import (
	"bytes"
	"fmt"
	"image"
	"image/color"
	"image/draw"
	_ "image/jpeg" // decode JPEG logos
	"image/png"
	"net/http"
	"sync"

	"github.com/go-chi/chi/v5"
)

// appIconCache: generated PNGs keyed by "logoID/size/maskable". A new logo upload gets a new
// attachment id, so stale entries are never served (they just linger until restart).
var appIconCache sync.Map

// AppIcon: GET /api/app-icon/{size}?v=<logoID>[&maskable=1] — a square PNG home-screen icon
// made from the uploaded logo. Android only builds a real installed app (WebAPK) from PNG icons
// with exact sizes (192 and 512); a raw JPEG or "sizes: any" logo can silently end up as a plain
// shortcut, or as nothing at all. Falls back to the bundled icons if the logo can't be decoded
// (e.g. WebP or SVG).
func (h *InstitutionHandler) AppIcon(w http.ResponseWriter, r *http.Request) {
	size := 192
	if chi.URLParam(r, "size") == "512" {
		size = 512
	}
	maskable := r.URL.Query().Get("maskable") == "1"
	fallback := func() { http.Redirect(w, r, fmt.Sprintf("/icons/icon-%d.png", size), http.StatusFound) }

	var att struct {
		ID         int64  `db:"id"`
		StorageKey string `db:"storage_key"`
	}
	if err := h.DB.Get(&att, `SELECT a.id, a.storage_key FROM attachments a
		JOIN institutions i ON i.logo_attachment_id = a.id LIMIT 1`); err != nil {
		fallback()
		return
	}
	key := fmt.Sprintf("%d/%d/%t", att.ID, size, maskable)
	if b, ok := appIconCache.Load(key); ok {
		writePNG(w, b.([]byte))
		return
	}
	rc, err := h.Storage.Get(r.Context(), att.StorageKey)
	if err != nil {
		fallback()
		return
	}
	defer rc.Close()
	src, _, err := image.Decode(rc)
	if err != nil {
		fallback()
		return
	}
	b, err := renderAppIcon(src, size, maskable)
	if err != nil {
		fallback()
		return
	}
	appIconCache.Store(key, b)
	writePNG(w, b)
}

func writePNG(w http.ResponseWriter, b []byte) {
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("Cache-Control", "public, max-age=86400")
	_, _ = w.Write(b)
}

// renderAppIcon fits src (aspect kept) on a white square. Maskable icons keep the logo inside
// the central safe zone, since Android crops them to a circle/squircle.
func renderAppIcon(src image.Image, size int, maskable bool) ([]byte, error) {
	pad := size * 6 / 100
	if maskable {
		pad = size * 18 / 100
	}
	box := size - 2*pad
	sb := src.Bounds()
	tw, th := box, box
	if sb.Dx() > sb.Dy() {
		th = box * sb.Dy() / sb.Dx()
	} else {
		tw = box * sb.Dx() / sb.Dy()
	}
	dst := image.NewNRGBA(image.Rect(0, 0, size, size))
	draw.Draw(dst, dst.Bounds(), image.NewUniform(color.White), image.Point{}, draw.Src)
	scaled := scaleArea(src, tw, th)
	off := image.Pt((size-tw)/2, (size-th)/2)
	draw.Draw(dst, scaled.Bounds().Add(off), scaled, image.Point{}, draw.Over)
	var buf bytes.Buffer
	if err := png.Encode(&buf, dst); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// scaleArea downsizes by averaging each destination pixel's source block (good enough for
// logos; upscaling small logos degrades to nearest-neighbour).
func scaleArea(src image.Image, w, h int) *image.NRGBA {
	sb := src.Bounds()
	out := image.NewNRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		y0, y1 := sb.Min.Y+y*sb.Dy()/h, sb.Min.Y+(y+1)*sb.Dy()/h
		if y1 <= y0 {
			y1 = y0 + 1
		}
		for x := 0; x < w; x++ {
			x0, x1 := sb.Min.X+x*sb.Dx()/w, sb.Min.X+(x+1)*sb.Dx()/w
			if x1 <= x0 {
				x1 = x0 + 1
			}
			var r, g, b, a, n uint64
			for sy := y0; sy < y1; sy++ {
				for sx := x0; sx < x1; sx++ {
					c := color.NRGBA64Model.Convert(src.At(sx, sy)).(color.NRGBA64)
					// weight colour by alpha so transparent edges don't darken
					r += uint64(c.R) * uint64(c.A)
					g += uint64(c.G) * uint64(c.A)
					b += uint64(c.B) * uint64(c.A)
					a += uint64(c.A)
					n++
				}
			}
			if a == 0 {
				continue
			}
			out.SetNRGBA(x, y, color.NRGBA{uint8(r / a >> 8), uint8(g / a >> 8), uint8(b / a >> 8), uint8(a / n >> 8)})
		}
	}
	return out
}
