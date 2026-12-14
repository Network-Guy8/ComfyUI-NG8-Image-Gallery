import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const key = "ng8.gallery.stars.v1";
const kind = n => n?.comfyClass || n?.type || "";
const vantage = n => /^VantageMultiImageLoader(V2)?$/.test(kind(n));

function imageWidget(n) {
    if(!n || vantage(n)) return;
    const w=n.widgets?.find(w=>["image","image_file","image_path","filename"].includes(w.name)
        && typeof w.value==="string" && !n.inputs?.some(i=>i.name===w.name && i.link!=null));
    if(!w) return;
    if(kind(n)==="LoadImage" || kind(n)==="OptionalLoadLastFrame" || /^(NG8)?(OptionalImageLoader|LoadImageOptional|OptionalLoadImage)$/i.test(kind(n).replace(/[ _-]/g,""))) return w;
    if(n.outputs?.some(o=>o.type==="IMAGE") && w.name==="image" &&
        (w.options?.image_upload || n.widgets.some(x=>x.type==="button" && /upload.*image|choose.*file/i.test(x.name)))) return w;
}
const targets = graph => (graph?._nodes || []).filter(n=>vantage(n)||imageWidget(n));
function setImage(n,w,path) {
    if(kind(n)==="OptionalLoadLastFrame" && !/\.(png|jpe?g|webp|bmp|tiff?)$/i.test(path))
        throw Error("Auto Resize accepts PNG, JPEG, WebP, BMP and TIFF.");
    const values=w.options?.values;
    if(Array.isArray(values) && !values.includes(path)) w.options.values=[...values,path];
    w.value=path;
    w.callback?.call(w,path,app.canvas,n);
    if(kind(n)==="LoadImage" || kind(n)==="OptionalLoadLastFrame") {
        const i=path.lastIndexOf("/");
        const image=new Image();
        image.onload=()=>{
            if(w.value!==path) return;
            n.imgs=[image];
            n.setDirtyCanvas?.(true,true);
        };
        image.src=api.apiURL("/view?"+new URLSearchParams({type:"input",filename:path.slice(i+1),subfolder:i<0?"":path.slice(0,i)}));
    }
    n.setDirtyCanvas?.(true,true);
}
let drag;
function locate(e) {
    const nodes = targets(drag?.node.graph);
    const path = e.composedPath();
    const direct = nodes.find(n => n.widgets?.some(w => w.element && path.includes(w.element)));
    if (direct) return direct;
    const wrapper=path.find(el=>el.dataset?.nodeId!=null);
    if(wrapper) return nodes.find(n=>String(n.id)===wrapper.dataset.nodeId);
    const canvas = app.canvas;
    if (!path.includes(canvas?.canvas)) return;
    const pt = canvas.convertEventToCanvasOffset?.(e);
    if (pt) {
        const top=drag.node.graph.getNodeOnPos?.(pt[0],pt[1]);
        if(top) return nodes.includes(top)?top:undefined;
        return [...nodes].reverse().find(n=>n.isPointInside?.(pt[0],pt[1]));
    }
}
for (const event of ["dragover","drop"]) {
    window.addEventListener(event, e => {
        const path=e.composedPath();
        const gallery=path.find(el=>el.ng8Drop);
        if(gallery && (drag || Array.from(e.dataTransfer.types).includes("Files"))) {
            e.preventDefault();e.stopImmediatePropagation();
            gallery.ng8Drop(e,path.find(el=>el.dataset?.ng8Folder!==undefined));
            return;
        }
        if (!drag) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        const n = locate(e);
        if (event === "dragover") e.dataTransfer.dropEffect = n ? "copy" : "none";
        else {
            const active = drag;
            drag = null;
            active.applyImagesToLoader(n, active.paths);
        }
    }, true);
}
window.addEventListener("dragend", () => drag = null, true);

