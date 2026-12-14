# NG8 Image Gallery 1.3.3

Browse the images you already uploaded, organize character references, and
send an ordered selection to [Vantage Multiple Image Loader](https://github.com/vantagewithai/Vantage-Nodes)
by dragging it across the canvas. Browsing and cleanup work without Vantage.

**Use on a trusted server only.** The extension registers file-management
routes when ComfyUI starts, even when the node is absent from a workflow.
Anyone with API access may read, upload, rename, move or permanently remove
images. The gallery shares the server's input directory across users.
Back up important inputs before a bulk cleanup.

## Installation

From your ComfyUI custom_nodes directory run

```sh
git clone https://github.com/Network-Guy8/ComfyUI-NG8-Image-Gallery.git
```

Alternatively, use the ZIP release.

Extract the entire ComfyUI-NG8-Image-Gallery folder into ComfyUI/custom_nodes.
Check that custom_nodes/ComfyUI-NG8-Image-Gallery/__init__.py exists. Restart
ComfyUI, then hard-refresh the browser with Ctrl+F5. No extra pip packages
are needed on a standard ComfyUI installation.

Double-click the canvas and search for NG8 Image Gallery. Place it beside
Vantage Multiple Image Loader in the same graph. Leave it unconnected.
This version targets the original VantageMultiImageLoader with the
image_paths widget, as used in NG8 MiniMax H3 R2V. V2 and compatible single-image loaders are also supported.

- Drag a thumbnail onto the loader gallery. To send several, click them in
  reference order and drag any numbered image. Alternatively pick a loader
  by node ID and press Add selected. The original list stays in place.
- Selection persists across searches and folders. Clear resets the selection
  without touching the loader. The H3 workflow accepts up to eight references.
- Double-click an image to preview it. Click the preview or press Escape to close.
- Star images to save favorites in this browser for this ComfyUI address.
  Press the toolbar star to filter. Newest/oldest use file modification times.
- Refresh rescans the configured input directory and updates the loader list.
  Hidden files and linked directories are skipped. Unsupported formats or
  images over 64 megapixels may lack thumbnails.
- If a canvas renderer intercepts drag events, use Add selected.
  If no loader appears, confirm the original Vantage-Nodes pack is enabled.

Delete moves selected files to input/.ng8-trash after confirmation. View trash
and Restore return them to their original locations. This preserves disk usage.
Workflows referencing moved files may fail until restored. Anyone with access
to the ComfyUI server may be able to move files. Use on a trusted server.

## Organizing images

- Choose All folders to browse recursively. Uncategorized shows input-root
  images only. A folder view includes its subfolders.
- Click + Folder to create a folder inside the current folder. From All folders
  or Uncategorized this creates a top-level folder. New folders open immediately.
- Click Upload or drop local image files on the gallery. In All folders or
  Uncategorized they go to the input root. Drop files on a dashed folder
  button to send them there directly. Scroll the folder row to see more.
- Select thumbnails and drag a numbered image onto a dashed folder button,
  or choose the destination next to Move selected. Confirm the move.
  Dragging onto Vantage still adds references and leaves files in place.
- Rename file requires one selected image. Keep its extension. Rename folder
  affects every file and subfolder inside the current folder, even non-images.
  Avoid commas, hidden names, linked directories and Windows reserved names.
  Existing filenames are skipped. Case-only renames may need an intermediate name.
- Update Vantage is enabled initially. Moves and renames update the original
  Vantage loaders in this gallery's graph only. Save your workflow afterwards.
  Other graphs, other loaders and saved workflows can retain old paths.
  Canvas Undo cannot undo filesystem operations.
- Upload limit is 64 MiB and 64 megapixels per image, subject to server limits.
  Use only on a trusted ComfyUI server. Anyone with server access may upload,
  rename or move input files. Trash uses input/.ng8-trash and retains disk space.

## Cleanup

1. Choose a folder or search. **Select all** replaces the selection with
   the visible results. **All except ★** skips favorites. Shift-click selects
   the range from the previous click. Clear resets the selection.
2. Click **Duplicates** to scan inputs of matching sizes using SHA-256.
   Identical files have matching group numbers. Different encodings or
   metadata count as different files. Filters still apply.
3. **Select extras** keeps every visible favorite in each group. When no
   favorite is visible, it keeps the first visible copy in the current sort.
   Review the selection before clicking Delete. Refresh or a file operation
   exits the duplicate view. Rescan after external changes.
4. **View trash** lets you restore files. **Empty trash** requires an
   unfiltered view and typing the displayed confirmation. It permanently
   removes all listed trash images, including favorites. There is no undo.

Input, selection and trash sizes are logical file sizes. The Trash total
estimates reclaimable space. Actual free space depends on the filesystem.
Favorites are stored in this browser and do not protect files from manual
selection or permanent deletion. Bulk moves and trash operations support
up to 500 files per request.

## Tests and license

Run `python tests/test_gallery.py` with Pillow and aiohttp installed.
The tests use disposable images in a temporary directory.

MIT licensed. See [LICENSE](LICENSE).

## Changes in 1.3.1

Drag one image onto Optional Image Loader (Auto Resize) 1.0.1 or standard Load Image. Add ordered selections to Vantage V1 or V2. V2 checks available slots. Update loaders can relink supported nodes after a move or rename.

## Changes in 1.3.3

- Clarified local drag-and-drop callback naming. No functional changes.

## Changes in 1.3.2

Fix Vantage Multiple Image Loader V1 previews for images in nested input
folders. The gallery corrects thumbnail requests when Vantage builds or
refreshes its preview. Existing files, image paths, and Vantage source files
stay unchanged. Already corrected previews and Vantage V2 are left alone.
