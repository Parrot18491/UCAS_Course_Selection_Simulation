// Main Application Controller — UCAS Course Selection Simulator (Manual Selection Edition)

(function () {
  const ALL_COURSES = window.COURSES_DATA || [];
  const COURSE_BY_ID = new Map(ALL_COURSES.map((c) => [c.id, c]));
  const COURSES_BY_BASE = new Map();
  for (const c of ALL_COURSES) {
    if (!COURSES_BY_BASE.has(c.baseCode)) COURSES_BY_BASE.set(c.baseCode, []);
    COURSES_BY_BASE.get(c.baseCode).push(c);
  }

  const STORAGE_KEY = "ucas_sim_course_state_v2";

  // Fine-grained elective sub-categories (2nd-level directory inside 公共选修)
  const ELECTIVE_SUBCATS = [
    { id: "pub_scilit", label: "科学素养", sectionTitle: "科学素养类", tagCls: "tag-scilit" },
    { id: "pub_humanities", label: "人文社科", sectionTitle: "人文社科类（与艺术合计 ≤ 2 门）", tagCls: "tag-hum" },
    { id: "pub_art", label: "艺术", sectionTitle: "艺术类（与人文合计 ≤ 2 门）", tagCls: "tag-art" },
    { id: "pub_innov", label: "创新创业", sectionTitle: "创新创业类（≤ 1 门）", tagCls: "tag-innov" },
    { id: "pub_lang", label: "外语提高", sectionTitle: "外语提高类（≤ 1 门）", tagCls: "tag-lang" },
    { id: "pub_pe", label: "体育选修", sectionTitle: "体育选修类", tagCls: "tag-sport" },
    { id: "pub_social", label: "社会实践", sectionTitle: "社会实践类", tagCls: "tag" },
    { id: "pub_popular", label: "普及类", sectionTitle: "普及类选修（暂未进培养方案）", tagCls: "tag" },
  ];

  const ELECTIVE_SUBCAT_MAP = new Map(ELECTIVE_SUBCATS.map((x) => [x.id, x]));
  const ALL_TIERS = ["required", "conditional", "major_elective", "public_elective", "other"];

  // Application State
  const state = {
    grade: 2026,
    majorId: "cs",
    tierFilter: "all", // 'all' | 'required' | 'conditional' | 'major_elective' | 'public_elective' | 'selected'
    electiveSubFilter: "", // "" or one of ELECTIVE_SUBCATS ids
    searchQuery: "",
    hideConflict: false,
    showOther: false,
    onlyEndBeforeWeek13: false,
    includeExercise: true,
    weekFilter: 0, // 0 = all semester
    showWeekend: false,

    // Selected sections: Map<sectionCode, { section, labId, exerciseOptId }>
    selected: new Map(),
    expandedGroups: new Set(),
    collapsedTiers: new Set(ALL_TIERS), // 1st-level folders collapsed by default for clean initial view
    savedAllCollapsedTiers: null, // Snapshot of user's collapsedTiers when leaving 'all' tab
    expandedSubCats: new Set(), // 2nd-level folders inside 公共选修 (collapsed by default so left pane stays tidy!)
    peSportFilter: {}, // baseCode -> sport string or ""

    // Hover preview state (mutually exclusive: ghost only when conflict-free; conflict highlight when conflicting!)
    ghostSectionId: null,
    hoverConflictCodes: new Set(),
  };

  // DOM References
  const dom = {
    gradeControl: document.getElementById("gradeControl"),
    majorSelect: document.getElementById("majorSelect"),
    topStats: document.getElementById("topStats"),
    statCount: document.getElementById("statCount"),
    statCredits: document.getElementById("statCredits"),
    statStatus: document.getElementById("statStatus"),
    toggleExercise: document.getElementById("toggleExercise"),
    btnClearAll: document.getElementById("btnClearAll"),
    leftPane: document.querySelector(".left-pane"),

    searchInput: document.getElementById("searchInput"),
    btnClearSearch: document.getElementById("btnClearSearch"),
    tierTabs: document.getElementById("tierTabs"),
    electiveSubTabs: document.getElementById("electiveSubTabs"),
    toggleHideConflict: document.getElementById("toggleHideConflict"),
    toggleShowOther: document.getElementById("toggleShowOther"),
    week13Wrap: document.getElementById("week13Wrap"),
    toggleWeek13: document.getElementById("toggleWeek13"),
    btnExpandAll: document.getElementById("btnExpandAll"),
    btnCollapseAll: document.getElementById("btnCollapseAll"),
    capBar: document.getElementById("capBar"),
    auditBanner: document.getElementById("auditBanner"),
    courseList: document.getElementById("courseList"),

    ttViewTitle: document.getElementById("ttViewTitle"),
    weekSelect: document.getElementById("weekSelect"),
    toggleWeekend: document.getElementById("toggleWeekend"),
    ttMetrics: document.getElementById("ttMetrics"),
    btnCopyPng: document.getElementById("btnCopyPng"),
    btnExportPng: document.getElementById("btnExportPng"),
    timetableContainer: document.getElementById("timetableContainer"),
    unscheduledStrip: document.getElementById("unscheduledStrip"),
    unscheduledItems: document.getElementById("unscheduledItems"),

    detailOverlay: document.getElementById("detailOverlay"),
    detailCode: document.getElementById("detailCode"),
    detailTitle: document.getElementById("detailTitle"),
    detailBody: document.getElementById("detailBody"),
    btnCloseDetail: document.getElementById("btnCloseDetail"),

    toast: document.getElementById("toast"),
  };

  let toastTimer = null;
  function showToast(msg) {
    dom.toast.textContent = msg;
    dom.toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.toast.hidden = true;
    }, 2400);
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getGroupDisplayName(baseCode, sections) {
    if (!sections || sections.length === 0) return baseCode;
    if (baseCode === "B01GB003H") return "线性代数II";
    if (baseCode === "B01GB004H") return "微积分II";
    if (baseCode === "BTYGB002H") return "体育Ⅱ（多项目可选）";
    if (baseCode === "BTYGB004H") return "体育Ⅳ（多项目可选）";
    if (baseCode === "B0111008Z") return "24级数学研讨课";
    return sections[0].name;
  }

  function formatSectionCompactTime(sec) {
    if (!sec.meetings || sec.meetings.length === 0) return sec.unscheduledNote || "无固定节次";
    const byDay = new Map();
    for (const m of sec.meetings) {
      const pStr = window.TimeEngine.formatPeriods(m.periods);
      const dayLabel = window.TimeEngine.DAY_NAMES[m.day];
      if (!byDay.has(dayLabel)) byDay.set(dayLabel, []);
      if (!byDay.get(dayLabel).includes(pStr)) byDay.get(dayLabel).push(pStr);
    }
    return Array.from(byDay.entries())
      .map(([d, ps]) => `${d}(${ps.join("/")})`)
      .join(" · ");
  }

  function getSectionVariantBadge(sec, groupName) {
    if (sec.sport) return { label: sec.sport, cls: "tag-sport" };
    if (sec.name !== groupName) {
      return { label: sec.name, cls: "tag" };
    }
    return null;
  }

  /**
   * Determine the exact fine-grained public-elective sub-category ID for a course, or null.
   */
  function getPublicSubCatId(sec) {
    if (sec.pubCat === "humanities") return "pub_humanities";
    if (sec.pubCat === "art") return "pub_art";
    if (sec.pubCat === "innov") return "pub_innov";
    if (sec.pubCat === "lang") return "pub_lang";
    if (sec.pubCat === "pe_elec") return "pub_pe";
    if (sec.pubCat === "social") return "pub_social";
    if (sec.pubCat === "popular") return "pub_popular";
    if (sec.isSciLit) return "pub_scilit";
    return null;
  }

  function getProfile() {
    return window.ACADEMIC_RULES.getProfile(state.grade, state.majorId, ALL_COURSES);
  }

  function getContext() {
    return {
      grade: state.grade,
      majorId: state.majorId,
      includeExercise: state.includeExercise,
      onlyEndBeforeWeek13: state.grade === 2023 && state.onlyEndBeforeWeek13,
      allowCrossRuleOverride: state.showOther,
    };
  }

  function saveState() {
    try {
      const payload = {
        grade: state.grade,
        majorId: state.majorId,
        includeExercise: state.includeExercise,
        selected: Array.from(state.selected.values()).map((e) => ({
          id: e.section.id,
          labId: e.labId,
          exerciseOptId: e.exerciseOptId,
        })),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (_) {}
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("ucas_sim_course_state_v1");
      if (!raw) return;
      const data = JSON.parse(raw);
      if (data.grade && window.ACADEMIC_RULES.GRADES.some((g) => g.id === data.grade)) {
        state.grade = data.grade;
      }
      if (data.majorId && window.ACADEMIC_RULES.MAJORS.some((m) => m.id === data.majorId && m.grades.includes(state.grade))) {
        state.majorId = data.majorId;
      }
      if (typeof data.includeExercise === "boolean") {
        state.includeExercise = data.includeExercise;
      }
      if (Array.isArray(data.selected)) {
        state.selected.clear();
        for (const item of data.selected) {
          const sec = COURSE_BY_ID.get(item.id);
          if (sec) {
            state.selected.set(sec.id, {
              section: sec,
              labId: item.labId || null,
              exerciseOptId: item.exerciseOptId || null,
            });
          }
        }
      }
    } catch (_) {}
  }

  // ---------- Render Top Bar ----------
  function renderTopBar() {
    dom.gradeControl.innerHTML = window.ACADEMIC_RULES.GRADES.map(
      (g) => `<button type="button" class="seg-btn ${g.id === state.grade ? "active" : ""}" data-grade="${g.id}" title="${g.sub}">${g.label}</button>`
    ).join("");

    dom.gradeControl.querySelectorAll(".seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextGrade = Number(btn.getAttribute("data-grade"));
        if (nextGrade === state.grade) return;
        state.grade = nextGrade;
        const validMajors = window.ACADEMIC_RULES.MAJORS.filter((m) => m.grades.includes(state.grade));
        if (!validMajors.some((m) => m.id === state.majorId)) {
          state.majorId = validMajors[0].id;
        }
        state.onlyEndBeforeWeek13 = false;
        dom.toggleWeek13.checked = false;
        saveState();
        renderAll();
      });
    });

    const majors = window.ACADEMIC_RULES.MAJORS.filter((m) => m.grades.includes(state.grade));
    dom.majorSelect.innerHTML = majors
      .map((m) => `<option value="${m.id}" ${m.id === state.majorId ? "selected" : ""}>${m.name}</option>`)
      .join("");

    dom.toggleExercise.checked = state.includeExercise;
    dom.week13Wrap.hidden = state.grade !== 2023;

    const selectedEntries = Array.from(state.selected.values());
    const totalCredits = selectedEntries.reduce((s, e) => s + e.section.credits, 0);
    dom.statCount.textContent = String(selectedEntries.length);
    dom.statCredits.textContent = totalCredits.toFixed(1);

    const issues = window.ConstraintEngine.auditSelection(state.selected, getContext());
    if (issues.length === 0) {
      dom.statStatus.textContent = "无冲突";
      dom.statStatus.className = "status-ok";
    } else {
      dom.statStatus.textContent = `${issues.length} 项冲突/异常`;
      dom.statStatus.className = "status-err";
    }

    if (issues.length > 0) {
      dom.auditBanner.hidden = false;
      dom.auditBanner.innerHTML = `<strong>当前已选存在 ${issues.length} 项约束异常：</strong><ul>${issues
        .map((it) => `<li>${escapeHtml(it.text)}</li>`)
        .join("")}</ul>`;
    } else {
      dom.auditBanner.hidden = true;
      dom.auditBanner.innerHTML = "";
    }
  }

  function renderCapBar() {
    const usage = window.ConstraintEngine.getCategoryUsage(state.selected);
    dom.capBar.innerHTML = usage
      .map((u) => {
        const cls = u.used > u.max ? "over-limit" : u.used === u.max ? "at-limit" : "";
        return `<span class="cap-item ${cls}" title="${escapeHtml(u.desc)}">${u.label} ${u.used}/${u.max}</span>`;
      })
      .join("");
  }

  // ---------- Render Fine-Grained Elective Sub-Category Chips (shown inside 公共选修 tab) ----------
  function renderElectiveSubTabs() {
    if (state.tierFilter !== "public_elective") {
      dom.electiveSubTabs.hidden = true;
      dom.electiveSubTabs.innerHTML = "";
      return;
    }

    const profile = getProfile();
    const counts = new Map(ELECTIVE_SUBCATS.map((sc) => [sc.id, new Set()]));
    for (const sec of ALL_COURSES) {
      const tier = window.ACADEMIC_RULES.getCourseTier(sec, profile);
      if (tier !== "public_elective" && !(sec.isSciLit && tier === "other" && state.showOther)) continue;
      const elig = window.ACADEMIC_RULES.evaluateSectionEligibility(sec, state.grade, state.majorId, {
        onlyEndBeforeWeek13: state.grade === 2023 && state.onlyEndBeforeWeek13,
      });
      if (!elig.allowed && !state.showOther) continue;
      const subId = getPublicSubCatId(sec);
      if (subId && counts.has(subId)) {
        counts.get(subId).add(sec.baseCode);
      }
    }

    if (state.electiveSubFilter && counts.get(state.electiveSubFilter)?.size === 0) {
      state.electiveSubFilter = "";
    }

    const allChip = `<button type="button" class="subcat-chip ${state.electiveSubFilter === "" ? "active" : ""}" data-subcat="">全部公选</button>`;
    const chipsHtml = ELECTIVE_SUBCATS.map((sc) => {
      const n = counts.get(sc.id).size;
      if (n === 0) return "";
      const active = state.electiveSubFilter === sc.id;
      return `<button type="button" class="subcat-chip ${active ? "active" : ""}" data-subcat="${sc.id}">${sc.label}<span class="subcat-cnt mono">${n}</span></button>`;
    }).join("");

    dom.electiveSubTabs.hidden = false;
    dom.electiveSubTabs.innerHTML = `<span class="subcat-label">细分目录</span>${allChip}${chipsHtml}`;

    dom.electiveSubTabs.querySelectorAll("[data-subcat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-subcat");
        state.electiveSubFilter = state.electiveSubFilter === id ? "" : id;
        if (state.electiveSubFilter) {
          state.collapsedTiers.delete("public_elective");
          state.expandedSubCats.add(state.electiveSubFilter);
        }
        renderElectiveSubTabs();
        renderCourseList();
      });
    });
  }

  function syncTierButtons() {
    dom.tierTabs.querySelectorAll(".tier-btn").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-tier") === state.tierFilter);
    });
    if (dom.topStats) {
      dom.topStats.classList.toggle("is-active", state.tierFilter === "selected");
    }
  }

  function setTierFilter(nextTier) {
    const prevTier = state.tierFilter;
    if (prevTier === "all" && nextTier !== "all") {
      state.savedAllCollapsedTiers = new Set(state.collapsedTiers);
    }
    state.tierFilter = nextTier;
    if (nextTier === "all") {
      if (state.savedAllCollapsedTiers) {
        state.collapsedTiers = new Set(state.savedAllCollapsedTiers);
        state.savedAllCollapsedTiers = null;
      }
      state.electiveSubFilter = "";
    } else {
      if (nextTier !== "public_elective") {
        state.electiveSubFilter = "";
      }
      if (nextTier === "selected") {
        state.collapsedTiers.clear();
      } else {
        state.collapsedTiers.delete(nextTier);
      }
    }
    syncTierButtons();
    renderElectiveSubTabs();
    renderCourseList();
  }

  // ---------- Render Manual Course Selection List ----------
  function renderCourseList() {
    const profile = getProfile();
    const ctx = getContext();
    const q = state.searchQuery.trim().toLowerCase();

    const grouped = new Map();
    for (const sec of ALL_COURSES) {
      const tier = window.ACADEMIC_RULES.getCourseTier(sec, profile);
      const subCatId = tier === "public_elective" ? getPublicSubCatId(sec) : null;
      const sectionKey = tier === "public_elective" && subCatId ? subCatId : tier;

      const isSelectedGroup = Array.from(state.selected.values()).some(
        (e) => e.section.groupId === sec.groupId
      );

      if (state.tierFilter === "selected") {
        if (!isSelectedGroup) continue;
      } else {
        if (tier === "other" && !state.showOther && !isSelectedGroup) continue;
        if (state.tierFilter !== "all" && tier !== state.tierFilter) continue;
        if (state.electiveSubFilter && sectionKey !== state.electiveSubFilter) continue;
      }

      if (q) {
        const hay = `${sec.name} ${sec.sport || ""} ${sec.code} ${sec.baseCode} ${sec.teacher} ${sec.dept} ${sec.target.raw}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }

      if (!grouped.has(sec.baseCode)) {
        grouped.set(sec.baseCode, {
          baseCode: sec.baseCode,
          name: getGroupDisplayName(sec.baseCode, COURSES_BY_BASE.get(sec.baseCode)),
          dept: sec.dept,
          attr: sec.attr,
          tier,
          sectionKey,
          subCatId,
          isSciLit: sec.isSciLit,
          isUgGrad: sec.isUgGrad,
          pubCat: sec.pubCat,
          sections: [],
        });
      }
      grouped.get(sec.baseCode).sections.push(sec);
    }

    const groupsArr = [];
    for (const g of grouped.values()) {
      const evaluatedSections = g.sections.map((sec) => {
        const chk = window.ConstraintEngine.checkAddSection(sec, state.selected, ctx);
        return { sec, chk };
      });

      const chosenEntry = Array.from(state.selected.values()).find(
        (e) => e.section.groupId === g.baseCode
      );

      // Hide grade-ineligible public elective groups (e.g. 创新创业 for 2026, 外语提高 for 2023) unless showOther is on
      const anyEligibleOrSelected = evaluatedSections.some(
        (x) =>
          x.chk.alreadySelected ||
          !x.chk.reasons.some((r) => r.type === "eligibility")
      );
      if (g.tier === "public_elective" && !anyEligibleOrSelected && !state.showOther) {
        continue;
      }

      const visibleSections = state.hideConflict
        ? evaluatedSections.filter((x) => x.chk.ok || x.chk.alreadySelected)
        : evaluatedSections;

      if (state.hideConflict && visibleSections.length === 0 && !chosenEntry) continue;

      const availableCount = evaluatedSections.filter((x) => x.chk.ok && !x.chk.alreadySelected).length;
      const condInfo = profile.conditionalCourses.find((c) => c.baseCode === g.baseCode);
      const chooseGroupInfo = profile.chooseGroups.find((cg) => cg.baseCodes.includes(g.baseCode));

      groupsArr.push({
        ...g,
        evaluatedSections: visibleSections,
        totalSections: evaluatedSections.length,
        availableCount,
        chosenEntry,
        condInfo,
        chooseGroupInfo,
      });
    }

    // Two-level hierarchy:
    // Level 1 (tier): required -> conditional -> major_elective -> public_elective -> other
    // Level 2 (inside public_elective): pub_scilit -> pub_humanities -> pub_art -> pub_innov -> pub_lang -> pub_pe -> pub_social -> pub_popular
    const TIER_ORDER = {
      required: 1,
      conditional: 2,
      major_elective: 3,
      public_elective: 4,
      other: 5,
    };
    const TIER_LABELS = {
      required: "本年级专业必修 / 公共必修",
      conditional: "条件必修（因人而异，按实际修读情况选择）",
      major_elective: "专业选修 / 跨专业推荐",
      public_elective: "公共选修（含细分目录）",
      other: "跨年级 / 跨专业课程",
    };
    const SUBCAT_ORDER = {};
    ELECTIVE_SUBCATS.forEach((sc, idx) => {
      SUBCAT_ORDER[sc.id] = idx + 1;
    });

    groupsArr.sort((a, b) => {
      const ta = TIER_ORDER[a.tier] || 99;
      const tb = TIER_ORDER[b.tier] || 99;
      if (ta !== tb) return ta - tb;
      if (a.tier === "public_elective") {
        const sa = SUBCAT_ORDER[a.subCatId] || 99;
        const sb = SUBCAT_ORDER[b.subCatId] || 99;
        if (sa !== sb) return sa - sb;
      }
      return a.baseCode.localeCompare(b.baseCode);
    });

    if (groupsArr.length === 0) {
      dom.courseList.innerHTML = `<div class="empty-state">当前筛选条件下暂无课程。可尝试清空搜索词、切换分类或勾选“跨年级/专业”。</div>`;
      return;
    }

    let html = "";
    let currentTier = null;
    let currentSubCat = null;
    let inSubTree = false;
    state._lastVisibleGroupCodes = groupsArr.map((g) => g.baseCode);
    state._lastVisibleTiers = Array.from(new Set(groupsArr.map((g) => g.tier)));
    state._lastVisibleSubCats = Array.from(
      new Set(groupsArr.filter((g) => g.tier === "public_elective" && g.subCatId).map((g) => g.subCatId))
    );

    const closeSubTreeIfOpen = () => {
      if (inSubTree) {
        html += `</div>`;
        inSubTree = false;
      }
    };

    for (const g of groupsArr) {
      // Level-1 Tier Header
      if (g.tier !== currentTier) {
        closeSubTreeIfOpen();
        currentTier = g.tier;
        currentSubCat = null;
        const tierCount = groupsArr.filter((x) => x.tier === currentTier).length;
        const tierCollapsed =
          state.collapsedTiers.has(currentTier) && !q && !(currentTier === "public_elective" && state.electiveSubFilter);
        html += `<div class="tier-section-header" data-toggle-tier="${escapeHtml(currentTier)}">
          <span class="tier-header-left">
            <span class="mono">${tierCollapsed ? "▸" : "▾"}</span>
            <span>${TIER_LABELS[currentTier] || currentTier}</span>
          </span>
          <span class="mono">${tierCount} 门</span>
        </div>`;
      }

      const tierCollapsed =
        state.collapsedTiers.has(g.tier) && !q && !(g.tier === "public_elective" && state.electiveSubFilter);
      if (tierCollapsed) continue;

      // Level-2 Sub-Category Directory Header inside 公共选修
      if (g.tier === "public_elective" && g.subCatId) {
        if (g.subCatId !== currentSubCat) {
          closeSubTreeIfOpen();
          currentSubCat = g.subCatId;
          const scMeta = ELECTIVE_SUBCAT_MAP.get(currentSubCat);
          const subCount = groupsArr.filter(
            (x) => x.tier === "public_elective" && x.subCatId === currentSubCat
          ).length;
          const subExpanded =
            state.expandedSubCats.has(currentSubCat) ||
            Boolean(q) ||
            state.electiveSubFilter === currentSubCat ||
            state.tierFilter === "selected";
          html += `<div class="subcat-section-header ${subExpanded ? "is-open" : ""}" data-toggle-subcat="${escapeHtml(currentSubCat)}">
            <span class="tier-header-left">
              <span class="mono">${subExpanded ? "▾" : "▸"}</span>
              <span>${scMeta ? scMeta.sectionTitle : currentSubCat}</span>
            </span>
            <span class="mono">${subCount} 门</span>
          </div>`;
          if (subExpanded) {
            html += `<div class="subcat-children">`;
            inSubTree = true;
          }
        }
        const subExpanded =
          state.expandedSubCats.has(g.subCatId) ||
          Boolean(q) ||
          state.electiveSubFilter === g.subCatId ||
          state.tierFilter === "selected";
        if (!subExpanded) continue;
      } else {
        closeSubTreeIfOpen();
      }

      const isExpanded = state.expandedGroups.has(g.baseCode) || Boolean(q);
      const creditsSet = Array.from(new Set(g.sections.map((s) => s.credits.toFixed(1))));
      const credLabel = creditsSet.join("/") + " 学分";

      const tags = [];
      if (g.chosenEntry) {
        const chosenSport = g.chosenEntry.section.sport ? ` · ${g.chosenEntry.section.sport}` : "";
        tags.push(`<span class="tag tag-selected">已选${escapeHtml(chosenSport)}</span>`);
      }
      if (g.tier === "required") tags.push(`<span class="tag tag-req">必修</span>`);
      if (g.condInfo) tags.push(`<span class="tag tag-cond">${escapeHtml(g.condInfo.tag)}</span>`);
      if (g.chooseGroupInfo) tags.push(`<span class="tag tag-cond">${escapeHtml(g.chooseGroupInfo.label)}</span>`);
      if (g.tier === "major_elective") tags.push(`<span class="tag tag-maj-elec">专选</span>`);
      if (g.isUgGrad) tags.push(`<span class="tag tag-uggrad">本研</span>`);
      if (g.subCatId && ELECTIVE_SUBCAT_MAP.has(g.subCatId)) {
        const scMeta = ELECTIVE_SUBCAT_MAP.get(g.subCatId);
        tags.push(`<span class="tag ${scMeta.tagCls}">${scMeta.label}</span>`);
      } else if (g.isSciLit && g.tier !== "public_elective") {
        tags.push(`<span class="tag tag-scilit">可认科学素养</span>`);
      }

      const allGroupSports = Array.from(
        new Set((COURSES_BY_BASE.get(g.baseCode) || []).map((s) => s.sport).filter(Boolean))
      );
      const isMultiSportPE = allGroupSports.length > 1;
      const activeSport = state.peSportFilter[g.baseCode] || "";

      const statusText = g.chosenEntry
        ? `${g.chosenEntry.section.code}`
        : g.availableCount > 0
        ? `${g.totalSections}班 · ${g.availableCount}可选`
        : `${g.totalSections}班 · 受限`;

      // Quick 1-click button on collapsed single-section group header
      let quickBtnHtml = "";
      if (!isExpanded && g.evaluatedSections.length === 1) {
        const { sec, chk } = g.evaluatedSections[0];
        if (chk.alreadySelected) {
          quickBtnHtml = `<button type="button" class="btn btn-danger btn-xs" data-remove-sec="${escapeHtml(sec.id)}">退选</button>`;
        } else {
          quickBtnHtml = `<button type="button" class="btn ${chk.ok ? "btn-primary" : "btn-ghost"} btn-xs" data-add-sec="${escapeHtml(sec.id)}" ${chk.ok ? "" : "disabled"}>选择</button>`;
        }
      }

      let collapsedSummary = "";
      if (!isExpanded) {
        if (g.evaluatedSections.length === 1) {
          const { sec: s0, chk: c0 } = g.evaluatedSections[0];
          collapsedSummary = `<div class="cg-summary-time mono">${escapeHtml(formatSectionCompactTime(s0))}${s0.teacher ? " · " + escapeHtml(s0.teacher) : ""}</div>`;
          if (!c0.alreadySelected && !c0.ok && c0.reasons.length > 0) {
            collapsedSummary += `<div class="sr-reason">× ${escapeHtml(c0.reasons[0].text)}</div>`;
          }
        } else if (isMultiSportPE) {
          collapsedSummary = `<div class="cg-summary-time">含项目：${escapeHtml(allGroupSports.join(" / "))}</div>`;
        }
      }

      const singleHoverAttr =
        !isExpanded && g.evaluatedSections.length === 1
          ? `data-hover-sec="${escapeHtml(g.evaluatedSections[0].sec.id)}"`
          : "";

      html += `<div class="course-group ${g.chosenEntry ? "is-selected" : ""}" data-group="${escapeHtml(g.baseCode)}">`;
      html += `<div class="course-group-head" data-toggle-group="${escapeHtml(g.baseCode)}" ${singleHoverAttr}>
        <div class="cg-left">
          <div class="cg-title-row">
            <span class="cg-name">${escapeHtml(g.name)}</span>
            ${tags.join("")}
          </div>
          <div class="cg-meta mono">
            <span>${escapeHtml(g.baseCode)}</span>
            <span>·</span>
            <span>${credLabel}</span>
            <span>·</span>
            <span>${escapeHtml(g.dept)}</span>
          </div>
          ${collapsedSummary}
          ${g.condInfo ? `<div class="cg-cond-note">${escapeHtml(g.condInfo.reason)}</div>` : ""}
        </div>
        <div class="cg-right">
          <span class="cg-caret">${escapeHtml(statusText)} ${isExpanded ? "▾" : "▸"}</span>
          ${quickBtnHtml}
        </div>
      </div>`;

      if (isExpanded) {
        if (isMultiSportPE) {
          html += `<div class="sport-filter-bar">
            <span class="field-label">项目筛选</span>
            <button type="button" class="sport-chip ${activeSport === "" ? "active" : ""}" data-pe-base="${escapeHtml(g.baseCode)}" data-pe-sport="">全部</button>
            ${allGroupSports
              .map(
                (sp) =>
                  `<button type="button" class="sport-chip ${activeSport === sp ? "active" : ""}" data-pe-base="${escapeHtml(g.baseCode)}" data-pe-sport="${escapeHtml(sp)}">${escapeHtml(sp)}</button>`
              )
              .join("")}
          </div>`;
        }

        const displaySections =
          isMultiSportPE && activeSport
            ? g.evaluatedSections.filter((x) => x.sec.sport === activeSport)
            : g.evaluatedSections;

        html += `<div class="section-rows">`;
        if (displaySections.length === 0) {
          html += `<div class="empty-state" style="padding:14px">该运动项目在当前筛选条件下无可显示班次</div>`;
        }
        for (const { sec, chk } of displaySections) {
          const isChosen = chk.alreadySelected;
          const isBlocked = !isChosen && !chk.ok;
          const selectedEntry = isChosen ? state.selected.get(sec.id) : null;

          const timeLines = sec.meetings.length > 0
            ? sec.meetings
                .map((m) => `${window.TimeEngine.formatMeetingShort(m)}${m.room ? " · " + m.room : ""}`)
                .map((s) => `<div>${escapeHtml(s)}</div>`)
                .join("")
            : `<div>${escapeHtml(sec.unscheduledNote || "无固定节次")}</div>`;

          const variantBadge = getSectionVariantBadge(sec, g.name);

          let subPickHtml = "";
          if (sec.labChoices && sec.labChoices.length > 0) {
            if (isChosen) {
              subPickHtml += `<div class="sr-subpick">
                <span class="field-label">实验班</span>
                <select class="select-input select-sm" data-lab-select="${escapeHtml(sec.id)}">
                  ${sec.labChoices
                    .map(
                      (lc) =>
                        `<option value="${escapeHtml(lc.id)}" ${selectedEntry.labId === lc.id ? "selected" : ""}>${escapeHtml(lc.name)} (${escapeHtml(lc.meetings.map(window.TimeEngine.formatMeetingShort).join(", "))})</option>`
                    )
                    .join("")}
                </select>
              </div>`;
            } else {
              subPickHtml += `<div class="sr-ex-line">配套实验：${sec.labChoices
                .map((lc) => `${lc.name} ${lc.meetings.map(window.TimeEngine.formatMeetingShort).join("")}`)
                .join(" / ")}</div>`;
            }
          }

          if (sec.exercise) {
            if (isChosen && state.includeExercise && sec.exercise.options.length > 1) {
              subPickHtml += `<div class="sr-subpick">
                <span class="field-label">习题课</span>
                <select class="select-input select-sm" data-ex-select="${escapeHtml(sec.id)}">
                  ${sec.exercise.options
                    .map(
                      (o) =>
                        `<option value="${escapeHtml(o.id)}" ${selectedEntry.exerciseOptId === o.id ? "selected" : ""}>${escapeHtml(o.label)}</option>`
                    )
                    .join("")}
                </select>
              </div>`;
            } else {
              subPickHtml += `<div class="sr-ex-line">含习题课：${escapeHtml(sec.exercise.options.map((o) => o.label).join(" 或 "))}</div>`;
            }
          }

          const reasonsHtml =
            !isChosen && chk.reasons.length > 0
              ? chk.reasons.map((r) => `<div class="sr-reason">× ${escapeHtml(r.text)}</div>`).join("")
              : "";

          const hintsAll = [...chk.hints, ...sec.notes];
          const hintsHtml =
            hintsAll.length > 0
              ? `<div class="sr-hint">${escapeHtml(hintsAll[0])}</div>`
              : "";

          html += `<div class="section-row ${isChosen ? "is-chosen" : ""} ${isBlocked ? "is-blocked" : ""}" data-hover-sec="${escapeHtml(sec.id)}">
            <div class="sr-info">
              <div class="sr-top">
                ${variantBadge ? `<span class="tag ${variantBadge.cls}">${escapeHtml(variantBadge.label)}</span>` : ""}
                <span class="sr-code mono">${escapeHtml(sec.code)}</span>
                ${sec.teacher ? `<span class="sr-teacher">${escapeHtml(sec.teacher)}</span>` : ""}
                <span class="tag mono">${sec.credits.toFixed(1)}学分</span>
                ${sec.level ? `<span class="tag mono">${sec.level}级</span>` : ""}
              </div>
              <div class="sr-times mono">${timeLines}</div>
              ${subPickHtml}
              ${reasonsHtml}
              ${hintsHtml}
            </div>
            <div class="sr-actions">
              ${
                isChosen
                  ? `<button type="button" class="btn btn-danger btn-xs" data-remove-sec="${escapeHtml(sec.id)}">退选</button>`
                  : `<button type="button" class="btn ${isBlocked ? "btn-ghost" : "btn-primary"} btn-xs" data-add-sec="${escapeHtml(sec.id)}" ${isBlocked ? "disabled" : ""}>选择</button>`
              }
            </div>
          </div>`;
        }
        html += `</div>`;
      }

      html += `</div>`;
    }

    closeSubTreeIfOpen();
    dom.courseList.innerHTML = html;

    // Bind Level-1 tier collapse toggle
    dom.courseList.querySelectorAll("[data-toggle-tier]").forEach((el) => {
      el.addEventListener("click", () => {
        const key = el.getAttribute("data-toggle-tier");
        if (state.collapsedTiers.has(key)) state.collapsedTiers.delete(key);
        else state.collapsedTiers.add(key);
        renderCourseList();
      });
    });

    // Bind Level-2 sub-category collapse toggle inside 公共选修
    dom.courseList.querySelectorAll("[data-toggle-subcat]").forEach((el) => {
      el.addEventListener("click", () => {
        const key = el.getAttribute("data-toggle-subcat");
        if (state.expandedSubCats.has(key)) state.expandedSubCats.delete(key);
        else state.expandedSubCats.add(key);
        renderCourseList();
      });
    });

    // Bind PE sport filter chips
    dom.courseList.querySelectorAll("[data-pe-base]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const base = btn.getAttribute("data-pe-base");
        const sp = btn.getAttribute("data-pe-sport");
        state.peSportFilter[base] = sp;
        renderCourseList();
      });
    });

    // Bind group expand/collapse
    dom.courseList.querySelectorAll("[data-toggle-group]").forEach((el) => {
      el.addEventListener("click", () => {
        const b = el.getAttribute("data-toggle-group");
        if (state.expandedGroups.has(b)) state.expandedGroups.delete(b);
        else state.expandedGroups.add(b);
        clearHoverPreview();
        renderCourseList();
      });
    });

    dom.courseList.querySelectorAll("[data-add-sec]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        addSectionById(btn.getAttribute("data-add-sec"));
      });
    });

    dom.courseList.querySelectorAll("[data-remove-sec]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        removeSectionById(btn.getAttribute("data-remove-sec"));
      });
    });

    dom.courseList.querySelectorAll("[data-lab-select]").forEach((sel) => {
      sel.addEventListener("change", (e) => {
        e.stopPropagation();
        const id = sel.getAttribute("data-lab-select");
        const entry = state.selected.get(id);
        if (entry) {
          entry.labId = sel.value;
          saveState();
          renderAll();
        }
      });
    });

    dom.courseList.querySelectorAll("[data-ex-select]").forEach((sel) => {
      sel.addEventListener("change", (e) => {
        e.stopPropagation();
        const id = sel.getAttribute("data-ex-select");
        const entry = state.selected.get(id);
        if (entry) {
          entry.exerciseOptId = sel.value;
          saveState();
          renderAll();
        }
      });
    });

    // Smart Hover Preview:
    // - Conflict-free section -> crisp dashed preview (side-by-side if disjoint weeks)
    // - Conflicting section -> NO overlapping ghost card! Highlight colliding existing card(s) cleanly!
    dom.courseList.querySelectorAll("[data-hover-sec]").forEach((row) => {
      row.addEventListener("mouseenter", () => {
        const id = row.getAttribute("data-hover-sec");
        if (state.selected.has(id)) {
          clearHoverPreview();
          return;
        }
        const sec = COURSE_BY_ID.get(id);
        if (!sec) return;

        const chk = window.ConstraintEngine.checkAddSection(sec, state.selected, getContext());
        if (chk.ok) {
          state.hoverConflictCodes = new Set();
          if (state.ghostSectionId !== id) {
            state.ghostSectionId = id;
            renderTimetable();
          }
        } else {
          // Do NOT draw a ghost over occupied time! Highlight conflicting selected course(s) instead.
          const conflictSet = new Set();
          for (const r of chk.reasons) {
            if (r.conflictCode) conflictSet.add(r.conflictCode);
          }
          state.ghostSectionId = null;
          state.hoverConflictCodes = conflictSet;
          renderTimetable();
        }
      });
      row.addEventListener("mouseleave", () => {
        clearHoverPreview();
      });
    });
  }

  function clearHoverPreview() {
    if (state.ghostSectionId || state.hoverConflictCodes.size > 0) {
      state.ghostSectionId = null;
      state.hoverConflictCodes = new Set();
      renderTimetable();
    }
  }

  function addSectionById(secId) {
    const sec = COURSE_BY_ID.get(secId);
    if (!sec) return;
    const chk = window.ConstraintEngine.checkAddSection(sec, state.selected, getContext());
    if (!chk.ok) {
      showToast(chk.reasons[0] ? chk.reasons[0].text : "不满足硬约束，无法选课");
      return;
    }
    state.selected.set(sec.id, {
      section: sec,
      labId: chk.autoLabId,
      exerciseOptId: chk.autoExerciseOptId,
    });
    state.ghostSectionId = null;
    state.hoverConflictCodes = new Set();
    saveState();
    renderAll();
    showToast(`已选：${sec.name}（${sec.code}）`);
  }

  function removeSectionById(secId) {
    const entry = state.selected.get(secId);
    if (!entry) return;
    state.selected.delete(secId);
    state.ghostSectionId = null;
    state.hoverConflictCodes = new Set();
    saveState();
    renderAll();
    showToast(`已退选：${entry.section.name}`);
  }

  // ---------- Render Right Timetable ----------
  let lastLayoutData = null;

  function getActiveDisplayEntries() {
    const list = Array.from(state.selected.values()).map((e) => ({ ...e }));
    if (state.ghostSectionId && !state.selected.has(state.ghostSectionId)) {
      const ghostSec = COURSE_BY_ID.get(state.ghostSectionId);
      if (ghostSec) {
        const chk = window.ConstraintEngine.checkAddSection(ghostSec, state.selected, getContext());
        if (chk.ok) {
          list.push({
            section: ghostSec,
            labId: chk.autoLabId,
            exerciseOptId: chk.autoExerciseOptId,
            isGhost: true,
          });
        }
      }
    }
    return list;
  }

  function renderTimetable() {
    const entries = getActiveDisplayEntries();
    const auditIssues = window.ConstraintEngine.auditSelection(state.selected, getContext());
    const conflictCodes = new Set();
    for (const iss of auditIssues) {
      if (iss.type === "time" && iss.codes) {
        iss.codes.forEach((c) => conflictCodes.add(c));
      }
    }

    const layoutData = window.TimetableView.buildLayout(entries, {
      weekFilter: state.weekFilter,
      showWeekend: state.showWeekend,
      includeExercise: state.includeExercise,
      conflictCodes,
      hoverConflictCodes: state.hoverConflictCodes,
    });
    lastLayoutData = layoutData;

    dom.toggleWeekend.checked = layoutData.daysCount === 7;
    dom.toggleWeekend.disabled = layoutData.hasWeekend;
    dom.toggleWeekend.title = layoutData.hasWeekend
      ? "当前课表含周末课程，已自动展开周六/周日"
      : "手动显示/隐藏周六周日列";

    const m = layoutData.metrics;
    dom.ttMetrics.textContent = `早八 ${m.early8} · 下午首节 ${m.afternoon1} · 晚课 ${m.evening} · 空档 ${m.gaps}`;

    window.TimetableView.render(
      dom.timetableContainer,
      dom.unscheduledStrip,
      dom.unscheduledItems,
      layoutData,
      {
        onBlockClick: openDetailDrawer,
      }
    );
  }

  // ---------- Detail Drawer ----------
  function openDetailDrawer(secCode) {
    const entry = Array.from(state.selected.values()).find((e) => e.section.code === secCode);
    if (!entry) return;
    const sec = entry.section;

    dom.detailCode.textContent = `${sec.code} · ${sec.dept}`;
    dom.detailTitle.textContent = sec.name;

    const meetingsStr =
      sec.meetings.length > 0
        ? sec.meetings
            .map((m) => `${window.TimeEngine.formatMeetingShort(m)}${m.room ? " · " + m.room : ""}`)
            .join("<br/>")
        : escapeHtml(sec.unscheduledNote || "无固定时段");

    let extraControls = "";
    if (sec.labChoices && sec.labChoices.length > 1) {
      extraControls += `<div class="detail-divider"></div>
        <div style="font-size:12px;font-weight:600">切换配套实验班</div>
        <select class="select-input full-width" id="drawerLabSelect">
          ${sec.labChoices
            .map(
              (lc) =>
                `<option value="${escapeHtml(lc.id)}" ${entry.labId === lc.id ? "selected" : ""}>${escapeHtml(lc.name)} · ${escapeHtml(lc.meetings.map(window.TimeEngine.formatMeetingShort).join(", "))}</option>`
            )
            .join("")}
        </select>`;
    }
    if (sec.exercise && sec.exercise.options.length > 1 && state.includeExercise) {
      extraControls += `<div class="detail-divider"></div>
        <div style="font-size:12px;font-weight:600">切换习题课时间段</div>
        <select class="select-input full-width" id="drawerExSelect">
          ${sec.exercise.options
            .map(
              (o) =>
                `<option value="${escapeHtml(o.id)}" ${entry.exerciseOptId === o.id ? "selected" : ""}>${escapeHtml(o.label)}</option>`
            )
            .join("")}
        </select>`;
    }
    extraControls += `<div class="detail-divider"></div>
      <button type="button" class="btn btn-danger full-width" id="drawerRemoveBtn">退选此课程</button>`;

    const subId = getPublicSubCatId(sec);
    const subLabel = subId && ELECTIVE_SUBCAT_MAP.has(subId) ? ` · ${ELECTIVE_SUBCAT_MAP.get(subId).label}` : "";

    dom.detailBody.innerHTML = `
      <div class="detail-kv">
        <div class="detail-k">课程属性</div><div class="detail-v">${escapeHtml(sec.attr)}${escapeHtml(subLabel)}${sec.isUgGrad ? "（本研层次）" : ""}</div>
        <div class="detail-k">课时/学分</div><div class="detail-v mono">${sec.hours} 学时 / ${sec.credits.toFixed(1)} 学分</div>
        <div class="detail-k">主讲教师</div><div class="detail-v">${escapeHtml(sec.teacher || "—")}</div>
        <div class="detail-k">授课/考试</div><div class="detail-v">${escapeHtml(sec.teachMode || "—")} / ${escapeHtml(sec.examMode || "—")}</div>
        <div class="detail-k">面向对象</div><div class="detail-v">${escapeHtml(sec.target.raw)}</div>
        <div class="detail-k">上课时间</div><div class="detail-v mono">${meetingsStr}</div>
        ${sec.exercise ? `<div class="detail-k">附带习题</div><div class="detail-v mono">${escapeHtml(sec.exercise.options.map((o) => o.label).join(" 或 "))}</div>` : ""}
      </div>
      ${sec.notes.length > 0 ? `<div class="detail-divider"></div><div style="font-size:12px;color:var(--ink-secondary)">${sec.notes.map((n) => `• ${escapeHtml(n)}`).join("<br/>")}</div>` : ""}
      ${extraControls}
    `;

    dom.detailOverlay.hidden = false;

    const labSel = document.getElementById("drawerLabSelect");
    if (labSel) {
      labSel.addEventListener("change", () => {
        const s = state.selected.get(sec.id);
        if (s) {
          s.labId = labSel.value;
          saveState();
          renderAll();
        }
      });
    }
    const exSel = document.getElementById("drawerExSelect");
    if (exSel) {
      exSel.addEventListener("change", () => {
        const s = state.selected.get(sec.id);
        if (s) {
          s.exerciseOptId = exSel.value;
          saveState();
          renderAll();
        }
      });
    }
    const rmBtn = document.getElementById("drawerRemoveBtn");
    if (rmBtn) {
      rmBtn.addEventListener("click", () => {
        dom.detailOverlay.hidden = true;
        removeSectionById(sec.id);
      });
    }
  }

  function renderAll() {
    renderTopBar();
    renderCapBar();
    renderElectiveSubTabs();
    renderCourseList();
    renderTimetable();
  }

  // ---------- Initialize Static Controls & Global Listeners ----------
  function init() {
    loadState();

    for (let w = 1; w <= 16; w++) {
      const opt = document.createElement("option");
      opt.value = String(w);
      opt.textContent = `第 ${w} 周`;
      dom.weekSelect.appendChild(opt);
    }

    dom.majorSelect.addEventListener("change", () => {
      state.majorId = dom.majorSelect.value;
      saveState();
      renderAll();
    });

    dom.toggleExercise.addEventListener("change", () => {
      state.includeExercise = dom.toggleExercise.checked;
      saveState();
      renderAll();
    });

    dom.btnClearAll.addEventListener("click", () => {
      if (state.selected.size === 0) return;
      state.selected.clear();
      saveState();
      renderAll();
      showToast("已清空当前已选课程");
    });

    dom.searchInput.addEventListener("input", () => {
      state.searchQuery = dom.searchInput.value;
      dom.btnClearSearch.hidden = !state.searchQuery;
      renderCourseList();
    });
    dom.btnClearSearch.addEventListener("click", () => {
      state.searchQuery = "";
      dom.searchInput.value = "";
      dom.btnClearSearch.hidden = true;
      renderCourseList();
    });

    dom.tierTabs.querySelectorAll(".tier-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        setTierFilter(btn.getAttribute("data-tier"));
      });
    });

    if (dom.topStats) {
      dom.topStats.addEventListener("click", () => {
        setTierFilter("selected");
        if (window.innerWidth <= 768 && dom.leftPane) {
          dom.leftPane.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    }

    dom.toggleHideConflict.addEventListener("change", () => {
      state.hideConflict = dom.toggleHideConflict.checked;
      renderCourseList();
    });
    dom.toggleShowOther.addEventListener("change", () => {
      state.showOther = dom.toggleShowOther.checked;
      renderElectiveSubTabs();
      renderCourseList();
    });
    dom.toggleWeek13.addEventListener("change", () => {
      state.onlyEndBeforeWeek13 = dom.toggleWeek13.checked;
      renderAll();
    });

    dom.btnExpandAll.addEventListener("click", () => {
      (state._lastVisibleTiers || ALL_TIERS).forEach((t) => state.collapsedTiers.delete(t));
      (state._lastVisibleSubCats || []).forEach((sc) => state.expandedSubCats.add(sc));
      renderCourseList();
    });
    dom.btnCollapseAll.addEventListener("click", () => {
      ALL_TIERS.forEach((t) => state.collapsedTiers.add(t));
      state.expandedSubCats.clear();
      state.expandedGroups.clear();
      renderCourseList();
    });

    dom.weekSelect.addEventListener("change", () => {
      state.weekFilter = Number(dom.weekSelect.value);
      renderTimetable();
    });
    dom.toggleWeekend.addEventListener("change", () => {
      state.showWeekend = dom.toggleWeekend.checked;
      renderTimetable();
    });

    function getExportMeta() {
      const gradeObj = window.ACADEMIC_RULES.GRADES.find((g) => g.id === state.grade);
      const majorObj = window.ACADEMIC_RULES.MAJORS.find((m) => m.id === state.majorId);
      const selectedEntries = Array.from(state.selected.values());
      const totalCredits = selectedEntries.reduce((s, e) => s + e.section.credits, 0);
      return {
        gradeLabel: gradeObj ? gradeObj.label : `${state.grade}级`,
        majorName: majorObj ? majorObj.name : state.majorId,
        weekFilter: state.weekFilter,
        courseCount: selectedEntries.length,
        totalCredits,
        titleSuffix: "",
      };
    }

    dom.btnExportPng.addEventListener("click", () => {
      if (!lastLayoutData) return;
      // Export clean layout without any hover ghost/conflict highlight
      const cleanLayout = window.TimetableView.buildLayout(
        Array.from(state.selected.values()),
        {
          weekFilter: state.weekFilter,
          showWeekend: state.showWeekend,
          includeExercise: state.includeExercise,
        }
      );
      window.TimetableExporter.downloadPng(cleanLayout, getExportMeta());
      showToast("已导出高清 PNG 课表图片");
    });

    dom.btnCopyPng.addEventListener("click", async () => {
      if (!lastLayoutData) return;
      const cleanLayout = window.TimetableView.buildLayout(
        Array.from(state.selected.values()),
        {
          weekFilter: state.weekFilter,
          showWeekend: state.showWeekend,
          includeExercise: state.includeExercise,
        }
      );
      try {
        await window.TimetableExporter.copyPngToClipboard(cleanLayout, getExportMeta());
        showToast("已复制高清课表图片到剪贴板");
      } catch (err) {
        showToast(err.message || "复制失败，请使用“导出高清 PNG”");
      }
    });

    dom.btnCloseDetail.addEventListener("click", () => {
      dom.detailOverlay.hidden = true;
    });
    dom.detailOverlay.addEventListener("click", (e) => {
      if (e.target === dom.detailOverlay) dom.detailOverlay.hidden = true;
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !dom.detailOverlay.hidden) {
        dom.detailOverlay.hidden = true;
      }
    });

    renderAll();
  }

  init();
})();
