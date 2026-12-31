import { glyphs, nodes, type ArtifactKind } from "@/data/nodes";

export function Glyph({ kind }: { kind: ArtifactKind }) {
  return (
    <svg viewBox="-9 -9 18 18" className="pipe-glyph" aria-hidden="true">
      <path d={glyphs[kind]} />
    </svg>
  );
}

export function StrokeIcon({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 24 24" className="pipe-stroke" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

export function ToolIcon({ id, mono = false }: { id: string; mono?: boolean }) {
  const { path, color } = nodes[id];
  if (!color) return <StrokeIcon path={path} />;
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill={mono ? "currentColor" : color} d={path} />
    </svg>
  );
}

export function Chevron() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}
