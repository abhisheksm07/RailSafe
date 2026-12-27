import React, { useState } from "react";

const STAGE1_CLASSES = [
  { group: "Broken Rail", items: ["broken_rail_high", "broken_rail_medium", "broken_rail_low"] },
  { group: "Corrosion / Rust", items: ["corrosion_high", "corrosion_medium", "corrosion_low"] },
  { group: "Head Checks", items: ["head_checks_high", "head_checks_medium", "head_checks_low"] },
  { group: "Joint Bar / Fishplate", items: ["railway_join_bar_defects_high", "railway_join_bar_defects_medium", "railway_join_bar_defects_low"] },
  { group: "Squats", items: ["squats_high", "squats_medium", "squats_low"] },
];

const STAGE2_CLASSES = [
  { id: "class_1", name: "Surface Crack / Spalling", sev: "3.5 / 5.0" },
  { id: "class_2", name: "Corrosion / Rusting", sev: "3.2 / 5.0" },
  { id: "class_3", name: "Head Checks", sev: "3.0 / 5.0" },
  { id: "class_6", name: "Defective Fastener / Clip", sev: "4.0 / 5.0" },
  { id: "class_7", name: "Rail Edge Flaking", sev: "3.5 / 5.0" },
  { id: "class_8", name: "Joint / Fishplate Defect", sev: "3.2 / 5.0" },
  { id: "class_9", name: "Squat / Ballast Anomaly", sev: "2.8 / 5.0" },
];

