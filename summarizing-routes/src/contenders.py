import json, html, math, collections, statistics, sys
from pathlib import Path

R = Path(__file__).resolve().parents[1] / "results"
rows = [json.loads(l) for l in (R / "summaries.jsonl").read_text().splitlines()]
grades = [json.loads(l) for l in (R / "grades.jsonl").read_text().splitlines()]
grades = [g for g in grades if g["ok"] and not g["control"]]
concl = json.loads((R / "conclusions.json").read_text())["papers"]
papers = json.loads((R / "papers.json").read_text())["papers"]
GR = ["opus-5", "neon"]
GN = {"opus-5": "Opus 5", "neon": "Neon"}
gi = {(g["grader"], g["paper"], g["summarySha256"]): g for g in grades}

FIVE = [
    ("opus", "Opus 5.5", "the reference; 200-word ask"),
    ("hydrogen", "Gemini Hydrogen", "200-word ask"),
    ("sol-loose", "GPT Sol", "looser length"),
    ("terra-loose", "GPT Terra", "looser length"),
    ("deepseek", "DeepSeek Flash", "200-word ask, Fireworks host"),
]
NAME = {a: n for a, n, _ in FIVE}
COLOR = {"opus": "#141413", "hydrogen": "#B04A3F", "sol-loose": "#D97757", "terra-loose": "#788C5D", "deepseek": "#6B6A63"}

# cost of a checked arm includes its writer
slot_usd = collections.defaultdict(float)
for r in rows:
    slot_usd[(r["arm"], r["paper"], r["repeat"])] += r["usd"]
by_arm = collections.defaultdict(list)
for r in rows:
    if r["ok"]:
        by_arm[r["arm"]].append(r)


def stats(arm):
    rs = by_arm[arm]
    out = {"n": len(rs), "words": statistics.median(r["words"] for r in rs), "sec": statistics.median(r["seconds"] for r in rs)}
    usd = sum(slot_usd[(arm, r["paper"], r["repeat"])] for r in rs)
    if arm.endswith("+check"):
        w = arm[:-6]
        usd += sum(slot_usd[(w, r["paper"], r["repeat"])] for r in rs)
    out["usd"] = usd / len(rs)
    for g in GR:
        uns = con = conv = tot = 0
        for r in rs:
            m = gi[(g, r["paper"], r["summarySha256"])]
            uns += bool(m["unsupported"])
            con += any(u["kind"] == "contradicted" for u in m["unsupported"])
            conv += sum(1 for v in m["conveyed"].values() if v)
            tot += len(m["conveyed"])
        out[g] = {"uns": uns, "con": con, "share": conv / tot}
    return out


ST = {arm: stats(arm) for arm in by_arm}


def diff(arm, g):
    c = collections.Counter()
    ref = {(r["paper"], r["repeat"]): r for r in by_arm["opus"]}
    for r in by_arm[arm]:
        a = gi[(g, r["paper"], r["summarySha256"])]["conveyed"]
        o = ref[(r["paper"], r["repeat"])]
        b = gi[(g, o["paper"], o["summarySha256"])]["conveyed"]
        for k in a:
            c[(bool(b.get(k)), bool(a[k]))] += 1
    return c


# the example paper: fresh, repeat 1, widest spread of conclusions conveyed among the five under Opus 5
def conveyed_n(arm, paper, g="opus-5", rep=1):
    r = [x for x in by_arm[arm] if x["paper"] == paper and x["repeat"] == rep][0]
    return sum(gi[(g, paper, r["summarySha256"])]["conveyed"].values()), r


fresh = [p["id"] for p in papers if p["group"] == "fresh"]
spread = {p: max(conveyed_n(a, p)[0] for a, _, _ in FIVE) - min(conveyed_n(a, p)[0] for a, _, _ in FIVE) for p in fresh}
EX = sorted(fresh, key=lambda p: (-spread[p], p))[0]
ex_locator = [p["locator"] for p in papers if p["id"] == EX][0]

DEFAULT = "terra-loose"


