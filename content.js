(async () => {
  // get data and shit
  const DATA_URL = "https://raw.githubusercontent.com/Polyratings/polyratings-data/data/professor-dump.json";
  const res = await fetch(DATA_URL);
  const data = await res.json();
  
  // lowercased map/dictionary (name, information) 
  const profInfo = new Map();

  for (const p of data) {
    let rawFirst = (p.firstName || "").trim(); 
    rawFirst = rawFirst.replace(/\.$/, ""); // ignore periods cus some teachers include them for no reason

    const lastRaw = (p.lastName || "").trim(); // 
    if (!rawFirst || !lastRaw) continue;

    // All possible first name variants
    const firstVariants = [rawFirst]; // Add normal first name
    if (rawFirst.includes(" ")) {
      // add only the first token if there's a space
      firstVariants.push(rawFirst.split(/\s+/)[0]);
    }

    // All possible last name variants
    const lastVariants = [lastRaw]; // Add normal last name
    // If hyphenated add each token individually
    if (lastRaw.includes("-")) {
      lastRaw.split("-").map(s => s.trim()).filter(Boolean).forEach(part => {
        lastVariants.push(part);
      });
    }

    // Add every combination to the map
    for (const f of firstVariants) {
      for (const l of lastVariants) {
        const full = `${f} ${l}`.trim().toLowerCase();
        profInfo.set(full, p);
      }
    }
  }


  // Create regex of all names to find them in the page
  const names = Array.from(profInfo.keys()); 
  const namesRegex = new RegExp(
    `(?<!\\p{L})(?:${names.map(escapeRegex).join("|")})(?!\\p{L})`,
    "giu"
  );

  // Once changes to the page have stopped for 150ms call decorate names whcih wraps the names in a spans
  const scan = debounce(() => {
    replaceNames(document.body, namesRegex);
    addMissingProfessorWrappers();
  }, 150);

  // Dont create a new popup from the name within the popup
  const obs = new MutationObserver(muts => {
    for (const m of muts) {
      if (m.target && m.target.closest && (
          m.target.closest("#popup") ||  
          m.target.closest("[popup-ignore='1']")  
      )) return;
    }
    scan();
  });

  obs.observe(document, { subtree: true, childList: true, characterData: true });
  scan();
  // Actually implement the popup
  installHoverPopup(document, profInfo);

  
})();


function normalizeName(s){ return (s||"").toLowerCase().replace(/\s+/g," ").trim(); }
function slugify(s){ return normalizeName(s).replace(/[^a-z0-9]+/g,"-"); }

function getInstructorNamePs(doc=document) {
  const out = new Set();

  doc.querySelectorAll('div[role="gridcell"][header="Instructor"]')
    .forEach(cell => {
      const p = cell.querySelector('p.cx-MuiTypography-root.cx-MuiTypography-body1')
            || cell.querySelector('p[class*="MuiTypography-body1"]');
      if (p) out.add(p);
    });

  doc.querySelectorAll('dt').forEach(dt => {
    const label = (dt.textContent || '').trim();
    if (!/\bInstructor\b/i.test(label)) return;
    let sib = dt.nextElementSibling;
    while (sib && sib.tagName !== 'DD') sib = sib.nextElementSibling;
    if (!sib) return;
    const p = sib.querySelector('p.cx-MuiTypography-root.cx-MuiTypography-body1')
          || sib.querySelector('p[class*="MuiTypography-body1"]');
    if (p) out.add(p);
  });

  return [...out];
}

function addMissingProfessorWrappers() {
  for (const p of getInstructorNamePs(document)) {
    if (p.closest('#popup,[popup-ignore="1"]')) continue;

    const hasFound   = !!p.querySelector('.prof-name');
    const hasAddWrap = !!p.querySelector('.poly-add-wrap');

    if (hasFound && hasAddWrap) {
      const wrap = p.querySelector('.poly-add-wrap');
      if (wrap) wrap.replaceWith(document.createTextNode(wrap.textContent || ''));
      continue;
    }

    if (!hasFound && !hasAddWrap) {
      const nameEl = p.querySelector('span[aria-hidden="false"]') || p;
      const name = (nameEl.textContent || "").trim();
      if (!name) continue;
      if(name.toLowerCase() == "staff") continue;

      p.textContent = '';
      const wrap = document.createElement('span');
      wrap.className = 'poly-add-wrap';
      wrap.dataset.nameShown = name;          // used by the floating button
      wrap.textContent = name;
      p.appendChild(wrap);
    }
  }
}


