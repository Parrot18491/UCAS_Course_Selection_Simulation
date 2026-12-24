#!/usr/bin/env python3
"""
UCAS 本科课程开设表 PDF 解析脚本 -> 生成 data/courses.js

依赖：仅需 pypdf（pip install pypdf）
用法：
  python scripts/build_courses_from_pdf.py
  python scripts/build_courses_from_pdf.py --pdf 资料/课程开设表.pdf --out data/courses.js

说明：
  1. 通过解析 PDF 矢量边框线段（m/l/re）精确还原表格列边界、合并单元格及子行（实验课/多时段）。
  2. 自动绑定第 22 页（最后一页）习题课到带 '*' 的主课程。
  3. 自动过滤无固定常规节次的讲座/军事理论课，并标准化体育课运动项目名称。
  4. 生成后自动输出数据完整性统计（缺失字段、重复编码、异常时间等）。
"""

import argparse
import json
import os
import re
import sys
import pypdf
from pypdf.generic import ContentStream

DAY_MAP = {"一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "日": 7}

MAJOR_ALIAS = {
    "数学": "math",
    "物理": "physics", "物": "physics",
    "化学": "chem", "化": "chem",
    "生物": "bio", "生": "bio",
    "材料": "mat", "材": "mat",
    "计算机": "cs", "计": "cs",
    "天文": "astro", "天": "astro",
    "电子": "ee", "电": "ee",
    "环境": "env", "环": "env",
    "力学": "mech", "力": "mech",
    "地理": "geo", "地": "geo",
    "电气": "elec",
    "网安": "cyber", "网": "cyber",
    "人工": "ai",
    "心理": "psych", "心": "psych",
    "航空": "aero",
}

DEPT_TO_MAJORS = {
    "数学科学学院": ["math"],
    "物理科学学院": ["physics"],
    "化学科学学院": ["chem"],
    "生命科学学院": ["bio"],
    "材料科学与光电技术学院": ["mat"],
    "计算机科学与技术学院": ["cs"],
    "天文与空间科学学院": ["astro"],
    "电子电气与通信工程学院": ["ee", "elec"],
    "资源与环境学院": ["env", "geo"],
    "工程科学学院": ["mech"],
    "网络空间安全学院": ["cyber"],
    "人工智能学院": ["ai"],
    "心理学系": ["psych"],
    "星际航行学院": ["aero"],
}

# 公共选修分类（按学期《选课说明》维护）
HUMANITIES_BASES = {
    "B14GX011H", "B14GX014H", "B14GX031H", "B14GX032H", "B14GX034H",
    "B14GX039H", "B14GX042H", "B14GX048H", "B14GX050H", "B14GX051H",
    "B12GX001H", "B12GX007H", "B23GX002H",
}
ART_BASES = {"B14GX057H", "B27GX001H", "B27GX007H"}
LANG_BASES = {"B15GX011H", "B15GX021H", "B15GX022H", "B15GX035H", "B15GX019H"}
INNOV_BASES = {"B22GX001H", "B22GX002H", "B22GX003H", "B22GX004H"}
SCI_LIT_BASES = {
    "B0813002H", "B2411001H", "B24GX002H", "B24GX006H", "B35GX001H",
    "B02GX001H", "B0611001H", "B1112018H", "B1022007H", "B0311018H",
    "B0611004H", "B0411001H", "B1011003H", "B3311001H", "B08GX004H",
    "B0413002H", "B12GX003H",
}
POPULAR_BASES = {"B14PX053H", "B14PX055H", "B14PX056H"}
SOCIAL_PRAC_BASES = {"B23GX001H"}

# 本研层次课程（按高年级《选课说明》维护）
UG_GRAD_BASES = {
    "B0112005H", "B0112026H", "B0112030H", "B0112038H", "B0112045H",
    "B0212001H", "B0212002H", "B0212003H", "B0212007H", "B0212014H",
    "B0212032H", "B0212038H", "B0212043H",
    "B0312013H", "B0312016H", "B0312017H", "B0312019H",
    "B0512001H", "B0512025H",
    "B2412029H", "B2412031H", "B2412037H",
}

# 过滤掉无明确固定时间的课程（如科学前沿讲座、军事理论）
EXCLUDED_BASE_CODES = {"B00GB001H", "B00GB003H", "B00GB005H"}


def extract_page_geometry(page, reader):
    texts = []

    def visitor(text, cm, tm, font_dict, font_size):
        if not text:
            return
        x = cm[0] * tm[4] + cm[2] * tm[5] + cm[4]
        y = cm[1] * tm[4] + cm[3] * tm[5] + cm[5]
        fs = max(4.0, abs(cm[3] * (tm[3] if tm[3] else 1.0) * (font_size if font_size else 8.0)))
        if fs > 20:
            fs = 8.0
        if text.strip():
            texts.append((x, y, y + fs * 0.35, text))

    page.extract_text(visitor_text=visitor)

    cs = ContentStream(page.get_contents(), reader)
    h_lines = []
    v_lines = []
    ctm_stack = [[1, 0, 0, 1, 0, 0]]

    def mult_mat(m1, m2):
        a1, b1, c1, d1, e1, f1 = m1
        a2, b2, c2, d2, e2, f2 = m2
        return [
            a1 * a2 + b1 * c2,
            a1 * b2 + b1 * d2,
            c1 * a2 + d1 * c2,
            c1 * b2 + d1 * d2,
            e1 * a2 + f1 * c2 + e2,
            e1 * b2 + f1 * d2 + f2,
        ]

    def apply_mat(m, x, y):
        return (m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5])

    cur = None
    path_segs = []

    for operands, operator in cs.operations:
        op = operator.decode("latin1") if isinstance(operator, bytes) else str(operator)
        if op == "q":
            ctm_stack.append(ctm_stack[-1][:])
        elif op == "Q":
            if len(ctm_stack) > 1:
                ctm_stack.pop()
        elif op == "cm":
            m = [float(v) for v in operands]
            ctm_stack[-1] = mult_mat(m, ctm_stack[-1])
        elif op == "m":
            cur = apply_mat(ctm_stack[-1], float(operands[0]), float(operands[1]))
        elif op == "l" and cur is not None:
            p = apply_mat(ctm_stack[-1], float(operands[0]), float(operands[1]))
            path_segs.append((cur, p))
            cur = p
        elif op == "re":
            x, y, w, h = [float(v) for v in operands]
            p0 = apply_mat(ctm_stack[-1], x, y)
            p1 = apply_mat(ctm_stack[-1], x + w, y + h)
            x0, x1 = min(p0[0], p1[0]), max(p0[0], p1[0])
            y0, y1 = min(p0[1], p1[1]), max(p0[1], p1[1])
            if abs(y1 - y0) < 2.5 and (x1 - x0) > 10:
                h_lines.append(((y0 + y1) / 2, x0, x1))
            elif abs(x1 - x0) < 2.5 and (y1 - y0) > 5:
                v_lines.append(((x0 + x1) / 2, y0, y1))
            else:
                path_segs.extend([
                    ((x0, y0), (x1, y0)),
                    ((x0, y1), (x1, y1)),
                    ((x0, y0), (x0, y1)),
                    ((x1, y0), (x1, y1)),
                ])
        elif op in ("S", "s", "B", "B*", "b", "b*"):
            for p0, p1 in path_segs:
                if abs(p0[1] - p1[1]) < 1.5 and abs(p0[0] - p1[0]) > 5:
                    h_lines.append(((p0[1] + p1[1]) / 2, min(p0[0], p1[0]), max(p0[0], p1[0])))
                elif abs(p0[0] - p1[0]) < 1.5 and abs(p0[1] - p1[1]) > 5:
                    v_lines.append(((p0[0] + p1[0]) / 2, min(p0[1], p1[1]), max(p0[1], p1[1])))
            path_segs = []
            cur = None
        elif op in ("n", "f", "F", "f*"):
            path_segs = []
            cur = None

    return texts, h_lines, v_lines


