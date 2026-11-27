/* I/O 软件四个层次 + 硬件：请求自上而下，结果自下而上。
   六步：用户层发起 → 设备独立性软件 → 驱动 → 硬件工作 → 中断处理 → 结果逐层返回。 */
import { shell, Player, esc } from './ui.mjs';

const META = {
  course: '操作系统',
  title: 'I/O 软件四层结构',
  desc: '用户层 → 设备独立性软件 → 设备驱动 → 硬件 → 中断处理：请求下行、结果上行，每一层的职责逐步点亮。注意设备独立性软件在驱动之上。'
};

const STEPS = [
  { t: '① 用户层发起请求', d: '用户程序调用 fread() 等库函数；库函数通过系统调用（trap 陷入）从用户态进入内核态。', k: '入口：系统调用是用户程序进入内核 I/O 软件的唯一入口。' },
  { t: '② 设备独立性软件（设备无关软件）', d: '检查参数、把逻辑设备名映射到物理设备、分配缓冲区、做保护，然后调用驱动程序。它完全不碰硬件。', k: '注意层次：设备独立性软件在驱动程序之上（先无关、后驱动）。' },
  { t: '③ 设备驱动程序', d: '唯一真正懂硬件的一层：把抽象命令翻译成寄存器读写，启动设备，然后把自己阻塞等待。', k: '考点：驱动 = 向硬件寄存器写命令、启动设备。' },
  { t: '④ 硬件工作', d: '设备控制器按寄存器命令干活；CPU 转去处理别的进程。设备完成后，控制器向 CPU 发出中断信号。', k: '这就是「I/O 与 CPU 并行工作」的由来。' },
  { t: '⑤ 中断处理程序', d: 'CPU 响应中断：关中断 → 保存断点和现场 → 执行中断服务程序 → 恢复现场 → 开中断并返回。', k: '中断处理程序是 I/O 软件的最底层，直接与硬件打交道。' },
  { t: '⑥ 结果逐层返回', d: '数据已在缓冲区就绪：驱动唤醒进程 → 设备独立性软件完成 I/O → 系统调用返回 → 用户程序拿到数据继续运行。', k: '记忆：自上而下是请求，自下而上是结果。' }
];

const BARS = [
  { y: 20, s: 1, t: '用户层 I/O 软件', d: '库函数 · 用户程序' },
  { y: 76, s: 2, t: '设备独立性软件', d: '系统调用 · 缓冲 · 映射 · 保护' },
  { y: 132, s: 3, t: '设备驱动程序', d: '读写寄存器 · 启动设备' },
  { y: 188, s: 5, t: '中断处理程序', d: '保存现场 · 处理 · 恢复' },
  { y: 244, s: 4, t: '硬件', d: '控制器与设备本身', pul: true }
];

const SVG = `<svg class="ds" viewBox="0 0 720 312" role="img" aria-label="I/O 软件层次结构">
<defs>
<marker id="ds-io-m" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M1 1 L7 4 L1 7 Z" fill="var(--muted)"/></marker>
<marker id="ds-io-b" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M1 1 L7 4 L1 7 Z" fill="var(--green)"/></marker>
</defs>
<text class="ds-ts mid" x="100" y="14">请求 I/O ↓</text>
<text class="ds-ts mid" x="620" y="14">返回结果 ↑</text>
<g data-s="1"><path class="ds-arr" d="M100 24 V276" marker-end="url(#ds-io-m)"/></g>
<g data-s="5"><path class="ds-arr" d="M620 276 V24" marker-end="url(#ds-io-m)"/></g>
${BARS.map(b => `<g data-s="${b.s}"><rect class="ds-node${b.pul ? ' ds-pul' : ''}" x="150" y="${b.y}" width="420" height="44" rx="8"/><text class="ds-th" x="166" y="${b.y + 27}">${b.t}</text><text class="ds-ts endx" x="554" y="${b.y + 27}">${b.d}</text></g>`).join('\n')}
<text class="ds-ts" x="150" y="306">标准层次：驱动在「设备独立性软件」之下、「中断处理程序」之上</text>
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
