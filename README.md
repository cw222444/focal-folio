# Focal Folio

Focal Folio is an open-source painting-reference toolkit with two local tools: a browser dashboard and a GIMP 3 plug-in. Study color, value, temperature, shape, and composition from your own images, then keep the results beside your painting workflow.

The dashboard and plug-in process images on your device. They do not make API calls, upload images, or require an account. The public website is a static showcase; the working dashboard is included here for local use.

## What is included

- A browser dashboard for Windows, macOS, and Linux. It opens images from disk, drag-and-drop, or clipboard; analyzes and saves work locally; and exports PNG and CSV files.
- Study views for natural color, values, simplified shapes, Notan, and warm/cool relationships.
- Palette extraction, located color notes, an approximate screen-mix preview, and reference overlays including a grid, rule of thirds, and golden Fibonacci spiral.
- A GIMP 3 plug-in for Windows, macOS, and Linux. Its four filters create editable result layers while preserving the selected source layer.
- A small Cloudflare Pages showcase in [`website/`](./website/) that contains product information, plug-in downloads, and installation steps. It does not contain or serve the dashboard.

## Local dashboard

There is no build step, package installation, or external dependency. From the repository root, run:

```sh
python3 -m http.server 4173
```

Open <http://localhost:4173/app/>. The local server enables service-worker installation and offline caching. Once loaded, the service worker keeps the bundled app and sample available offline. The image, analysis, palette, settings, and exports stay on the current device.

The browser dashboard supports current browsers with Canvas, IndexedDB, and service-worker support. Browser storage can be cleared by the browser or the user at any time.

## GIMP 3 plug-in

Download the platform-independent [GIMP 3 plug-in bundle](./downloads/focal-folio-gimp-plugin.zip), or read the [installation guide](./downloads/gimp/). The same Python plug-in package runs on Windows, macOS, and Linux, using the Python and GEGL bindings bundled with GIMP 3. It is not compatible with GIMP 2.10.

After installation, open an RGB image and select one layer. Use **Colors → Focal Folio** to choose a Values, Simplify, Notan, or Warm/Cool filter. Each filter makes a new layer so the original remains unchanged.

The downloaded ZIP is the plug-in source package, not a standalone GIMP installer or a copy of GIMP. GIMP 3 must already be installed. On macOS and Linux, make `focal-folio.py` executable with `chmod u+x focal-folio.py` after extracting it.

## Privacy and network use

The dashboard uses the browser's Canvas API and IndexedDB. There are no analytics, external fonts, third-party libraries, remote scripts, API calls, or background requests to external domains. The service worker caches only bundled project files from the same origin. The GIMP plug-in uses only GIMP's included Python and GEGL APIs and does not access the network.

The Cloudflare Pages site is a separate static product showcase in `website/`. It contains no dashboard code or route. GitHub links only open if you follow them.

## Deploy the showcase to Cloudflare Pages

Set the Pages build command to none and the output directory to `website`. From the repository root, Wrangler can deploy the same folder:

```sh
npx wrangler pages project create focal-folio
npx wrangler pages deploy website --project-name focal-folio
```

No environment variables or build step are required. Do not deploy the repository root as the Cloudflare site; that root includes the local dashboard for people running the repository themselves.

## Project layout

```text
app/                      Local browser dashboard
assets/                   Local scripts, styles, and bundled sample art
downloads/                 GIMP plug-in download and install guide
plugins/gimp-focal-folio/  GIMP 3 plug-in source
website/                   Static product showcase for Cloudflare Pages
```

## License

MIT. See [LICENSE](./LICENSE).
