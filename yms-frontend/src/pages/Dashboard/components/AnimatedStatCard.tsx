import { motion } from 'framer-motion';

/**
 * AnimatedStatCard - Reusable dashboard card for statistics
 * Shows animated KPI values with hover and entrance effects.
 */

/** Props for the component */
interface StatCardProps {
  label: string;       // Label text
  value: string | number; // Value to display
  subtitle?: string;   // Optional subtitle
  index?: number;      // Animation delay index
}

/** AnimatedStatCard component */
export function AnimatedStatCard({
  label,
  value,
  subtitle,
  index = 0,
}: StatCardProps) {
  const displayValue = value.toString();

  return (
    <motion.div
      className="dashStatCard"
      initial={{ opacity: 0, y: 20 }}   // Fade-in from bottom
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ scale: 1.02, y: -4 }} // Slight hover effect
      transition={{
        delay: index * 0.08,
        type: 'spring',
        stiffness: 100,
        damping: 15,
      }}
      style={{ position: 'relative', cursor: 'pointer' }}
    >
      {/* Glow overlay on hover */}
      <motion.div
        className="cardGlow"
        initial={{ opacity: 0 }}
        whileHover={{ opacity: 1 }}
        transition={{ duration: 0.3 }}
      />

      <div className="dashStatLabel">{label}</div>

      <motion.div
        className="dashStatValue"
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{
          type: 'spring',
          stiffness: 100,
          damping: 15,
          delay: index * 0.08 + 0.1,
        }}
      >
        {displayValue}
      </motion.div>

      {subtitle ? <div className="dashStatSubtitle">{subtitle}</div> : null}
    </motion.div>
  );
}
