# Icons and share image

`bun run gen:assets` opens a page that renders one bowl on black, with the
piece's own geometry and glaze. Download the images there and put them in
`public/`, which Vite serves verbatim at the site root; `index.html` links them.

| File                   | From the generator's…  | Used by                           |
| ---------------------- | ---------------------- | --------------------------------- |
| `favicon-32.png`       | Favicon · 32           | browser tab (standard)            |
| `favicon-16.png`       | Favicon · 16           | browser tab (small)               |
| `apple-touch-icon.png` | Favicon · 180          | iOS home-screen icon              |
| `og-image.png`         | OG / social · 1200×630 | link previews (og:image, twitter) |

Make them again when the bowl's shape or glaze changes. `favicon-512.png` is
only needed for a web app manifest, which the piece doesn't have.
