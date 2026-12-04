// Responsive values. A kit may have breakpoints (desktop, tablet, phone),
// widest first, the first being the base. A node's base value stays where it
// is (`attributes.padding`); another breakpoint's is in `node.responsive`,
// by breakpoint and field key:
//
//   { attributes: { padding: "80px" }, responsive: { phone: { "attributes.padding": "32px" } } }
//
// A breakpoint without a value of its own takes the next wider one's. A value
// is there when its key is, so "" and false are values too; only resetAt
// removes one. A kit without breakpoints has none of this.
//
// A kit may say a field starts again at a breakpoint, `startsAt: { "<field
// key>": { "<breakpoint>": value } }`: there, without a value of its own, it
// takes that value instead of the wider breakpoint's, and narrower ones then
// take it from there as usual (a site's columns, one per row on a phone).

import { find, getValue, setValue } from "tess_edit/core/document"

// The kit's breakpoints, widest first
export function breakpointsOf(kit) {
  return kit?.breakpoints || []
}

// The key of the base breakpoint, or null for a kit without any
export function baseBreakpoint(kit) {
  return breakpointsOf(kit)[0]?.key || null
}

// Whether the node has a value of its own at this breakpoint
export function hasOverride(node, key, breakpoint) {
  return Object.hasOwn(node?.responsive?.[breakpoint] || {}, key)
}

// The value at a breakpoint: the nearest override there or at a wider one
// (or the kit's startsAt value where it starts again), else the base value
export function valueAt(node, key, breakpoint, kit) {
  return cascade(node, key, breakpoint, kit, 0)
}

// What the value at a breakpoint would be without its own override
export function inheritedAt(node, key, breakpoint, kit) {
  return cascade(node, key, breakpoint, kit, 1)
}

// skip: leave out the breakpoint's own override (but not where it starts again)
function cascade(node, key, breakpoint, kit, skip) {
  const keys = breakpointsOf(kit).map((entry) => entry.key)
  const index = keys.indexOf(breakpoint)
  const starts = kit?.startsAt?.[key] || {}
  for (let at = index; at > 0; at--) {
    if (!(skip && at === index) && hasOverride(node, key, keys[at])) return node.responsive[keys[at]][key]
    if (Object.hasOwn(starts, keys[at])) return starts[keys[at]]
  }
  return getValue(node, key)
}

// Sets a value at a breakpoint: the base (or none) writes the field itself,
// another breakpoint its override, even an empty one; a breakpoint the kit
// doesn't have writes nothing
export function setValueAt(doc, id, key, breakpoint, value, kit) {
  const keys = breakpointsOf(kit).map((entry) => entry.key)
  const index = keys.indexOf(breakpoint)
  if (!breakpoint || !keys.length || index === 0) return setValue(doc, id, key, value)
  if (index < 0) return
  const hit = find(doc, id)
  if (!hit) return
  hit.node.responsive ||= {}
  hit.node.responsive[breakpoint] ||= {}
  hit.node.responsive[breakpoint][key] = value
}

// Removes a breakpoint's own value, so it inherits again, and what that leaves empty
export function resetAt(doc, id, key, breakpoint) {
  const node = find(doc, id)?.node
  if (!node?.responsive?.[breakpoint]) return
  delete node.responsive[breakpoint][key]
  if (!Object.keys(node.responsive[breakpoint]).length) delete node.responsive[breakpoint]
  if (!Object.keys(node.responsive).length) delete node.responsive
}

// What a document may keep of `responsive`: its kit's breakpoints but the
// base, each an object of field keys
export function normalizeResponsive(node, kit) {
  const allowed = breakpointsOf(kit).slice(1).map((entry) => entry.key)
  const given = node.responsive
  delete node.responsive
  if (!given || typeof given !== "object" || Array.isArray(given)) return
  const kept = {}
  for (const breakpoint of allowed) {
    const values = given[breakpoint]
    if (values && typeof values === "object" && !Array.isArray(values) && Object.keys(values).length) kept[breakpoint] = values
  }
  if (Object.keys(kept).length) node.responsive = kept
}