(function installAddButton(){
  if (document.getElementById('poly-add-fab')) return;

  const btn = document.createElement('button');
  btn.id = 'poly-add-fab';
  btn.setAttribute('popup-ignore', '1'); 
  btn.textContent = 'Add to Polyratings';
  Object.assign(btn.style, {
    position: 'fixed',
    top: '-9999px',
    left: '-9999px',
    zIndex: '2147483647',
    padding: '2px 8px',
    fontSize: '12px',
    border: '1px solid #ddd',
    borderRadius: '999px',
    background: '#f4f4f4',
    color: '#111',
    cursor: 'pointer',
    boxShadow: '0 2px 8px rgba(0,0,0,.12)'
  });
  document.body.appendChild(btn);

  let anchor = null;      
  let hideTimer = null;

  function openForm() {
    if (!anchor) return;
    const name = anchor.dataset.nameShown || anchor.textContent.trim();
    const url  = 'https://polyratings.dev/new-professor?name=' + encodeURIComponent(name);
    window.open(url, '_blank');
  }
  btn.addEventListener('click', (e) => { e.stopPropagation(); openForm(); });

  function positionFor(el) {
    const r = el.getBoundingClientRect();
   const GAP = 6;
  const centerX = r.left + r.width / 2;
  const x = Math.max(8, Math.min(window.innerWidth - btn.offsetWidth - 8, centerX - btn.offsetWidth / 2));
  const y = Math.max(8, Math.min(window.innerHeight - btn.offsetHeight - 8, r.bottom + GAP));
  btn.style.left = Math.round(x) + 'px';
  btn.style.top  = Math.round(y) + 'px';

  }

  function showFor(el) {
    anchor = el;
    positionFor(el);
  }

  function hideIfNotHovering() {
    const overAnchor = !!(anchor && anchor.matches(':hover'));
    const overBtn    = btn.matches(':hover');
    if (!overAnchor && !overBtn) {
      btn.style.left = '-9999px';
      btn.style.top  = '-9999px';
      anchor = null;
    }
  }

  function scheduleHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hideIfNotHovering, 150);
  }

  // Show on hover of ANY missing-name wrapper
  document.addEventListener('mouseenter', (e) => {
    const wrap = e.target?.closest?.('.poly-add-wrap');
    if (!wrap) return;
    // cache clean text for form
    wrap.dataset.nameShown = (wrap.firstChild?.textContent || wrap.textContent || '').trim();
    showFor(wrap);
  }, true);

  // Hide only after leaving both the name and the button
  document.addEventListener('mouseleave', (e) => {
    if (e.target?.closest?.('.poly-add-wrap')) scheduleHide();
  }, true);
  btn.addEventListener('mouseenter', () => clearTimeout(hideTimer));
  btn.addEventListener('mouseleave', scheduleHide);

  // Keep positioned on scroll / resize while visible
  const onViewportChange = () => { if (anchor) positionFor(anchor); };
  document.addEventListener('scroll', onViewportChange, true);
  window.addEventListener('resize', onViewportChange);
})();




// tie into your existing scan:
const scan = debounce(() => {
  replaceNames(document.body, NAME_RE);   // your existing step
  addMissingProfessorWrappers();           // then add wrappers for not-found
}, 150);

// your MutationObserver already calls scan(); just keep it that way.




function debounce(fn, ms){ let t; return (...a)=>{ clearTimeout(t); t=setTimeout(()=>fn(...a), ms); }; }
function escapeRegex(s){ return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }


