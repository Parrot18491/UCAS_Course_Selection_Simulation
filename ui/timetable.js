// Swiss-Grid Timetable Layout Engine & Renderer
// - Merges same-course overlapping meetings on the same day (e.g. 毛概, 计科导+实验, 心理统计)
// - Includes visual zoning: Lunch break band (#F2F2F0) + Period 9 & Evening (#F2F2F0)
// - Zero ugly ghost overlap: non-conflicting ghost blocks participate in side-by-side layout;
//   conflicting hovered courses highlight the colliding existing course cleanly instead of ghosting over it!

window.TimetableView = (function () {
  const ROW_H = 50;
  const FLEX_ROW_H = 40; // Period 9 (机动)
  const LUNCH_H = 24;    // Lunch divider between period 4 and period 5

  function getAttrClass(attr) {
    if (attr === "公共必修") return "attr-pub-req";
    if (attr === "专业必修" || attr === "实践环节") return "attr-maj-req";
    if (attr === "专业选修") return "attr-maj-elec";
    return "attr-pub-elec";
  }

  function computePeriodOffsets() {
    const periods = window.ACADEMIC_RULES.PERIODS;
    const tops = [];
    const heights = [];
    let y = 0;
    let lunchTop = 0;
    for (let i = 0; i < periods.length; i++) {
      if (periods[i].num === 5) {
        lunchTop = y;
        y += LUNCH_H;
      }
      const h = periods[i].num === 9 ? FLEX_ROW_H : ROW_H;
      tops.push(y);
      heights.push(h);
      y += h;
    }
    return { tops, heights, lunchTop, lunchHeight: LUNCH_H, totalHeight: y };
  }

  function mergeSameCourseBlocks(rawBlocks) {
    const groups = new Map();
    for (const blk of rawBlocks) {
      const key = `${blk.isGhost ? "G" : "S"}|${blk.section.code}|${blk.day}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(blk);
    }

    const merged = [];
    for (const list of groups.values()) {
      list.sort((a, b) => a.startPeriod - b.startPeriod || b.endPeriod - a.endPeriod);
      let cur = null;
      for (const blk of list) {
        if (!cur) {
          cur = { ...blk, _parts: [blk] };
        } else if (blk.startPeriod <= cur.endPeriod) {
          cur.startPeriod = Math.min(cur.startPeriod, blk.startPeriod);
          cur.endPeriod = Math.max(cur.endPeriod, blk.endPeriod);
          cur._parts.push(blk);
          if (cur.kind !== "main" && blk.kind === "main") {
            cur.kind = "main";
            cur.displayTitle = blk.displayTitle;
            cur.teacher = blk.teacher || cur.teacher;
          }
          if (!cur.room && blk.room) cur.room = blk.room;
          else if (cur.room && blk.room && cur.room !== blk.room) {
            const rooms = new Set(cur._parts.map((p) => p.room).filter(Boolean));
            cur.room = Array.from(rooms).join("/");
          }
        } else {
          merged.push(finalizeMergedBlock(cur));
          cur = { ...blk, _parts: [blk] };
        }
      }
      if (cur) merged.push(finalizeMergedBlock(cur));
    }
    return merged;
  }

  function finalizeMergedBlock(blk) {
    if (!blk._parts || blk._parts.length <= 1) {
      delete blk._parts;
      return blk;
    }
    const parts = blk._parts;
    const hasLab = parts.some((p) => p.kind === "lab");
    const hasEx = parts.some((p) => p.kind === "exercise");
    if (hasLab || hasEx) {
      const desc = parts
        .map((p) => {
          const suffix =
            p.kind === "lab"
              ? "实验"
              : p.kind === "exercise"
              ? "习题"
              : p.startPeriod !== blk.startPeriod || p.endPeriod !== blk.endPeriod
              ? `(${p.startPeriod}-${p.endPeriod}节)`
              : "";
          return `${p.weeksText}${suffix}`;
        })
        .join(" · ");
      blk.weeksText = desc;
      blk.displayTitle = blk.section.name + (hasLab ? "（含实验）" : "");
    } else {
      const desc = parts
        .map((p) => `${p.weeksText}(${p.startPeriod}-${p.endPeriod}节)`)
        .join(" / ");
      blk.weeksText = desc;
      blk.displayTitle = blk.section.name;
    }
    delete blk._parts;
    return blk;
  }

  /**
   * Build layout items for a list of schedule entries:
   * entries: Array<{ section, labId, exerciseOptId, isGhost? }>
   */
  function buildLayout(entries, opts = {}) {
    const {
      weekFilter = 0,
      showWeekend = false,
      includeExercise = true,
      conflictCodes = new Set(),
      hoverConflictCodes = new Set(),
    } = opts;

    const rawBlocks = [];
    const unscheduled = [];
    const occ = new Int32Array(window.TimeEngine.TOTAL_SLOTS);
    let hasWeekend = false;

    for (const entry of entries) {
      const sec = entry.section;
      const meetings = window.TimeEngine.getActiveMeetings(sec, {
        labId: entry.labId,
        exerciseOptId: entry.exerciseOptId,
        includeExercise,
      });

      if (!entry.isGhost) {
        const pairs = window.TimeEngine.compilePairs(meetings);
        window.TimeEngine.occAdd(occ, pairs);
      }

      if (meetings.length === 0) {
        if (!entry.isGhost) {
          unscheduled.push(sec);
        }
        continue;
      }

      for (const m of meetings) {
        if (weekFilter > 0 && !m.weeks.includes(weekFilter)) continue;
        if (m.day >= 6) hasWeekend = true;

        const sortedP = [...m.periods].sort((a, b) => a - b);
        const startPeriod = sortedP[0];
        const endPeriod = sortedP[sortedP.length - 1];

        let displayTitle = sec.name;
        if (m.kind === "exercise") displayTitle = `${sec.name} · 习题`;
        else if (m.kind === "lab") displayTitle = m.label || `${sec.name} · 实验`;
        else if (m.label) displayTitle = m.label;

        rawBlocks.push({
          entry,
          section: sec,
          kind: m.kind,
          day: m.day,
          startPeriod,
          endPeriod,
          room: m.room || "",
          teacher: m.kind === "exercise" ? "" : sec.teacher || "",
          weeksText: m.weeksText || window.TimeEngine.formatWeeks(m.weeks),
          displayTitle,
          attrClass: getAttrClass(sec.attr),
          isGhost: Boolean(entry.isGhost),
          isConflict: !entry.isGhost && conflictCodes.has(sec.code),
          isConflictHover: !entry.isGhost && hoverConflictCodes.has(sec.code),
          colIndex: 0,
          colCount: 1,
        });
      }
    }

    // Merge same-course overlapping blocks on the same day
    const mergedBlocks = mergeSameCourseBlocks(rawBlocks);

    // Resolve visual overlap across ALL rendered blocks (including non-conflicting ghost previews!)
    // so NO two cards EVER draw text on top of each other!
    for (let d = 1; d <= 7; d++) {
      const dayBlocks = mergedBlocks
        .filter((b) => b.day === d)
        .sort(
          (a, b) =>
            a.startPeriod - b.startPeriod ||
            (a.isGhost ? 1 : 0) - (b.isGhost ? 1 : 0) ||
            b.endPeriod - a.endPeriod
        );

      let i = 0;
      while (i < dayBlocks.length) {
        const cluster = [dayBlocks[i]];
        let maxEnd = dayBlocks[i].endPeriod;
        let j = i + 1;
        while (j < dayBlocks.length && dayBlocks[j].startPeriod <= maxEnd) {
          cluster.push(dayBlocks[j]);
          if (dayBlocks[j].endPeriod > maxEnd) maxEnd = dayBlocks[j].endPeriod;
          j++;
        }

        const colEnds = [];
        for (const blk of cluster) {
          let assigned = -1;
          for (let c = 0; c < colEnds.length; c++) {
            if (colEnds[c] < blk.startPeriod) {
              assigned = c;
              colEnds[c] = blk.endPeriod;
              break;
            }
          }
          if (assigned === -1) {
            assigned = colEnds.length;
            colEnds.push(blk.endPeriod);
          }
          blk.colIndex = assigned;
        }
        const totalCols = colEnds.length;
        for (const blk of cluster) {
          blk.colCount = totalCols;
        }
        i = j;
      }
    }

    const daysCount = showWeekend || hasWeekend ? 7 : 5;
    const metrics = window.TimeEngine.evaluateOccupancyMetrics(occ);

    return {
      daysCount,
      hasWeekend,
      blocks: mergedBlocks,
      unscheduled,
      metrics,
    };
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function render(container, unscheduledStrip, unscheduledItemsEl, layoutData, handlers = {}) {
    const { daysCount, blocks, unscheduled } = layoutData;
    const periods = window.ACADEMIC_RULES.PERIODS;
    const days = window.ACADEMIC_RULES.DAYS.slice(0, daysCount);
    const { tops, heights, totalHeight } = computePeriodOffsets();

    const gridCols = `var(--tt-axis-w, 82px) repeat(${daysCount}, minmax(0, 1fr))`;
    container.classList.toggle("is-7day", daysCount === 7);

    let html = `<div class="tt-header" style="grid-template-columns:${gridCols}">`;
    html += `<div class="tt-corner mono">节次</div>`;
    for (const d of days) {
      html += `<div class="tt-day-head">${d.label}</div>`;
    }
    html += `</div>`;

    html += `<div class="tt-body" style="grid-template-columns:${gridCols};height:${totalHeight}px">`;

    // Axis column
    html += `<div class="tt-axis">`;
    for (const p of periods) {
      if (p.num === 5) {
        html += `<div class="tt-lunch-axis mono">午休</div>`;
      }
      const sepClass = p.num === 4 || p.num === 8 || p.num === 9 ? " block-sep" : "";
      const flexClass = p.num === 9 ? " is-flex" : "";
      const eveClass = p.num >= 10 ? " is-evening" : "";
      html += `<div class="tt-period-cell${sepClass}${flexClass}${eveClass}">
        <span class="tt-period-num mono">${String(p.num).padStart(2, "0")}</span>
        <span class="tt-period-time mono">${p.start}</span>
      </div>`;
    }
    html += `</div>`;

    // Day columns
    for (let di = 0; di < days.length; di++) {
      const d = days[di];
      html += `<div class="tt-day-col" data-day="${d.num}">`;
      for (const p of periods) {
        if (p.num === 5) {
          const midLabel = di === Math.floor(days.length / 2) ? "午休 12:00–13:30" : "";
          html += `<div class="tt-lunch-bg mono">${midLabel}</div>`;
        }
        const sepClass = p.num === 4 || p.num === 8 || p.num === 9 ? " block-sep" : "";
        const flexClass = p.num === 9 ? " is-flex" : "";
        const eveClass = p.num >= 10 ? " is-evening" : "";
        html += `<div class="tt-slot-bg${sepClass}${flexClass}${eveClass}"></div>`;
      }

      const dayBlocks = blocks.filter((b) => b.day === d.num);
      for (let bi = 0; bi < dayBlocks.length; bi++) {
        const blk = dayBlocks[bi];
        const top = tops[blk.startPeriod - 1] + 2;
        const height =
          tops[blk.endPeriod - 1] + heights[blk.endPeriod - 1] - tops[blk.startPeriod - 1] - 4;
        const widthPct = 100 / blk.colCount;
        const leftPct = blk.colIndex * widthPct;

        const classes = ["tt-block", blk.attrClass];
        if (blk.kind === "exercise") classes.push("kind-exercise");
        if (blk.kind === "lab") classes.push("kind-lab");
        if (blk.isConflict) classes.push("is-conflict");
        if (blk.isConflictHover) classes.push("is-conflict-hover");
        if (blk.isGhost) classes.push("is-ghost");

        const metaStr = [blk.room, blk.teacher].filter(Boolean).join(" · ");

        html += `<div
          class="${classes.join(" ")}"
          data-code="${escapeHtml(blk.section.code)}"
          style="top:${top}px;height:${height}px;left:calc(${leftPct}% + 2px);width:calc(${widthPct}% - 4px);"
          title="${escapeHtml(blk.displayTitle)} (${escapeHtml(blk.section.code)})&#10;${escapeHtml(metaStr)}&#10;${escapeHtml(blk.weeksText)}"
        >
          <div class="tt-block-name">${escapeHtml(blk.displayTitle)}</div>
          ${height >= 46 && metaStr ? `<div class="tt-block-meta">${escapeHtml(metaStr)}</div>` : ""}
          ${height >= 68 ? `<div class="tt-block-weeks mono">${escapeHtml(blk.weeksText)}</div>` : ""}
        </div>`;
      }

      html += `</div>`;
    }

    html += `</div>`;
    container.innerHTML = html;

    if (handlers.onBlockClick) {
      container.querySelectorAll(".tt-block:not(.is-ghost)").forEach((el) => {
        el.addEventListener("click", () => {
          handlers.onBlockClick(el.getAttribute("data-code"));
        });
      });
    }

    if (unscheduled.length > 0) {
      unscheduledStrip.hidden = false;
      unscheduledItemsEl.innerHTML = unscheduled
        .map(
          (sec) => `<div class="unscheduled-item" data-code="${escapeHtml(sec.code)}">
            <div class="unscheduled-item-title">${escapeHtml(sec.name)} <span class="mono" style="color:var(--ink-muted);font-weight:400">${escapeHtml(sec.code)} · ${sec.credits.toFixed(1)}学分</span></div>
            <div class="unscheduled-item-note">${escapeHtml(sec.unscheduledNote || "无固定节次，见开课通知")}</div>
          </div>`
        )
        .join("");

      if (handlers.onBlockClick) {
        unscheduledItemsEl.querySelectorAll(".unscheduled-item").forEach((el) => {
          el.addEventListener("click", () => {
            handlers.onBlockClick(el.getAttribute("data-code"));
          });
        });
      }
    } else {
      unscheduledStrip.hidden = true;
      unscheduledItemsEl.innerHTML = "";
    }
  }

  return {
    buildLayout,
    render,
  };
})();
