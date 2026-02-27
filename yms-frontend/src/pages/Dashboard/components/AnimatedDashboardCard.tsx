import { motion } from 'framer-motion';
import type { ReactNode } from 'react';

interface DashboardCardProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  index?: number;
  delay?: number;
}

export function AnimatedDashboardCard({
  title,
  description,
  actions,
  children,
  index = 0,
  delay = 0,
}: DashboardCardProps) {
  return (
    <motion.section
      className="dashCard"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ scale: 1.01, y: -2 }}
      transition={{
        delay: index * 0.1,
        type: 'spring',
        stiffness: 100,
        damping: 15,
      }}
      style={{
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* Glow effect on hover */}
      <motion.div
        className="cardGlowEffect"
        initial={{ opacity: 0, scale: 0.8 }}
        whileHover={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.4, ease: 'easeOut' }}
        style={{
          position: 'absolute',
          top: '-50%',
          left: '-50%',
          width: '200%',
          height: '200%',
          background: 'radial-gradient(circle, rgba(59, 130, 246, 0.08) 0%, transparent 70%)',
          pointerEvents: 'none',
          zIndex: 0,
        }}
      />

      <motion.div
        className="dashCardHeader"
        style={{ position: 'relative', zIndex: 1 }}
      >
        <div>
          <motion.div
            className="dashCardTitle"
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: delay + index * 0.1 + 0.1, duration: 0.3 }}
          >
            {title}
          </motion.div>
          {description ? (
            <motion.div
              className="dashCardDesc"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: delay + index * 0.1 + 0.15, duration: 0.3 }}
            >
              {description}
            </motion.div>
          ) : null}
        </div>
        {actions ? <div className="dashCardActions">{actions}</div> : null}
      </motion.div>

      <motion.div
        className="dashCardBody"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: delay + index * 0.1 + 0.2, duration: 0.3 }}
        style={{ position: 'relative', zIndex: 1 }}
      >
        {children}
      </motion.div>
    </motion.section>
  );
}
