"""NG8 Image Gallery — input browser for ComfyUI."""
import hashlib
import json
import asyncio
import io
import os
from pathlib import Path
from aiohttp import web
from PIL import Image, ImageOps
import folder_paths
from server import PromptServer

WEB_DIRECTORY = "./js"
EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".tif", ".tiff", ".avif"}


class Gallery:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {}}

    CATEGORY = "NG8"
    FUNCTION = "browse"
    RETURN_TYPES = ()

    def browse(self):
        return ()


NODE_CLASS_MAPPINGS = {"NG8ImageGallery": Gallery}
NODE_DISPLAY_NAME_MAPPINGS = {"NG8ImageGallery": "NG8 Image Gallery"}


def root():
    return Path(folder_paths.get_input_directory()).resolve()


def regular_directory(path):
    try:
        return not path.is_symlink() and path.resolve(strict=True) == path
    except (OSError, RuntimeError):
        return False


def scan(trash=False, include_folders=False):
    folders = []
    sizes = {}
    base = storage(trash)
    rows = []
    for directory, dirs, files in os.walk(base):
        parent = Path(directory)
        dirs[:] = [d for d in dirs if not d.startswith(".") and
                   regular_directory(parent / d) and
                   not getattr(os.path, "isjunction", lambda _: False)(parent / d)]
        if parent != base:
            folders.append(parent.relative_to(base).as_posix() + "/")
        for name in files:
            p = parent / name
            rel = p.relative_to(base).as_posix()
            if (name.startswith(".") or p.suffix.lower() not in EXTENSIONS
                    or rel.strip() != rel or any(c in rel for c in "\n\r\\")):
                continue
            try:
                if not p.is_symlink() and p.is_file() and base in p.resolve().parents:
                    info = p.stat()
                    sizes[rel] = info.st_size
                    rows.append([rel, info.st_mtime_ns // 1000000])
            except (OSError, RuntimeError):
                continue
    if not include_folders:
        return rows
    data = {"files":rows,"folders":sorted(folders),"sizes":sizes}
    if trash:
        data["snapshot"] = hashlib.sha256(json.dumps(sorted((p,t,sizes[p]) for p,t in rows)).encode()).hexdigest()
    else:
        data["trashBytes"] = sum(scan(True,True)["sizes"].values())
    return data


def thumbnail(name, trash=False):
    base = storage(trash)
    p = (base / name).resolve(strict=True)
    if base not in p.parents or p.suffix.lower() not in EXTENSIONS or not p.is_file():
        raise ValueError
    with Image.open(p) as im:
        if im.width * im.height > 64000000:
            raise ValueError
        im.thumbnail((320, 320))
        out = io.BytesIO()
        ImageOps.exif_transpose(im).convert("RGBA").save(out, "PNG")
        return out.getvalue()


routes = PromptServer.instance.routes
slots = asyncio.Semaphore(3)


@routes.get("/ng8/gallery/list")
async def listing(request):
    return web.json_response(await asyncio.to_thread(scan, request.query.get("trash") == "1", request.query.get("folders") == "1"), headers={"Cache-Control": "no-store"})


@routes.get("/ng8/gallery/thumb")
async def thumb(request):
    try:
        async with slots:
            data = await asyncio.to_thread(thumbnail, request.query.get("file", ""), request.query.get("trash") == "1")
        return web.Response(body=data, content_type="image/png",
                            headers={"Cache-Control": "private, max-age=3600"})
    except (ValueError, OSError, RuntimeError, Image.DecompressionBombError, SyntaxError):
        raise web.HTTPNotFound()


def storage(trash):
    base = root()
    if not trash:
        return base
    folder = base / ".ng8-trash"
    if folder.is_symlink() or folder.resolve() != folder:
        raise ValueError("Invalid trash directory")
    return folder


def checked(base, name, folder=False):
    if not isinstance(name, str) or not name or any(c in name for c in "\\\r\n:\0"):
        raise ValueError("Invalid filename")
    parts = name.split("/")
    p = base
    for part in parts:
        if (not part or part.startswith(".") or part.endswith((" ", ".")) or
                any(ord(c) < 32 or c in '<>"?*|' for c in part) or
                part.split(".")[0].upper() in RESERVED):
            raise ValueError("Invalid path")
        p = p / part
        if p.is_symlink() or p.resolve() != p:
            raise ValueError("Linked paths are unsupported")
    if (not folder and p.suffix.lower() not in EXTENSIONS) or base not in p.parents:
        raise ValueError("Invalid image path")
    return p


def move_files(items, restore):
    moved, failed = [], []
    for entry in items:
        try:
            if not isinstance(entry, list) or len(entry) != 2:
                raise ValueError("Invalid selection")
            name, stamp = entry
            src = checked(storage(restore), name)
            dst = checked(storage(not restore), name)
            if not src.is_file() or src.stat().st_mtime_ns // 1000000 != stamp:
                raise ValueError("File changed or missing. Refresh and retry.")
            dst.parent.mkdir(parents=True, exist_ok=True)
            # Windows rename refuses existing destinations. POSIX rename overwrites.
            if os.name == "nt":
                os.rename(src, dst)
            else:
                os.link(src, dst)
                src.unlink()
            moved.append(name)
        except FileExistsError:
            failed.append("Destination already exists. No overwrite.")
        except (OSError, ValueError, RuntimeError) as err:
            failed.append(str(err) if isinstance(err, ValueError) else "Cannot move file. Check permissions.")
    return {"moved": moved, "failed": failed}


move_lock = asyncio.Lock()


@routes.post("/ng8/gallery/move")
async def manage(request):
    if (request.content_type != "application/json" or
            request.headers.get("X-NG8-Gallery") != "1" or
            request.headers.get("Sec-Fetch-Site", "same-origin") != "same-origin"):
        raise web.HTTPForbidden()
    try:
        data = await request.json()
    except ValueError:
        raise web.HTTPBadRequest()
    if (not isinstance(data, dict) or data.get("action") not in ("trash", "restore")
            or not isinstance(data.get("items"), list) or not 1 <= len(data["items"]) <= 500):
        raise web.HTTPBadRequest()
    async with move_lock:
        result = await asyncio.to_thread(move_files, data["items"], data["action"] == "restore")
    return web.json_response(result)

RESERVED = {"CON", "NUL", "AUX", "PRN"} | {
    f"{prefix}{digit}" for prefix in ("COM", "LPT") for digit in "123456789"}
FORMATS = dict(zip([".jpg",".jpeg",".png",".webp",".bmp",".gif",".tiff",".tif",".avif"],
                   ["JPEG","JPEG","PNG","WEBP","BMP","GIF","TIFF","TIFF","AVIF"]))


def directory(name):
    path = checked(root(), name, True) if name else root()
    if not path.is_dir():
        raise ValueError("Folder missing. Refresh first.")
    return path


def leaf(value):
    if (not isinstance(value, str) or not value.strip() or value.strip() != value
            or "/" in value or "," in value):
        raise ValueError("Use one name without commas or slashes.")
    return value


def rename_exclusive(src, dest):
    if dest.exists() or dest.is_symlink():
        raise FileExistsError
    if os.name == "nt" or src.is_dir():
        os.rename(src, dest)
    else:
        os.link(src, dest)
        src.unlink()


def organize(data):
    action = data.get("action")
    base = root()
    folder = directory(data.get("folder", ""))
    if action in ("mkdir", "folderRename"):
        name = leaf(data.get("name"))
        parent = folder if action == "mkdir" else folder.parent
        if action == "folderRename" and folder == base:
            raise ValueError("Cannot rename input.")
        dest = checked(base, (parent / name).relative_to(base).as_posix(), True)
        result = {"folder":dest.relative_to(base).as_posix()+"/"}
        if action == "mkdir":
            dest.mkdir()
        else:
            result["previous"] = folder.relative_to(base).as_posix()+"/"
            rename_exclusive(folder, dest)
        return result
    items = data.get("items")
    if (action not in ("move","rename") or not isinstance(items,list)
            or not 1 <= len(items) <= (1 if action=="rename" else 500)):
        raise ValueError("Invalid selection.")
    changed, errors = {}, []
    for entry in items:
        try:
            if not isinstance(entry,list) or len(entry)!=2:
                raise ValueError("Invalid selection.")
            path, stamp = entry
            src = checked(base,path)
            if not src.is_file() or src.stat().st_mtime_ns//1000000 != stamp:
                raise ValueError("File changed or missing. Refresh.")
            dest = folder/src.name
            if action == "rename":
                dest = src.with_name(leaf(data.get("name")))
                if dest.suffix.lower() != src.suffix.lower():
                    raise ValueError("Keep the original extension.")
            target = dest.relative_to(base).as_posix()
            checked(base,target)
            if "," in target:
                raise ValueError("Vantage does not support commas in paths.")
            rename_exclusive(src,dest)
            changed[path] = target
        except FileExistsError:
            errors.append("Already exists: "+src.name)
        except (ValueError, RuntimeError, OSError) as err:
            errors.append(str(err) if isinstance(err,ValueError) else "Cannot move file.")
    return {"changed":changed,"errors":errors}


def accept_upload(folder, name, raw):
    base = root()
    relative = (directory(folder)/leaf(name)).relative_to(base).as_posix()
    dest = checked(base, relative)
    with Image.open(io.BytesIO(raw)) as im:
        if im.format != FORMATS[dest.suffix.lower()] or im.width*im.height > 64000000:
            raise ValueError("Invalid image type or over 64 megapixels.")
        im.verify()
    with dest.open("xb") as f:
        f.write(raw)
    return {"path":relative}


@routes.post("/ng8/gallery/organize")
async def organization(request):
    if (request.headers.get("X-NG8-Gallery") != "1" or
            request.headers.get("Sec-Fetch-Site","same-origin") != "same-origin"):
        raise web.HTTPForbidden()
    try:
        if request.content_type == "application/octet-stream":
            limit = 64*1024*1024
            if not request.content_length or request.content_length > limit:
                raise ValueError("Upload limit is 64 MiB per image.")
            raw = await request.read()
            args = (accept_upload, request.query.get("folder",""), request.query.get("name"), raw)
        elif request.content_type == "application/json":
            data = await request.json()
            if not isinstance(data,dict):
                raise ValueError("Invalid request.")
            args = (organize,data)
        else:
            raise web.HTTPUnsupportedMediaType()
        async with move_lock:
            return web.json_response(await asyncio.to_thread(*args))
    except FileExistsError:
        return web.json_response({"error":"Name already exists. Nothing overwritten."},status=409)
    except (ValueError,RuntimeError,OSError,SyntaxError,Image.DecompressionBombError) as exc:
        return web.json_response({"error":str(exc) if isinstance(exc,ValueError) else
                                  "Check image type, folder and permissions."},status=400)


def duplicate_groups():
    """Hash only matching sizes and skip files that change during the scan."""
    listing = scan(False, True)
    candidates = {}
    for path, stamp in listing["files"]:
        candidates.setdefault(listing["sizes"][path], []).append((path, stamp))
    groups = {}
    skipped = 0
    for size, entries in candidates.items():
        if len(entries) < 2:
            continue
        for name, stamp in entries:
            try:
                path = checked(root(), name)
                before = path.stat()
                if before.st_size != size or before.st_mtime_ns // 1000000 != stamp:
                    skipped += 1
                    continue
                digest = hashlib.sha256()
                with path.open("rb") as f:
                    for block in iter(lambda: f.read(1024*1024), b""):
                        digest.update(block)
                after = path.stat()
                if before.st_mtime_ns != after.st_mtime_ns or not os.path.samestat(before,after):
                    skipped += 1
                    continue
                groups.setdefault((size,digest.digest()), []).append([name,stamp])
            except (OSError,ValueError,RuntimeError):
                skipped += 1
    return {"groups":[g for g in groups.values() if len(g)>1], "skipped":skipped}


def empty_trash(snapshot, confirmation):
    inventory = scan(True, True)
    files = inventory["files"]
    if snapshot != inventory["snapshot"] or confirmation != f"EMPTY {len(files)}":
        raise ValueError("Trash changed or confirmation mismatched. Refresh and review.")
    base = storage(True)
    removed = failed = 0
    for name, stamp in files:
        try:
            path = checked(base,name)
            info = path.stat()
            if info.st_mtime_ns // 1000000 != stamp or info.st_size != inventory["sizes"][name]:
                failed += 1
                continue
            path.unlink()
            removed += 1
        except (OSError,RuntimeError,ValueError):
            failed += 1
    return {"removed":removed,"failed":failed}


@routes.post("/ng8/gallery/cleanup")
async def cleanup(request):
    if (request.content_type != "application/json" or request.headers.get("X-NG8-Gallery") != "1"
            or request.headers.get("Sec-Fetch-Site","same-origin") != "same-origin"):
        raise web.HTTPForbidden()
    try:
        data = await request.json()
        if not isinstance(data,dict):
            raise web.HTTPBadRequest()
        async with move_lock:
            if data.get("action") == "duplicates":
                return web.json_response(await asyncio.to_thread(duplicate_groups))
            if data.get("action") == "empty":
                return web.json_response(await asyncio.to_thread(empty_trash,data.get("snapshot"),data.get("confirmation")))
            raise web.HTTPBadRequest()
    except ValueError as err:
        return web.json_response({"error":str(err)},status=409)
