import { motion } from 'framer-motion';

type Segment = {
  label: string;
  value: number;
  color: string;
};

function clamp(n: number) {
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

interface DonutChartProps {
  segments: Segment[];
  size?: number;
  thickness?: number;
}

export function AnimatedDonutChart({
  segments,
  size = 168,
  thickness = 18,
}: DonutChartProps) {
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;

  const total = segments.reduce((acc, s) => acc + clamp(s.value), 0);

  // Calculate segment positions
  let offset = 0;
  const segmentData = segments.map((s) => {
    const value = clamp(s.value);
    const len = total > 0 ? (value / total) * c : 0;
    const startOffset = offset;
    offset += len;
    return {
      ...s,
      value,
      length: len,
      startOffset,
    };
  });

  return (
    <div className="donutWrap">
      <motion.svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="donut"
        initial={{ opacity: 0, rotate: -90 }}
        animate={{ opacity: 1, rotate: 0 }}
        transition={{ duration: 0.6, ease: 'easeOut' }}
      >
        {/* Background circle */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="rgba(15, 23, 42, 0.06)"
          strokeWidth={thickness}
        />

        {/* Animated segments */}
        {total > 0 &&
          segmentData.map((s, index) => (
            <motion.circle
              key={s.label}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={s.color}
              strokeWidth={thickness}
              strokeLinecap="round"
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
              initial={{
                strokeDasharray: `0 ${c}`,
                strokeDashoffset: 0,
              }}
              animate={{
                strokeDasharray: `${s.length} ${c - s.length}`,
                strokeDashoffset: -s.startOffset,
              }}
              transition={{
                duration: 1.2,
                delay: index * 0.15,
                ease: [0.25, 0.46, 0.45, 0.94], // Custom bezier for smooth animation
              }}
            />
          ))}

        {/* Center text with animation */}
        <motion.text
          x="50%"
          y="50%"
          textAnchor="middle"
          dominantBaseline="central"
          className="donutCenter"
          initial={{ opacity: 0, scale: 0.5 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.5, duration: 0.4, type: 'spring' }}
        >
          {total}
        </motion.text>
        <motion.text
          x="50%"
          y="58%"
          textAnchor="middle"
          dominantBaseline="hanging"
          className="donutCenterSub"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.7, duration: 0.3 }}
        >
          total
        </motion.text>
      </motion.svg>

      {/* Legend with staggered animation */}
      <div className="donutLegend">
        {segments.map((s, index) => (
          <motion.div
            key={s.label}
            className="legendRow"
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{
              delay: 0.8 + index * 0.1,
              duration: 0.3,
              type: 'spring',
              stiffness: 100,
            }}
          >
            <motion.span
              className="legendDot"
              style={{ background: s.color }}
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{
                delay: 0.9 + index * 0.1,
                type: 'spring',
                stiffness: 200,
              }}
            />
            <span className="legendLabel">{s.label}</span>
            <motion.span
              className="legendValue"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 1 + index * 0.1 }}
            >
              {clamp(s.value)}
            </motion.span>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
