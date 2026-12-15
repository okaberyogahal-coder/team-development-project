'use client';

import type { Suggestion } from '../../../server/ai-navi/types';

type Props = {
  historyCount: number;
  interestCount: number;
  materialCount: number;
  pending: boolean;
  thinkingStep: number;
  suggestions: Suggestion[] | null;
  activeIndex: number | null;
  onSelectSuggestion?: (index: number) => void;
  compact?: boolean;
};

const SOURCE_NODES = [
  { id: 'history', label: '学習履歴', y: 42, color: '#1f9d6b' },
  { id: 'interest', label: '登録した関心', y: 108, color: '#1b6ee0' },
  { id: 'popularity', label: 'みんなの注目', y: 174, color: '#cc4b7e' },
] as const;

const BASIS_COLOR: Record<Suggestion['basis'], string> = {
  history: '#1f9d6b',
  interest: '#1b6ee0',
  popularity: '#cc4b7e',
};

const BASIS_Y: Record<Suggestion['basis'], number> = {
  history: 42,
  interest: 108,
  popularity: 174,
};

function shortLabel(text: string, max = 10) {
  const chars = [...text.trim()];
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : text;
}

export function ThoughtConstellation({
  historyCount,
  interestCount,
  materialCount,
  pending,
  thinkingStep,
  suggestions,
  activeIndex,
  onSelectSuggestion,
  compact = false,
}: Props) {
  const counts = {
    history: `${historyCount}件`,
    interest: `${interestCount}件`,
    popularity: `教材${materialCount}件`,
  };

  const targetCount = suggestions?.length ? Math.min(suggestions.length, 4) : 3;
  const targetYs =
    targetCount === 1
      ? [108]
      : targetCount === 2
        ? [72, 144]
        : targetCount === 3
          ? [44, 108, 172]
          : [34, 83, 133, 182];

  const statusText = pending
    ? thinkingStep === 0
      ? '学習記録と関心を集計しています'
      : thinkingStep === 1
        ? '公開教材との関連を探しています'
        : '提案をまとめています'
    : suggestions && suggestions.length > 0
      ? `${suggestions.length}件の提案を表示しています`
      : '学習履歴・関心・人気から、次のテーマを導きます';

  return (
    <section
      className={`melife-constellation${compact ? ' is-compact' : ''}${pending ? ' is-thinking' : ''}${suggestions?.length ? ' is-resolved' : ''}`}
      aria-label="AI未来ナビの提案マップ"
    >
      <div className="melife-constellation-head">
        <span className="melife-constellation-badge">提案マップ</span>
        <span className="melife-constellation-status">{statusText}</span>
      </div>

      <svg
        className="melife-constellation-svg"
        viewBox="0 0 640 216"
        role="img"
        aria-label="学習履歴・関心・人気データからAI未来ナビがテーマ提案を導く図"
      >
        {/* Subtle structural guide rings */}
        <g className="melife-constellation-bg" aria-hidden="true">
          <circle cx="316" cy="108" r="72" fill="none" className="melife-constellation-ring" strokeDasharray="3 5" />
          <circle cx="316" cy="108" r="42" fill="none" className="melife-constellation-ring" />
        </g>

        {/* Left source paths -> center hub */}
        {SOURCE_NODES.map((node, i) => {
          const highlighted =
            pending ||
            (suggestions?.some(
              (s, idx) =>
                s.basis === node.id && (activeIndex === null || activeIndex === idx),
            ) ?? false);
          return (
            <path
              key={node.id}
              d={`M 148 ${node.y} C 218 ${node.y}, 242 108, 316 108`}
              fill="none"
              stroke={node.color}
              strokeOpacity={highlighted ? 0.72 : 0.22}
              strokeWidth={highlighted ? 2 : 1.25}
              className={`melife-constellation-line${pending ? ' is-flowing' : ''}`}
              style={{ animationDelay: `${i * 180}ms` }}
            />
          );
        })}

        {/* Center hub -> right suggestion paths */}
        {targetYs.map((y, idx) => {
          const item = suggestions?.[idx];
          const color = item ? BASIS_COLOR[item.basis] : '#6c8eb5';
          const isSelected = activeIndex === idx;
          const active = pending ? thinkingStep >= Math.min(idx, 2) : Boolean(item);
          return (
            <path
              key={`beam-${idx}`}
              d={`M 316 108 C 390 108, 412 ${y}, 484 ${y}`}
              fill="none"
              stroke={color}
              strokeOpacity={isSelected ? 0.95 : active ? 0.68 : 0.2}
              strokeWidth={isSelected ? 2.6 : active ? 1.85 : 1.2}
              className={`melife-constellation-line${pending ? ' is-flowing' : ''}`}
              style={{ animationDelay: `${(idx + 1) * 160}ms` }}
            />
          );
        })}

        {/* Highlight exact source->hub arc for hovered/selected suggestion */}
        {activeIndex !== null && suggestions?.[activeIndex] && (
          <path
            d={`M 148 ${BASIS_Y[suggestions[activeIndex].basis]} C 218 ${BASIS_Y[suggestions[activeIndex].basis]}, 242 108, 316 108`}
            fill="none"
            stroke={BASIS_COLOR[suggestions[activeIndex].basis]}
            strokeOpacity="0.95"
            strokeWidth="2.6"
          />
        )}

        {/* Left source nodes */}
        {SOURCE_NODES.map(node => (
          <g key={node.id} transform={`translate(148, ${node.y})`}>
            <circle r="9.5" fill={node.color} opacity="0.16" />
            <circle r="4.5" fill={node.color} />
            <text x="-15" y="-2" textAnchor="end" className="melife-constellation-node-title">
              {node.label}
            </text>
            <text x="-15" y="13" textAnchor="end" className="melife-constellation-node-meta">
              {counts[node.id]}
            </text>
          </g>
        ))}

        {/* Center AI hub */}
        <g transform="translate(316, 108)" className="melife-constellation-core">
          <circle r="22" className="melife-constellation-core-disc" strokeWidth="1.5" />
          <path
            d="M 0 -8.5 L 2 -2 L 8.5 0 L 2 2 L 0 8.5 L -2 2 L -8.5 0 L -2 -2 Z"
            className="melife-constellation-core-mark"
          />
          <text y="36" textAnchor="middle" className="melife-constellation-core-label">
            AI 未来ナビ
          </text>
        </g>

        {/* Right destination nodes */}
        {targetYs.map((y, idx) => {
          const item = suggestions?.[idx];
          const color = item ? BASIS_COLOR[item.basis] : '#8da7c4';
          const isSelected = activeIndex === idx;
          return (
            <g
              key={`target-${idx}`}
              transform={`translate(484, ${y})`}
              className={`melife-constellation-target${item ? ' is-clickable' : ''}${isSelected ? ' is-selected' : ''}`}
              onClick={item ? () => onSelectSuggestion?.(idx) : undefined}
              onKeyDown={
                item
                  ? e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectSuggestion?.(idx);
                      }
                    }
                  : undefined
              }
              tabIndex={item ? 0 : undefined}
              role={item ? 'button' : undefined}
              aria-label={item ? `提案 ${idx + 1}: ${item.theme}` : undefined}
            >
              <circle r={isSelected ? 13 : 9.5} fill={color} opacity={item ? 0.22 : 0.12} />
              <circle
                r={isSelected ? 5.8 : 4.5}
                fill={item ? color : 'transparent'}
                stroke={color}
                strokeWidth={item ? (isSelected ? 2 : 1.2) : 1.5}
              />
              <text x="15" y="-2" textAnchor="start" className="melife-constellation-node-title">
                {item ? shortLabel(item.theme, compact ? 8 : 10) : `テーマ候補 ${idx + 1}`}
              </text>
              <text x="15" y="13" textAnchor="start" className="melife-constellation-node-meta">
                {item ? `#${idx + 1} 該当カードへ` : pending ? '探索中…' : '待機中'}
              </text>
            </g>
          );
        })}
      </svg>
    </section>
  );
}
