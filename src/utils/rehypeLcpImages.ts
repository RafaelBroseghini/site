type HastNode = {
  type: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
};

/**
 * Sets eager + high-priority loading on the first image in an article (the LCP
 * candidate) and lazy + async decoding on all subsequent images.
 */
export function rehypeLcpImages() {
  return (tree: HastNode) => {
    let seenFirst = false;

    const visit = (node: HastNode) => {
      if (node.type === "element" && node.tagName === "img") {
        node.properties ??= {};
        if (!seenFirst) {
          seenFirst = true;
          node.properties.loading = "eager";
          node.properties.fetchpriority = "high";
          node.properties.decoding = "sync";
        } else {
          node.properties.loading ??= "lazy";
          node.properties.decoding ??= "async";
        }
        node.properties.sizes = "(min-width: 768px) 736px, calc(100vw - 2rem)";
      }
      if (node.children) {
        for (const child of node.children) visit(child);
      }
    };

    visit(tree);
  };
}
