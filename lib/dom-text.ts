/** DOM helpers that map between character offsets in a rendered document and Range objects. */
export function textNodes(host: HTMLElement) {
  const nodes: { node: Text; start: number }[] = [];
  let total = 0;
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT, { acceptNode: (node) => (node.parentElement?.closest('style,script') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) { nodes.push({ node, start: total }); total += node.length; }
  return { nodes, full: nodes.map((item) => item.node.data).join('') };
}

export function offsetOf(nodes: { node: Text; start: number }[], container: Node, offset: number) {
  const boundary = document.createRange();
  boundary.setStart(container, offset);
  boundary.collapse(true);
  for (const { node, start } of nodes) {
    if (node === container) return start + offset;
    if (boundary.comparePoint(node, node.length) >= 0) return start; // node ends at or after the boundary
  }
  const last = nodes[nodes.length - 1];
  return last ? last.start + last.node.length : 0;
}

export function rangeAt(nodes: { node: Text; start: number }[], from: number, to: number) {
  const range = document.createRange();
  let started = false;
  for (const { node, start } of nodes) {
    const end = start + node.length;
    if (!started && from < end) { range.setStart(node, Math.max(0, from - start)); started = true; }
    if (started && to <= end) { range.setEnd(node, to - start); return range; }
  }
  return started ? range : null;
}

