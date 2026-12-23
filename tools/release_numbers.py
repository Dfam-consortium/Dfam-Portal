"""Write Dfam-Portal src/app/release/release-5.1-data.ts from a releaseStats.py JSON (curated families,
taxa, curated table by group, 5.1 vs 4.0) plus the fixed release facts in the release notes
(docs/release-notes/dfam-5.1-sources.md).
  python3 tools/release_numbers.py ../../docs/release-notes/stats-5.1.json src/app/release/release-5.1-data.ts"""
import json, sys
d = json.load(open(sys.argv[1]))
s, c = d["stats"], d["compare_stats"]
tot = lambda r: r["retro"] + r["dna"] + r["other"]
rows, prev = s["tables"]["curated"]["rows"], c["tables"]["curated"]["rows"]
groups = sorted(({"label": g["label"], "now": tot(rows[g["label"]]),
                  "prev": tot(prev[g["label"]]) if g["label"] in prev else 0} for g in d["groups"]),
                key=lambda g: -g["now"])
facts = {
    "curated": s["families"]["curated"],
    "curated_prev": c["families"]["curated"],
    "curated_taxa": s["taxa"]["with_curated"],
    "repbase_added": 111398, "repbase_total": 127814, "repbase_set_aside": 16270,
    "with_genomic_seed": 81291, "protein_families": 59055,
    "genomes": 99, "genome_species": 98,
    "genome_groups": "38 mammals, 15 other vertebrates, 26 invertebrates, 11 plants and algae, "
                     "and 11 fungi and other eukaryotes",
    "groups": groups,
}
ts = ("// Dfam 5.1 release numbers for the release page and home banner.\n"
      f"// Generated {d['generated']} by Server/releaseStats.py on {s['database']} (compared with {c['database']})\n"
      "// via tools/release_numbers.py; fixed facts from docs/release-notes/dfam-5.1-sources.md.\n"
      f"export const RELEASE_5_1 = {json.dumps(facts, indent=2)};\n")
open(sys.argv[2], "w").write(ts)
print({k: v for k, v in facts.items() if k != "groups"})
