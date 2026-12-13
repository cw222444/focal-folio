#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Local painting-reference studies for GIMP 3."""

import sys

import gi

gi.require_version("Gimp", "3.0")
from gi.repository import Gimp, GLib
gi.require_version("Gegl", "0.4")
from gi.repository import Gegl


PLUGIN_BINARY = "focal-folio"
MENU_PATH = "<Image>/Colors/Focal Folio"
PROC_PREFIX = "plug-in-focal-folio-"
MODES = {
    "values": ("Values study", "Reduce the selected layer to five grayscale value steps."),
    "simplify": ("Simplify shapes", "Group colors into broad, painterly color masses."),
    "notan": ("Two-value Notan", "Make a black-and-white light and dark study."),
    "temperature": ("Warm and cool map", "Map warm and cool color relationships."),
}


def _clamp(value, low=0.0, high=1.0):
    return max(low, min(high, value))


def _map_pixel(r, g, b, a, mode):
    if mode == "values":
        luminance = .2126 * r + .7152 * g + .0722 * b
        level = round(luminance * 4 / 255) * 255 / 4
        gray = int(round(level))
        return gray, gray, gray, a

    if mode == "notan":
        luminance = .2126 * r + .7152 * g + .0722 * b
        value = 255 if luminance >= 128 else 0
        return value, value, value, a

    if mode == "simplify":
        # Three evenly spaced steps per channel keep broad color relationships
        # while removing small changes that compete with the main shapes.
        return tuple(int(round(round(channel / 127.5) * 127.5)) for channel in (r, g, b)) + (a,)

    # Estimate temperature from red/blue balance, then preserve a little of
    # the source luminance in a blue-to-ochre map so the image stays legible.
    warmth = _clamp((r - b + 52) / 120)
    luminance = (.2126 * r + .7152 * g + .0722 * b) / 255
    shade = .52 + .48 * luminance
    cool = (56, 130, 196)
    warm = (226, 139, 72)
    mapped = tuple(int(round((cool[i] * (1 - warmth) + warm[i] * warmth) * shade)) for i in range(3))
    return mapped + (a,)


def _process_layer(procedure, image, drawables, mode):
    if not image or len(drawables) != 1 or not isinstance(drawables[0], Gimp.Layer):
        return procedure.new_return_values(
            Gimp.PDBStatusType.CALLING_ERROR,
            GLib.Error("Choose one RGB layer before running a Focal Folio filter."),
        )

    source = drawables[0]
    try:
        Gegl.init(None)
        image.undo_group_start()
        position = image.get_item_position(source)
        result_layer = source.copy()
        image.insert_layer(result_layer, source.get_parent(), position)
        result_layer.set_name(f"{source.get_name()} — {MODES[mode][0]}")

        buffer = result_layer.get_buffer()
        extent = buffer.get_extent()
        width, height = extent.width, extent.height
        rgba_format = "R'G'B'A u8"
        rows_per_chunk = 128

        for top in range(0, height, rows_per_chunk):
            row_count = min(rows_per_chunk, height - top)
            rect = Gegl.Rectangle.new(extent.x, extent.y + top, width, row_count)
            pixels = bytearray(buffer.get(rect, 1.0, rgba_format, Gegl.AbyssPolicy.NONE))
            for offset in range(0, len(pixels), 4):
                r, g, b, a = _map_pixel(
                    pixels[offset], pixels[offset + 1], pixels[offset + 2], pixels[offset + 3], mode
                )
                pixels[offset] = r
                pixels[offset + 1] = g
                pixels[offset + 2] = b
                pixels[offset + 3] = a
            buffer.set(rect, rgba_format, bytes(pixels))

        buffer.flush()
        result_layer.update(0, 0, width, height)
        image.undo_group_end()
        Gimp.displays_flush()
        return procedure.new_return_values(Gimp.PDBStatusType.SUCCESS, None)
    except Exception as error:
        try:
            image.undo_group_end()
        except Exception:
            pass
        return procedure.new_return_values(
            Gimp.PDBStatusType.EXECUTION_ERROR,
            GLib.Error(f"Focal Folio could not process this layer: {error}"),
        )


def _values_run(procedure, run_mode, image, drawables, config, data):
    return _process_layer(procedure, image, drawables, "values")


def _simplify_run(procedure, run_mode, image, drawables, config, data):
    return _process_layer(procedure, image, drawables, "simplify")


def _notan_run(procedure, run_mode, image, drawables, config, data):
    return _process_layer(procedure, image, drawables, "notan")


def _temperature_run(procedure, run_mode, image, drawables, config, data):
    return _process_layer(procedure, image, drawables, "temperature")


RUNNERS = {
    "values": _values_run,
    "simplify": _simplify_run,
    "notan": _notan_run,
    "temperature": _temperature_run,
}


class FocalFolioPlugin(Gimp.PlugIn):
    def do_query_procedures(self):
        return [PROC_PREFIX + mode for mode in MODES]

    def do_create_procedure(self, name):
        mode = name.removeprefix(PROC_PREFIX)
        if mode not in MODES:
            return None

        label, description = MODES[mode]
        procedure = Gimp.ImageProcedure.new(
            self, name, Gimp.PDBProcType.PLUGIN, RUNNERS[mode], None
        )
        procedure.set_image_types("RGB*")
        procedure.set_sensitivity_mask(Gimp.ProcedureSensitivityMask.DRAWABLE)
        procedure.set_menu_label(label)
        procedure.add_menu_path(MENU_PATH)
        procedure.set_documentation(
            label,
            description + " A new layer is created above the selected layer; the original remains untouched.",
            name,
        )
        procedure.set_attribution("Focal Folio contributors", "Focal Folio contributors", "2026")
        return procedure


Gimp.main(FocalFolioPlugin.__gtype__, sys.argv)