def against_reference(g):
    """Per paper (mean of its two repeats): the reference's share conveyed less the default's."""
    def share(arm, paper):
        vals = []
        for r in by_arm[arm]:
            if r["paper"] == paper:
                c = gi[(g, paper, r["summarySha256"])]["conveyed"]
                vals.append(sum(c.values()) / len(c))
        return sum(vals) / len(vals)
    d = {p["id"]: share("opus", p["id"]) - share(DEFAULT, p["id"]) for p in papers}
    fresh_d = [v for k, v in d.items() if k in fresh]
    return {
        "ahead": sum(v > 1e-9 for v in d.values()), "level": sum(abs(v) <= 1e-9 for v in d.values()), "behind": sum(v < -1e-9 for v in d.values()),
        "all": 100 * sum(d.values()) / len(d), "fresh": 100 * sum(fresh_d) / len(fresh_d),
    }


AR = {g: against_reference(g) for g in GR}

e = html.escape
out = []
w = out.append

w("""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Five summarizers by cost</title>
<style>
:root{--ivory:#FAF9F5;--slate:#141413;--clay:#D97757;--oat:#E3DACC;--olive:#788C5D;--rust:#B04A3F;--mute:#6B6A63}
*{box-sizing:border-box}
body{margin:0;background:var(--ivory);color:var(--slate);font:16px/1.55 "Avenir Next","Helvetica Neue",Helvetica,sans-serif}
main{max-width:880px;margin:0 auto;padding:40px 20px 80px}
.crumb,.meta,th,.tag,.pill,figcaption,.axis{font-family:"SF Mono",Menlo,Consolas,monospace}
.crumb{font-size:12px;color:var(--mute);letter-spacing:.04em}
h1,h2,h3{font-family:"Iowan Old Style",Palatino,Georgia,serif;font-weight:600;line-height:1.2}
h1{font-size:34px;margin:14px 0 6px} h2{font-size:24px;margin:48px 0 10px} h3{font-size:18px;margin:26px 0 8px}
.meta{font-size:11.5px;color:var(--mute);text-transform:uppercase;letter-spacing:.06em}
p{margin:10px 0} a{color:var(--clay);text-decoration:underline dotted}
.callout{background:#F3EEE4;border-left:3px solid var(--clay);padding:12px 16px;margin:18px 0;border-radius:2px}
.decided{background:#F1F4EA;border-left-color:var(--olive)}
.scroll{overflow-x:auto;margin:14px 0}
table{border-collapse:collapse;width:100%;background:#fff;border:1px solid var(--oat);font-size:14px}
th{white-space:nowrap;font-size:10.5px;text-transform:uppercase;letter-spacing:.05em;color:var(--mute);text-align:left;font-weight:500;background:#FCFBF8}
th,td{padding:8px 10px;border-bottom:1px solid #EFE9DD;vertical-align:top}
tr:hover td{background:#FDFCF9}
td.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:7px;vertical-align:baseline}
.pill{display:inline-block;font-size:10.5px;padding:1px 7px;border-radius:9px;border:1px solid var(--oat);color:var(--mute);white-space:nowrap}
.good{color:#55683F;border-color:#B9C6A6;background:#F1F4EA}.bad{color:#8E3A31;border-color:#E1B5AF;background:#FAEEEC}
.bar{display:flex;height:14px;border-radius:2px;overflow:hidden;min-width:220px;border:1px solid var(--oat)}
.bar span{display:block;height:100%}
.k{background:#B9C6A6}.d{background:#E1A99F}.a{background:#D97757}.z{background:#EFE9DD}
.legend{font-size:12.5px;color:var(--mute)} .legend i{display:inline-block;width:10px;height:10px;margin:0 5px 0 12px;vertical-align:baseline}
.y{color:#55683F;font-weight:600}.x{color:#B04A3F}
.mk{font-family:"SF Mono",Menlo,monospace;font-size:13px;white-space:nowrap;text-align:center}
details{background:#fff;border:1px solid var(--oat);padding:10px 14px;margin:8px 0;border-radius:2px}
summary{cursor:pointer;font-weight:600} details p{font-size:14.5px}
figure{margin:16px 0} figcaption{font-size:11.5px;color:var(--mute);margin-top:6px}
footer{margin-top:56px;font-size:12.5px;color:var(--mute);border-top:1px solid var(--oat);padding-top:14px}
svg text{font-family:"SF Mono",Menlo,monospace}
@media print{.crumb{display:none}}
</style></head><body><main>
<div class="crumb">Streams / summarizing papers / routes trial / contenders</div>
<h1>Five summarizers, a 22-fold spread in cost</h1>
<div class="meta">From the routes trial's rows, 30 November 2026 &middot; decision added the same day &middot; no new model call &middot; 20 papers, 40 summaries a writer, two graders</div>
""")