def cluster_vals(vals, tol=2.0):
    if not vals:
        return []
    vals = sorted(vals)
    clusters = [[vals[0]]]
    for v in vals[1:]:
        if v - clusters[-1][-1] <= tol:
            clusters[-1].append(v)
        else:
            clusters.append([v])
    return [sum(c) / len(c) for c in clusters]


def parse_pdf_rows(pdf_path):
    reader = pypdf.PdfReader(pdf_path)
    _, _, ref_v = extract_page_geometry(reader.pages[1], reader)
    ref_cols = cluster_vals([x for (x, y0, y1) in ref_v if (y1 - y0) > 80], tol=3.0)
    if len(ref_cols) != 13:
        raise RuntimeError(f"第 2 页未检测到标准 13 条列边界，实际为 {len(ref_cols)}: {ref_cols}")

    all_rows = []
    for pno in range(1, len(reader.pages)):
        page = reader.pages[pno]
        texts, h_lines, v_lines = extract_page_geometry(page, reader)
        cols = cluster_vals([x for (x, y0, y1) in v_lines if (y1 - y0) > 80], tol=3.0)
        if len(cols) != 13:
            cols = ref_cols[:]

        code_x_mid = (cols[1] + cols[2]) / 2
        row_ys = sorted(cluster_vals([y for (y, x0, x1) in h_lines if x0 <= code_x_mid <= x1], tol=2.0), reverse=True)

        week_x_mid = (cols[5] + cols[6]) / 2
        sub_ys = sorted(cluster_vals([y for (y, x0, x1) in h_lines if x0 <= week_x_mid <= x1], tol=1.5), reverse=True)

        def join_cell_texts(cell_texts):
            if not cell_texts:
                return ""
            sorted_t = sorted(cell_texts, key=lambda t: (-t[2], t[0]))
            lines_grp = []
            for t in sorted_t:
                placed = False
                for grp in lines_grp:
                    if abs(t[2] - grp[0][2]) <= 4.0:
                        grp.append(t)
                        placed = True
                        break
                if not placed:
                    lines_grp.append([t])
            lines_grp.sort(key=lambda g: -g[0][2])
            out_lines = []
            for grp in lines_grp:
                grp.sort(key=lambda t: t[0])
                line_str = ""
                for t in grp:
                    s = t[3].strip()
                    if not s:
                        continue
                    if line_str and re.match(r"^[A-Za-z]", s) and re.search(r"[A-Za-z]$", line_str):
                        line_str += " " + s
                    else:
                        line_str += s
                out_lines.append(line_str)
            res = ""
            for ln in out_lines:
                if not res:
                    res = ln
                elif re.search(r"[A-Za-z]$", res) and re.match(r"^[A-Za-z]", ln):
                    res += " " + ln
                else:
                    res += ln
            return res

        def get_col_idx(x):
            for i in range(len(cols) - 1):
                if cols[i] - 1.0 <= x < cols[i + 1] - 0.5:
                    return i
            return -1

        for r_i in range(len(row_ys) - 1):
            y_top, y_bot = row_ys[r_i], row_ys[r_i + 1]
            if y_top - y_bot < 6:
                continue
            band_texts = [t for t in texts if y_bot <= t[2] < y_top]
            if not band_texts:
                continue
            col_buckets = [[] for _ in range(12)]
            for t in band_texts:
                ci = get_col_idx(t[0])
                if 0 <= ci < 12:
                    col_buckets[ci].append(t)
            code = join_cell_texts(col_buckets[1])
            if code in ("课程编码", ""):
                continue

            inner_sub_ys = sorted(cluster_vals([y for y in sub_ys if y_bot - 1.0 <= y <= y_top + 1.0], tol=1.5), reverse=True)
            if len(inner_sub_ys) < 2:
                inner_sub_ys = [y_top, y_bot]
            inner_sub_ys[0], inner_sub_ys[-1] = y_top, y_bot

            name_x_mid = (cols[2] + cols[3]) / 2
            room_x_mid = (cols[7] + cols[8]) / 2
            name_splits = [y for (y, x0, x1) in h_lines if y_bot + 2 < y < y_top - 2 and x0 <= name_x_mid <= x1]
            room_splits = [y for (y, x0, x1) in h_lines if y_bot + 2 < y < y_top - 2 and x0 <= room_x_mid <= x1]

            name_bounds = sorted(cluster_vals([y_top, y_bot] + name_splits, tol=1.5), reverse=True)
            room_bounds = sorted(cluster_vals([y_top, y_bot] + room_splits, tol=1.5), reverse=True)
            name_bounds[0], name_bounds[-1] = y_top, y_bot
            room_bounds[0], room_bounds[-1] = y_top, y_bot

            def text_in_bound(bucket, bounds, y_mid):
                for bi in range(len(bounds) - 1):
                    if bounds[bi + 1] <= y_mid < bounds[bi]:
                        return join_cell_texts([t for t in bucket if bounds[bi + 1] <= t[2] < bounds[bi]])
                return join_cell_texts(bucket)

            sub_rows = []
            for si in range(len(inner_sub_ys) - 1):
                sy_top, sy_bot = inner_sub_ys[si], inner_sub_ys[si + 1]
                if sy_top - sy_bot < 4:
                    continue
                sy_mid = (sy_top + sy_bot) / 2
                sub_rows.append({
                    "sub_name": text_in_bound(col_buckets[2], name_bounds, sy_mid),
                    "weeks": join_cell_texts([t for t in col_buckets[5] if sy_bot <= t[2] < sy_top]),
                    "time": join_cell_texts([t for t in col_buckets[6] if sy_bot <= t[2] < sy_top]),
                    "room": text_in_bound(col_buckets[7], room_bounds, sy_mid),
                })

            full_name = join_cell_texts(col_buckets[2]) if not name_splits else sub_rows[0]["sub_name"]
            all_rows.append({
                "page": pno + 1,
                "dept": join_cell_texts(col_buckets[0]),
                "code": code,
                "name": full_name,
                "has_sub_names": bool(name_splits),
                "attr": join_cell_texts(col_buckets[3]),
                "hours_credits": join_cell_texts(col_buckets[4]),
                "sessions": sub_rows,
                "teach_mode": join_cell_texts(col_buckets[8]),
                "exam_mode": join_cell_texts(col_buckets[9]),
                "teacher": join_cell_texts(col_buckets[10]),
                "target": join_cell_texts(col_buckets[11]),
            })
    return all_rows