export default function ModelInfoDrawer() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("accuracy"); // "accuracy" | "stage1" | "stage2"

  return (
    <>
      {/* Fixed Left-Edge Toggle Handle */}
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label="Toggle Model Info Drawer"
        className="fixed left-0 top-1/2 -translate-y-1/2 z-50 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold px-2 py-4 rounded-r-xl shadow-lg transition-all cursor-pointer flex items-center gap-1"
        style={{ writingMode: "vertical-rl", transform: "translateY(-50%) rotate(180deg)" }}
      >
        {open ? "Close Model Info" : "Model Info"}
      </button>

      {/* Dim Backdrop (click outside to close) */}
      {open && (
        <div
          onClick={() => setOpen(false)}
          className="fixed inset-0 bg-black/30 backdrop-blur-[1px] z-40"
        />
      )}

      {/* Left Sliding Drawer */}
      <aside
        className={`fixed top-0 left-0 h-full w-full max-w-md bg-white shadow-2xl z-50 flex flex-col transform transition-transform duration-300 ease-in-out ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div>
            <h2 className="text-base font-bold text-slate-900">RailSafe AI Pipeline</h2>
            <p className="text-xs text-slate-500">Two-Stage Detection & Classification Guide</p>
          </div>
          <button
            onClick={() => setOpen(false)}
            className="text-slate-500 hover:text-slate-800 text-sm font-semibold px-2 py-1 rounded-lg hover:bg-slate-200 cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 pt-3 pb-2 border-b border-slate-200 flex gap-2 bg-white">
          {[
            { id: "accuracy", label: "Accuracy Explained" },
            { id: "stage1", label: "Stage 1 (15)" },
            { id: "stage2", label: "Stage 2 (7)" },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                tab === t.id
                  ? "bg-teal-700 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-sm text-slate-700">
          {/* TAB 1: BEGINNER-FRIENDLY ACCURACY */}
          {tab === "accuracy" && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200">
                <p className="text-xs font-bold text-teal-800 uppercase tracking-wide mb-1">
                  Simple Analogy: Two Specialists
                </p>
                <p className="text-xs text-teal-900 leading-relaxed">
                  Instead of asking one AI to do everything at once, RailSafe uses{" "}
                  <strong>two specialists working together</strong>:
                </p>
                <ul className="list-disc pl-4 mt-2 space-y-1 text-xs text-teal-900">
                  <li>
                    <strong>Stage 1 (The Spotter):</strong> Scans the whole photo and draws a box
                    around <em>where</em> a possible rail defect is.
                  </li>
                  <li>
                    <strong>Stage 2 (The Expert):</strong> Zooms in tightly on that boxed area and
                    decides <em>what type</em> of defect it actually is.
                  </li>
                </ul>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl border border-slate-200 bg-slate-50">
                  <p className="text-[11px] font-semibold text-slate-500">Stage 1 · mAP50</p>
                  <p className="text-2xl font-bold text-slate-900 mt-0.5">~45%</p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Box-finding score on noisy, real-world rail photos.
                  </p>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 bg-slate-50">
                  <p className="text-[11px] font-semibold text-slate-500">Stage 2 · Top-1 Acc</p>
                  <p className="text-2xl font-bold text-teal-700 mt-0.5">86.6%</p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Exact match on unseen test crops (<strong>99.8% Top-5</strong>).
                  </p>
                </div>
              </div>

              <div className="space-y-2.5 text-xs leading-relaxed">
                <h3 className="font-bold text-slate-900">What do these numbers mean?</h3>
                <p>
                  <strong>Why is Stage 1 ~45% and still useful?</strong> Finding exact pixel
                  boundaries on rusty, dusty railway tracks with overlapping cracks is hard. Stage
                  1 only needs to <em>spot the area</em> so Stage 2 can zoom in. On our side-view
                  missing-bolt joint test, upgrading Stage 1 to the 15-class model jumped detection
                  confidence from 6.8% to <strong>75.0%</strong>.
                </p>
                <p>
                  <strong>What is 86.6% Top-1 / 99.8% Top-5?</strong> Out of 100 zoomed-in defect
                  crops the model has <em>never seen before</em>, its #1 guess is right{" "}
                  <strong>~87 times</strong>, and the true defect is inside its top 5 guesses{" "}
                  <strong>99.8%</strong> of the time. The gap between validation (86.7%) and test
                  (86.6%) is only <strong>0.06%</strong>, meaning it generalizes cleanly instead of
                  memorizing.
                </p>
                <p>
                  <strong>How is the final confidence score calculated?</strong> We multiply{" "}
                  <code className="bg-slate-100 px-1 py-0.5 rounded">
                    Stage 1 × Stage 2
                  </code>{" "}
                  so the dashboard shows a realistic, balanced score instead of an artificial 100%.
                </p>
              </div>
            </div>
          )}

          {/* TAB 2: STAGE 1 (15 CLASSES) */}
          {tab === "stage1" && (
            <div className="space-y-3">
              <div>
                <h3 className="font-bold text-slate-900 text-sm">
                  Stage 1: Box Proposer (15 Classes)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Model: <code className="bg-slate-100 px-1 rounded">best_15class_imbalanced.pt</code>{" "}
                  · ~45% mAP50
                </p>
                <p className="text-xs text-slate-600 mt-2">
                  This model splits <strong>5 core railway defect families</strong> into{" "}
                  <strong>3 severity tiers each (High / Medium / Low)</strong>, giving 15 classes
                  total. In our pipeline, it acts as a <em>class-agnostic box proposer</em>—we pass
                  its bounding boxes to Stage 2 for final labeling.
                </p>
              </div>

              <div className="space-y-2.5">
                {STAGE1_CLASSES.map((grp) => (
                  <div
                    key={grp.group}
                    className="p-3 rounded-xl border border-slate-200 bg-slate-50"
                  >
                    <p className="text-xs font-bold text-slate-800 mb-1.5">{grp.group}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {grp.items.map((item) => (
                        <span
                          key={item}
                          className="text-[11px] px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600 font-mono"
                        >
                          {item}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: STAGE 2 (7 CLASSES) */}
          {tab === "stage2" && (
            <div className="space-y-3">
              <div>
                <h3 className="font-bold text-slate-900 text-sm">
                  Stage 2: Crop Classifier (7 Classes)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Model: <code className="bg-slate-100 px-1 rounded">rail_7class_cls.pt</code>{" "}
                  (YOLO26m-cls) · 86.6% Test Top-1
                </p>
                <p className="text-xs text-slate-600 mt-2">
                  Every bounding box proposed by Stage 1 is padded by 8% for edge context, cropped,
                  and classified into one of these 7 readable defect types:
                </p>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-600 font-semibold">
                    <tr>
                      <th className="px-3 py-2">Raw ID</th>
                      <th className="px-3 py-2">Defect Label</th>
                      <th className="px-3 py-2 text-right">Base Severity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {STAGE2_CLASSES.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-mono text-slate-500">{c.id}</td>
                        <td className="px-3 py-2 font-medium text-slate-800">{c.name}</td>
                        <td className="px-3 py-2 text-right text-slate-600">{c.sev}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}