// Wrapping name matches in spans kmsss
function replaceNames(root, regex) {
  const walker = document.createTreeWalker( //TreeWalker iterates through all nodes like a tree to find matches
    root, 
    NodeFilter.SHOW_TEXT, //SHOW_TEXT says to consider only text nodes
    {
      acceptNode(node) { // Decides which nodes will be accepted to process
        const p = node.parentNode;
        if (!p || !(p instanceof Element)) return NodeFilter.FILTER_REJECT; // Node must have an element parent otherwise theres a problem
        if (p.closest("script,style,noscript,template,svg,canvas,math,#popup,[popup-ignore='1']")) // Don't touch text inside any of these containers to avoid corrupting the page's code. Also don't touch any of my overlay code
          return NodeFilter.FILTER_REJECT;
        if (p.closest(".prof-name")) return NodeFilter.FILTER_REJECT; // already wrapped so I don't need to do it again
        const t = node.nodeValue;
        if (!t || !t.trim()) return NodeFilter.FILTER_REJECT; // Avoid nodes with only whitespace
        regex.lastIndex = 0;
        return regex.test(t) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    }
  );

  //  Add all of the accepted nodes to nodes array
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);

  // For each node replace the matches
  for (const textNode of nodes) {
    const txt = textNode.nodeValue; // Raw text inside node
    regex.lastIndex = 0; // Start scanning from beginning of string

    // Creates a lightweight offscreen DOM tree
    const frag = document.createDocumentFragment();
    // m will store matches
    // Last will track the end index of the last text segment we looked at
    let last = 0, m;
    // Loop through the regex until no more matches are found
    while ((m = regex.exec(txt)) !== null) {
      // m.index is where the match starts
      // m[0] is the matched text(the prof name)
      const start = m.index, end = start + m[0].length;
      // If theres text before the start of this match slice it out
      // Essentially slice out any text from last to start because its not a match and append it as plain text node
      if (start > last) frag.appendChild(document.createTextNode(txt.slice(last, start)));
      // Create the span for the matched name
      const span = document.createElement("span");
      span.className = "prof-name";
      // span.style = "background: #f4dd76ff;" // highlight if I want idk
      // The exact string of the match
      const shown = txt.slice(start, end);
      // Set the span to have the match string
      span.textContent = shown;
      // Stores the lowercase version to use to lookup professor in the map
      span.dataset.name = shown.toLowerCase(); 
      // Append as a span instead of plain text node
      frag.appendChild(span);
        // Change last to now be the end of this match
      last = end;
    }
    // Append all the leftover text that aren't matches to the fragment as a plane text node
    if (last < txt.length) frag.appendChild(document.createTextNode(txt.slice(last)));
    // Finally replace the original text node with the new one where it is all the same except all matches are 
    // now <span class="prof-name" data-name="lowercase name">actual name</span>
    textNode.parentNode.replaceChild(frag, textNode);
  }
}

