import { motion } from 'framer-motion';

type Bar = {
  label: string;
  value: number;
  color: string;
};

function clamp(n: number) {
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

interface BarChartProps {
  bars: Bar[];
  height?: number;
}

export function AnimatedBarChart({ bars, height = 160 }: BarChartProps) {
  const max = Math.max(1, ...bars.map((b) => clamp(b.value)));

  return (
    <motion.div
      className="barChart"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.4 }}
    >
      <div className="barGrid" style={{ height }}>
        {bars.map((b, index) => {
          const v = clamp(b.value);
          const pct = (v / max) * 100;

          return (
            <motion.div
              key={b.label}
              className="barCol"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                delay: index * 0.08,
                duration: 0.4,
                type: 'spring',
                stiffness: 100,
              }}
            >
              <div className="barTrack">
                <motion.div
                  className="barFill"
                  style={{ background: b.color }}
                  initial={{ height: 0 }}
                  animate={{ height: `${pct}%` }}
                  transition={{
                    delay: 0.2 + index * 0.1,
                    duration: 0.8,
                    ease: [0.25, 0.46, 0.45, 0.94],
                  }}
                  whileHover={{
                    filter: 'brightness(1.15)',
                    scale: 1.02,
                  }}
                />
              </div>
              <div className="barMeta">
                <motion.div
                  className="barLabel"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.4 + index * 0.08 }}
                >
                  {b.label}
                </motion.div>
                <motion.div
                  className="barValue"
                  initial={{ opacity: 0, scale: 0.5 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{
                    delay: 0.5 + index * 0.08,
                    type: 'spring',
                    stiffness: 200,
                  }}
                >
                  {v}
                </motion.div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </motion.div>
  );
}
