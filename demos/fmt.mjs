/* 磁盘装系统四部曲：物理格式化 → 分区 → 逻辑格式化 → 安装 OS。
   盘片示意随步骤演变：划扇区格 → 划 C:/D: 边界 → 建 DBR/FAT/根目录 → 写入 OS 文件。 */
import { shell, Player, esc } from './ui.mjs';

const META = {
  course: '操作系统',
  title: '磁盘格式化与装机',
  desc: '物理格式化 → 分区 → 逻辑格式化 → 安装 OS：盘片随步骤演变，DBR / FAT / 根目录逐个出现，顺序是考试必背。'
};

const STEPS = [
  { t: '① 物理格式化（低级格式化）', d: '把空白盘片划分成一个个磁道和扇区（每扇区 512B），并用备用扇区替换坏扇区。此时只有「格子」，还存不了任何文件。', k: '考点：低级格式化 = 划分磁道扇区，一般由厂家完成。' },
  { t: '② 分区', d: '在磁盘最前面的 MBR 里写 64B 分区表，把磁盘划成 C:、D: 等分区，并指定其中一个为活动分区。分区只是划边界，各分区内部仍是「生」的。', k: '考点：分区表存在 MBR 中；活动分区标志 0x80。' },
  { t: '③ 逻辑格式化（高级格式化）', d: '在每个分区内建立文件系统：DBR 引导扇区、FAT／位示图等空闲空间管理结构、根目录。到这一步才能按「文件名」存取数据。', k: '考点：逻辑格式化 = 建文件系统（DBR、FAT、根目录）。' },
  { t: '④ 安装操作系统', d: '把内核、系统文件和启动管理器写进活动分区的数据区。下次开机：PBR → 启动管理器 → 内核这条链就通了。', k: '四步顺序必背：物理格式化 → 分区 → 逻辑格式化 → 装系统。' }
];

const SVG = `<svg class="ds" viewBox="0 0 720 236" role="img" aria-label="磁盘格式化分区安装流程">
<defs>
<marker id="ds-fm-m" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M1 1 L7 4 L1 7 Z" fill="var(--muted)"/></marker>
<marker id="ds-fm-b" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M1 1 L7 4 L1 7 Z" fill="var(--green)"/></marker>
</defs>
<g data-s="1"><rect class="ds-node" x="50" y="32" width="140" height="46" rx="8"/><text class="ds-th mid" x="120" y="53">物理格式化</text><text class="ds-ts mid" x="120" y="71">划分磁道与扇区</text></g>
<g data-s="2"><rect class="ds-node" x="210" y="32" width="140" height="46" rx="8"/><text class="ds-th mid" x="280" y="53">分区</text><text class="ds-ts mid" x="280" y="71">MBR 建分区表</text></g>
<g data-s="3"><rect class="ds-node" x="370" y="32" width="140" height="46" rx="8"/><text class="ds-th mid" x="440" y="53">逻辑格式化</text><text class="ds-ts mid" x="440" y="71">建文件系统</text></g>
<g data-s="4"><rect class="ds-node" x="530" y="32" width="140" height="46" rx="8"/><text class="ds-th mid" x="600" y="53">安装操作系统</text><text class="ds-ts mid" x="600" y="71">写入内核启动管理器</text></g>
<g data-s="2"><path class="ds-arr" d="M190 55 H210" marker-end="url(#ds-fm-m)"/></g>
<g data-s="3"><path class="ds-arr" d="M350 55 H370" marker-end="url(#ds-fm-m)"/></g>
<g data-s="4"><path class="ds-arr" d="M510 55 H530" marker-end="url(#ds-fm-m)"/></g>
<text class="ds-ts" x="50" y="102">磁盘（俯视示意）</text>
<rect x="50" y="108" width="620" height="92" rx="8" fill="var(--card)" stroke="var(--line)"/>
<g data-s="1">
<line class="ds-grid" x1="81" y1="108" x2="81" y2="200"/><line class="ds-grid" x1="112" y1="108" x2="112" y2="200"/><line class="ds-grid" x1="143" y1="108" x2="143" y2="200"/><line class="ds-grid" x1="174" y1="108" x2="174" y2="200"/><line class="ds-grid" x1="205" y1="108" x2="205" y2="200"/><line class="ds-grid" x1="236" y1="108" x2="236" y2="200"/><line class="ds-grid" x1="267" y1="108" x2="267" y2="200"/><line class="ds-grid" x1="298" y1="108" x2="298" y2="200"/><line class="ds-grid" x1="329" y1="108" x2="329" y2="200"/><line class="ds-grid" x1="360" y1="108" x2="360" y2="200"/><line class="ds-grid" x1="391" y1="108" x2="391" y2="200"/><line class="ds-grid" x1="422" y1="108" x2="422" y2="200"/><line class="ds-grid" x1="453" y1="108" x2="453" y2="200"/><line class="ds-grid" x1="484" y1="108" x2="484" y2="200"/><line class="ds-grid" x1="515" y1="108" x2="515" y2="200"/><line class="ds-grid" x1="546" y1="108" x2="546" y2="200"/><line class="ds-grid" x1="577" y1="108" x2="577" y2="200"/><line class="ds-grid" x1="608" y1="108" x2="608" y2="200"/><line class="ds-grid" x1="639" y1="108" x2="639" y2="200"/>
<line class="ds-grid" x1="50" y1="139" x2="670" y2="139"/><line class="ds-grid" x1="50" y1="170" x2="670" y2="170"/>
</g>
<g class="vanish" data-s="1"><text class="ds-ts mid" x="360" y="158">磁道 × 扇区（每扇区 512B）</text></g>
<g class="fade" data-s="2">
<rect class="ds-out" x="50" y="108" width="372" height="92" rx="8"/>
<rect class="ds-out" x="422" y="108" width="248" height="92" rx="8"/>
<text class="ds-th" x="66" y="130">C:（活动分区）</text>
<text class="ds-th" x="438" y="130">D:</text>
</g>
<g class="fade" data-s="3">
<rect class="ds-node" x="62" y="146" width="64" height="40" rx="6"/><text class="ds-ts mid" x="94" y="170">DBR</text>
<rect class="ds-node" x="134" y="146" width="110" height="40" rx="6"/><text class="ds-ts mid" x="189" y="170">FAT / 位示图</text>
<rect class="ds-node" x="252" y="146" width="84" height="40" rx="6"/><text class="ds-ts mid" x="294" y="170">根目录</text>
<rect class="ds-node" x="344" y="146" width="66" height="40" rx="6"/><text class="ds-ts mid" x="377" y="170">数据区</text>
</g>
<g class="fade" data-s="4">
<rect class="ds-node" x="344" y="146" width="66" height="40" rx="6"/><text class="ds-th mid" x="377" y="170">OS 文件</text>
</g>
<text class="ds-ts" x="50" y="224">必背顺序：物理格式化 → 分区 → 逻辑格式化 → 安装 OS（OS 装在活动分区）</text>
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