function installHoverPopup(doc, profInfo) {
  if (doc.popupAdded) return;
  doc.popupAdded = true;

  // Create div with id "poly-popup"
  const popup = doc.createElement("div");
  popup.id = "popup";
  popup.setAttribute("popup-ignore", "1"); // Mark it so I can ignore wrapping matches within popup
  // CSS style
  Object.assign(popup.style, {
    position: "fixed",
    top: "-9999px",  // hidden offscreen
    left: "-9999px",
    background: "#fff",
    color: "#111",
    padding: "16px",
    borderRadius: "12px",
    boxShadow: "0 8px 24px rgba(0,0,0,.25)",
    maxWidth: "380px",
    font: "12px/1.4 system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif",
    zIndex: "2147483647", // super high so its always on top
    pointerEvents: "auto",
    // background: "#f4dd76ff",
    border: "1px solid #ddd"
  });

  // Create child div to hold the professor info
  const content = doc.createElement("div");
  popup.appendChild(content);

  // add the popup to the page
  doc.body.appendChild(popup);

  let curProf = null;
  let hideTimer = null; 
  let pinned = false; 

  // show on hover of a wrapped name
  doc.addEventListener("mouseenter", (e) => {
    // if the target is a prof-name span then sho popup
    const element = e.target?.closest?.(".prof-name");
    if (!element) return;
    if (element.closest("#popup")) return;   // ignore name if its inside the popup
    // Then show the popup for that match
    showPopupFor(element);
  }, true);


  // When mouse leaves the name, start a hide timer
  // If user moves onto the popup don't hide
  doc.addEventListener("mouseleave", (e) => {
    const element = e.target?.closest?.(".prof-name");
    if (!element) return;
    scheduleHide();
  }, true);

  // When mouse enters popup cancel the hide timeout and keep showing
  popup.addEventListener("mouseenter", () => {
    pinned = true;
    clearTimeout(hideTimer);
  });
  // When mouse leaves the popup re-schedule hide
  popup.addEventListener("mouseleave", () => {
    pinned = false;
    scheduleHide();
  });

  function showPopupFor(element) {
    // Sets the current prof element of the popup to be the prof-name span element
    curProf = element;

    // find info from map
    const shown = element.textContent.trim();
    const key = shown.toLowerCase();
    const obj = profInfo.get(key);

    renderPopup(content, obj);
    pinned = true; // hovering the name counts as pinned
    popup.style.display = "block";
    const nameRect = element.getBoundingClientRect();
    let x = nameRect.left+ 50; 
    let y =  nameRect.bottom - 50 // Popup starts at bottom of name but shifted up 50px

    // clamp inside window so it stays on screen
    x = Math.max(8, Math.min(x, doc.defaultView.innerWidth - popup.offsetWidth - 8));
    y = Math.max(8, Math.min(y, doc.defaultView.innerHeight - popup.offsetHeight - 8));

    popup.style.left = x + `px`;
    popup.style.top  = y + `px`;
  }

  function scheduleHide() {
    // Clear any previous timers that are still running
    clearTimeout(hideTimer);
    // Wait 120 ms then hide if not hovering over either name or popup
    hideTimer = setTimeout(() => {
      const hoverName = !!(curProf && curProf.matches(":hover"));
      const hoverPopup = popup.matches(":hover");
      if (!(hoverName || hoverPopup)) hidePopup();
    }, 120);
  }

  // Move way offscreen and clear variables
  function hidePopup() {
    popup.style.left = "-9999px";
    popup.style.top  = "-9999px";
    curProf = null;
    pinned = false;
    clearTimeout(hideTimer);
  }


  // popup styling ew
  function renderPopup(popup, prof) {
    popup.innerHTML = "";

    const box = document.createElement("div");
    Object.assign(box.style, {
      display: "flex",
      flexDirection: "column",
      gap: "12px",
      fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif",
      color: "#111",
      background: "#fff",
      borderRadius: "12px",
      padding: "16px",
      boxShadow: "0 4px 16px rgba(0,0,0,0.2)",
      minWidth: "320px",
      maxWidth: "500px",
      maxHeight: "400px",
      overflowY: "auto",
      position: "relative" 
    });

    // profname
    const profName = document.createElement("a"); //linkkk
    profName.textContent = `${prof.firstName} ${prof.lastName}`;
    profName.href = `https://polyratings.dev/professor/${prof.id}`;
    profName.target = "_blank"; //should open in new tab hopefullyy
    Object.assign(profName.style, {
      fontSize: "20px", 
      fontWeight: "700",
      color: "#0645AD", 
      textDecoration: "none" //no ugly ass underline
    });
    profName.addEventListener("mouseenter", () => (profName.style.textDecoration = "underline"));
    profName.addEventListener("mouseleave", () => (profName.style.textDecoration = "none"));
    box.appendChild(profName);

    // ratings and shit
    const row = document.createElement("div");
    Object.assign(row.style, { display: "flex", alignItems: "center", gap: "8px" });

    const rating = document.createElement("div");
    rating.textContent = (prof.overallRating ?? 0).toFixed(2) + "/4";
    Object.assign(rating.style, { fontSize: "28px", fontWeight: "700" });
    row.appendChild(rating);

    const stars = document.createElement("div");
    stars.innerHTML = renderStars(prof.overallRating ?? 0);
    row.appendChild(stars);

    const evals = document.createElement("div");
    evals.textContent = `${prof.numEvals ?? 0} evaluations`;
    Object.assign(evals.style, { fontSize: "12px", color: "#555" });
    row.appendChild(evals);

    box.appendChild(row);

    // other shit
    const stuff = document.createElement("div");
    Object.assign(stuff.style, { display: "flex", flexDirection: "column", gap: "6px" });
    stuff.appendChild(specificRatings("Recognizes Difficulties", prof.studentDifficulties ?? 0));
    stuff.appendChild(specificRatings("Presents Clearly",         prof.materialClear       ?? 0));
    box.appendChild(stuff);

    // reviews title
    const revTitle = document.createElement("div");
    revTitle.textContent = "Student Reviews";
    Object.assign(revTitle.style, { fontWeight: "600", marginTop: "12px" });
    box.appendChild(revTitle);

    // all review stuff
    const courses = Object.keys(prof.reviews || {}).sort((a, b) => a.localeCompare(b));
    const makeId = (course) =>
      `poly-course-${prof.id}-${String(course).replace(/[^a-z0-9]+/gi, "-")}`.toLowerCase();

    function makeNavButtons(navBar) {
      for (const course of courses) {
        const id = makeId(course);
        const button = document.createElement("a");
        button.textContent = course;
        button.href = `#${id}`;
        Object.assign(button.style, {
          display: "inline-block",
          padding: "6px 10px",
          borderRadius: "999px",
          border: "1px solid #ddd",
          textDecoration: "none",
          fontSize: "12px",
          color: "#0645AD",
          cursor: "pointer",
          background: "white"
        });
        button.addEventListener("mouseenter", () => (button.style.background = "#f5f7ff"));
        button.addEventListener("mouseleave", () => (button.style.background = "fff"));
        button.addEventListener("click", (e) => {
          e.preventDefault();
          const target = box.querySelector(`#${id}`);
          if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
          closePanel();
        });
        navBar.appendChild(button); 
      }
    }

    // top nav bar doesnt stick
    const topNav = document.createElement("div");
    Object.assign(topNav.style, {
      display: "flex",
      flexWrap: "wrap",
      gap: "8px",
      margin: "8px 0 12px 0",
      padding: "8px 0",
      borderBottom: "1px solid #eee",
    });
    makeNavButtons(topNav);
    box.appendChild(topNav);

    // other navbar for when scrolling
    const floatNav = document.createElement("div");
    Object.assign(floatNav.style, {
      position: "absolute",
      top: "0",
      left: "0",
      right: "0",
      background: "transparent",
      boxShadow: "none",
      border: "0",
      opacity: "1",
      backdropFilter: "none",
      pointerEvents: "none",
      display: "none",
      zIndex: "5",
      willChange: "transform"
    });

    const floatNavInner = document.createElement("div");
    Object.assign(floatNavInner.style, {
      pointerEvents: "auto",
      display: "flex",
      flexWrap: "wrap",
      gap: "8px",
      margin: "0",
      padding: "0"
    });
    floatNav.appendChild(floatNavInner);
    makeNavButtons(floatNavInner);
    box.appendChild(floatNav);

    // button to show nav
    const navButton = document.createElement("button");
    navButton.type = "button";
    navButton.textContent = "≡";
    Object.assign(navButton.style, {
      position: "sticky",
      top: "0",
      marginLeft: "auto",
      marginBottom: "6px",
      fontSize: "25px",
      lineHeight: "1",
      padding: "4px 8px",
      borderRadius: "999px",
      border: "1px solid #ddd",
      background: "rgba(255,255,255,.95)",
      cursor: "pointer",
      boxShadow: "0 2px 8px rgba(0,0,0,.08)",
      display: "none",      // hidden until we scroll past min
      zIndex: "4"
    });
    box.appendChild(navButton);

    // stuoid hover logic
    let floatNavOpen = false;
    let hoverTimer = null;
    let justOpenedAt = 0;

    const openPanel = () => {
      // console.log("opening panel");
      clearTimeout(hoverTimer);
      floatNavOpen = true;
      justOpenedAt = Date.now();
      floatNav.style.display = "block";
      floatNav.style.transform = `translateY(${box.scrollTop}px)`;
      // inlineNav.style.display = "block";
    };

    box.addEventListener("scroll", () => {
      updateNav();
      if (floatNavOpen) floatNav.style.transform = `translateY(${box.scrollTop}px)`;;  // keep on top while scrolling
    }, { passive: true });
    
    const closePanel = () => {
      console.log("closing panel");
      floatNavOpen = false;
      floatNav.style.display = "none";
    };


    function closePanelDelayed() {
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(() => {
        const overBtn  = navButton.matches(":hover") || navButton === document.activeElement;
        const overPane = floatNav.matches(":hover") || floatNav.contains(document.activeElement);
        if (!overBtn && !overPane) closePanel();
      }, 120);
    };

    navButton.addEventListener("pointerenter", openPanel);
    navButton.addEventListener("focus", openPanel);

    navButton.addEventListener("pointerleave", closePanelDelayed);
    navButton.addEventListener("blur", closePanelDelayed);

    floatNav.addEventListener("pointerenter", openPanel);
    floatNav.addEventListener("pointerleave", closePanelDelayed);

    // ========= Scroll logic =========
    const scrollMin = 220; // px; only after this do we show the button/hide inline nav

    function updateNav() {
      if (box.scrollTop > scrollMin) {
        // hide topnav completely, show button
        topNav.style.display = "none";
        navButton.style.display = "inline-block";

        // don't hide immediately
        const recentlyOpened = Date.now() - justOpenedAt < 250;
        const interacting = floatNavOpen ||
          recentlyOpened ||
          navButton.matches(":hover") || navButton === document.activeElement ||
          floatNav.matches(":hover") || floatNav.contains(document.activeElement);

        if (!interacting) closePanel();
      } else {
        topNav.style.display = "flex";
        navButton.style.display = "none";
        closePanel();
      }
    }
    // update on scroll
    box.addEventListener("scroll", updateNav, { passive: true });
    updateNav();

    // Course reviews
    for (const course of courses) {
      const section = document.createElement("section");
      Object.assign(section.style, { paddingTop: "8px", marginTop: "12px" });

      const h = document.createElement("h4");
      h.id = makeId(course);
      h.textContent = course;
      h.style.scrollMarginTop = "64px"; // for nav buttons to scroll correctly
      Object.assign(h.style, {
        margin: "0 0 8px 0",
        fontSize: "14px",
        fontWeight: "700",
        color: "#222",
        borderBottom: "1px solid #eee",
        paddingBottom: "6px"
      });
      section.appendChild(h);

      const reviews = [...(prof.reviews[course] || [])]
        .sort((a, b) => new Date(b.postDate) - new Date(a.postDate));

      for (const rev of reviews) {
        const card = document.createElement("div");
        Object.assign(card.style, {
          border: "1px solid #ccc",
          borderRadius: "8px",
          padding: "8px 10px",
          margin: "6px 0",
          background: "#fafafa"
        });

        const header = document.createElement("div");
        Object.assign(header.style, { display: "flex", justifyContent: "space-between", marginBottom: "4px" });

        const dateEl = document.createElement("span");
        dateEl.textContent = new Date(rev.postDate)
          .toLocaleDateString(undefined, { month: "short", year: "numeric" });
        Object.assign(dateEl.style, { color: "#555", fontSize: "12px" });
        header.appendChild(dateEl);
        card.appendChild(header);

        const tags = document.createElement("div");
        Object.assign(tags.style, { marginTop: "6px", fontSize: "12px", color: "#333" });
        tags.textContent = `${rev.courseType} · Grade ${rev.grade} · ${rev.gradeLevel}`;
        card.appendChild(tags);

        const s = document.createElement("div");
        s.innerHTML = renderStars(rev.overallRating ?? 0);
        card.appendChild(s);

        const body = document.createElement("div");
        body.textContent = rev.rating;
        Object.assign(body.style, { marginTop: "6px", fontSize: "13px", lineHeight: "1.4" });
        card.appendChild(body);

        section.appendChild(card);
      }

      box.appendChild(section);
    }

    popup.appendChild(box);

    // random shitty helpers

    function renderStars(value, max = 4) {
      const container = document.createElement("div");
      Object.assign(container.style, {
        display: "inline-block",
        position: "relative",
        fontSize: "18px",
        lineHeight: "1",
        whiteSpace: "nowrap"
      });

      const gray = document.createElement("div");
      gray.textContent = "★".repeat(max);
      Object.assign(gray.style, { color: "#ddd" });
      container.appendChild(gray);

      const gold = document.createElement("div");
      gold.textContent = "★".repeat(max);
      Object.assign(gold.style, {
        color: "gold",
        position: "absolute",
        top: "0", left: "0",
        overflow: "hidden",
        width: `${(value / max) * 100}%`
      });
      container.appendChild(gold);

      return container.outerHTML;
    }

    function specificRatings(label, val) {
      const line = document.createElement("div");
      Object.assign(line.style, { display: "flex", justifyContent: "space-between", fontSize: "14px" });
      const l = document.createElement("span"); l.textContent = label;
      const r = document.createElement("span");
      r.innerHTML = renderStars(val) + " " + (+val).toFixed(2);
      line.appendChild(l); line.appendChild(r);
      return line;
    }
  }

}

