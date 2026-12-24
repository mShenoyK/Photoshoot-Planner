// Keep the preview and both downloads on the same layout engine.
const Catalogue = (() => {
  const cocoa = "#59280F", cream = "#FFF9EF", gold = "#F4B65F",
    caramel = "#CB8038", peach = "#EE9474";
  const face = (size, display = false) =>
    size + "px " + (display ? "F, Georgia, serif" : "N, system-ui, sans-serif");
  const price = n => "₹" + Number(n).toLocaleString("en-IN", {maximumFractionDigits:2});

  function wrap(ctx, text, width, font) {
    ctx.font = font;
    const lines = [];
    let line = "";
    for (const word of text.trim().split(/\s+/)) {
      const next = line ? line + " " + word : word;
      if (ctx.measureText(next).width <= width) { line = next; continue; }
      if (line) lines.push(line);
      line = "";
      for (const ch of word) {
        if (line && ctx.measureText(line + ch).width > width) {
          lines.push(line);
          line = "";
        }
        line += ch;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  function layout(ctx, menu, mobile) {
    const width = mobile ? 1080 : 1358, height = 1920,
      inset = mobile ? 76 : 90, right = width - inset,
      nameSize = mobile ? 49 : 44, copy = mobile ? 36 : 32,
      start = mobile ? 658 : 506, end = 1708;
    const pages = [];
    let used = 0;
    for (const item of menu.items.filter(item => item.available)) {
      const cost = price(item.price);
      ctx.font = face(nameSize);
      const reserve = Math.max(172, Math.ceil(ctx.measureText(cost).width) + 54);
      const names = wrap(ctx, item.name, right - inset - reserve - 35, face(nameSize,true));
      const notes = wrap(ctx, item.highlight, right - inset, face(copy));
      const size = names.length * (nameSize + 9) + (notes.length + 1) * (copy + 9) + 54;
      if (size > end - start) throw Error("Please shorten the name or highlights for " + item.name);
      if (!pages.length || used + size > end - start) {
        pages.push([]);
        used = 0;
      }
      pages.at(-1).push({names,notes,cost,reserve,size,quantity:item.quantity});
      used += size;
    }
    // Rebalance short final pages without reordering or splitting a variety.
    const sum = rows => rows.reduce((total,row) => total + row.size,0);
    for(let pass=1;pass<pages.length;pass++) {
      for(let i=pages.length-1;i>0;i--) {
        const before=pages[i-1], after=pages[i];
        while(before.length>1 && sum(before)-sum(after)>before.at(-1).size &&
              sum(after)+before.at(-1).size<=end-start)
          after.unshift(before.pop());
      }
    }
    return {width,height,inset,right,nameSize,copy,start,end,pages,mobile,menu};
  }

  function draw(canvas, plan, index, logo, scale = 1) {
    const {width:w,height:h,inset:left,right,nameSize,copy,start,end,pages,mobile,menu} = plan;
    canvas.width = w * scale;
    canvas.height = h * scale;
    const c = canvas.getContext("2d");
    c.scale(scale,scale);
    function rect(x,y,width,height,fill,r=0) {
      c.fillStyle = fill;
      c.beginPath();
      c.roundRect(x,y,width,height,r);
      c.fill();
    }
    function text(value,x,y,font,align="left",colour=cocoa,maxWidth=w) {
      c.font=font;
      c.textAlign=align;
      c.fillStyle=colour;
      c.textBaseline="middle";
      c.fillText(value,x,y,maxWidth);
    }
    function stripe(y) {
      const side=w/36;
      for (let i=0;i<36;i++)
        for(let j=0;j<2;j++)
          rect(i*side,y+j*side,side+0.5,side+0.5,(i+j)%2 ? gold : cream);
    }
    function sparks(x,y,dir) {
      c.save();
      c.translate(x,y);
      c.scale(dir,1);
      for (const angle of [-0.62,0,0.62]) {
        c.save(); c.rotate(angle);
        rect(20,-7,angle ? 38 : 60,14,angle ? peach : caramel,7);
        c.restore();
      }
      c.restore();
    }
    rect(0,0,w,h,cream);
    const side=mobile ? 554 : 540, cx=mobile ? w/2 : 322, cy=mobile ? 294 : 286;
    c.save();
    c.beginPath(); c.arc(cx,cy,side/2,0,2*Math.PI); c.clip();
    c.drawImage(logo,cx-side/2,cy-side/2,side,side);
    c.restore();
    stripe(0);
    if (mobile) {
      sparks(235,300,-1); sparks(w-235,300,1);
      text("Cookie menu",w/2,566,face(83,true),"center");
    } else {
      text("Cookie menu",931,267,face(91,true),"center",cocoa,640);
      sparks(930,170,1); sparks(930,170,-1);
      rect(773,346,316,9,peach,5);
    }
    const rows=pages[index];
    const spare = end - start - rows.reduce((sum,r)=>sum+r.size,0);
    const extra = Math.min(128,spare/rows.length);
    let y=start + (spare-extra*rows.length)/2;
    for(const row of rows) {
      rect(left,y,right-left,3,gold);
      let line = y + 27 + extra/2 + nameSize/2;
      rect(right-row.reserve,line-35,row.reserve,70,gold,35);
      text(row.cost,right-row.reserve/2,line+2,face(nameSize),"center",cocoa,row.reserve-28);
      for(const name of row.names) {
        text(name,left,line,face(nameSize,true));
        line += nameSize+9;
      }
      line -= 3;
      text(row.quantity,left,line,face(copy),"left","#86421D",right-left);
      for(const note of row.notes) {
        line += copy+9;
        text(note,left,line,face(copy));
      }
      y+=row.size+extra;
    }
    rect(left,y,right-left,3,gold);
    const footer=h-170;
    rect(0,footer,w,170,cocoa);
    for(let k=0;k<36;k++) {
      c.beginPath(); c.arc((k+.5)*w/36,footer,w/72+.3,0,Math.PI*2);
      c.fillStyle=cocoa; c.fill();
    }
    const page = pages.length > 1 ? "   •   "+(index+1)+" / "+pages.length : "";
    text(menu.note+page,w/2,footer+43,face(36),"center",gold,w-100);
    text(menu.contact,w/2,footer+108,face(49),"center",cream,w-100);
  }

  // PDF pages contain the rendered JPEGs so the logo, fonts and ₹ survive offline.
  function pdf(images) {
    const parts=[], offsets=[0], encoder=new TextEncoder();
    let bytes=0;
    function push(data) {
      const part=typeof data==="string" ? encoder.encode(data) : data;
      parts.push(part); bytes+=part.length;
    }
    function object(id,body,stream) {
      offsets[id]=bytes;
      push(id+" 0 obj\n"+body);
      if(stream) { push("\nstream\n"); push(stream); push("\nendstream"); }
      push("\nendobj\n");
    }
    push("%PDF-1.4\n%âãÏÓ\n");
    object(1,"<< /Type /Catalog /Pages 2 0 R >>");
    object(2,"<< /Type /Pages /Count "+images.length+" /Kids ["+
      images.map((_,i)=>(3+i*3)+" 0 R").join(" ")+"] >>");
    images.forEach(({data,width,height},i)=>{
      const id=3+3*i;
      object(id,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.276 841.89] /Resources << /XObject << /Art ${id+1} 0 R >> >> /Contents ${id+2} 0 R >>`);
      object(id+1,`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${data.length} >>`,data);
      const stream=encoder.encode("q 595.276 0 0 841.89 0 0 cm /Art Do Q");
      object(id+2,"<< /Length "+stream.length+" >>",stream);
    });
    const at=bytes;
    push("xref\n0 "+offsets.length+"\n0000000000 65535 f \n");
    for(const offset of offsets.slice(1)) push(String(offset).padStart(10,"0")+" 00000 n \n");
    push("trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+at+"\n%%EOF\n");
    return new Blob(parts,{type:"application/pdf"});
  }

  function open() {
    const saved=d.catalogue;
    const input=(label,key,value,max,placeholder="") =>
      `<label>${label}<input name="${key}" maxlength="${max}" value="${esc(value)}" placeholder="${placeholder}"></label>`;
    show("Cookie menu", `<form class="catalogue">
      <section class="editMenu">
        <div class="menuIntro"><img src="/biscuddle-logo.webp" alt="Biscuddle"><div><strong>Menu &amp; catalogue</strong>
        <p>Choose this week’s varieties. Only available items appear in downloads.</p></div></div>
        ${input("Ordering note","note",saved.note,42)}
        ${input("Contact line","contact",saved.contact,36)}
        <div class="menuItems"></div>
        <div class="menuAdd">
          <label>Add from recipes<select name="recipe"><option value="">Select a cookie…</option>
          ${d.recipes.map((r,i)=>`<option value="${i}">${esc(r.name)} · ${r.price ? price(r.price)+" each" : "Set price"}</option>`).join("")}</select></label>
          ${btn("Add recipe","","addRecipe")}
        </div>
        ${btn("+ Custom variety","","addCustom")}
        <small>Recipe prices start at one cookie. Enter the total selling price for the quantity shown. Menu edits leave recipes unchanged.</small>
        ${btn(icon("eye")+" Preview & download","","previewMenu primary")}
      </section>
      <section class="menuOutput" hidden>
        ${btn(icon("arrow-left")+" Edit menu","","editAgain")}
        <div class="pair menuFormats">${btn("Mobile JPEG","","mobileFormat")}${btn("A4 PDF","","printFormat")}</div>
        <canvas aria-label="Cookie menu preview"></canvas>
        <div class="row menuPager">${btn("Previous","","prevMenu")}<span aria-live="polite"></span>${btn("Next","","nextMenu")}</div>
        <div class="downloads"></div>
      </section>
      <button class="primary">Save menu</button></form>`);
    const form=modal.querySelector(".catalogue"), get=s=>form.querySelector(s),
      list=get(".menuItems"), picker=get("select"), edit=get(".editMenu"),
      output=get(".menuOutput"), canvas=get("canvas"), downloads=get(".downloads"),
      error=modal.querySelector(".error"), logo=new Image();
    logo.src="/biscuddle-logo.webp";
    const setError=message=>{error.textContent=message;};
    function add(item={},focus=false) {
      if(list.children.length>=60) return setError("A menu can contain up to 60 varieties.");
      const row=document.createElement("article");
      row.className="menuCard";
      row.innerHTML=`<div class="row"><label><input type="checkbox" name="available" ${item.available===false?"":"checked"}> Available</label>
        <button type="button" aria-label="Remove variety">Remove</button></div>
        ${input("Variety","variety",item.name||"",90,"Almond oats biscuits")}
        <div class="pair">${input("Quantity","quantity",item.quantity||"",24,"6 cookies or 150 g")}
        <label>Pack price (₹)<input type="number" name="total" inputmode="decimal" min="0.01" max="999999" step="0.01" value="${item.price||""}"></label></div>
        ${input("Key highlights","highlight",item.highlight||"",110,"Toasted almonds and rolled oats")}`;
      list.append(row);
      row.querySelector("button").onclick=()=>{row.remove();dirty=true;setError("");};
      if(focus) { dirty=true; setError(""); row.querySelector("[name=variety]").focus(); }
    }
    saved.items.forEach(item=>add(item));
    if(!d.recipes.length) get(".menuAdd").hidden=true;
    get(".addRecipe").disabled=true;
    picker.onchange=()=>{ get(".addRecipe").disabled=picker.value===""; };
    get(".addRecipe").onclick=()=>{
      const recipe=d.recipes[picker.value];
      if(!recipe) return;
      add({name:recipe.name,quantity:"1 cookie",price:recipe.price},true);
      picker.value=""; picker.onchange();
    };
    get(".addCustom").onclick=()=>add({},true);
    function read(preview) {
      setError("");
      const value=(el,key)=>el.querySelector('[name="'+key+'"]').value.trim();
      const menu={note:value(form,"note"),contact:value(form,"contact"),items:[]};
      if(!menu.note || !menu.contact) { setError("Enter an ordering note and contact line."); return; }
      for(const row of list.children) {
        const item={name:value(row,"variety"),quantity:value(row,"quantity"),
          price:Number(value(row,"total")),highlight:value(row,"highlight"),
          available:row.querySelector("[name=available]").checked};
        if(!item.name || !item.quantity || !(item.price>0) || !row.querySelector("[name=total]").validity.valid) {
          setError("Complete the variety, quantity and positive pack price for item "+(menu.items.length+1)+".");
          row.scrollIntoView({block:"center"}); return;
        }
        menu.items.push(item);
      }
      if(preview && !menu.items.some(i=>i.available)) {
        setError("Add at least one available variety to preview the menu.");return;
      }
      return menu;
    }
    let plan,pageIndex=0,revision=0;
    function showPage(i) {
      pageIndex=i;
      draw(canvas,plan,i,logo);
      get(".menuPager").hidden=plan.pages.length===1;
      get(".prevMenu").disabled=i===0;
      get(".nextMenu").disabled=i===plan.pages.length-1;
      get(".menuPager span").textContent=(i+1)+" of "+plan.pages.length;
    }
    function toggle(preview) {
      edit.hidden=preview; output.hidden=!preview;
      modal.querySelector(".sheetBody").scrollTop=0;
      modal.scrollTop=0;
    }
    const jpeg=surface=>new Promise((resolve,reject)=>surface.toBlob(blob=>
      blob ? resolve(blob) : reject(Error("Image export failed.")),"image/jpeg",0.96));
    function link(blob,label,file) {
      const a=document.createElement("a");
      a.textContent=label; a.download=file;
      const url=URL.createObjectURL(blob);
      a.href=url; downloads.append(a);
      return url;
    }
    let urls=[];
    function clear() {
      revision++;
      downloads.replaceChildren();
      urls.forEach(url=>URL.revokeObjectURL(url)); urls=[];
    }
    modal.addEventListener("close",clear,{once:true});
    async function preview(mobile) {
      const menu=read(true);
      if(!menu) return;
      clear();
      const current=revision;
      const surface=document.createElement("canvas");
      try {
        toggle(true);
        get(".mobileFormat").setAttribute("aria-pressed",String(mobile));
        get(".printFormat").setAttribute("aria-pressed",String(!mobile));
        downloads.textContent="Preparing "+(mobile?"JPEG…":"PDF…");
        canvas.hidden=true; get(".menuPager").hidden=true;
        await Promise.all([logo.decode(),document.fonts.load(face(49)),document.fonts.load(face(49,true))]);
        if(current!==revision) return;
        const layoutPlan=layout(surface.getContext("2d"),menu,mobile);
        plan=layoutPlan;
        showPage(0); canvas.hidden=false;
        const images=[], count=plan.pages.length;
        for(let i=0;i<count;i++) {
          draw(surface,layoutPlan,i,logo,mobile?1:2);
          const blob=await jpeg(surface);
          if(current!==revision) return;
          if(mobile) {
            if(!i) downloads.replaceChildren();
            urls.push(link(blob,"Download JPEG"+(count>1?" · "+(i+1)+" of "+count:""),
              "Biscuddle-Menu-"+(i+1)+".jpg"));
          } else {
            images.push({data:new Uint8Array(await blob.arrayBuffer()),width:surface.width,height:surface.height});
            if(current!==revision) return;
          }
        }
        if(!mobile) {
          downloads.replaceChildren();
          urls.push(link(pdf(images),"Download PDF · "+count+(count===1?" page":" pages"),"Biscuddle-Menu.pdf"));
        }
      } catch(e) {
        if(current!==revision) return;
        toggle(false);
        setError("Couldn’t generate the menu. "+e.message);
      } finally { surface.width=surface.height=0; }
    }
    get(".previewMenu").onclick=()=>preview(true);
    get(".mobileFormat").onclick=()=>preview(true);
    get(".printFormat").onclick=()=>preview(false);
    get(".prevMenu").onclick=()=>showPage(pageIndex-1);
    get(".nextMenu").onclick=()=>showPage(pageIndex+1);
    get(".editAgain").onclick=()=>{clear();toggle(false);};
    form.addEventListener("keydown", event=>{
      if(event.key==="Enter" && event.target.matches("input")) event.preventDefault();
    });
    form.onsubmit=async event=>{
      event.preventDefault();
      const x=read(false);
      if(x && await api("catalogue",{x})) notice("Menu saved for the bakery.");
    };
  }
  return {open,layout,draw,pdf};
})();
