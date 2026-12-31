import {
  CLOUD,
  CLOUD_API,
  GLOBE_ICON,
  KUBERNETES,
  PEOPLE_ICON,
} from "@/data/nodes";
import { clusterForUsers, isInternet, isSink, isTeam } from "@/data/pipeline";
import { StrokeIcon, ToolIcon } from "../icons";

export function NodeIcon({ id }: { id: string }) {
  if (isInternet(id)) return <StrokeIcon path={GLOBE_ICON} />;
  if (isTeam(id) || clusterForUsers(id))
    return <StrokeIcon path={PEOPLE_ICON} />;
  if (id === CLOUD) return <ToolIcon id={CLOUD_API} />;
  return <ToolIcon id={isSink(id) ? KUBERNETES : id} />;
}

type ButtonProps = {
  label: string;
  onClick: () => void;
  className?: string;
  title?: string;
};

function IconButton({
  label,
  onClick,
  className = "",
  title,
  path,
}: ButtonProps & { path: string }) {
  return (
    <button
      type="button"
      className={`pipe-toggle ${className}`.trim()}
      aria-label={label}
      title={title}
      onClick={onClick}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={path} />
      </svg>
    </button>
  );
}

export const CloseButton = (props: ButtonProps) => (
  <IconButton {...props} path="M6 6l12 12M18 6L6 18" />
);

export const PlayButton = ({
  playing,
  ...props
}: ButtonProps & { playing: boolean }) => (
  <IconButton
    {...props}
    path={playing ? "M9 6v12M15 6v12" : "M8 5l11 7-11 7z"}
  />
);

export type AlertInfo = { text: string; level: "warn" | "crit" };

export const AlertBanner = ({ alert }: { alert: AlertInfo }) => (
  <p className={`cv-banner alert-${alert.level}`} role="status">
    {alert.level === "crit" ? "Critical" : "Warning"}: {alert.text}
  </p>
);
