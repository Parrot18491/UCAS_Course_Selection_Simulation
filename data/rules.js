// Academic rules modeled directly from:
// - 资料/2026级选课说明.pdf
// - 资料/2025级选课说明.pdf
// - 资料/2023、2024级选课说明.pdf
// - 资料/教学日历.pdf
// - 资料/金工实习.docx

window.ACADEMIC_RULES = (function () {
  const GRADES = [
    { id: 2026, label: "2026 级", sub: "大一 · 第二学期" },
    { id: 2025, label: "2025 级", sub: "大二 · 第四学期" },
    { id: 2024, label: "2024 级", sub: "大三 · 第六学期" },
    { id: 2023, label: "2023 级", sub: "大四 · 第八学期" },
  ];

  const MAJORS = [
    { id: "math", name: "数学与应用数学", short: "数学", grades: [2026, 2025, 2024, 2023] },
    { id: "physics", name: "物理学", short: "物理", grades: [2026, 2025, 2024, 2023] },
    { id: "chem", name: "化学", short: "化学", grades: [2026, 2025, 2024, 2023] },
    { id: "bio", name: "生物科学", short: "生物", grades: [2026, 2025, 2024, 2023] },
    { id: "mat", name: "材料科学与工程", short: "材料", grades: [2026, 2025, 2024, 2023] },
    { id: "cs", name: "计算机科学与技术", short: "计算机", grades: [2026, 2025, 2024, 2023] },
    { id: "astro", name: "天文学", short: "天文", grades: [2026, 2025, 2024, 2023] },
    { id: "ee", name: "电子信息工程", short: "电子", grades: [2026, 2025, 2024, 2023] },
    { id: "env", name: "环境科学", short: "环境", grades: [2026, 2025, 2024, 2023] },
    { id: "mech", name: "理论与应用力学", short: "力学", grades: [2026, 2025, 2024, 2023] },
    { id: "geo", name: "人文地理与城乡规划", short: "地理", grades: [2026, 2025, 2024, 2023] },
    { id: "elec", name: "电气工程及其自动化", short: "电气", grades: [2026, 2025, 2024, 2023] },
    { id: "cyber", name: "网络空间安全", short: "网安", grades: [2026, 2025, 2024, 2023] },
    { id: "ai", name: "人工智能", short: "人工", grades: [2026, 2025, 2024, 2023] },
    { id: "psych", name: "心理学", short: "心理", grades: [2026, 2025, 2024, 2023] },
    { id: "aero", name: "航空航天工程", short: "航空", grades: [2026] },
  ];

  // Exact period schedule from 资料/教学日历.pdf (2026-2027 Spring)
  const PERIODS = [
    { num: 1, block: "上午", start: "08:30", end: "09:15", tag: "早八" },
    { num: 2, block: "上午", start: "09:20", end: "10:05", tag: "早八" },
    { num: 3, block: "上午", start: "10:25", end: "11:10", tag: "" },
    { num: 4, block: "上午", start: "11:15", end: "12:00", tag: "" },
    { num: 5, block: "下午", start: "13:30", end: "14:15", tag: "下午首节" },
    { num: 6, block: "下午", start: "14:20", end: "15:05", tag: "下午首节" },
    { num: 7, block: "下午", start: "15:25", end: "16:10", tag: "" },
    { num: 8, block: "下午", start: "16:15", end: "17:00", tag: "" },
    { num: 9, block: "机动", start: "17:05", end: "17:50", tag: "机动" },
    { num: 10, block: "晚上", start: "18:30", end: "19:15", tag: "晚课" },
    { num: 11, block: "晚上", start: "19:20", end: "20:05", tag: "晚课" },
    { num: 12, block: "晚上", start: "20:15", end: "21:00", tag: "晚课" },
    { num: 13, block: "晚上", start: "21:05", end: "21:50", tag: "晚课" },
  ];

  const DAYS = [
    { num: 1, label: "周一", short: "一" },
    { num: 2, label: "周二", short: "二" },
    { num: 3, label: "周三", short: "三" },
    { num: 4, label: "周四", short: "四" },
    { num: 5, label: "周五", short: "五" },
    { num: 6, label: "周六", short: "六" },
    { num: 7, label: "周日", short: "日" },
  ];

  // Hard category caps across all grades
  const PUB_CATEGORY_CAPS = [
    {
      id: "humanities_art",
      label: "人文社科 + 艺术类",
      pubCats: ["humanities", "art"],
      max: 2,
      desc: "人文社科类与艺术类公选课本学期合计最多选 2 门",
    },
    {
      id: "lang",
      label: "外语提高类",
      pubCats: ["lang"],
      max: 1,
      desc: "外语提高类课程本学期最多选 1 门（不对2023级开放）",
    },
    {
      id: "innov",
      label: "创新创业类",
      pubCats: ["innov"],
      max: 1,
      desc: "创新创业类课程本学期最多选 1 门（仅25/24/23级开放）",
    },
  ];

  // 2026 grade major-specific required & advanceable courses
  const G2026_MAJOR_REQ = {
    chem: ["B0411001H"],
    bio: ["B0411001H"],
    mat: ["B0411001H"],
    cs: ["B0911004H"],
    cyber: ["B2011002H"],
    astro: ["B0311018H"],
    psych: ["B2411001H"],
    aero: ["B3311001H"],
  };

  // Majors where 计科导论 is mandatory in 2026 spring (others: 二选一 with 2秋程序设计基础)
  const G2026_CS_INTRO_MANDATORY = new Set(["cs", "cyber", "ai", "ee", "elec"]);

  // 2025 grade major-specific required courses
  const G2025_MAJOR_REQ = {
    math: ["B0111003H", "B0111004H", "B0111009H"],
    physics: ["B0211002H", "B0211015H", "B0211011H"],
    chem: ["B0411006H", "B0411016H", "B0411009H", "B0411024H"],
    bio: ["B0611003H", "B0611010H", "B0611004H", "B0611014H"],
    mat: ["B0511003H", "B0511014H"],
    cs: ["B0911002H", "B0911005H", "B0911006H"],
    astro: ["B0311019H", "B0311012H", "B0311014H"],
    ee: ["B1011003H", "B1011004H", "B1011005H", "B1011006H", "B1011007H"],
    elec: ["B1011007H", "B1021002H", "B1021003H"],
    env: ["B0811003H", "B0811004H", "B0811008H", "B0811016H"],
    geo: ["B0821004H", "B0821005H"],
    mech: ["B0211002H", "B1111002H", "B1111013H"],
    cyber: ["B2011008H", "B2011020H", "B2011019H", "B2011012H", "B2011021H", "B2011022H"],
    ai: ["B2511004H", "B2511005H", "B2511007H", "B2511006H", "B2511008H"],
    psych: ["B2411020H", "B2411021H", "B2411005H"],
  };

  // Cross-major electives noted in 2025 guide
  const G2025_CROSS_ELECTIVES = {
    mat: ["B0211002H", "B0411006H", "B0411009H", "B0611003H", "B0611010H"],
    chem: ["B0611003H", "B0611010H"],
  };

  // 2025 AI通识 group preference (soft recommendation; adjustable if space permits)
  const G2025_AI_TONGSHI_01 = new Set(["physics", "cyber", "mech", "mat", "env", "geo"]);
  const G2025_AI_TONGSHI_02 = new Set(["math", "chem", "bio", "ee", "elec", "astro", "psych"]);

  // 2024 金工实习 required majors
  const G2024_METALWORK_MAJORS = new Set(["mat", "cs", "ai", "mech", "elec"]);

  // 2024 化学研讨课 3选2
  const G2024_CHEM_SEMINARS = ["B0411022H", "B0411026H", "B0411027H"];

  /**
   * Build dynamic curriculum profile for a (grade, major) pair.
   * Distinguishes:
   *  - coreRequired: baseCodes always required for this (grade, major)
   *  - conditionalCourses: courses that SOME students already took or optionally take (never hard-forced!)
   *  - chooseGroups: e.g., 24 math 4-choose-1, 24 chem 3-choose-2
   *  - crossElectives: extra courses from other depts recommended for this major
   */
  function getProfile(grade, majorId, allCourses) {
    const coreRequired = [];
    const conditionalCourses = [];
    const chooseGroups = [];
    const crossElectives = [];

    if (grade === 2026) {
      coreRequired.push(
        "B23GB002H", // 思想道德与法治
        "B23GB003H", // 形势与政策
        "B15GB002H", // 大学英语II
        "BTYGB002H", // 体育Ⅱ
        "B01GB003H", // 线性代数II
        "B01GB004H", // 微积分II
        "B02GB002H", // 热学
        "B02GB003H"  // 电磁学
      );

      if (G2026_CS_INTRO_MANDATORY.has(majorId)) {
        coreRequired.push("B09GB001H");
      } else {
        conditionalCourses.push({
          baseCode: "B09GB001H",
          name: "计算机科学导论",
          tag: "二选一",
          reason: "本专业与大二秋《程序设计基础与实验》二选一（本学期未选则大二秋修读）",
          defaultSelected: false,
        });
      }

      conditionalCourses.push({
        baseCode: "B14GB002H",
        name: "大学写作",
        tag: "按班级",
        reason: "春季仅限 2601、2602、2608、2613 班修读（其他班级已在秋季修读）",
        defaultSelected: false,
      });

      conditionalCourses.push({
        baseCode: "B02GB004H",
        name: "光学（H）",
        tag: "可提前修",
        reason: "学有余力的学生可一年级春季提前修读",
        defaultSelected: false,
      });

      const mReq = G2026_MAJOR_REQ[majorId] || [];
      mReq.forEach((b) => coreRequired.push(b));

      if (majorId === "physics") {
        conditionalCourses.push(
          {
            baseCode: "B0211001H",
            name: "理论力学",
            tag: "可提前修",
            reason: "物理专业必修课，学有余力的大一同学可提前修课",
            defaultSelected: false,
          },
          {
            baseCode: "B0211014H",
            name: "复变函数",
            tag: "可提前修",
            reason: "物理专业必修课，学有余力的大一同学可提前修课",
            defaultSelected: false,
          }
        );
      }
      if (majorId === "bio") {
        conditionalCourses.push({
          baseCode: "B0611001H",
          name: "生命科学导论",
          tag: "可提前修",
          reason: "生物专业必修，大一下和大二上均开班，学有余力可提前修读",
          defaultSelected: false,
        });
      }
    } else if (grade === 2025) {
      coreRequired.push(
        "B23GB005H", // 毛概
        "B23GB003H", // 形势与政策
        "BTYGB004H", // 体育Ⅳ
        "B02GB005H"  // 原子物理学
      );

      // 大学英语IV: 上一学期未修的需要修读
      conditionalCourses.push({
        baseCode: "B15GB004H",
        name: "大学英语IV",
        tag: "未修需选",
        reason: "上一学期未修的需要修读（已修完的同学无需勾选）",
        defaultSelected: true,
      });

      // 人工智能类公共必修课
      if (majorId === "cs" || majorId === "cyber") {
        conditionalCourses.push({
          baseCode: "B09GB003H",
          name: "人工智能导引",
          tag: "AI公必",
          reason: "计算机/网安专业 AI 公共必修课（如已修读可取消勾选）",
          defaultSelected: true,
        });
      } else if (majorId !== "ai") {
        conditionalCourses.push({
          baseCode: "B25GB001H",
          name: "人工智能通识",
          tag: "AI公必",
          reason: "本专业 AI 公共必修课（如已修读可取消勾选；按专业植入分班，有余额可调）",
          defaultSelected: true,
        });
      }

      const mReq = G2025_MAJOR_REQ[majorId] || [];
      mReq.forEach((b) => coreRequired.push(b));

      if (majorId === "cs") {
        conditionalCourses.push(
          {
            baseCode: "B0911004H",
            name: "离散数学",
            tag: "未修需选",
            reason: "计算机专业必修，26年春（大一下）未修的同学本学期需要选",
            defaultSelected: false,
          },
          {
            baseCode: "B0911007H",
            name: "计算机组成原理（研讨课）",
            tag: "科研实践",
            reason: "计入计算机科研实践学分（前六学期修够8学分，不做本学期强制要求）",
            defaultSelected: false,
          }
        );
      }
      if (majorId === "physics") {
        conditionalCourses.push(
          {
            baseCode: "B0211004H",
            name: "量子力学",
            tag: "可提前修",
            reason: "物理专业必修课，学有余力的大二同学可提前修课",
            defaultSelected: false,
          },
          {
            baseCode: "B0211005H",
            name: "电动力学",
            tag: "可提前修",
            reason: "物理专业必修课，学有余力的大二同学可提前修课",
            defaultSelected: false,
          }
        );
      }
      if (majorId === "mech") {
        conditionalCourses.push({
          baseCode: "B1111008H",
          name: "综合实验（力、热、电）",
          tag: "可提前修",
          reason: "原则上第六学期必修，若大三下有访学计划可提前至本学期修读",
          defaultSelected: false,
        });
      }

      (G2025_CROSS_ELECTIVES[majorId] || []).forEach((b) => crossElectives.push(b));
    } else if (grade === 2024) {
      coreRequired.push("B23GB003H"); // 形势与政策

      // Collect 24-grade major required courses directly from course table
      const seenReq = new Set(coreRequired);
      const chemSemSet = new Set(G2024_CHEM_SEMINARS);
      for (const c of allCourses) {
        if (
          c.attr === "专业必修" &&
          c.target.grades.includes(2024) &&
          c.target.majors.includes(majorId)
        ) {
          if (majorId === "chem" && chemSemSet.has(c.baseCode)) continue;
          if (!seenReq.has(c.baseCode)) {
            seenReq.add(c.baseCode);
            coreRequired.push(c.baseCode);
          }
        }
      }

      if (majorId === "math") {
        // B0111008Z has 4 sections (-01..-04), same baseCode -> automatically 4-choose-1!
        // Make sure it's noted cleanly
        chooseGroups.push({
          id: "math_24_sem",
          label: "24级数学科研实践研讨课（4选1）",
          baseCodes: ["B0111008Z"],
          min: 1,
          max: 1,
        });
      }

      if (majorId === "chem") {
        chooseGroups.push({
          id: "chem_24_sem",
          label: "24级化学研讨课（3选2，至少2门）",
          baseCodes: G2024_CHEM_SEMINARS,
          min: 2,
          max: 3,
        });
      }

      if (G2024_METALWORK_MAJORS.has(majorId)) {
        conditionalCourses.push({
          baseCode: "B0511009H",
          name: "金工实习",
          tag: "实践环节",
          reason: "24级材/计/人工/力/电气专业必修实践环节（无固定常规节次，按通知集中/预约进行）",
          defaultSelected: false,
        });
      }
    } else if (grade === 2023) {
      coreRequired.push("B23GB003H"); // 形势与政策
    }

    return {
      grade,
      majorId,
      coreRequired: Array.from(new Set(coreRequired)),
      conditionalCourses,
      chooseGroups,
      crossElectives,
    };
  }

  /**
   * Hard eligibility check for a single section given (grade, majorId, options).
   * Returns { allowed: boolean, reason: string | null, hints: string[] }
   */
  function evaluateSectionEligibility(section, grade, majorId, options = {}) {
    const hints = [];
    let allowed = true;
    let reason = null;

    // 1. 2023 grade: 外语提高类不对大四开放 (hard rule in 2023/2024 guide)
    if (grade === 2023 && section.pubCat === "lang") {
      allowed = false;
      reason = "外语提高类课程结课晚于13周，系统不对2023级开放（如有学分不足请联系玉泉书院）";
    }

    // 2. 创新创业类仅 25/24/23 级开放
    if (grade === 2026 && section.pubCat === "innov") {
      allowed = false;
      reason = "创新创业类公选课面向25/24/23级开放，不对2026级开放";
    }

    // 3. 2026 grade public-required grading/credit hard thresholds
    if (grade === 2026) {
      if (majorId === "math" && (section.baseCode === "B01GB003H" || section.baseCode === "B01GB004H")) {
        if (section.level !== "A") {
          allowed = false;
          reason = "数学与应用数学专业要求微积分II / 线性代数II修读 A 级";
        }
      }
      if (majorId === "physics") {
        if (section.baseCode === "B02GB002H" && section.credits < 3.0) {
          allowed = false;
          reason = "物理学专业要求热学修读 3.0 学分班次";
        }
        if (section.baseCode === "B02GB003H" && section.credits < 4.0) {
          allowed = false;
          reason = "物理学专业要求电磁学修读 4.0 学分班次";
        }
      }
      if (majorId === "astro") {
        if (section.baseCode === "B02GB002H" && section.credits < 3.0) {
          hints.push("天文学专业建议修读 3.0 学分热学班次");
        }
        if (section.baseCode === "B02GB003H" && section.credits < 4.0) {
          hints.push("天文学专业建议修读 4.0 学分电磁学班次");
        }
      }
    }

    // 4. 2025 grade hard thresholds
    if (grade === 2025) {
      if (majorId === "physics" && section.baseCode === "B02GB005H" && section.credits < 3.0) {
        allowed = false;
        reason = "物理学专业要求原子物理学修读 3.0 学分班次";
      }
      if (majorId === "astro" && section.baseCode === "B02GB005H" && section.credits < 3.0) {
        hints.push("天文学专业建议修读 3.0 学分原子物理学班次");
      }
      if (section.baseCode === "B25GB001H") {
        if (majorId === "ai") {
          allowed = false;
          reason = "人工智能专业无人工智能通识公必要求";
        } else if (majorId === "cs" || majorId === "cyber") {
          allowed = false;
          reason = "计算机/网安专业应修读《人工智能导引》而非《人工智能通识》";
        } else {
          if (section.code === "B25GB001H-01" && G2025_AI_TONGSHI_02.has(majorId)) {
            hints.push("按学院默认植入 02 班，有余额时可自行调至 01 班");
          }
          if (section.code === "B25GB001H-02" && G2025_AI_TONGSHI_01.has(majorId)) {
            hints.push("按学院默认植入 01 班，有余额时可自行调至 02 班");
          }
        }
      }
      if (section.baseCode === "B09GB003H" && majorId !== "cs" && majorId !== "cyber") {
        allowed = false;
        reason = "《人工智能导引》面向计算机与网安专业，本专业对应《人工智能通识》";
      }
    }

    // 5. Public required / grade-exclusive public courses (strict grade match unless cross-grade view enabled)
    if (allowed && (section.attr === "公共必修" || section.pubCat === "social" || section.pubCat === "art" || section.pubCat === "popular")) {
      if (!section.target.grades.includes(grade)) {
        allowed = false;
        reason = `该课程面向 ${section.target.raw} 开设，不面向 ${grade} 级`;
      }
    }

    // 6. 2023 graduating 13-week filter (optional user toggle, not global hard rule)
    if (grade === 2023 && section.maxWeek > 13) {
      if (options.onlyEndBeforeWeek13) {
        allowed = false;
        reason = `第 ${section.maxWeek} 周结课（已开启“仅看13周前结课”毕业班筛选）`;
      } else {
        hints.push(`第 ${section.maxWeek} 周结课（毕业班学分不足者须选13周前结课课程）`);
      }
    }

    // 7. Science literacy own-major hint
    if (section.isSciLit && section.deptMajors.includes(majorId)) {
      hints.push("本专业学院开设，不能认定科学素养类公选学分");
    }

    // 8. Same-name course warning for 2026 freshmen
    if (grade === 2026) {
      if (section.baseCode === "B0211001H" && (majorId === "astro" || majorId === "mech")) {
        hints.push("注意：天文/力学专业的《理论力学》由本学院在大二单独开设，请勿错选");
      }
      if (section.baseCode === "B0911004H" && (majorId === "ai" || majorId === "cyber")) {
        hints.push("注意：人工/网安专业的《离散数学》由本学院在大二单独开设，请勿错选");
      }
    }

    return { allowed, reason, hints };
  }

  /**
   * Determine course display relevance tier for (grade, majorId)
   * Returns: 'required' | 'conditional' | 'major_elective' | 'public_elective' | 'other'
   */
  function getCourseTier(section, profile) {
    const { grade, majorId, coreRequired, conditionalCourses, chooseGroups, crossElectives } = profile;
    if (coreRequired.includes(section.baseCode)) return "required";
    for (const g of chooseGroups) {
      if (g.baseCodes.includes(section.baseCode)) return "required";
    }
    if (conditionalCourses.some((c) => c.baseCode === section.baseCode)) return "conditional";

    // Public electives available to this grade
    if (section.attr === "公共选修") {
      if (section.target.grades.includes(grade)) return "public_elective";
      return "other";
    }

    // Science literacy courses from other departments open to 26/25
    // Major electives matching grade & major, or cross electives
    if (crossElectives.includes(section.baseCode)) return "major_elective";

    const gradeMatch = section.target.grades.includes(grade);
    const majorMatch = section.target.majors.length === 0 || section.target.majors.includes(majorId);

    if (grade === 2023) {
      // 2023 seniors can take 24-grade major courses & UG-Grad courses for their major
      if (section.target.majors.includes(majorId) && (section.target.grades.includes(2024) || section.isUgGrad)) {
        return "major_elective";
      }
    }

    if (gradeMatch && majorMatch) {
      if (section.attr === "专业选修" || section.attr === "专业必修" || section.attr === "实践环节") {
        return "major_elective";
      }
    }

    // Science literacy courses open to 2026/2025/2024/2023 from other depts
    if (section.isSciLit && (section.target.grades.includes(grade) || (grade <= 2024 && section.target.grades.includes(2025)))) {
      return "public_elective";
    }

    return "other";
  }

  return {
    GRADES,
    MAJORS,
    PERIODS,
    DAYS,
    PUB_CATEGORY_CAPS,
    getProfile,
    evaluateSectionEligibility,
    getCourseTier,
  };
})();
