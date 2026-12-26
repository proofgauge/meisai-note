/* 戻る・進む（何段でも）と、自動の控え（スナップショット）。どちらもノート全体の写しを持つだけの単純な仕組み */
(function (G) {
  'use strict';
  const MN = G.MN = G.MN || {};
  // 戻る・進む: 変える前の写しと「何をしたか」を積む
  function createHistory(limit) { return { limit: limit || 60, undo: [], redo: [] }; }
  // ノートごとの入れ替えは、逆向きにたどっても保存先を切り離す。ファイル自体は履歴に含めない。
  function record(h, snapshot, label, switchesNote = false) {
    h.undo.push({ snap: snapshot, label: label || '変更', switchesNote });
    if (h.undo.length > h.limit) h.undo.shift();
    h.redo = [];
  }
  function move(from, to, current) {
    const x = from.pop(); if (!x) return null;
    to.push({ ...x, snap: current }); return x;
  }
  const undo = (h, current) => move(h.undo, h.redo, current);
  const redo = (h, current) => move(h.redo, h.undo, current);
  const canUndo = (h) => h.undo.length > 0, canRedo = (h) => h.redo.length > 0;
  // 自動の控え: 直近 recent 個と、日ごとに1個（daily 日分）を残す
  function addSnapshot(list, snap, opts) {
    opts = opts || {}; const recent = opts.recent || 20, daily = opts.daily || 14;
    const all = (list || []).concat([snap]).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
    const keep = new Set(all.slice(-recent));
    const byDay = {}; for (const s of all) byDay[s.at.slice(0, 10)] = s; // その日の最後の控え
    Object.keys(byDay).sort().slice(-daily).forEach((d) => keep.add(byDay[d]));
    return all.filter((s) => keep.has(s));
  }
  MN.history = { createHistory, record, undo, redo, canUndo, canRedo, addSnapshot };
})(typeof window !== 'undefined' ? window : globalThis);
