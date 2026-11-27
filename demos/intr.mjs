/* 中断处理全过程：请求 → 判优 → 响应 → 保护现场 → 服务 → 恢复返回。
   硬件（中断隐指令）与软件（中断服务程序）的分界是核心考点。 */
import { shell, Player, esc } from './ui.mjs';

const META = {
  course: '计算机组成原理',
  title: '中断处理全过程',
  desc: '请求 → 判优 → 响应（中断隐指令三件事）→ 保护现场 → 服务 → 恢复返回：硬件三步、软件三步，分界一目了然。'
};

const STEPS = [
  { t: '① 中断请求', d: '设备完成、出错或 CPU 执行到特定指令时发出请求。NMI 非屏蔽中断必须响应；INTR 可屏蔽中断受 IF 标志位控制。', k: 'CPU 只在每条指令执行周期末尾才采样中断请求。' },
  { t: '② 中断判优', d: '多个请求同时到达，排队器按优先级选出一个先响应；也可以用中断屏蔽字动态调整优先级。', k: '考点：屏蔽字可以动态改变响应优先级。' },
  { t: '③ 中断响应（中断隐指令）', d: 'CPU 决定响应后，由硬件自动完成三件事：关中断、保存断点（PC 和 PSW）、按向量地址引出中断服务程序入口。', k: '考点：中断隐指令不是指令，是硬件自动完成的，对应下方三个胶囊。' },
  { t: '④ 保护现场', d: '进入中断服务程序后，先压栈保存通用寄存器等内容，防止破坏被中断程序的运行状态。', k: '分界点：断点（PC/PSW）是硬件存的；现场（通用寄存器）是软件存的。' },
  { t: '⑤ 执行中断服务程序', d: '真正处理事件：读数据、处理错误、给设备回命令等。若允许中断嵌套，更高优先级的中断可以插队。', k: '服务程序执行完毕才能恢复现场。' },
  { t: '⑥ 恢复现场 · 开中断 · 中断返回', d: '恢复寄存器 → 开中断（允许新中断进来）→ 执行中断返回指令 iret，弹出断点，回到被打断处继续执行原程序。', k: '顺序必背：请求 → 判优 → 响应 → 保护现场 → 服务 → 恢复返回。' }
];

const BOXES = [
  { x: 80, y: 24, s: 1, t: '① 中断请求', d: 'INTR / NMI 请求信号' },
  { x: 80, y: 88, s: 2, t: '② 中断判优', d: '排队选最高优先级' },
  { x: 80, y: 152, s: 3, t: '③ 中断响应', d: '硬件自动做三件事' },
  { x: 400, y: 24, s: 4, t: '④ 保护现场', d: '压栈保存通用寄存器' },
  { x: 400, y: 88, s: 5, t: '⑤ 执行中断服务程序', d: '处理本次事件' },
  { x: 400, y: 152, s: 6, t: '⑥ 恢复现场 · 返回', d: '开中断 · iret 弹出断点' }
];

const SVG = `<svg class="ds" viewBox="0 0 720 300" role="img" aria-label="中断处理流程分步动画">
<defs>
<marker id="ds-im-m" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M1 1 L7 4 L1 7 Z" fill="var(--muted)"/></marker>
<marker id="ds-im-b" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M1 1 L7 4 L1 7 Z" fill="var(--green)"/></marker>
</defs>
${BOXES.map(b => `<g data-s="${b.s}"><rect class="ds-node" x="${b.x}" y="${b.y}" width="240" height="44" rx="8"/><text class="ds-th" x="${b.x + 16}" y="${b.y + 18}">${b.t}</text><text class="ds-ts" x="${b.x + 16}" y="${b.y + 37}">${b.d}</text></g>`).join('\n')}
<g data-s="2"><path class="ds-arr" d="M200 68 V86" marker-end="url(#ds-im-m)"/></g>
<g data-s="3"><path class="ds-arr" d="M200 132 V150" marker-end="url(#ds-im-m)"/></g>
<g data-s="4"><path class="ds-arr" d="M320 174 C356 174 356 46 396 46" marker-end="url(#ds-im-m)"/></g>
<g data-s="5"><path class="ds-arr" d="M520 68 V86" marker-end="url(#ds-im-m)"/></g>
<g data-s="6"><path class="ds-arr" d="M520 132 V150" marker-end="url(#ds-im-m)"/></g>
<g class="fade" data-s="3">
<path class="ds-lead" d="M200 196 V224"/>
<rect class="ds-node" x="80" y="228" width="68" height="30" rx="15"/><text class="ds-ts mid" x="114" y="248">关中断</text>
<rect class="ds-node" x="156" y="228" width="68" height="30" rx="15"/><text class="ds-ts mid" x="190" y="248">保存断点</text>
<rect class="ds-node" x="232" y="228" width="68" height="30" rx="15"/><text class="ds-ts mid" x="266" y="248">引出入口</text>
</g>
<text class="ds-ts" x="80" y="284">①②③ 由硬件自动完成（中断隐指令）</text>
<text class="ds-ts" x="400" y="222">④⑤⑥ 由中断服务程序（软件）完成</text>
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
