export function Badge({ value }: { value: string }) {
  const v = (value ?? '').trim();
  const bg = colorFor(v);

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        height: 24,
        padding: '0 0.55rem',
        borderRadius: 999,
        border: '1px solid rgba(15, 23, 42, 0.10)',
        background: bg,
        color: 'rgba(15, 23, 42, 0.86)',
        fontSize: 12,
        fontWeight: 850,
        letterSpacing: '0.01em',
        whiteSpace: 'nowrap',
      }}
    >
      {v || '—'}
    </span>
  );
}

function colorFor(v: string) {
  const key = v.replace(/[\s_-]+/g, '').toLowerCase();

  if (
    key.includes('critical') ||
    key.includes('cancelled') ||
    key.includes('rejected') ||
    key.includes('failed') ||
    key.includes('denied')
  )
    return 'rgba(239, 68, 68, 0.12)';
  if (key.includes('completed') || key.includes('approved') || key.includes('allowed')) return 'rgba(34, 197, 94, 0.12)';
  if (key.includes('scheduled') || key.includes('normal') || key.includes('available')) return 'rgba(37, 99, 235, 0.10)';
  if (key.includes('checkedin') || key.includes('processing') || key.includes('occupied')) return 'rgba(245, 158, 11, 0.14)';
  if (key.includes('maintenance') || key.includes('viewonly')) return 'rgba(148, 163, 184, 0.25)';

  return 'rgba(15, 23, 42, 0.06)';
}
