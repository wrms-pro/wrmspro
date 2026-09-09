export const typeColors: Record<string, string> = {
  maintenance: "bg-info/10 text-info border-info/20",
  repair: "bg-destructive/10 text-destructive-text border-destructive/20",
  upgrade: "bg-success/10 text-success border-success/20",
  inspection: "bg-warning/10 text-warning border-warning/20",
};

export const statusColors: Record<string, string> = {
  pending: "bg-warning/10 text-warning border-warning/20",
  "in-progress": "bg-info/10 text-info border-info/20",
  "waiting-parts": "bg-warning/10 text-warning border-warning/20",
  completed: "bg-success/10 text-success border-success/20",
};
