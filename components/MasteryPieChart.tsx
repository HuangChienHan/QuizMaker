"use client";

export default function MasteryPieChart({
  mastered,
  normal,
  size = 112,
}: {
  mastered: number;
  normal: number;
  size?: number;
}) {
  const total = mastered + normal;
  const masteredRatio = total > 0 ? mastered / total : 0;
  const masteredPct = Math.round(masteredRatio * 100);
  const normalPct = total > 0 ? 100 - masteredPct : 0;

  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const masteredArc = circumference * masteredRatio;

  return (
    <div className="mastery-chart-wrap">
      <div
        className="mastery-pie"
        style={{ width: size, height: size }}
        role="img"
        aria-label={`題庫熟悉度：熟練 ${mastered} 題（${masteredPct}%），普通 ${normal} 題（${normalPct}%）`}
      >
        <svg viewBox="0 0 100 100" width={size} height={size}>
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke="var(--line-strong)"
            strokeWidth="18"
          />
          {mastered > 0 && (
            <circle
              cx="50"
              cy="50"
              r={radius}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="18"
              strokeDasharray={`${masteredArc} ${circumference}`}
              transform="rotate(-90 50 50)"
              style={{ transition: "stroke-dasharray 0.35s ease" }}
            />
          )}
        </svg>
        <div className="mastery-pie-center">
          <span className="mastery-pie-pct">{masteredPct}%</span>
          <span className="mastery-pie-label">熟練</span>
        </div>
      </div>

      <div className="mastery-legend">
        <div className="mastery-legend-item">
          <span className="mastery-dot mastered" />
          <span className="mastery-legend-name">熟練</span>
          <strong className="mastery-legend-val">
            {mastered} 題（{masteredPct}%）
          </strong>
        </div>
        <div className="mastery-legend-item">
          <span className="mastery-dot normal" />
          <span className="mastery-legend-name">普通</span>
          <strong className="mastery-legend-val">
            {normal} 題（{normalPct}%）
          </strong>
        </div>
      </div>
    </div>
  );
}