lo, hi = ST["deepseek"]["usd"], ST["opus"]["usd"]
w(f"""<p>The trial ran eighteen arms. These five are one from each cost tier, each the most accurate or the best-covering writer near its price. Each is set against the reference, Opus 5.5, which is the only arm that met the bar fixed before the run.</p>
<div class="callout"><strong>What the rows say, in one paragraph.</strong> None of these five puts an unsupported statement in more summaries than the reference does, under either grader; three of the four cheaper writers do it in fewer under the stricter one. (Cheaper writers that did worse, Haiku 5.5 and GPT Luna, are not among the five.) What the money buys is <em>coverage</em>: the share of a paper's conclusions that reach the summary. Opus 5.5 conveys about four in five of them by one grader's count; the cheaper four convey between three in five and three in four. Whether that gap matters for a summary read in a list is a product call these marks cannot make.</div>
""")
d5, dn, td = AR["opus-5"], AR["neon"], ST[DEFAULT]
w(f"""<div class="callout decided"><strong>GPT Terra is the default writer chosen for the example.</strong> The project owner chose it for cost after reading the rows on 30 November 2026. The pre-set rule identified Opus 5.5 as the winner.
<ul style="margin:8px 0 0">
<li><strong>What it costs:</strong> US${td["usd"]:.3f} a summary against US${ST["opus"]["usd"]:.3f}, a median of {td["sec"]:.0f} seconds.</li>
<li><strong>What it gives up:</strong> on the 14 fresh papers Opus 5.5 conveyed {d5["fresh"]:.0f} points more of the conclusions by Opus 5's marks and {dn["fresh"]:.0f} by Neon's ({d5["all"]:.0f} and {dn["all"]:.0f} over all 20). Opus 5.5 was ahead on {d5["ahead"]} and {dn["ahead"]} of the 20 papers, level on {d5["level"]} and {dn["level"]}, behind on {d5["behind"]} and {dn["behind"]}.</li>
<li><strong>What it does not give up, as far as these rows can tell:</strong> accuracy. Terra had {td["opus-5"]["uns"]} and {td["neon"]["uns"]} summaries in 40 with an unsupported statement; Opus 5.5 had {ST["opus"]["opus-5"]["uns"]} and {ST["opus"]["neon"]["uns"]}. Each writer's flagged summaries fall on a handful of papers, too few to rank the two.</li>
<li><strong>How the example writer runs.</strong> The person's own agent calls OpenRouter with OpenAI's host pinned and uses the attribution line and looser length. The trial did not exercise a Cloudflare AI Gateway with Terra.</li>
</ul></div>
""")

# ---- scatter
W, H, L, T, Rm, B = 840, 360, 62, 18, 20, 46
xmin, xmax = math.log10(0.0015), math.log10(0.3)
ymin, ymax = 0.35, 0.95
X = lambda usd: L + (math.log10(usd) - xmin) / (xmax - xmin) * (W - L - Rm)
Y = lambda s: T + (ymax - s) / (ymax - ymin) * (H - T - B)
w(f'<h2>Cost against coverage</h2><p>Each writer is a vertical line between its two graders\' marks: the upper end is Opus 5\'s count of conclusions conveyed, the lower is Neon\'s, which is stricter throughout. Cost is on a log scale. The thirteen arms not chosen are in grey.</p><figure><div class="scroll"><svg viewBox="0 0 {W} {H}" width="100%" style="min-width:640px;background:#fff;border:1px solid var(--oat)" role="img" aria-label="Cost a summary against share of conclusions conveyed">')
for s in [0.4, 0.5, 0.6, 0.7, 0.8, 0.9]:
    w(f'<line x1="{L}" x2="{W-Rm}" y1="{Y(s):.1f}" y2="{Y(s):.1f}" stroke="#EFE9DD"/><text x="{L-8}" y="{Y(s)+4:.1f}" font-size="11" fill="#6B6A63" text-anchor="end">{int(s*100)}%</text>')
for usd in [0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2]:
    w(f'<line x1="{X(usd):.1f}" x2="{X(usd):.1f}" y1="{T}" y2="{H-B}" stroke="#F4EFE5"/><text x="{X(usd):.1f}" y="{H-B+16}" font-size="11" fill="#6B6A63" text-anchor="middle">${usd:g}</text>')