def parse_weeks(wk_str):
    s = wk_str.strip().replace("，", ",").replace("第", "").replace("周", "")
    if not s or not re.match(r"^[\d,\-]+$", s):
        return []
    weeks = set()
    for part in s.split(","):
        part = part.strip()
        if not part:
            continue
        if "-" in part:
            a, b = part.split("-", 1)
            for w in range(int(a), int(b) + 1):
                weeks.add(w)
        else:
            weeks.add(int(part))
    return sorted(weeks)


def parse_time_segments(tm_str):
    m = re.match(r"^周([一二三四五六日])\(([\d,\-]+)\)$", tm_str.strip())
    if not m:
        return []
    day = DAY_MAP[m.group(1)]
    segs = []
    for part in m.group(2).split(","):
        if "-" in part:
            a, b = part.split("-", 1)
            periods = list(range(int(a), int(b) + 1))
        else:
            periods = [int(part)]
        segs.append({"day": day, "periods": periods})
    return segs


def parse_target(target_str, all_grades=(2026, 2025, 2024, 2023)):
    t = target_str.strip()
    high_priority = "高年级优先" in t
    clean = re.sub(r"（.*?）", "", t).strip()
    grades, majors = [], []
    if clean == "通选":
        grades = list(all_grades)
    elif re.match(r"^20\d\d(/20\d\d)*$", clean):
        grades = [int(x) for x in clean.split("/")]
    elif re.match(r"^\d\d(/\d\d)+$", clean):
        grades = [2000 + int(x) for x in clean.split("/")]
    elif re.match(r"^(\d\d)(.+)$", clean):
        m = re.match(r"^(\d\d)(.+)$", clean)
        grades = [2000 + int(m.group(1))]
        for token in m.group(2).split("/"):
            token = token.strip()
            if token in MAJOR_ALIAS:
                majors.append(MAJOR_ALIAS[token])
            else:
                raise ValueError(f"未识别的专业简称 {token!r} (来源: {target_str!r})")
    else:
        raise ValueError(f"未识别的选课年级格式: {target_str!r}")
    return {"grades": grades, "majors": majors, "highPriority": high_priority, "raw": target_str}


