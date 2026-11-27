/* 从源码到可执行程序：预处理 → 编译 → 汇编 → 链接。
   四条流水线，文件产物 main.c → main.i → main.s → main.o → 可执行文件随步骤产出。 */
import { shell, Player, esc } from './ui.mjs';

const META = {
  course: '计算机组成原理',
  title: '预处理 · 编译 · 汇编 · 链接',
  desc: 'main.c → main.i → main.s → main.o → 可执行文件：四条流水线逐步推进，产物文件随步骤产出，各自干了什么一目了然。'
};

const STEPS = [
  { t: '① 预处理（gcc -E）', d: '把 #include 的头文件原文展开、替换宏、删掉注释、处理 #if 条件编译。输出 main.i——仍然是纯 C 文本。', k: '特点：不做语法分析，只做文本层面的替换展开。' },
  { t: '② 编译（gcc -S）', d: '词法分析 → 语法分析 → 语义分析 → 中间代码生成 → 优化 → 生成汇编。输出 main.s。语法错误在这一步报。', k: '考点：检查语法错误的是编译阶段，不是预处理。' },
  { t: '③ 汇编（gcc -c）', d: '把汇编指令逐条翻译成机器指令，打包成可重定位目标文件 main.o（内含符号表和重定位表，地址尚未确定）。', k: '考点：.o 里的地址是「相对的」，要等链接才能定。' },
  { t: '④ 链接（ld）', d: '把 main.o、其他 .o 和库文件合并成一个可执行文件。核心做两件事：符号解析（函数/变量属于哪个模块）+ 重定位（确定最终绝对地址）。', k: '考点：静态链接在装入前完成；装入内存运行是「装入」环节的事。' }
];

const ROWS = [
  { y: 24, input: 'main.c', tool: '① 预处理', sub: '展开头文件 · 宏替换', out: 'main.i' },
  { y: 88, input: 'main.i', tool: '② 编译', sub: '语法分析 · 优化 → 汇编', out: 'main.s' },
  { y: 152, input: 'main.s', tool: '③ 汇编', sub: '汇编指令 → 机器指令', out: 'main.o' },
  { y: 216, input: 'main.o + 库', tool: '④ 链接', sub: '符号解析 + 重定位', out: '可执行文件', outTh: true }
];

const SVG = `<svg class="ds" viewBox="0 0 720 272" role="img" aria-label="编译四步骤流水线">
<defs>
<marker id="ds-cm-m" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M1 1 L7 4 L1 7 Z" fill="var(--muted)"/></marker>
<marker id="ds-cm-b" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M1 1 L7 4 L1 7 Z" fill="var(--green)"/></marker>
</defs>
${ROWS.map((r, i) => {
  const y = r.y, m = y + 27, ty = y + 18, sy = y + 37, ay = y + 22;
  const outText = r.outTh
    ? `<text class="ds-th mid" x="525" y="${m}">${r.out}</text>`
    : `<text class="ds-tc mid" x="525" y="${m}">${r.out}</text>`;
  return `<g class="fade" data-s="${i + 1}"><rect class="ds-node" x="40" y="${y}" width="140" height="44" rx="8"/><text class="ds-tc mid" x="110" y="${m}">${r.input}</text></g>
<g class="fade" data-s="${i + 1}"><path class="ds-arr" d="M180 ${ay} H198" marker-end="url(#ds-cm-m)"/></g>
<g data-s="${i + 1}"><rect class="ds-node" x="200" y="${y}" width="190" height="44" rx="8"/><text class="ds-th mid" x="295" y="${ty}">${r.tool}</text><text class="ds-ts mid" x="295" y="${sy}">${r.sub}</text></g>
<g class="fade" data-s="${i + 1}"><path class="ds-arr" d="M390 ${ay} H438" marker-end="url(#ds-cm-m)"/></g>
<g class="fade" data-s="${i + 1}"><rect class="ds-node" x="440" y="${y}" width="170" height="44" rx="8"/>${outText}</g>`;
}).join('\n')}
</svg>`;

export function mount(host, ctx) {
  const o = shell(host, META, ctx.params);
  o.stage.innerHTML = SVG;
  const svg = o.stage.querySelector('svg');
  const player = new Player(o.bar, o.explain, {
    onShow: (s, i) => {
      svg.querySelectorAll('g[data-s]').forEach(g => {
        const n = +g.dataset.s;
        g.classList.toggle('act', n === i + 1);
        g.classList.toggle('done', n < i + 1);
      });
      o.meta.innerHTML = `<span class="ds-key">★ ${esc(s.k)}</span>`;
    }
  });
  player.load(STEPS.map(s => ({ msg: s.d, k: s.k })));
  o.getParams = () => '';
  return { dispose() { player.stop(); } };
}
