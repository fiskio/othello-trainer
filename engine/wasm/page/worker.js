// B1 spike: runs the WebAssembly engine off the page's thread, as the app would, and reports each search.
const SQ = (i) => 'abcdefgh'[i % 8] + (Math.floor(i / 8) + 1);

onmessage = async ({ data: { build, threads, book, tasks } }) => {
  const say = (m) => postMessage(m);
  try {
    const t0 = performance.now();
    const factory = (await import(`/out/egaroucid-${build}.mjs`)).default;
    const mod = await factory();
    const files = ['eval.egev2', 'eval_move_ordering_end.egev', ...(book ? ['book.egbk3'] : [])];
    let bytes = 0;
    mod.FS.mkdirTree('/eg/resources');
    for (const f of files) {
      const buf = new Uint8Array(await (await fetch(`/res/${f}`)).arrayBuffer());
      bytes += buf.length;
      mod.FS.writeFile(`/eg/resources/${f}`, buf);
    }
    const tLoaded = performance.now();
    const ok = mod._eg_init(threads, book ? 1 : 0);
    const tInit = performance.now();
    say({ type: 'init', ok, downloadMs: tLoaded - t0, initMs: tInit - tLoaded, bytes, memory: mod.HEAP32.buffer.byteLength });
    if (ok < 0) return;

    const cells = mod._malloc(256), values = mod._malloc(256), depths = mod._malloc(256), nodes = mod._malloc(8);
    for (const task of tasks) {
      for (const board of task.boards) {
        mod.HEAP32.set(Array.from(board.slice(0, 64), (c) => (c === 'X' ? 0 : c === 'O' ? 1 : -1)), cells >> 2);
        mod.HEAP32.fill(-999, values >> 2, (values >> 2) + 64);
        const t = performance.now();
        mod._eg_values(cells, board[65] === 'X' ? 0 : 1, task.level, values, depths, nodes);
        const ms = performance.now() - t;
        const v = {};
        for (let i = 0; i < 64; i++) { const x = mod.HEAP32[(values >> 2) + i]; if (x !== -999) v[SQ(i)] = x; }
        say({ type: 'search', task: task.name, level: task.level, board, ms, nodes: mod.HEAPF64[nodes >> 3], values: v });
      }
    }
    say({ type: 'done' });
  } catch (e) {
    say({ type: 'error', message: String(e && e.stack || e) });
  }
};