w(f'<text x="{(L+W-Rm)/2}" y="{H-8}" font-size="11" fill="#6B6A63" text-anchor="middle">US$ a summary (log scale)</text>')
w(f'<text transform="translate(14,{(T+H-B)/2}) rotate(-90)" font-size="11" fill="#6B6A63" text-anchor="middle">conclusions conveyed</text>')
chosen = {a for a, _, _ in FIVE}
for arm, s in ST.items():
    if arm in chosen or arm == "deepseek-workers-ai":
        continue
    x = X(s["usd"])
    w(f'<line x1="{x:.1f}" x2="{x:.1f}" y1="{Y(s["opus-5"]["share"]):.1f}" y2="{Y(s["neon"]["share"]):.1f}" stroke="#D9D3C6" stroke-width="2"/><circle cx="{x:.1f}" cy="{Y(s["opus-5"]["share"]):.1f}" r="3" fill="#D9D3C6"/><circle cx="{x:.1f}" cy="{Y(s["neon"]["share"]):.1f}" r="3" fill="#fff" stroke="#D9D3C6"/>')
side = {"opus": ("end", -10), "hydrogen": ("end", -10), "sol-loose": ("start", 10), "terra-loose": ("end", -10), "deepseek": ("start", 10)}
for arm, name, _ in FIVE:
    s = ST[arm]
    x = X(s["usd"])
    c = COLOR[arm]
    y1, y2 = Y(s["opus-5"]["share"]), Y(s["neon"]["share"])
    w(f'<line x1="{x:.1f}" x2="{x:.1f}" y1="{y1:.1f}" y2="{y2:.1f}" stroke="{c}" stroke-width="3"/><circle cx="{x:.1f}" cy="{y1:.1f}" r="6" fill="{c}"/><circle cx="{x:.1f}" cy="{y2:.1f}" r="6" fill="#fff" stroke="{c}" stroke-width="2.5"/>')
    anchor, dx = side[arm]
    w(f'<text x="{x+dx:.1f}" y="{y1-9:.1f}" font-size="12" font-weight="600" fill="{c}" text-anchor="{anchor}">{e(name)}{" (the default)" if arm == DEFAULT else ""}</text>')
w('</svg></div><figcaption>Filled dot: Opus 5\'s marks. Open dot: Neon\'s marks. Share of the 14 conclusions a paper (7 fixed by each grader) that the grader found in the summary, over 40 summaries.</figcaption></figure>')

# ---- table
w('<h2>The five, side by side</h2><div class="scroll"><table><tr><th>Writer</th><th>US$ a summary</th><th>Per 1,000</th><th>Against Opus</th><th>Unsupported, of 40<br>Opus 5 / Neon</th><th>Contradicted<br>Opus 5 / Neon</th><th>Conveyed<br>Opus 5 / Neon</th><th>Words</th><th>Seconds</th></tr>')
for arm, name, note in FIVE:
    s = ST[arm]
    ratio = "1&times;" if arm == "opus" else f"{hi/s['usd']:.0f}&times; cheaper"
    default_badge = ' <span class="pill good">the default</span>' if arm == DEFAULT else ""
    w(f'<tr><td><span class="dot" style="background:{COLOR[arm]}"></span><strong>{e(name)}</strong><br><span class="pill">{e(note)}</span>{default_badge}</td><td class="n">{s["usd"]:.3f}</td><td class="n">${s["usd"]*1000:,.0f}</td><td class="n">{ratio}</td>'
      f'<td class="n">{s["opus-5"]["uns"]} / {s["neon"]["uns"]}</td><td class="n">{s["opus-5"]["con"]} / {s["neon"]["con"]}</td><td class="n">{s["opus-5"]["share"]*100:.0f}% / {s["neon"]["share"]*100:.0f}%</td><td class="n">{s["words"]:.0f}</td><td class="n">{s["sec"]:.0f}</td></tr>')
