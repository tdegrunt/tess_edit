// The document is a plain JSON tree:
//   { id, type, attributes: {}, data: {}, children: [] }
// `attributes` hold a block's styling, named after CSS properties and
// MJML's attributes (each kit maps them onto its own output), `data` holds everything else
// (rich text, Liquid expressions, link lists). A block copied from elsewhere,
// such as a host's reusable content, may also have `origin`: the id of the
// block it is a copy of (see renumber). All functions here are pure apart
// from the mutating helpers, which change the tree they are given in place.

import { getBlock, getKit, kitOf, paletteItem, typesForRoles } from "tess_edit/core/registry"
import { normalizeResponsive } from "tess_edit/core/responsive"

export const VERSION = 1

export function uid() {
  return "b" + Math.random().toString(36).slice(2, 9)
}

export function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

// Builds a node of `type` with the block's defaults, in a kit those it has
// there (extendBlock's defaults); `overrides` are merged in.
export function createNode(type, overrides = {}, kit = null) {
  const definition = getBlock(type)
  if (!definition) throw new Error(`Unknown block type: ${type}`)
  const own = definition.defaults ? definition.defaults() : {}
  const defaults = definition.kitDefaults?.[kit] ? definition.kitDefaults[kit](own) : own
  return {
    id: uid(),
    type,
    attributes: { ...(defaults.attributes || {}), ...(overrides.attributes || {}) },
    data: { ...(defaults.data || {}), ...(overrides.data || {}) },
    children: overrides.children || defaults.children || []
  }
}

// An empty document of a kit (see core/registry.js)
export function createDocument(kit) {
  const definition = getKit(kit)
  if (!definition) throw new Error(`Unknown kit: ${kit}`)
  return { version: VERSION, ...createNode(definition.root) }
}

// Calls fn(node, parent, index, depth) for every node, depth first.
export function walk(node, fn, parent = null, index = 0, depth = 0) {
  if (fn(node, parent, index, depth) === false) return
  ;(node.children || []).forEach((child, i) => walk(child, fn, node, i, depth + 1))
}

export function find(doc, id) {
  let result = null
  walk(doc, (node, parent, index) => {
    if (result) return false
    if (node.id === id) {
      result = { node, parent, index }
      return false
    }
  })
  return result
}

// Ancestors of `id`, nearest first (not including the node itself).
export function ancestors(doc, id) {
  const path = []
  const visit = (node, trail) => {
    if (node.id === id) {
      path.push(...trail.slice().reverse())
      return true
    }
    return (node.children || []).some((child) => visit(child, [...trail, node]))
  }
  visit(doc, [])
  return path
}

export function isDescendant(doc, ancestorId, id) {
  return ancestors(doc, id).some((node) => node.id === ancestorId)
}

// The roles that may be placed directly inside the node with `parentId`.
// Loop and Condition ("inherit") are transparent: they accept what their
// nearest other ancestor accepts, except columns.
export function acceptedRoles(doc, parentId) {
  const hit = find(doc, parentId)
  if (!hit) return []
  const accepts = getBlock(hit.node.type)?.accepts
  if (accepts !== "inherit") return accepts || []
  const owner = ancestors(doc, parentId).find((node) => getBlock(node.type)?.accepts !== "inherit")
  return (owner ? getBlock(owner.type).accepts : getBlock(doc.type).accepts).filter((role) => role !== "column")
}

// The block types of the document's kit that may be placed directly inside
// the node with `parentId`. A block that is `unique`, such as the Content
// block, can't be added when the document has one, but it can be moved.
export function accepted(doc, parentId, { moving = false } = {}) {
  const types = typesForRoles(acceptedRoles(doc, parentId), kitOf(doc)?.key)
  return moving ? types : types.filter((type) => !getBlock(type).unique || !findType(doc, type))
}

// The first node of a type, depth first
export function findType(doc, type) {
  let result = null
  walk(doc, (node) => {
    if (result) return false
    if (node.type === type) result = node
  })
  return result
}

// The first type that keeps a node from going inside `parentId`, where the
// types in `allowed` can go, or null when it fits: the node's own, or for a
// container that takes what its parent takes ("inherit"), one of its children's.
export function misfit(node, allowed) {
  if (!allowed.includes(node.type)) return node.type
  if (getBlock(node.type)?.accepts !== "inherit") return null
  return node.children.find((child) => !allowed.includes(child.type))?.type || null
}

export function canInsert(doc, parentId, type) {
  return accepted(doc, parentId).includes(type)
}

