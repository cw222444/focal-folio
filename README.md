<p align="center">
  <img src="./assets/mark.svg" width="64" height="64" alt="Focal Folio mark">
</p>

<h1 align="center">Focal Folio</h1>

<p align="center">
  A local painting-reference workspace for seeing color, value, shape, and composition more clearly.
</p>

<p align="center">
  <a href="https://focal-folio.pages.dev">Product website</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/cw222444/focal-folio/releases/latest">Download for Windows, macOS, and Linux</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/cw222444/focal-folio/blob/main/downloads/gimp/index.html">GIMP plug-in setup</a>
</p>

<p align="center">
  <img src="./docs/workspace-preview.svg" alt="Focal Folio dashboard preview showing a coastal reference with color notes and composition guides">
</p>

## Start here

You do not need to know GitHub. You do not need to install Python, Node, Go, or GIMP to use the browser dashboard. Choose your computer, paste one command into its terminal, and Focal Folio installs and opens.

### macOS or Linux

Open Terminal and paste:

~~~sh
curl -fsSL https://raw.githubusercontent.com/cw222444/focal-folio/main/install.sh | sh
~~~

### Windows

Open PowerShell and paste:

~~~powershell
irm https://raw.githubusercontent.com/cw222444/focal-folio/main/install.ps1 | iex
~~~

The first command downloads the right app for your computer, checks the download, installs it for your user, and opens the dashboard. It does not need administrator access. After it finishes, open a new terminal and type:

~~~sh
focal-folio
~~~

That command starts Focal Folio again. The terminal stays open while the dashboard is running; press <kbd>Ctrl</kbd> + <kbd>C</kbd> to stop it. The app opens at <http://127.0.0.1:4173/app/> on your computer. Its root address opens the same dashboard, not the product showcase. If the port is busy, the launcher warns that another port is a separate browser workspace before opening it. Saved studies at the original address remain in the same browser profile; reopen that address when its port is free.

The installer needs an internet connection once to download the release from GitHub. After installation, the dashboard runs offline. To update later, run the same installer command again. The local address opens only the studio; the product website is not part of the installed app.

## What you can do

- Study a reference in natural color, Values, Simplify, Notan, or Temperature views.
- Pick colors from the image, save located color notes, and export a palette as CSV.
- Extract dominant, light-to-dark, and accent colors.
- Preview an approximate limited-palette screen mix.
- Add grids, markers, connectors, a rule-of-thirds guide, and a golden Fibonacci spiral.
- Export the study view or color map as a PNG.
- Keep images, palettes, and preferences in local browser storage.
- Use the GIMP 3 plug-in to create non-destructive Values, Simplify, Notan, and Warm/Cool layers.

## The GIMP plug-in

The same plug-in package works with GIMP 3 on Windows, macOS, and Linux. GIMP itself must already be installed. The download is a small plug-in package, not a separate GIMP installer.

1. Download the [Focal Folio GIMP 3 plug-in](https://github.com/cw222444/focal-folio/releases/latest/download/focal-folio-gimp-plugin.zip).
2. Follow the [step-by-step installation guide](https://github.com/cw222444/focal-folio/blob/main/downloads/gimp/index.html).
3. Restart GIMP and find the filters under **Colors → Focal Folio**.

Each filter creates a new layer and leaves the layer you selected untouched. The plug-in is not compatible with GIMP 2.10.

## Private by design

Your image stays on your computer. The dashboard uses the browser's local image and storage features; the GIMP plug-in uses GIMP's included Python and GEGL tools. Neither makes API calls, uploads images, or requires an account.

The public website is a product showcase. The installed launcher serves only the studio and its required files from your computer at a loopback address; it does not serve the product website. Image processing and storage stay in your browser, with no API calls or uploads. After installation, the studio continues to work offline.

## Website and source

- **Product website:** [focal-folio.pages.dev](https://focal-folio.pages.dev)
- **Cloudflare Pages source:** [website/](./website/)
- **Source code:** [github.com/cw222444/focal-folio](https://github.com/cw222444/focal-folio)
- **GIMP download:** [focal-folio-gimp-plugin.zip](https://github.com/cw222444/focal-folio/releases/latest/download/focal-folio-gimp-plugin.zip)
- **License:** [MIT](./LICENSE)

## Maintainer and contributor

Created and maintained by [@cw222444](https://github.com/cw222444). Contributions and bug reports are welcome.

## For contributors

The standard installers are the easiest way to run the finished app. To work on the source, install Go, clone this repository, and run the launcher from its root:

~~~sh
go run ./cmd/focal-folio
~~~

The launcher opens the dashboard at <http://127.0.0.1:4173/app/>. Its root address also opens only the studio. There is no package installation or build step for the dashboard. The release workflow packages the launcher for Windows, macOS, and Linux.

The public Cloudflare Pages showcase is built from <code>website/</code> alone. To publish a showcase update, sign in with Wrangler and run this from the repository root:

~~~sh
npx wrangler pages deploy website --project-name focal-folio --branch main
~~~

That folder contains the public showcase and GIMP downloads. It is separate from the local studio launcher.

## Remove Focal Folio

On macOS or Linux, remove the installed app and command with:

~~~sh
rm -rf "$HOME/.local/share/focal-folio" "$HOME/.local/bin/focal-folio"
~~~

On Windows PowerShell, remove the app with:

~~~powershell
Remove-Item "$env:LOCALAPPDATA\Programs\FocalFolio" -Recurse -Force
~~~

If you want to remove the command from your Windows PATH, remove the FocalFolio command folder from your user Path in **Settings → System → About → Advanced system settings → Environment Variables**.

## License

Focal Folio is open source under the MIT License. See [LICENSE](./LICENSE).