def get_base_code(code):
    return code.replace("（H）", "").strip().split("-")[0]


def build_dataset(raw_rows):
    # 1. 提取习题课（attr == '习题' 或编码以 BXT 开头）
    exercises_by_exact = {}
    exercises_by_base = {}
    for r in raw_rows:
        if r["attr"] != "习题" and not r["code"].startswith("BXT"):
            continue
        code = r["code"]
        target_key = "B" + code[3:]
        options = []
        if len(r["sessions"]) == 1 and "或" in r["sessions"][0]["time"]:
            s = r["sessions"][0]
            wks = parse_weeks(s["weeks"])
            for idx, p in enumerate(s["time"].split("或")):
                meetings = [
                    {
                        "weeks": wks,
                        "weeksText": s["weeks"].replace("，", ","),
                        "day": seg["day"],
                        "periods": seg["periods"],
                        "room": s["room"],
                    }
                    for seg in parse_time_segments(p)
                ]
                options.append({"id": f"opt{idx + 1}", "label": f"{s['weeks']} {p}", "meetings": meetings})
        else:
            meetings = []
            for s in r["sessions"]:
                wks = parse_weeks(s["weeks"])
                for seg in parse_time_segments(s["time"]):
                    meetings.append({
                        "weeks": wks,
                        "weeksText": s["weeks"].replace("，", ","),
                        "day": seg["day"],
                        "periods": seg["periods"],
                        "room": s["room"],
                    })
            options.append({
                "id": "fixed",
                "label": " / ".join(f"{s['weeks']} {s['time']}" for s in r["sessions"]),
                "meetings": meetings,
            })
        ex_obj = {"code": code, "name": r["name"], "options": options}
        if "-" in target_key:
            exercises_by_exact[target_key] = ex_obj
        else:
            exercises_by_base[target_key] = ex_obj

    # 2. 构建正式课程教学班列表
    sections = []
    for r in raw_rows:
        if r["attr"] == "习题" or r["code"].startswith("BXT"):
            continue
        code = r["code"]
        base_code = get_base_code(code)
        if base_code in EXCLUDED_BASE_CODES:
            continue

        clean_raw_name = re.sub(r"体育(Ⅰ|Ⅱ|Ⅲ|Ⅳ)\s*[（(]([^）)]+)[）)]", r"体育\1（\2）", r["name"])
        sport_m = re.search(r"体育(?:Ⅰ|Ⅱ|Ⅲ|Ⅳ)（([^）]+)）", clean_raw_name)
        sport = sport_m.group(1).strip() if sport_m else None
        if not sport and base_code.startswith("BTYPX"):
            sport = clean_raw_name.replace("*", "").strip()

        hours_s, cred_s = r["hours_credits"].split("/")
        hours, credits = float(hours_s), float(cred_s)
        target = parse_target(r["target"])

        meetings, lab_choices = [], []
        unscheduled_note = ""

        if r["has_sub_names"]:
            main_name = r["name"]
            for s in r["sessions"]:
                wks = parse_weeks(s["weeks"])
                segs = parse_time_segments(s["time"])
                norm_wk = s["weeks"].replace("，", ",")
                if re.search(r"实验-\d+", s["sub_name"]):
                    lab_choices.append({
                        "id": s["sub_name"],
                        "name": s["sub_name"],
                        "meetings": [
                            {"weeks": wks, "weeksText": norm_wk, "day": seg["day"], "periods": seg["periods"], "room": s["room"], "label": s["sub_name"]}
                            for seg in segs
                        ],
                    })
                else:
                    for seg in segs:
                        meetings.append({
                            "weeks": wks, "weeksText": norm_wk, "day": seg["day"], "periods": seg["periods"],
                            "room": s["room"], "label": "" if s["sub_name"] == main_name else s["sub_name"],
                        })
        else:
            for s in r["sessions"]:
                wks = parse_weeks(s["weeks"])
                segs = parse_time_segments(s["time"])
                if not wks or not segs:
                    unscheduled_note = " ".join(p for p in [s["weeks"], s["time"], s["room"]] if p)
                else:
                    norm_wk = s["weeks"].replace("，", ",")
                    for seg in segs:
                        meetings.append({
                            "weeks": wks, "weeksText": norm_wk, "day": seg["day"], "periods": seg["periods"],
                            "room": s["room"], "label": "",
                        })

        ex = (exercises_by_exact.get(code) or exercises_by_base.get(base_code)) if "*" in r["name"] else None

        all_weeks = [w for m in meetings for w in m["weeks"]] + [w for lc in lab_choices for m in lc["meetings"] for w in m["weeks"]]
        max_week = max(all_weeks) if all_weeks else 0
        if base_code == "B0511009H":
            max_week = 17
            unscheduled_note = "2/19集中理论 + 2/20-3/14周末分组实践 + 3/15-6/17自由预约 + 6/18(17周)汇报"

        pub_cat = None
        if base_code in HUMANITIES_BASES:
            pub_cat = "humanities"
        elif base_code in ART_BASES:
            pub_cat = "art"
        elif base_code in LANG_BASES:
            pub_cat = "lang"
        elif base_code in INNOV_BASES:
            pub_cat = "innov"
        elif base_code in POPULAR_BASES:
            pub_cat = "popular"
        elif base_code in SOCIAL_PRAC_BASES:
            pub_cat = "social"
        elif base_code.startswith("BTYPX"):
            pub_cat = "pe_elec"

        is_sci_lit = base_code in SCI_LIT_BASES
        is_ug_grad = base_code in UG_GRAD_BASES

        level = None
        if base_code in ("B01GB003H", "B01GB004H"):
            if "-A" in code:
                level = "A"
            elif "-B" in code:
                level = "B"

        notes = []
        if base_code in ("BTYPX013H", "BTYPX014H"):
            notes.append("要求具备一定游泳基础，能连续游进200米")
        if base_code == "B23GB003H":
            notes.append("系统直接选定，不得删除")
        if base_code == "B09GB001H":
            notes.append("选理论班后由系统分配对应实验班（可于右侧切换预览实验班）")
        if base_code == "B2511004H":
            notes.append("实验课分班将在开课2周后分配（可于右侧切换预览实验班）")
        if base_code == "B0511009H":
            notes.append("详见《金工实习通知》：限120人，2/19安全教育不可缺席，6/18集中汇报")
        if is_ug_grad:
            notes.append("本研层次课程：本科算专选，不得同时计入本科和研究生毕业学分")

        sections.append({
            "id": code,
            "code": code,
            "baseCode": base_code,
            "groupId": base_code,
            "name": clean_raw_name.replace("*", "").strip(),
            "rawName": clean_raw_name,
            "sport": sport,
            "hasExercise": ex is not None,
            "exercise": ex,
            "dept": r["dept"],
            "deptMajors": DEPT_TO_MAJORS.get(r["dept"], []),
            "attr": r["attr"],
            "hours": hours,
            "credits": credits,
            "level": level,
            "meetings": meetings,
            "labChoices": lab_choices,
            "unscheduledNote": unscheduled_note,
            "maxWeek": max_week,
            "teachMode": r["teach_mode"],
            "examMode": r["exam_mode"],
            "teacher": r["teacher"],
            "target": target,
            "pubCat": pub_cat,
            "isSciLit": is_sci_lit,
            "isUgGrad": is_ug_grad,
            "notes": notes,
        })

    return sections