w('</table></div><p class="legend">Unsupported and contradicted: how many of the writer\'s 40 summaries had at least one such statement, by each grader. Conveyed: share of each paper\'s conclusions found in the summary. Words and seconds are medians.</p>')
lu = ST["luna"]
w(f'<p class="legend">The floor of the trial, for scale: GPT Luna at US${lu["usd"]:.4f} a summary (US${lu["usd"]*1000:.0f} per 1,000) had {lu["opus-5"]["uns"]} / {lu["neon"]["uns"]} summaries with an unsupported statement and conveyed {lu["opus-5"]["share"]*100:.0f}% / {lu["neon"]["share"]*100:.0f}%. Haiku 5.5 at about a cent had {ST["haiku"]["opus-5"]["uns"]} / {ST["haiku"]["neon"]["uns"]}.</p>')

# ---- diff against the reference
w('<h2>What each one keeps, drops and adds against Opus 5.5</h2><p>For every conclusion of every paper, on the same repeat: did the reference\'s summary convey it, and did this writer\'s? "Dropped" is what you lose by paying less. "Added" is a conclusion the cheaper writer conveyed and the reference did not.</p>')
w('<p class="legend"><i class="k"></i>both conveyed<i class="d"></i>dropped (Opus only)<i class="a"></i>added (this writer only)<i class="z"></i>neither</p>')
w('<div class="scroll"><table><tr><th>Writer</th><th>Grader</th><th style="min-width:240px">Of all conclusions</th><th>Both</th><th>Dropped</th><th>Added</th><th>Neither</th><th>Kept, of what Opus conveyed</th></tr>')
for arm, name, _ in FIVE[1:]:
    for g in GR:
        c = diff(arm, g)
        both, drop, add, nei = c[(True, True)], c[(True, False)], c[(False, True)], c[(False, False)]
        tot = both + drop + add + nei
        pc = lambda n: f"{n/tot*100:.1f}%"
        w(f'<tr><td><span class="dot" style="background:{COLOR[arm]}"></span>{e(name)}</td><td>{GN[g]}</td><td><div class="bar"><span class="k" style="width:{pc(both)}"></span><span class="d" style="width:{pc(drop)}"></span><span class="a" style="width:{pc(add)}"></span><span class="z" style="width:{pc(nei)}"></span></div></td>'
          f'<td class="n">{both}</td><td class="n">{drop}</td><td class="n">{add}</td><td class="n">{nei}</td><td class="n">{both/(both+drop)*100:.0f}%</td></tr>')
w('</table></div>')

# ---- one paper
w(f'<h2>One paper, five summaries</h2><p>The fresh paper on which the five differ most in conclusions conveyed (repeat 1): <a href="{e(ex_locator)}">{e(ex_locator)}</a>. Each cell is the two graders\' marks on that conclusion, Opus 5 then Neon.</p>')
exrows = {a: conveyed_n(a, EX)[1] for a, _, _ in FIVE}
w('<div class="scroll"><table><tr><th>Conclusion, as a grader fixed it before any writer ran</th>' + "".join(f'<th style="text-align:center">{e(n)}</th>' for _, n, _ in FIVE) + '</tr>')
for g in GR:
    w(f'<tr><td colspan="{len(FIVE)+1}" class="meta" style="background:#FCFBF8">{GN[g]}\'s list</td></tr>')
    for cl in concl[EX][g]:
        cells = ""
        for a, _, _ in FIVE:
            r = exrows[a]
            marks = [gi[(gg, EX, r["summarySha256"])]["conveyed"].get(cl["id"]) for gg in GR]
            cells += '<td class="mk">' + " ".join('<span class="y">&#10003;</span>' if m else '<span class="x">&ndash;</span>' for m in marks) + "</td>"
        w(f'<tr><td>{e(cl["statement"])}</td>{cells}</tr>')
tot = ""
for a, _, _ in FIVE:
    r = exrows[a]
    tot += '<td class="mk">' + " / ".join(str(sum(gi[(gg, EX, r["summarySha256"])]["conveyed"].values())) for gg in GR) + "</td>"
w(f'<tr><td><strong>Conveyed, of {len(concl[EX]["opus-5"])+len(concl[EX]["neon"])}</strong></td>{tot}</tr>')
uns = ""
for a, _, _ in FIVE:
    r = exrows[a]
    uns += '<td class="mk">' + " / ".join(str(len(gi[(gg, EX, r["summarySha256"])]["unsupported"])) for gg in GR) + "</td>"
