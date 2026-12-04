package handlers

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"testing"
)

func TestRenderAppIcon(t *testing.T) {
	// 300x100 red logo → square, white background, logo centred.
	src := image.NewNRGBA(image.Rect(0, 0, 300, 100))
	for i := range src.Pix {
		src.Pix[i] = []byte{255, 0, 0, 255}[i%4]
	}
	for _, size := range []int{192, 512} {
		b, err := renderAppIcon(src, size, size == 512)
		if err != nil {
			t.Fatal(err)
		}
		img, err := png.Decode(bytes.NewReader(b))
		if err != nil || img.Bounds().Dx() != size || img.Bounds().Dy() != size {
			t.Fatalf("size %d: bad png %v %v", size, err, img.Bounds())
		}
		if c := color.NRGBAModel.Convert(img.At(0, 0)).(color.NRGBA); c != (color.NRGBA{255, 255, 255, 255}) {
			t.Errorf("corner not white: %v", c)
		}
		if c := color.NRGBAModel.Convert(img.At(size/2, size/2)).(color.NRGBA); c.R < 250 || c.G > 5 {
			t.Errorf("centre not logo red: %v", c)
		}
	}
	// Optional: render real logos for eyeballing (APP_ICON_SAMPLES=dir with logos).
	if dir := os.Getenv("APP_ICON_SAMPLES"); dir != "" {
		files, _ := filepath.Glob(filepath.Join(dir, "*.*g"))
		for _, f := range files {
			fh, _ := os.Open(f)
			img, _, err := image.Decode(fh)
			fh.Close()
			if err != nil {
				t.Fatalf("%s: %v", f, err)
			}
			for _, m := range []bool{false, true} {
				b, _ := renderAppIcon(img, 512, m)
				name := filepath.Base(f) + map[bool]string{false: "-any.png", true: "-maskable.png"}[m]
				_ = os.WriteFile(filepath.Join(dir, "out-"+name), b, 0o644)
			}
		}
	}
}
