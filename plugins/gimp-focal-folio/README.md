# Focal Folio for GIMP 3

Four local painting-reference filters for GIMP 3: Values, Simplify shapes, Two-value Notan, and Warm/Cool map. Each filter creates a new layer above the selected layer so the source stays intact. The plug-in has no network access and uses only the Python and GEGL bindings included with GIMP.

## Install

1. Close GIMP.
2. Extract the `focal-folio` folder from the download into the GIMP 3 plug-ins folder for your system.
3. On macOS or Linux, make `focal-folio.py` executable: `chmod u+x focal-folio.py`.
4. Start GIMP, open an RGB image, select one layer, then choose **Colors → Focal Folio**.

GIMP 3 usually stores user plug-ins in these folders (the version number follows your installed GIMP release):

- Windows: `%APPDATA%\GIMP\3.0\plug-ins\`
- macOS: `~/Library/Application Support/GIMP/3.0/plug-ins/`
- Linux: `~/.config/GIMP/3.0/plug-ins/`

If your profile uses another version number or location, find the active directory in **Edit → Preferences → Folders → Plug-ins** (on macOS, **GIMP → Settings → Folders → Plug-ins**).

## Compatibility

This is a Python 3 plug-in for GIMP 3. It is not compatible with GIMP 2.10's Python 2 plug-in system. No separate Python install or third-party package is required. GIMP 3 must already be installed; this is a plug-in package, not a standalone installer.

## Filters

- **Values study:** maps luminance into five grayscale steps.
- **Simplify shapes:** reduces each RGB channel to three broad levels.
- **Two-value Notan:** separates light and dark at a fixed midpoint.
- **Warm/Cool map:** maps red/blue balance into a blue-to-ochre temperature study while preserving luminance and alpha.

All processing happens on the local machine. The filters create a raster result layer and keep the original selected layer unchanged.

## License

MIT. See the repository's `LICENSE` file.