function build(node) {
    const host = document.createElement("div");
    const root = host.attachShadow({mode:"open"});
    root.innerHTML = `<style>
    :host{display:block;height:100%;color:#eef3fa;font:13px system-ui}
    main{box-sizing:border-box;background:#14191f;padding:12px;height:100%;display:flex;flex-direction:column;gap:9px;border-radius:10px}
    section{display:flex;gap:6px;align-items:center}
    input,button,select{background:#252e38;color:inherit;border:1px solid #42505e;border-radius:6px;padding:7px;font:inherit;min-width:0}
    button,select{cursor:pointer}button:hover,button.on{color:#ffda79;border-color:#ffda79}
    #q,#folder,#target{flex:1}#size{width:25%;accent-color:#65dfca}
    #grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(var(--tile,120px),1fr));grid-auto-rows:calc(var(--tile,120px) + 32px);min-height:0;gap:8px;align-content:start;overflow:auto;flex:1;overscroll-behavior:contain}
    article{box-sizing:border-box;height:calc(var(--tile,120px) + 32px);position:relative;background:#202832;cursor:grab;min-width:0;border-radius:7px;overflow:hidden;border:2px solid transparent}
    article.chosen{border-color:#65dfca}
    img{display:block;width:100%;height:var(--tile,120px);object-fit:contain;background:#101419;pointer-events:none}
    article button,b{position:absolute;top:4px;background:#101419dc;padding:3px 6px;border-radius:5px}
    article button{right:4px;font-size:16px}b{left:4px;color:#65dfca}
    span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:5px;font-size:12px}
    #add{background:#65dfca;color:#102622;font-weight:700}
    small{color:#acbecf;font-size:12px;overflow-wrap:anywhere}
    #tools{display:grid;gap:6px}#tools[hidden]{display:none}
    #tools button{font-size:12px;padding:6px;white-space:nowrap}
    #tools section:first-child button{flex:auto}
    #dest{flex:1}#chips{overflow-x:auto;min-height:38px;padding:1px;scrollbar-width:thin}
    #chips button{flex:none;max-width:210px;overflow:hidden;text-overflow:ellipsis;color:#87e2d2;border:1px dashed #467970}
    #chips button:hover{background:#24433e}
    label{font-size:12px;display:flex;align-items:center;gap:4px}
    small{max-height:36px;overflow:auto}#sync{accent-color:#65dfca}
    #cleanup button{padding:6px 4px;flex:auto;font-size:12px}
    #empty{color:#ffaba3}#storage{color:#83dfcd}
    </style><main>
    <section><input id="q" type="search" placeholder="Search files and folders"><button id="stars" title="Favorites only">&#9733;</button><button id="reload">Refresh</button></section>
    <section><select id="folder"></select><select id="sort"><option>Newest</option><option>Oldest</option><option>A-Z</option></select><input id="size" type="range" min="84" max="220" value="120" title="Thumbnail size"></section>
    <div id="tools"><section><button id="upload">Upload</button><input type="file" accept="image/*" multiple hidden id="pick"><button id="new">+ Folder</button><button id="renameFolder">Rename folder</button><button id="rename">Rename file</button></section>
    <section id="chips" title="Drop images onto a folder"></section>
    <section><select id="dest"></select><button id="transfer">Move selected</button><label title="Update loaders image paths in this graph"><input type="checkbox" id="sync" checked>Update loaders</label></section></div>
    <section id="cleanup"><button id="all">Select all</button><button id="safe">All except &#9733;</button><button id="dupes">Duplicates</button><button id="extras" hidden>Select extras</button><button id="empty" hidden>Empty trash</button></section>
    <small id="storage"></small>
    <div id="grid"></div><small id="info"></small>
    <section><button id="bin">View trash</button><button id="move" style="color:#ffaba3">Delete</button></section>
    <section><select id="target"></select><button id="clear">Clear</button><button id="add">Add selected</button></section></main>`;
    const $ = id => root.getElementById(id);
    const grid = $("grid"), selected = new Set();
    let trash = false, rows = [], favorites = new Set(), only = false, version = 0;
    try { favorites = new Set(JSON.parse(localStorage.getItem(key) || "[]")); } catch {}
    const msg = s => $("info").textContent = s;
    function loaders() {
        const old = $("target").value;
        const options = targets(node.graph).map(n => new Option("#"+n.id+" "+n.title,n.id));
        $("target").replaceChildren(...(options.length ? options : [new Option("No compatible loader","")]));
        if (options.some(o => o.value === old)) $("target").value = old;
    }
    function applyImagesToLoader(n, paths) {
        if(!paths.length) return msg("Select one or more images first.");
        const single=imageWidget(n);
        if(single) {
            if(paths.length!==1) return msg("This loader accepts one image. Select just one.");
            const graph=node.graph;
            graph.beforeChange?.();
            try {
                setImage(n,single,paths[0]);
                graph.change?.();selected.clear();mark();
                msg("Loaded "+paths.length+" image(s) into #"+n.id);
            } catch(err) {console.error(err);msg(err.message);}
            finally {graph.afterChange?.();}
            return;
        }
        const w = n?.widgets?.find(w => w.name === "image_paths");
        if (!w) return msg("Drop on a supported loader or choose one below.");

        const old = String(w.value || "").split("\n").filter(Boolean);
        const used = new Set(old.map(p=>p.replace(/^[01]\|/,"").replaceAll("\\","/")));
        const added = paths.filter(p => !used.has(p));
        if(added.some(p=>p.includes(","))) return msg("Rename files or folders with commas before adding to Vantage.");
        if (!added.length) return msg("Already in this loader.");
        if(kind(n)==="VantageMultiImageLoaderV2") {
            const max=Number(n.widgets.find(w=>w.name==="max_images")?.value||10);
            const bg=n.inputs?.find(i=>i.name==="background");
            const source=bg?.link!=null?n.getInputNode?.(n.inputs.indexOf(bg)):null;
            const reserved=bg?.link!=null && ![2,4].includes(source?.mode)?1:0;
            const left=Math.max(0,max-old.length-reserved);
            if(added.length>left) return msg("Vantage V2 has "+left+" free slot(s). Increase max_images or select fewer.");
        }
        const value = old.concat(added).join("\n");
        const graph = node.graph;
        graph.beforeChange?.();
        try {
            w.value = value;
            w.callback?.call(w,value,app.canvas,n);
            n.setDirtyCanvas?.(true,true);
            graph.change?.();
        } catch (err) { console.error(err); return msg("Check loader contents. Vantage refresh failed."); }
        finally { graph.afterChange?.(); }
        selected.clear(); mark();
        msg("Added "+added.length+" to #"+n.id+" | "+(old.length+added.length)+" total"+(old.length+added.length>8?" | H3 workflow uses up to 8":""));
    }
    let sizes={}, trashBytes=0, snapshot="", anchor=null, groups=null;
    function bytes(n) {
        const units=["B","KiB","MiB","GiB","TiB"];
        let i=0;
        while(n>=1024 && i<4) {n/=1024;i++;}
        return n.toFixed(i?1:0)+" "+units[i];
    }
    const total=paths=>paths.reduce((n,p)=>n+(sizes[p]||0),0);
    const visiblePaths=()=>Array.from(grid.children,el=>el.title);
    function bulk(protect) {
        selected.clear();anchor=null;
        for(const p of visiblePaths()) if(!protect||!favorites.has(p)) selected.add(p);
        mark();
    }
    function resetGroups() {
        groups=null;
        $("dupes").textContent="Duplicates";
        $("extras").hidden=true;
        $("dupes").hidden=trash;
        $("empty").hidden=!trash;
    }
    async function cleanup(data) {
        const r=await api.fetchApi("/ng8/gallery/cleanup",{method:"POST",
            headers:{"Content-Type":"application/json","X-NG8-Gallery":"1"},body:JSON.stringify(data)});
        const result=await r.json();
        if(!r.ok) throw Error(result.error||"Cleanup failed. Refresh.");
        return result;
    }
    $("all").onclick=()=>bulk(false);
    $("safe").onclick=()=>bulk(true);
    $("dupes").onclick=async()=>{
        if(busy||trash) return;
        selected.clear();
        if(groups) {resetGroups();draw();return;}
        busy=true;
        const stamp=version;
        msg("Comparing files by SHA-256...");
        try {
            const data=await cleanup({action:"duplicates"});
            if(version!==stamp) return;
            const known=new Map(rows);
            groups=new Map();
            let id=0;
            for(const entries of data.groups) {
                if(!entries.every(([p,t])=>known.get(p)===t)) continue;
                id++;
                for(const [p] of entries) groups.set(p,id);
            }
            $("dupes").textContent="Exit duplicates";
            $("extras").hidden=false;
            draw();
            if(data.skipped) msg(data.skipped+" skipped. Refresh and rescan.");
        } catch(err){msg(err.message);} finally {busy=false;}
    };
    $("extras").onclick=()=>{
        if(!groups) return;
        selected.clear();anchor=null;
        const keep=new Set();
        const paths=visiblePaths();
        for(const p of paths) if(favorites.has(p)) keep.add(groups.get(p));
        for(const p of paths) {
            const group=groups.get(p);
            if(!keep.has(group)) keep.add(group);
            else if(!favorites.has(p)) selected.add(p);
        }
        mark();
    };
    $("empty").onclick=async()=>{
        if(!trash||busy||!snapshot||!rows.length) return;
        if(only||$("q").value||$("folder").value) return msg("Clear all filters to review the entire trash first.");
        const phrase="EMPTY "+rows.length;
        const answer=window.prompt("Permanently delete ALL "+rows.length+" images in Trash ("+bytes(total(rows.map(r=>r[0])))+"), including any favorites? This cannot be undone. Type "+phrase+" to confirm.");
        if(answer!==phrase) return msg("Canceled. Nothing permanently deleted.");
        busy=true;
        try {
            const r=await cleanup({action:"empty",snapshot,confirmation:answer});
            selected.clear();await refresh();
            msg(r.removed+" permanently removed | "+r.failed+" skipped");
        } catch(err){msg(err.message);} finally{busy=false;}
    };
    function mark() {
        const order = new Map([...selected].map((p,i)=>[p,i+1]));
        for (const item of grid.children) {
            const i = order.get(item.title);
            item.classList.toggle("chosen",!!i);
            item.querySelector("b").textContent = i || "";
            item.querySelector("b").hidden = !i;
        }
        $("storage").textContent=(trash?"Trash ":"Inputs ")+bytes(total(rows.map(r=>r[0])))+
            (trash?"":" | Trash "+bytes(trashBytes))+" | Selected "+bytes(total([...selected]));
        msg(grid.childElementCount+" images | "+selected.size+" selected | Double-click to preview");
    }
    function preview(p) {
        const dialog = document.createElement("dialog");
        const image = new Image();
        const i = p.lastIndexOf("/");
        image.src = api.apiURL("/view?"+new URLSearchParams({type:"input",filename:p.slice(i+1),subfolder:(trash?".ng8-trash/":"")+(i<0?"":p.slice(0,i))}));
        dialog.style.cssText = "background:#111820;color:white;border:1px solid #52606f;border-radius:10px;cursor:zoom-out";
        image.style.cssText = "display:block;max-width:85vw;max-height:80vh;margin:auto";
        dialog.append(image,document.createTextNode(p+" • Click to close"));
        document.body.append(dialog);
        dialog.onclose = () => dialog.remove();
        dialog.onclick = () => dialog.close();
        dialog.showModal();
    }
    function draw() {
        const q = $("q").value.toLowerCase(), folder = $("folder").value;
        const mode = $("sort").selectedIndex;
        const files = rows.filter(([p])=>(!groups||groups.has(p)) && (folder==="/"? !p.includes("/"):p.startsWith(folder)) && p.toLowerCase().includes(q) && (!only || favorites.has(p)));
        files.sort(([a,x],[b,y])=> (groups?groups.get(a)-groups.get(b):0) || (mode===0 ? y-x : mode===1 ? x-y : 0) || a.localeCompare(b));
        const frag = document.createDocumentFragment();
        for (const [p,m] of files) {
            const el = document.createElement("article");
            el.title = p; el.draggable = !trash;
            el.innerHTML = '<img loading="lazy" draggable="false"><span></span><b></b><button title="Toggle favorite">&#9733;</button>';
            el.querySelector("span").textContent = (groups?"#"+groups.get(p)+" | ":"")+p.split("/").pop();
            const img = el.querySelector("img");
            img.alt = "No preview";
            img.src = api.apiURL("/ng8/gallery/thumb?"+new URLSearchParams({file:p,v:m,trash:trash?1:0}));
            const star = el.querySelector("button");
            star.classList.toggle("on", favorites.has(p));
            star.onclick = e => {
                e.stopPropagation();
                if (favorites.has(p)) favorites.delete(p); else favorites.add(p);
                star.classList.toggle("on", favorites.has(p));
                if (only) {el.remove();mark();}
                try {localStorage.setItem(key,JSON.stringify([...favorites]));} catch {msg("Favorites available for this session only.");}
            };
            el.onclick = e => {
                const paths=visiblePaths();
                if(e.shiftKey && anchor && paths.includes(anchor)) {
                    const a=paths.indexOf(anchor), b=paths.indexOf(p);
                    for(let i=Math.min(a,b);i<=Math.max(a,b);i++) selected.add(paths[i]);
                } else {
                    if(selected.has(p)) selected.delete(p); else selected.add(p);
                    anchor=p;
                }
                mark();
            };
            el.ondblclick = e => {if(e.target!==star) preview(p);};
            el.ondragstart = e => {
                const paths = selected.has(p) ? [...selected] : [p];
                e.dataTransfer.setData("application/x-ng8-gallery","images");
                e.dataTransfer.effectAllowed = "copyMove";
                drag = {node,paths,applyImagesToLoader};
            };
            frag.append(el);
        }
        grid.replaceChildren(frag); grid.scrollTop=0;mark();
    }
    async function refresh(preferred) {
        loaders(); msg("Reading input folder...");
        const id = ++version;
        try {
            const response = await api.fetchApi("/ng8/gallery/list?folders=1"+(trash?"&trash=1":""));
            if (!response.ok) throw Error(response.status);
            const data = await response.json();
            if (id !== version) return;
            rows = data.files || data;
            snapshot=data.snapshot||"";sizes=data.sizes||{};trashBytes=data.trashBytes||0;
            resetGroups();anchor=null;
            const existing = new Set(rows.map(([p])=>p));
            for(const p of selected) if(!existing.has(p)) selected.delete(p);
            const folders = new Set();
            for(const [p] of rows) {
                let path = "";
                for(const part of p.split("/").slice(0,-1)) {path += part+"/";folders.add(path);}
            }
            populate(data.folders || [...folders].sort(),typeof preferred==="string"?preferred:$("folder").value);
            draw();
        } catch (err) {msg("Cannot read input folder. Restart ComfyUI and refresh.");console.error(err);}
    }
    let busy = false;
    const folderName = () => $("folder").value === "/" ? "" : $("folder").value.replace(/\/$/,"");
    const destination = () => $("dest").value;
    function populate(folders,prev) {
        const options = () => folders.map(f=>new Option(f,f));
        $("folder").replaceChildren(new Option("All folders",""),new Option("Uncategorized","/"),...options());
        if(prev==="/" || folders.includes(prev)) $("folder").value=prev;
        const last=destination();
        $("dest").replaceChildren(new Option("Input root",""),...options());
        if(folders.includes(last)) $("dest").value=last;
        $("chips").replaceChildren();
        for(const f of ["",...folders]) {
            const btn=document.createElement("button");
            btn.dataset.ng8Folder=f;
            btn.textContent=f.replace(/\/$/,"") || "Input root";
            btn.title="Open or drop images here: "+btn.textContent;
            btn.onclick=()=>{$("folder").value=f||"/";draw();};
            $("chips").append(btn);
        }
    }
    function relink(result) {
        const remap = p => result.previous && p.startsWith(result.previous)
            ? result.folder+p.slice(result.previous.length)
            : (Object.hasOwn(result.changed||{},p)?result.changed[p]:p);
        favorites=new Set([...favorites].map(remap));
        try {localStorage.setItem(key,JSON.stringify([...favorites]));} catch {}
        if (!$("sync").checked) return "";
        let count=0, failed=0;
        const graph=node.graph;
        for(const loader of targets(graph)) {
            const single=imageWidget(loader);
            if(single) {
                const old=single.value.replaceAll("\\","/");
                const next=remap(old);
                if(next!==old) {
                    graph.beforeChange?.();
                    try {setImage(loader,single,next);graph.change?.();count++;}
                    catch(err){console.error(err);failed++;}
                    finally {graph.afterChange?.();}
                }
                continue;
            }
            const w=loader.widgets?.find(w=>w.name==="image_paths");
            if(!w) continue;
            const before=String(w.value||"");
            const value=before.split(kind(loader)==="VantageMultiImageLoaderV2"?/(\n)/:/([\n,])/).map(part=>{
                const m=part.match(/^(\s*(?:[01]\|)?)(.*?)(\s*)$/);
                if(!m) return part;
                const old=m[2].replaceAll("\\","/"), next=remap(old);
                return old===next ? part : m[1]+next+m[3];
            }).join("");
            if(value===before) continue;
            graph.beforeChange?.();
            try {
                w.value=value;
                w.callback?.call(w,value,app.canvas,loader);
                loader.setDirtyCanvas?.(true,true);
                graph.change?.();count++;
            } catch(err) {failed++; console.error(err);}
            finally {graph.afterChange?.();}
        }
        return (count?" | "+count+" loader(s) updated. Save workflow.":"")+
            (failed?" | Check loader references.":"");
    }
    async function post(data,file) {
        const res=await api.fetchApi("/ng8/gallery/organize"+(file?"?"+new URLSearchParams(data):""),{
            method:"POST",headers:{"X-NG8-Gallery":"1","Content-Type":file?"application/octet-stream":"application/json"},
            body:file||JSON.stringify(data)
        });
        const result=await res.json().catch(()=>({error:"Server error "+res.status}));
        if(!res.ok || result.error) throw Error(result.error||"Request failed");
        return result;
    }
    function chosen(paths) {
        const visible=new Set([...grid.children].map(el=>el.title));
        if(!paths.length || paths.length>500) {msg("Select 1 to 500 images.");return;}
        if(paths.some(p=>!visible.has(p))) {msg("Selection includes hidden files. Clear or show all first.");return;}
        return rows.filter(([p])=>paths.includes(p));
    }
    async function change(action,dest="",paths=[...selected]) {
        if(busy||trash) return;
        const data={action,folder:folderName()};
        if(action==="move"||action==="rename") {
            data.items=chosen(paths); if(!data.items) return;
            if(action==="rename") {
                if(paths.length!==1) return msg("Select one image to rename.");
                data.name=window.prompt("Rename image. Keep the file extension.",paths[0].split("/").pop());
                if(!data.name) return;
            } else {
                data.folder=dest.replace(/\/$/,"");
                if(!window.confirm("Move "+paths.length+" image(s) to "+(dest||"input root")+"?\nOther saved workflows may need relinking.")) return;
            }
        } else {
            const rename=action==="folderRename";
            if(rename && !data.folder) return msg("Open a specific folder first.");
            data.name=window.prompt(rename?"Rename this folder and all its contents. Other saved workflows may need relinking.":"New folder inside "+(data.folder||"input root"),rename?data.folder.split("/").pop():"");
            if(!data.name) return;
        }
        busy=true;
        try {
            const result=await post(data);
            const note=relink(result);
            for(const p of Object.keys(result.changed||{})) selected.delete(p);
            if(result.folder) {
                selected.clear(); $("q").value="";only=false;$("stars").classList.remove("on");
            }
            await refresh(result.folder);
            msg((result.folder?"Opened "+result.folder:Object.keys(result.changed).length+" updated")+
                (result.errors?.length?" | "+result.errors.length+" skipped. "+result.errors[0]:"")+note);
        } catch(err){msg(err.message);} finally {busy=false;}
    }
    async function upload(files,folder=folderName()) {
        if(busy||trash||!files.length) return;
        busy=true;
        let count=0,first="";
        try {
            for(const file of files) {
                msg("Uploading "+file.name);
                try {await post({folder,name:file.name},file);count++;}
                catch(err){if(!first)first=err.message;}
            }
            if(count) {$("q").value="";only=false;$("stars").classList.remove("on");}
            await refresh(folder?folder+"/":"/");
            msg(count+" uploaded to "+(folder||"input root")+(first?" | "+(files.length-count)+" skipped. "+first:""));
        } finally {busy=false;}
    }
    $("chips").addEventListener("wheel",e=>{
        if(e.deltaY && $("chips").scrollWidth>$("chips").clientWidth){
            e.preventDefault();$("chips").scrollLeft+=e.deltaY;
        }
    },{passive:false});
    $("new").onclick=()=>change("mkdir");
    $("renameFolder").onclick=()=>change("folderRename");
    $("rename").onclick=()=>change("rename");
    $("transfer").onclick=()=>change("move",destination());
    $("upload").onclick=()=>$("pick").click();
    $("pick").onchange=e=>{upload([...e.target.files]);e.target.value="";};
    const drop=(e,chip)=>{
        if(trash||busy) return;
        if(e.type==="dragover") {
            e.dataTransfer.dropEffect=drag?(chip?"move":"none"):"copy";
            if(chip) $("dest").value=chip.dataset.ng8Folder;
            return;
        }
        if(drag) {
            const active=drag;drag=null;
            if(chip && active.node===node) change("move",chip.dataset.ng8Folder,active.paths);
        } else upload([...e.dataTransfer.files],chip?chip.dataset.ng8Folder.replace(/\/$/,""):folderName());
    };
    host.ng8Drop=drop;

    $("bin").onclick = () => {
        if (busy) return;
        trash = !trash; snapshot="";resetGroups(); $("tools").hidden=trash;
        $("bin").textContent = trash ? "Back to images" : "View trash";
        $("move").textContent = trash ? "Restore" : "Delete";
        $("move").style.color = trash ? "#65dfca" : "#ffaba3";
        $("add").disabled = $("target").disabled = trash;
        selected.clear(); rows=[]; grid.replaceChildren();
        $("q").value = ""; $("folder").value = ""; only=false;
        $("stars").classList.remove("on");
        refresh();
    };
    $("move").onclick = async () => {
        if (busy) return;
        const items = rows.filter(([p])=>selected.has(p));
        if (!items.length || items.length > 500) return msg("Select 1 to 500 images.");
        const visible = new Set([...grid.children].map(e=>e.title));
        const hidden = items.filter(([p])=>!visible.has(p)).length;
        if (hidden) return msg(hidden+" selected outside this filter. Clear selection or show all before moving.");
        const action = trash ? "Restore" : "Move to Trash";
        const list = items.slice(0,10).map(([p])=>p).join("\n");
        const warning = trash ? "Existing files will not be overwritten." : "These files will move to the gallery trash. Workflows using them may fail until restored.";
        if (!window.confirm((!trash && items.some(([p])=>favorites.has(p))?"Selection includes favorites!\n":"")+action+" ("+items.length+")?\n\n"+list+(items.length>10?"\n+ "+(items.length-10)+" more":"")+"\n\n"+warning)) return;
        busy = true;
        try {
            const response = await api.fetchApi("/ng8/gallery/move",{
                method:"POST", headers:{"Content-Type":"application/json","X-NG8-Gallery":"1"},
                body:JSON.stringify({action:trash?"restore":"trash",items})
            });
            if (!response.ok) throw Error(response.status);
            const result = await response.json();
            for(const name of result.moved) selected.delete(name);
            await refresh();
            msg(result.moved.length+(trash?" restored":" moved to Trash")+(result.failed.length?" · "+result.failed.length+" skipped. "+result.failed[0]:""));
        } catch(err) {msg("Move failed. Refresh and check that ComfyUI was restarted.");console.error(err);}
        finally {busy=false;}
    };
    $("q").oninput = $("folder").onchange = $("sort").onchange = draw;
    $("stars").onclick = () => {only=!only;$("stars").classList.toggle("on",only);draw();};
    $("clear").onclick = () => {selected.clear();anchor=null;mark();};
    $("reload").onclick = refresh;
    $("target").onpointerdown = loaders;
    $("add").onclick = () => {loaders();applyImagesToLoader(targets(node.graph).find(n=>String(n.id)===$("target").value),[...selected]);};
    for (const name of ["pointerdown","mousedown","keydown","wheel","dragstart"]) host.addEventListener(name,e=>e.stopPropagation());
    const widget = node.addDOMWidget("Gallery","ng8_gallery",host,{serialize:false,hideOnZoom:false});
    const tile = () => Number($("size").value);
    // Four toolbar rows, status and margins, plus two complete thumbnail rows.
    const minPanel = () => 465 + 2 * (tile() + 32) + 8;
    const inset = () => Math.max(40, widget.last_y || 0) + 20;
    const minHeight = () => minPanel() + inset();
    let manualHeight = 0, sizing = false;
    function fit(h) {
        node.min_size = [420, minHeight()];
        host.style.height = Math.max(minPanel(),h-inset())+"px";
    }
    widget.computeSize = width => [Math.max(360,(width || 540)-30), minPanel()];
    const priorResize = node.onResize;
    node.onResize = function(size) {
        priorResize?.call(this,size);
        size[0] = Math.max(420,size[0]);
        size[1] = Math.max(minHeight(),size[1]);
        if (!sizing) manualHeight = size[1] - minHeight();
        fit(size[1]);
    };
    function resizePanel() {
        const height = minHeight()+manualHeight;
        sizing = true;
        try {
            fit(height);
            node.setSize([Math.max(420,node.size?.[0]||540),height]);
            node.setDirtyCanvas?.(true,true);
        } finally {sizing=false;}
    }
    $("size").oninput = () => {
        grid.style.setProperty("--tile",tile()+"px");
        resizePanel();
    };
    node.setSize([540,minHeight()]);
    setTimeout(() => {
        manualHeight = Math.max(0,(node.size?.[1]||0)-minHeight());
        resizePanel();
        refresh();
    },200);
}
// Vantage V1 passes the entire relative path as filename. ComfyUI's view
// endpoint expects the directory separately. Only touch this widget's images.
const observedPreviews = new WeakSet();
function watchVantagePreviews(node) {
    const el = node.widgets?.find(w => w.name === "Gallery" || w.type === "html_gallery")?.element;
    if (!el?.querySelectorAll || observedPreviews.has(el)) return;
    observedPreviews.add(el);
    function repair(img) {
        const src = img.getAttribute("src");
        if (!src) return;
        let url;
        try { url = new URL(src, document.baseURI); } catch { return; }
        const params = url.searchParams;
        if (url.origin !== location.origin || !url.pathname.endsWith("/api/view") ||
            params.get("type") !== "input" || params.get("subfolder")) return;
        const path = (params.get("filename") || "").replaceAll("\\", "/");
        const parts = path.split("/");
        if (parts.length < 2 || parts.some(p => !p || p === "." || p === "..")) return;
        params.set("filename", parts.pop());
        params.set("subfolder", parts.join("/"));
        img.src = api.apiURL("/view?" + params.toString());
    }
    function visit(child) {
        if (child.nodeName === "IMG") repair(child);
        else child.querySelectorAll?.("img").forEach(repair);
    }
    const observer = new MutationObserver(records => {
        for (const record of records) {
            if (record.type === "attributes") visit(record.target);
            else record.addedNodes.forEach(visit);
        }
    });
    observer.observe(el, {childList:true, subtree:true, attributes:true, attributeFilter:["src"]});
    visit(el);
}

app.registerExtension({name:"NG8.ImageGallery",nodeCreated(node){
    if (kind(node) === "VantageMultiImageLoader") {
        setTimeout(() => watchVantagePreviews(node), 0);
    }
    if(node.comfyClass==="NG8ImageGallery") build(node);
}});