def main():
    parser = argparse.ArgumentParser(description="解析国科大课程开设表 PDF 并生成 data/courses.js")
    parser.add_argument("--pdf", default=os.path.join("资料", "课程开设表.pdf"), help="课程开设表 PDF 路径")
    parser.add_argument("--out", default=os.path.join("data", "courses.js"), help="输出 JS 文件路径")
    args = parser.parse_args()

    if not os.path.exists(args.pdf):
        print(f"[错误] 找不到 PDF 文件：{args.pdf}", file=sys.stderr)
        sys.exit(1)

    raw_rows = parse_pdf_rows(args.pdf)
    sections = build_dataset(raw_rows)

    # 校验无重复编码
    seen = set()
    dups = [s["code"] for s in sections if (s["code"] in seen or seen.add(s["code"]))]
    if dups:
        print(f"[警告] 发现重复课程编码: {dups}")

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    header = "// Auto-generated by scripts/build_courses_from_pdf.py\n"
    with open(args.out, "w", encoding="utf-8") as f:
        f.write(header + "window.COURSES_DATA = " + json.dumps(sections, ensure_ascii=False, indent=2) + ";\n")

    print(f"解析完成：{len(raw_rows)} 原始行 -> 生成 {len(sections)} 个正式教学班")
    print(f"含习题课班次：{sum(1 for s in sections if s['hasExercise'])} | 含可选实验班：{sum(1 for s in sections if s['labChoices'])}")
    print(f"输出文件：{args.out} ({os.path.getsize(args.out):,} bytes)")


if __name__ == "__main__":
    main()
