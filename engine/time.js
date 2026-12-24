// 3D (week 1..18, day 1..7, period 1..13) bitmask time utilities

window.TimeEngine = (function () {
  const TOTAL_SLOTS = 7 * 13; // 91 slots: index = (day - 1) * 13 + (period - 1)
  const DAY_NAMES = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];

  function slotIndex(day, period) {
    return (day - 1) * 13 + (period - 1);
  }

  function weeksToMask(weeks) {
    let mask = 0;
    for (let i = 0; i < weeks.length; i++) {
      const w = weeks[i];
      if (w >= 1 && w <= 20) mask |= 1 << (w - 1);
    }
    return mask;
  }

  function maskToWeeks(mask) {
    const res = [];
    for (let w = 1; w <= 20; w++) {
      if (mask & (1 << (w - 1))) res.push(w);
    }
    return res;
  }

  function formatWeeks(weeks) {
    if (!weeks || weeks.length === 0) return "";
    const sorted = Array.from(new Set(weeks)).sort((a, b) => a - b);
    const ranges = [];
    let start = sorted[0];
    let prev = sorted[0];
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i] === prev + 1) {
        prev = sorted[i];
      } else {
        ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
        start = sorted[i];
        prev = sorted[i];
      }
    }
    ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
    return `第${ranges.join(",")}周`;
  }

  function formatPeriods(periods) {
    if (!periods || periods.length === 0) return "";
    const sorted = Array.from(new Set(periods)).sort((a, b) => a - b);
    if (sorted.length === 1) return `${sorted[0]}节`;
    return `${sorted[0]}-${sorted[sorted.length - 1]}节`;
  }

  /**
   * Gather all active meeting objects for a selected section given labId, exerciseOptId, includeExercise.
   * Each returned item: { weeks, weeksText, day, periods, room, label, kind: 'main'|'lab'|'exercise' }
   */
  function getActiveMeetings(section, opts = {}) {
    const { labId = null, exerciseOptId = null, includeExercise = true } = opts;
    const list = [];

    for (const m of section.meetings || []) {
      list.push({ ...m, kind: "main" });
    }

    if (section.labChoices && section.labChoices.length > 0) {
      const chosenLab =
        (labId && section.labChoices.find((l) => l.id === labId)) ||
        section.labChoices[0];
      if (chosenLab) {
        for (const m of chosenLab.meetings) {
          list.push({ ...m, kind: "lab", label: chosenLab.name });
        }
      }
    }

    if (includeExercise && section.exercise && section.exercise.options.length > 0) {
      const chosenEx =
        (exerciseOptId &&
          section.exercise.options.find((o) => o.id === exerciseOptId)) ||
        section.exercise.options[0];
      if (chosenEx) {
        for (const m of chosenEx.meetings) {
          list.push({
            ...m,
            kind: "exercise",
            label: section.exercise.name,
          });
        }
      }
    }

    return list;
  }

  /**
   * Compile meeting list into compact flat Int32Array of [slotIdx, weekMask, ...] pairs
   */
  function compilePairs(meetings) {
    const map = new Map();
    for (let i = 0; i < meetings.length; i++) {
      const m = meetings[i];
      const wMask = weeksToMask(m.weeks);
      if (!wMask) continue;
      for (let j = 0; j < m.periods.length; j++) {
        const idx = slotIndex(m.day, m.periods[j]);
        map.set(idx, (map.get(idx) || 0) | wMask);
      }
    }
    const keys = Array.from(map.keys()).sort((a, b) => a - b);
    const pairs = new Int32Array(keys.length * 2);
    for (let i = 0; i < keys.length; i++) {
      pairs[i * 2] = keys[i];
      pairs[i * 2 + 1] = map.get(keys[i]);
    }
    return pairs;
  }

  /**
   * Canonical signature of occupied 3D slots for time-equivalence folding
   */
  function pairsSignature(pairs) {
    if (pairs.length === 0) return "UNSCHEDULED";
    let s = "";
    for (let i = 0; i < pairs.length; i += 2) {
      if (i > 0) s += ";";
      s += pairs[i] + ":" + pairs[i + 1].toString(36);
    }
    return s;
  }

  function hasPairsConflict(pairsA, pairsB) {
    let i = 0;
    let j = 0;
    while (i < pairsA.length && j < pairsB.length) {
      const sa = pairsA[i];
      const sb = pairsB[j];
      if (sa === sb) {
        if ((pairsA[i + 1] & pairsB[j + 1]) !== 0) return true;
        i += 2;
        j += 2;
      } else if (sa < sb) {
        i += 2;
      } else {
        j += 2;
      }
    }
    return false;
  }

  function occConflicts(occ, pairs) {
    for (let i = 0; i < pairs.length; i += 2) {
      if ((occ[pairs[i]] & pairs[i + 1]) !== 0) return true;
    }
    return false;
  }

  function occAdd(occ, pairs) {
    for (let i = 0; i < pairs.length; i += 2) {
      occ[pairs[i]] |= pairs[i + 1];
    }
  }

  function occRemove(occ, pairs) {
    for (let i = 0; i < pairs.length; i += 2) {
      occ[pairs[i]] ^= pairs[i + 1];
    }
  }

  /**
   * Detailed human-readable conflict description between two compiled pairs
   */
  function describePairsConflict(pairsA, pairsB) {
    const byDayWeek = new Map(); // `${day}|${overlapMask}` -> periods[]
    let i = 0;
    let j = 0;
    while (i < pairsA.length && j < pairsB.length) {
      const sa = pairsA[i];
      const sb = pairsB[j];
      if (sa === sb) {
        const overlap = pairsA[i + 1] & pairsB[j + 1];
        if (overlap !== 0) {
          const day = Math.floor(sa / 13) + 1;
          const period = (sa % 13) + 1;
          const key = `${day}|${overlap}`;
          if (!byDayWeek.has(key)) byDayWeek.set(key, { day, overlap, periods: [] });
          byDayWeek.get(key).periods.push(period);
        }
        i += 2;
        j += 2;
      } else if (sa < sb) {
        i += 2;
      } else {
        j += 2;
      }
    }
    const parts = [];
    for (const item of byDayWeek.values()) {
      const wks = formatWeeks(maskToWeeks(item.overlap));
      const pds = formatPeriods(item.periods);
      parts.push(`${wks} ${DAY_NAMES[item.day]}(${pds})`);
    }
    return parts.join("、");
  }

  /**
   * Map period (1..13) to coarse block index (0..5) for compactness evaluation:
   * 0: 1-2 (早八)
   * 1: 3-4 (上午后)
   * 2: 5-6 (下午首节)
   * 3: 7-8-9 (下午后/机动)
   * 4: 10-11 (晚前)
   * 5: 12-13 (晚后)
   */
  function periodToBlock(p) {
    if (p <= 2) return 0;
    if (p <= 4) return 1;
    if (p <= 6) return 2;
    if (p <= 9) return 3;
    if (p <= 11) return 4;
    return 5;
  }

  /**
   * Compute soft-constraint metrics on a full occupancy table (Int32Array(91)).
   * Returns:
   *  - early8: number of weekday/weekend (day) blocks hitting periods 1-2
   *  - afternoon1: number of (day) blocks hitting periods 5-6
   *  - evening: number of (day) evening blocks (10-11 or 12-13)
   *  - gaps: total empty blocks strictly between first and last occupied block on each day
   *  - activeDays: number of distinct days having at least one class
   *  - early8Weeks / afternoon1Weeks / eveningWeeks: week-weighted tie-breaker counts
   */
  function popcount(x) {
    let c = 0;
    while (x) {
      x &= x - 1;
      c++;
    }
    return c;
  }

  function evaluateOccupancyMetrics(occ) {
    let early8 = 0;
    let afternoon1 = 0;
    let evening = 0;
    let early8Weeks = 0;
    let afternoon1Weeks = 0;
    let eveningWeeks = 0;
    let gaps = 0;
    let activeDays = 0;

    for (let d = 0; d < 7; d++) {
      const base = d * 13;
      const b0 = occ[base + 0] | occ[base + 1]; // 1-2
      const b1 = occ[base + 2] | occ[base + 3]; // 3-4
      const b2 = occ[base + 4] | occ[base + 5]; // 5-6
      const b3 = occ[base + 6] | occ[base + 7] | occ[base + 8]; // 7-8-9
      const b4 = occ[base + 9] | occ[base + 10]; // 10-11
      const b5 = occ[base + 11] | occ[base + 12]; // 12-13

      if (b0) {
        early8++;
        early8Weeks += popcount(b0);
      }
      if (b2) {
        afternoon1++;
        afternoon1Weeks += popcount(b2);
      }
      if (b4) {
        evening++;
        eveningWeeks += popcount(b4);
      }
      if (b5) {
        evening++;
        eveningWeeks += popcount(b5);
      }

      const blocks = [b0, b1, b2, b3, b4, b5];
      let first = -1;
      let last = -1;
      let occCount = 0;
      for (let bi = 0; bi < 6; bi++) {
        if (blocks[bi]) {
          if (first === -1) first = bi;
          last = bi;
          occCount++;
        }
      }
      if (occCount > 0) {
        activeDays++;
        gaps += last - first + 1 - occCount;
      }
    }

    return {
      early8,
      afternoon1,
      evening,
      gaps,
      activeDays,
      early8Weeks,
      afternoon1Weeks,
      eveningWeeks,
    };
  }

  function formatMeetingShort(m) {
    return `${m.weeksText || formatWeeks(m.weeks)} ${DAY_NAMES[m.day]}(${formatPeriods(m.periods)})`;
  }

  return {
    TOTAL_SLOTS,
    DAY_NAMES,
    slotIndex,
    weeksToMask,
    maskToWeeks,
    formatWeeks,
    formatPeriods,
    getActiveMeetings,
    compilePairs,
    pairsSignature,
    hasPairsConflict,
    occConflicts,
    occAdd,
    occRemove,
    describePairsConflict,
    periodToBlock,
    evaluateOccupancyMetrics,
    formatMeetingShort,
  };
})();