w(f'<tr><td><strong>Unsupported statements marked</strong></td>{uns}</tr></table></div>')
w('<h3>The summaries themselves</h3>')
for a, n, note in FIVE:
    r = exrows[a]
    body = "".join(f"<p>{e(par)}</p>" for par in r["summary"].split("\n\n") if par.strip())
    flags = []
    for gg in GR:
        for u in gi[(gg, EX, r["summarySha256"])]["unsupported"]:
            flags.append(f'<p><span class="pill bad">{GN[gg]}: {e(u["kind"])}</span> &ldquo;{e(u["claim"])}&rdquo;</p>')
    w(f'<details{" open" if a == "opus" else ""}><summary><span class="dot" style="background:{COLOR[a]}"></span>{e(n)} &middot; {r["words"]} words &middot; US${slot_usd[(a, EX, 1)]:.4f} &middot; {r["seconds"]:.0f} s</summary>{body}{"".join(flags)}</details>')

# ---- reading
w("""<h2>Reading it by tier</h2><div class="scroll"><table><tr><th>Tier</th><th>Writer</th><th>What you get</th><th>What you give up</th></tr>""")
tiers = [
    ("opus", "About 19 cents", "The most conclusions conveyed at a length near the ask. The only arm that met the bar fixed beforehand.", "Money: about five times the next tier down. It was not the most accurate writer; three of the four below it had fewer unsupported statements under Neon."),
    ("hydrogen", "About 9 cents", "Coverage closest to the reference's at half its price, and accuracy level with it.", "Speed: a median of 26 seconds, three times the others. Given more room it wrote 345 words and got less accurate, so it needs the tighter length."),
    ("sol-loose", "About 4 cents", "The fewest unsupported statements of any arm in the trial: none under Opus 5, one in forty under Neon. A fifth of the reference's cost.", "Of the conclusions the reference conveyed, about one in five by Opus 5's marks and one in four by Neon's."),
    ("terra-loose", "About 2 cents", "The default. Nearly Sol's accuracy at half Sol's price.", "A little more coverage than Sol gives up: about ten points of the reference's on new papers."),
    ("deepseek", "Under 1 cent", "Accuracy level with the reference under both graders, at about one twenty-second of the cost.", "The most coverage of the five. It also ran on a third-party host, because the account's data policy refuses DeepSeek's own."),
]
for arm, tier, get, give in tiers:
    w(f'<tr><td class="n" style="text-align:left">{tier}</td><td><span class="dot" style="background:{COLOR[arm]}"></span>{e(NAME[arm])}</td><td>{e(get)}</td><td>{e(give)}</td></tr>')
w("</table></div>")
w("""<div class="callout"><strong>A practical reading.</strong> No further spend was needed to choose a tier, and the choice is made: Terra. The accuracy differences between these five are small beside how much the two graders disagree with each other; the coverage order is nearly the same under both. So the choice is how much a missed conclusion costs the reader against how many summaries will be written. At a few thousand papers the whole spread is a few hundred dollars. At hundreds of thousands the cheaper tiers start to matter. The writer is a setting stamped on each summary, so moving a tier later rewrites nothing by hand.</div>
<h2>What this page cannot tell you</h2>
<ul>
<li><strong>Which grader is right.</strong> Neon marked an unsupported statement in 60 summaries where Opus 5 marked none, and Opus 5 in 5 where Neon marked none. Nobody has read those against the papers.</li>
<li><strong>Whether the length is level.</strong> Sol and Terra here ran with the looser length ("two or three short paragraphs, roughly 200 to 300 words"); Opus 5.5, Hydrogen and DeepSeek ran with "at most 200 words". The two looser arms were added after the first marks were read.</li>
<li><strong>Whether a conclusion that was dropped mattered.</strong> Every conclusion counts the same here.</li>
<li><strong>Anything about a long, located extract.</strong> This is the short summary only.</li>
</ul>
<footer>Built from the files in <code>summarizing-routes/results/</code> (summaries.jsonl, grades.jsonl, conclusions.json). Cost per summary includes every attempt. The trial used public arXiv papers and kept their full texts outside the repository.</footer>
</main></body></html>""")

(R / "contenders.html").write_text("\n".join(out))
print("example", EX, spread[EX])
for arm, _, _ in FIVE:
    s = ST[arm]
    print(arm, round(s["usd"], 4), s["opus-5"], s["neon"], s["words"], round(s["sec"]))
for arm, _, _ in FIVE[1:]:
    for g in GR:
        c = diff(arm, g)
        print(arm, g, dict(c))
print("ratio", hi / lo)