// Whether children of `parentId` flow horizontally (columns in a section).
export function isHorizontal(doc, parentId) {
  const hit = find(doc, parentId)
  return hit ? !!getBlock(hit.node.type)?.horizontal : false
}

// Gives a node and all of its descendants fresh ids, for duplicating and
// pasting. The copy is new content, so it has no origin; with `origin` each
// block's origin is the id of the block it is a copy of instead.
export function renumber(node, { origin = false } = {}) {
  const copy = clone(node)
  walk(copy, (n) => {
    if (origin) n.origin = n.id
    else delete n.origin
    n.id = uid()
  })
  return copy
}

export function insert(doc, parentId, index, node) {
  const hit = find(doc, parentId)
  if (!hit) throw new Error(`No node ${parentId}`)
  hit.node.children ||= []
  const at = Math.max(0, Math.min(index ?? hit.node.children.length, hit.node.children.length))
  hit.node.children.splice(at, 0, node)
  return node
}

export function remove(doc, id) {
  const hit = find(doc, id)
  if (!hit || !hit.parent) return null
  hit.parent.children.splice(hit.index, 1)
  return hit
}

// Moves node `id` to position `index` in `parentId`. `index` is counted in the
// target's children as they are before the move.
export function move(doc, id, parentId, index) {
  if (id === parentId || isDescendant(doc, id, parentId)) return false
  const hit = find(doc, id)
  if (!hit || !hit.parent) return false
  let at = index
  if (hit.parent.id === parentId && hit.index < index) at -= 1
  hit.parent.children.splice(hit.index, 1)
  insert(doc, parentId, at, hit.node)
  return true
}

export function duplicate(doc, id) {
  const hit = find(doc, id)
  if (!hit || !hit.parent) return null
  const copy = renumber(hit.node)
  hit.parent.children.splice(hit.index + 1, 0, copy)
  return copy
}

// Sets a value on a node. `key` is "attributes.padding" or "data.subject",
// or deeper into a list, "data.options.0.label" (an inline part of each item,
// see `inline` in core/registry.js).
// An empty string removes an attribute, so the kit's output falls back to its default.
export function setValue(doc, id, key, value) {
  const hit = find(doc, id)
  if (!hit) return
  const [scope, name, ...rest] = key.split(".")
  hit.node[scope] ||= {}
  if (rest.length) {
    let target = hit.node[scope][name]
    for (const step of rest.slice(0, -1)) target = target?.[step]
    if (target && typeof target === "object") target[rest.at(-1)] = value
  } else if (scope === "attributes" && (value === "" || value === null || value === undefined)) {
    delete hit.node[scope][name]
  } else {
    hit.node[scope][name] = value
  }
}

export function getValue(node, key) {
  return key.split(".").reduce((value, step) => value?.[step], node)
}

// Light validation of a document read from storage or an import. With a
// `kit`, the document has to be one of that kit's.
export function normalize(input, { kit } = {}) {
  const doc = typeof input === "string" ? JSON.parse(input) : clone(input)
  const own = kitOf(doc)
  if (!own) throw new Error("Not a TessEdit document: the top node must be a root block")
  // A root type the kit had before (its aliases) loads as its root
  doc.type = own.root
  if (kit && own.key !== kit) throw new Error(`This is a document for the ${own.name} editor, not the ${getKit(kit)?.name || kit} one`)
  walk(doc, (node) => {
    if (!getBlock(node.type)) throw new Error(`Unknown block type: ${node.type}`)
    node.id ||= uid()
    node.attributes ||= {}
    node.data ||= {}
    node.children ||= []
    normalizeResponsive(node, own)
  })
  doc.version ||= VERSION
  return doc
}

// The Content block of a layout (see blocks/content.js): where the documents
// using the layout put their own blocks.
export function contentNode(doc) {
  return findType(doc, "content")
}

// The layout with these blocks in its Content block, as a new document
export function withContent(layout, nodes) {
  const doc = clone(layout)
  const content = contentNode(doc)
  if (!content) throw new Error("The layout has no Content block")
  content.children = clone(nodes || [])
  return doc
}

// The node (or small tree) a Blocks panel tile creates, in a kit with the
// blocks' defaults there.
export function createFromPalette(key, kit = null) {
  const item = paletteItem(key)
  if (!item) throw new Error(`Unknown palette item: ${key}`)
  return item.create({ createNode: (type, overrides) => createNode(type, overrides, kit) })
}

// The block type of the node a tile creates, used to check where it may go.
export function itemType(key) {
  return paletteItem(key)?.type || null
}
