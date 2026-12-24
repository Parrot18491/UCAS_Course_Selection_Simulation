// Hard constraint validation for manual selection & solver

window.ConstraintEngine = (function () {
  /**
   * Check whether adding `candidateSection` to `selectedMap` violates any hard constraint.
   * selectedMap: Map<sectionCode, { section, labId, exerciseOptId }>
   * Returns:
   *  {
   *    ok: boolean,
   *    reasons: Array<{ type: 'eligibility'|'duplicate'|'cap'|'time', text: string, conflictCode?: string }>,
   *    hints: string[],
   *    autoLabId: string | null,
   *    autoExerciseOptId: string | null,
   *  }
   */
  function checkAddSection(candidateSection, selectedMap, context) {
    const {
      grade,
      majorId,
      includeExercise = true,
      onlyEndBeforeWeek13 = false,
      allowCrossRuleOverride = false,
      preferredLabId = null,
      preferredExerciseOptId = null,
    } = context;

    const reasons = [];
    const elig = window.ACADEMIC_RULES.evaluateSectionEligibility(
      candidateSection,
      grade,
      majorId,
      { onlyEndBeforeWeek13 }
    );
    const hints = [...elig.hints];

    if (!elig.allowed && !allowCrossRuleOverride) {
      reasons.push({ type: "eligibility", text: elig.reason });
    }

    // Check duplicate course group (same baseCode)
    for (const entry of selectedMap.values()) {
      if (entry.section.id === candidateSection.id) {
        return {
          ok: true,
          alreadySelected: true,
          reasons: [],
          hints,
          autoLabId: entry.labId,
          autoExerciseOptId: entry.exerciseOptId,
        };
      }
      if (entry.section.groupId === candidateSection.groupId) {
        reasons.push({
          type: "duplicate",
          text: `已选同课程另一班次：${entry.section.code}（${entry.section.teacher || "无教师"}），同一门课不可重复选`,
          conflictCode: entry.section.code,
        });
      }
    }

    // Check public elective category caps
    if (candidateSection.pubCat) {
      for (const cap of window.ACADEMIC_RULES.PUB_CATEGORY_CAPS) {
        if (cap.pubCats.includes(candidateSection.pubCat)) {
          let count = 0;
          const names = [];
          for (const entry of selectedMap.values()) {
            if (entry.section.pubCat && cap.pubCats.includes(entry.section.pubCat)) {
              count++;
              names.push(entry.section.name);
            }
          }
          if (count >= cap.max) {
            reasons.push({
              type: "cap",
              text: `${cap.label}上限为 ${cap.max} 门（已选：${names.join("、")}）`,
            });
          }
        }
      }
    }

    // Build candidate (labId, exerciseOptId) combos so if one option conflicts we automatically pick a conflict-free option
    const labIds =
      candidateSection.labChoices && candidateSection.labChoices.length > 0
        ? preferredLabId
          ? [preferredLabId, ...candidateSection.labChoices.map((l) => l.id).filter((id) => id !== preferredLabId)]
          : candidateSection.labChoices.map((l) => l.id)
        : [null];

    const exOptIds =
      includeExercise && candidateSection.exercise && candidateSection.exercise.options.length > 0
        ? preferredExerciseOptId
          ? [preferredExerciseOptId, ...candidateSection.exercise.options.map((o) => o.id).filter((id) => id !== preferredExerciseOptId)]
          : candidateSection.exercise.options.map((o) => o.id)
        : [null];

    // Pre-compile selected entries
    const compiledSelected = [];
    for (const entry of selectedMap.values()) {
      const m = window.TimeEngine.getActiveMeetings(entry.section, {
        labId: entry.labId,
        exerciseOptId: entry.exerciseOptId,
        includeExercise,
      });
      compiledSelected.push({
        entry,
        pairs: window.TimeEngine.compilePairs(m),
      });
    }

    let bestCombo = null;
    let firstComboConflicts = null;

    for (const lId of labIds) {
      for (const exId of exOptIds) {
        const candMeetings = window.TimeEngine.getActiveMeetings(candidateSection, {
          labId: lId,
          exerciseOptId: exId,
          includeExercise,
        });
        const candPairs = window.TimeEngine.compilePairs(candMeetings);

        const conflicts = [];
        for (const sel of compiledSelected) {
          if (window.TimeEngine.hasPairsConflict(candPairs, sel.pairs)) {
            const detail = window.TimeEngine.describePairsConflict(candPairs, sel.pairs);
            conflicts.push({
              type: "time",
              text: `与 ${sel.entry.section.name}（${sel.entry.section.code}）时间冲突：${detail}`,
              conflictCode: sel.entry.section.code,
            });
          }
        }

        if (conflicts.length === 0) {
          bestCombo = { labId: lId, exerciseOptId: exId };
          break;
        } else if (!firstComboConflicts) {
          firstComboConflicts = conflicts;
        }
      }
      if (bestCombo) break;
    }

    if (!bestCombo && firstComboConflicts) {
      reasons.push(...firstComboConflicts);
    }

    return {
      ok: reasons.length === 0,
      alreadySelected: false,
      reasons,
      hints,
      autoLabId: bestCombo ? bestCombo.labId : labIds[0],
      autoExerciseOptId: bestCombo ? bestCombo.exerciseOptId : exOptIds[0],
    };
  }

  /**
   * Audit an entire selection map (e.g., when user toggles includeExercise ON, or switches grade/major)
   * Returns list of warnings / violations.
   */
  function auditSelection(selectedMap, context) {
    const issues = [];
    const entries = Array.from(selectedMap.values());
    const { includeExercise = true, grade, majorId, onlyEndBeforeWeek13 = false } = context;

    // 1. Pairwise time conflicts
    const compiled = entries.map((e) => ({
      entry: e,
      pairs: window.TimeEngine.compilePairs(
        window.TimeEngine.getActiveMeetings(e.section, {
          labId: e.labId,
          exerciseOptId: e.exerciseOptId,
          includeExercise,
        })
      ),
    }));

    for (let i = 0; i < compiled.length; i++) {
      for (let j = i + 1; j < compiled.length; j++) {
        if (window.TimeEngine.hasPairsConflict(compiled[i].pairs, compiled[j].pairs)) {
          const detail = window.TimeEngine.describePairsConflict(compiled[i].pairs, compiled[j].pairs);
          issues.push({
            type: "time",
            codes: [compiled[i].entry.section.code, compiled[j].entry.section.code],
            text: `时间冲突：${compiled[i].entry.section.name} 与 ${compiled[j].entry.section.name}（${detail}）`,
          });
        }
      }
    }

    // 2. Category caps
    for (const cap of window.ACADEMIC_RULES.PUB_CATEGORY_CAPS) {
      const matched = entries.filter(
        (e) => e.section.pubCat && cap.pubCats.includes(e.section.pubCat)
      );
      if (matched.length > cap.max) {
        issues.push({
          type: "cap",
          codes: matched.map((m) => m.section.code),
          text: `${cap.label}超出上限：已选 ${matched.length} 门（上限 ${cap.max} 门）`,
        });
      }
    }

    // 3. Eligibility mismatches
    for (const e of entries) {
      const elig = window.ACADEMIC_RULES.evaluateSectionEligibility(
        e.section,
        grade,
        majorId,
        { onlyEndBeforeWeek13 }
      );
      if (!elig.allowed) {
        issues.push({
          type: "eligibility",
          codes: [e.section.code],
          text: `${e.section.name}（${e.section.code}）：${elig.reason}`,
        });
      }
    }

    return issues;
  }

  /**
   * Compute category usage summary for UI badges
   */
  function getCategoryUsage(selectedMap) {
    const entries = Array.from(selectedMap.values());
    return window.ACADEMIC_RULES.PUB_CATEGORY_CAPS.map((cap) => {
      const matched = entries.filter(
        (e) => e.section.pubCat && cap.pubCats.includes(e.section.pubCat)
      );
      return {
        ...cap,
        used: matched.length,
        courses: matched.map((m) => m.section.name),
      };
    });
  }

  return {
    checkAddSection,
    auditSelection,
    getCategoryUsage,
  };
})();
