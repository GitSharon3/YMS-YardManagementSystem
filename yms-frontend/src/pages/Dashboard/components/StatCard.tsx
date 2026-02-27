export function StatCard({
  label,
  value,
  subtitle,
}: {
  label: string;
  value: string | number;
  subtitle?: string;
}) {
  return (
    <div className="dashStatCard">
      <div className="dashStatLabel">{label}</div>
      <div className="dashStatValue">{value}</div>
      {subtitle ? <div className="dashStatSubtitle">{subtitle}</div> : null}
    </div>
  );
}
