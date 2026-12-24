// High-Resolution (2x Retina) Eye-Friendly Warm-Gray Swiss-Grid PNG Exporter

window.TimetableExporter = (function () {
  const STYLE = {
    canvasBg: "#F7F7F5",
    surface: "#FFFFFF",
    zoneBg: "#F2F2F0",
    ink: "#1F1F1F",
    secondary: "#434343",
    muted: "#595959",
    line: "#E5E5E3",
    lineStrong: "#D0D0CC",
    danger: "#B42318",
    dangerBg: "#FEF3F2",
    blocks: {
      "attr-pub-req": { bg: "#FAFAF8", bar: "#3A3A38" },
      "attr-maj-req": { bg: "#F4F7FB", bar: "#2554A3" },
      "attr-maj-elec": { bg: "#F3F8F5", bar: "#226646" },
      "attr-pub-elec": { bg: "#FAF6F0", bar: "#8F5624" },
      exercise: { bg: "#F6F6F4", bar: "#6E6E6A" },
    },
  };

  const FONT_SANS = '"Inter", "PingFang SC", "Microsoft YaHei", sans-serif';
  const FONT_MONO = '"JetBrains Mono", "Cascadia Mono", Consolas, monospace';

  function wrapLines(ctx, text, maxWidth, maxLines) {
    if (!text) return [];
    const lines = [];
    let cur = "";
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const test = cur + ch;
      if (ctx.measureText(test).width > maxWidth && cur.length > 0) {
        lines.push(cur);
        cur = ch;
        if (lines.length === maxLines) {
          let last = lines[maxLines - 1];
          while (last.length > 1 && ctx.measureText(last + "…").width > maxWidth) {
            last = last.slice(0, -1);
          }
          lines[maxLines - 1] = last + "…";
          return lines;
        }
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function truncate(ctx, text, maxWidth) {
    if (!text) return "";
    if (ctx.measureText(text).width <= maxWidth) return text;
    let s = text;
    while (s.length > 1 && ctx.measureText(s + "…").width > maxWidth) {
      s = s.slice(0, -1);
    }
    return s + "…";
  }

  function renderToCanvas(layoutData, meta) {
    const { daysCount, blocks, unscheduled, metrics } = layoutData;
    const { gradeLabel, majorName, weekFilter, courseCount, totalCredits, titleSuffix } = meta;

    const scale = 2;
    const padX = 34;
    const padY = 28;
    const headerH = 64;
    const axisW = 90;
    const colW = daysCount === 7 ? 168 : 224;
    const gridW = axisW + daysCount * colW;
    const dayHeadH = 38;
    const lunchH = 26;

    const periods = window.ACADEMIC_RULES.PERIODS;
    const rowHeights = periods.map((p) => (p.num === 9 ? 44 : 58));
    const rowTops = [];
    let accY = 0;
    let lunchY = 0;
    for (let i = 0; i < periods.length; i++) {
      if (periods[i].num === 5) {
        lunchY = accY;
        accY += lunchH;
      }
      rowTops.push(accY);
      accY += rowHeights[i];
    }
    const gridBodyH = accY;

    const unschedH = unscheduled.length > 0 ? 32 + Math.ceil(unscheduled.length / 2) * 42 + 16 : 0;
    const footerH = 34;

    const width = padX * 2 + gridW;
    const height = padY * 2 + headerH + dayHeadH + gridBodyH + unschedH + footerH;

    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);

    // Warm gray outer canvas
    ctx.fillStyle = STYLE.canvasBg;
    ctx.fillRect(0, 0, width, height);

    // Header Title & Meta
    const topY = padY;
    ctx.fillStyle = STYLE.ink;
    ctx.fillRect(padX, topY + 2, 46, 20);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `700 11.5px ${FONT_MONO}`;
    ctx.textBaseline = "middle";
    ctx.fillText("UCAS", padX + 8, topY + 12);

    ctx.fillStyle = STYLE.ink;
    ctx.font = `600 18.5px ${FONT_SANS}`;
    const mainTitle = `2026–2027 春季课表 · ${gradeLabel} ${majorName}${titleSuffix ? " · " + titleSuffix : ""}`;
    ctx.fillText(mainTitle, padX + 56, topY + 12);

    ctx.fillStyle = STYLE.muted;
    ctx.font = `400 12.5px ${FONT_MONO}`;
    const weekStr = weekFilter === 0 ? "全学期总览" : `第 ${weekFilter} 周`;
    const subLine = `${weekStr}  |  已选 ${courseCount} 门  ·  ${totalCredits.toFixed(1)} 学分  |  早八 ${metrics.early8} · 下午首节 ${metrics.afternoon1} · 晚课 ${metrics.evening} · 空档 ${metrics.gaps}`;
    ctx.fillText(subLine, padX, topY + 40);

    const gx = padX;
    const gy = topY + headerH;
    const totalGridH = dayHeadH + gridBodyH;

    // White active timetable surface
    ctx.fillStyle = STYLE.surface;
    ctx.fillRect(gx, gy, gridW, totalGridH);

    // Header row background
    ctx.fillStyle = STYLE.zoneBg;
    ctx.fillRect(gx, gy, gridW, dayHeadH);

    // Axis column background
    ctx.fillStyle = STYLE.canvasBg;
    ctx.fillRect(gx, gy + dayHeadH, axisW, gridBodyH);

    // Lunch break visual zone
    const lunchAbsY = gy + dayHeadH + lunchY;
    ctx.fillStyle = STYLE.zoneBg;
    ctx.fillRect(gx, lunchAbsY, gridW, lunchH);
    ctx.fillStyle = STYLE.muted;
    ctx.font = `500 11.5px ${FONT_MONO}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("午休", gx + axisW / 2, lunchAbsY + lunchH / 2);
    ctx.fillText("午休  12:00–13:30", gx + axisW + (daysCount * colW) / 2, lunchAbsY + lunchH / 2);

    ctx.strokeStyle = STYLE.lineStrong;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(gx, lunchAbsY + lunchH + 0.5);
    ctx.lineTo(gx + gridW, lunchAbsY + lunchH + 0.5);
    ctx.stroke();

    // Period rows (with #F2F2F0 zoning for period 9 and evening 10-13)
    for (let i = 0; i < periods.length; i++) {
      const p = periods[i];
      const ry = gy + dayHeadH + rowTops[i];
      const rh = rowHeights[i];

      if (p.num >= 9) {
        ctx.fillStyle = STYLE.zoneBg;
        ctx.fillRect(gx, ry, gridW, rh);
      }

      ctx.fillStyle = STYLE.ink;
      ctx.font = `600 12px ${FONT_MONO}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(p.num).padStart(2, "0"), gx + axisW / 2, ry + rh / 2 - 8);

      ctx.fillStyle = STYLE.muted;
      ctx.font = `400 11px ${FONT_MONO}`;
      ctx.fillText(`${p.start}-${p.end}`, gx + axisW / 2, ry + rh / 2 + 8);

      const isSep = p.num === 4 || p.num === 8 || p.num === 9;
      ctx.strokeStyle = isSep ? STYLE.lineStrong : STYLE.line;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(gx, ry + rh + 0.5);
      ctx.lineTo(gx + gridW, ry + rh + 0.5);
      ctx.stroke();
    }

    // Corner label
    ctx.fillStyle = STYLE.muted;
    ctx.font = `500 11.5px ${FONT_MONO}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("节次 / 时间", gx + axisW / 2, gy + dayHeadH / 2);

    // Day columns & headers
    const days = window.ACADEMIC_RULES.DAYS.slice(0, daysCount);
    for (let d = 0; d < daysCount; d++) {
      const dx = gx + axisW + d * colW;
      ctx.fillStyle = STYLE.ink;
      ctx.font = `600 13px ${FONT_SANS}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(days[d].label, dx + colW / 2, gy + dayHeadH / 2);

      ctx.strokeStyle = STYLE.line;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(dx + 0.5, gy);
      ctx.lineTo(dx + 0.5, gy + totalGridH);
      ctx.stroke();
    }

    ctx.strokeStyle = STYLE.line;
    ctx.beginPath();
    ctx.moveTo(gx, gy + dayHeadH + 0.5);
    ctx.lineTo(gx + gridW, gy + dayHeadH + 0.5);
    ctx.stroke();

    // Draw course blocks
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    for (const blk of blocks) {
      if (blk.day > daysCount) continue;
      const dayX = gx + axisW + (blk.day - 1) * colW;
      const subW = (colW - 6) / blk.colCount;
      const bx = dayX + 3 + blk.colIndex * subW;
      const bw = subW - (blk.colCount > 1 ? 2 : 0);

      const startIdx = blk.startPeriod - 1;
      const endIdx = blk.endPeriod - 1;
      const by = gy + dayHeadH + rowTops[startIdx] + 2;
      const bh = rowTops[endIdx] + rowHeights[endIdx] - rowTops[startIdx] - 4;

      let palette = STYLE.blocks[blk.attrClass] || STYLE.blocks["attr-pub-req"];
      if (blk.kind === "exercise" || blk.kind === "lab") {
        palette = STYLE.blocks.exercise;
      }

      const bgCol = blk.isConflict ? STYLE.dangerBg : palette.bg;
      const barCol = blk.isConflict ? STYLE.danger : palette.bar;

      ctx.fillStyle = bgCol;
      ctx.fillRect(bx, by, bw, bh);

      ctx.strokeStyle = blk.isConflict ? STYLE.danger : STYLE.line;
      ctx.lineWidth = 1;
      ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);

      ctx.fillStyle = barCol;
      ctx.fillRect(bx, by, 3, bh);

      const tx = bx + 8;
      const maxTw = Math.max(24, bw - 12);
      let ty = by + 6;

      ctx.fillStyle = STYLE.ink;
      ctx.font = `600 12.5px ${FONT_SANS}`;
      const maxTitleLines = bh >= 90 ? 2 : 1;
      const titleLines = wrapLines(ctx, blk.displayTitle, maxTw, maxTitleLines);
      for (const ln of titleLines) {
        if (ty + 15 > by + bh - 2) break;
        ctx.fillText(ln, tx, ty);
        ty += 16;
      }

      if (ty + 14 <= by + bh - 2) {
        ctx.fillStyle = STYLE.secondary;
        ctx.font = `400 11.5px ${FONT_SANS}`;
        const metaStr = [blk.room, blk.teacher].filter(Boolean).join(" · ");
        if (metaStr) {
          ctx.fillText(truncate(ctx, metaStr, maxTw), tx, ty);
          ty += 15;
        }
      }

      if (ty + 13 <= by + bh - 2 && blk.weeksText) {
        ctx.fillStyle = STYLE.muted;
        ctx.font = `400 11px ${FONT_MONO}`;
        ctx.fillText(truncate(ctx, blk.weeksText, maxTw), tx, ty);
      }
    }

    // Outer 1px frame
    ctx.strokeStyle = STYLE.lineStrong;
    ctx.lineWidth = 1;
    ctx.strokeRect(gx + 0.5, gy + 0.5, gridW - 1, totalGridH - 1);

    // Unscheduled strip (if present)
    let curY = gy + totalGridH + 14;
    if (unscheduled.length > 0) {
      ctx.fillStyle = STYLE.zoneBg;
      ctx.fillRect(gx, curY, gridW, 26);
      ctx.strokeStyle = STYLE.line;
      ctx.strokeRect(gx + 0.5, curY + 0.5, gridW - 1, 26);
      ctx.fillStyle = STYLE.secondary;
      ctx.font = `600 11.5px ${FONT_MONO}`;
      ctx.textBaseline = "middle";
      ctx.fillText("实践环节 / 非固定周课", gx + 10, curY + 13);
      curY += 26;

      const halfW = gridW / 2;
      for (let i = 0; i < unscheduled.length; i++) {
        const u = unscheduled[i];
        const col = i % 2;
        const row = Math.floor(i / 2);
        const ux = gx + col * halfW;
        const uy = curY + row * 42;
        ctx.fillStyle = STYLE.surface;
        ctx.fillRect(ux, uy, halfW, 42);
        ctx.strokeStyle = STYLE.line;
        ctx.strokeRect(ux + 0.5, uy + 0.5, halfW - 1, 42);

        ctx.fillStyle = STYLE.ink;
        ctx.font = `600 12px ${FONT_SANS}`;
        ctx.textBaseline = "top";
        ctx.fillText(truncate(ctx, `${u.name} (${u.code}) · ${u.credits.toFixed(1)}学分`, halfW - 20), ux + 10, uy + 6);

        ctx.fillStyle = STYLE.muted;
        ctx.font = `400 11.5px ${FONT_SANS}`;
        ctx.fillText(truncate(ctx, u.unscheduledNote || "见开课通知", halfW - 20), ux + 10, uy + 23);
      }
      curY += Math.ceil(unscheduled.length / 2) * 42 + 10;
    }

    // Minimal editorial footer
    ctx.fillStyle = STYLE.muted;
    ctx.font = `400 11.5px ${FONT_MONO}`;
    ctx.textBaseline = "bottom";
    ctx.textAlign = "left";
    ctx.fillText("数据来源：中国科学院大学 2026-2027 学年春季学期本科课程开设表", gx, height - padY + 8);
    ctx.textAlign = "right";
    ctx.fillText("UCAS 模拟选课系统", gx + gridW, height - padY + 8);

    return canvas;
  }

  function downloadPng(layoutData, meta) {
    const canvas = renderToCanvas(layoutData, meta);
    const link = document.createElement("a");
    const wkPart = meta.weekFilter === 0 ? "全学期" : `第${meta.weekFilter}周`;
    link.download = `课表_${meta.gradeLabel.replace(/\s+/g, "")}_${meta.majorName}_${wkPart}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  }

  async function copyPngToClipboard(layoutData, meta) {
    const canvas = renderToCanvas(layoutData, meta);
    return new Promise((resolve, reject) => {
      canvas.toBlob(async (blob) => {
        if (!blob) return reject(new Error("无法生成图片"));
        try {
          if (navigator.clipboard && window.ClipboardItem) {
            await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
            resolve(true);
          } else {
            reject(new Error("当前浏览器环境不支持直接复制图片，请使用“导出高清 PNG”"));
          }
        } catch (err) {
          reject(err);
        }
      }, "image/png");
    });
  }

  return {
    renderToCanvas,
    downloadPng,
    copyPngToClipboard,
  };
})();
